import {validateEntry} from '../sync-core.mjs';
import {recordsRoute,recordSnapshot} from './records.mjs';
const enc=new TextEncoder();
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))}
async function equal(a,b){const x=await digest(a),y=await digest(b);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0}
async function hmac(secret,body){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(body))),x=>x.toString(16).padStart(2,'0')).join('')}
async function authorized(req,env){
 const token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
 if(!token)return null;
 if(env.CHAT_KEY&&await equal(token,env.CHAT_KEY))return 'chat';
 const [exp,nonce,sig,...extra]=token.split('.');
 if(extra.length||!/^\d+$/.test(exp)||Number(exp)<Date.now()||!nonce||!sig)return null;
 return await equal(sig,await hmac(env.SESSION_KEY,exp+'.'+nonce))?'painel':null;
}
function snapshot(db,reason){return db.prepare("INSERT INTO backups(reason,payload) SELECT ?,json_group_array(json(payload)) FROM (SELECT payload FROM entries ORDER BY seq)").bind(reason)}
async function body(req){const txt=await req.text();if(txt.length>500000)throw Error('Pedido muito grande');return JSON.parse(txt)}
export default {
 async fetch(req,env){
  const origin=req.headers.get('Origin');
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!==env.ALLOWED_ORIGIN)return out({error:'Origem não autorizada'},403);
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  headers['Access-Control-Allow-Headers']='Authorization, Content-Type';headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  const path=new URL(req.url).pathname;
  try {
   if(path==='/health'&&req.method==='GET')return out({ok:true,version:7});
   if(path==='/login'&&req.method==='POST'){
    const ip=req.headers.get('CF-Connecting-IP')||'local',bucket=Math.floor(Date.now()/60000);
    const key=Array.from(await digest(ip+':'+bucket),x=>x.toString(16).padStart(2,'0')).join('');
    const attempt=await env.DB.prepare('INSERT INTO attempts(key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,bucket+2).first();
    if(attempt.count>10)return out({error:'Aguarde um minuto antes de tentar novamente'},429);
    const data=await body(req);
    if(typeof data.password!=='string'||!env.ACCESS_KEY||!await equal(data.password,env.ACCESS_KEY))return out({error:'Código de acesso inválido'},401);
    const payload=(Date.now()+30*86400000)+'.'+crypto.randomUUID();
    return out({token:payload+'.'+await hmac(env.SESSION_KEY,payload)});
   }
   const actor=await authorized(req,env);if(!actor)return out({error:'Entre para sincronizar'},401);
   const recordsResponse=await recordsRoute(req,env,actor,out,body);if(recordsResponse)return recordsResponse;
   if(path==='/sync'&&req.method==='POST'){
    const data=await body(req);
    if(!Array.isArray(data.entries)||data.entries.length>40)return out({error:'Envie até 40 registros por lote'},400);
    const entries=data.entries.map(validateEntry);
    // A mismatched payload for an existing ID must abort the entire transaction.
    // json(NULL) violates NOT NULL on conflict, so an ID can never silently change.
    const statements=entries.map(e=>env.DB.prepare('INSERT INTO entries(id,payload,actor) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET payload=CASE WHEN entries.payload=excluded.payload THEN entries.payload ELSE NULL END').bind(e.id,JSON.stringify(e),actor));
    if(statements.length)await env.DB.batch([snapshot(env.DB,'before-write'),...statements,snapshot(env.DB,'after-write')]);
    return out({accepted:entries.map(e=>e.id)});
   }
   if(path==='/state'&&req.method==='GET'){
    const after=Number(new URL(req.url).searchParams.get('after')||0);if(!Number.isSafeInteger(after)||after<0)return out({error:'Cursor inválido'},400);
    const {results}=await env.DB.prepare('SELECT seq,payload FROM entries WHERE seq>? ORDER BY seq LIMIT 500').bind(after).all();
    return out({entries:results.map(r=>JSON.parse(r.payload)),cursor:results.at(-1)?.seq||after,more:results.length===500});
   }
   if(path==='/backups'&&req.method==='GET'){
    const {results}=await env.DB.prepare('SELECT id,created_at,reason FROM backups ORDER BY id DESC LIMIT 100').all();return out({backups:results});
   }
   if(/^\/backups\/\d+$/.test(path)&&req.method==='GET'){
    const row=await env.DB.prepare('SELECT * FROM backups WHERE id=?').bind(Number(path.split('/')[2])).first();return row?out({version:6,entries:JSON.parse(row.payload),created_at:row.created_at}):out({error:'Backup não encontrado'},404);
   }
   return out({error:'Rota não encontrada'},404);
  }catch(e){if(/revision_conflict|NOT NULL/.test(e.message||''))return out({error:'Conflito de revisão ou identificador; releia o registro. Nenhuma alteração do lote foi aplicada.'},409);return out({error:'Não foi possível processar o pedido; dados anteriores preservados'},400)}
 },
 async scheduled(event,env){await env.DB.batch([snapshot(env.DB,'daily'),recordSnapshot(env.DB,'daily'),env.DB.prepare('DELETE FROM attempts WHERE expires<?').bind(Math.floor(Date.now()/60000)),env.DB.prepare("DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 500) AND created_at<datetime('now','-30 days')"),env.DB.prepare("DELETE FROM record_backups WHERE id NOT IN (SELECT id FROM record_backups ORDER BY id DESC LIMIT 500) AND created_at<datetime('now','-30 days')")])}
};
