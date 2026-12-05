import {domainName,entityKey,validateOperation} from '../records-core.mjs';
export function recordSnapshot(db,reason){return db.prepare("INSERT INTO record_backups(reason,payload) SELECT ?,json_group_array(json_object('domain',domain,'key',record_key,'revision',revision,'record',json(payload),'updatedAt',updated_at)) FROM (SELECT * FROM records ORDER BY domain,record_key)").bind(reason)}
function rowRecord(r){return {domain:r.domain,key:r.record_key,revision:r.revision,record:JSON.parse(r.payload),updatedAt:r.updated_at}}
export async function recordsRoute(req,env,actor,out,body){
 const url=new URL(req.url),path=url.pathname;
 if(path==='/records'&&req.method==='POST'){
  const input=await body(req);
  if(!Array.isArray(input.operations)||!input.operations.length||input.operations.length>20)return out({error:'Envie de 1 a 20 operações por lote'},400);
  const ops=input.operations.map(validateOperation);
  if(new Set(ops.map(o=>o.domain+'/'+o.key)).size!==ops.length)return out({error:'Uma operação por registro em cada lote'},400);
  const sources=[...new Set(ops.flatMap(o=>o.source.entryIds))];
  // Provenance references must resolve to existing private notes or movements.
  for(let i=0;i<sources.length;i+=80){const chunk=sources.slice(i,i+80);const {results}=await env.DB.prepare('SELECT id FROM entries WHERE id IN ('+chunk.map(()=>'?').join(',')+')').bind(...chunk).all();if(results.length!==chunk.length)return out({error:'Referência de origem não encontrada'},400)}
  const writes=ops.map(o=>env.DB.prepare(`INSERT INTO record_history(operation_id,domain,record_key,revision,payload,source,actor) VALUES(?,?,?,?,?,?,?)
   ON CONFLICT(operation_id) DO UPDATE SET payload=CASE WHEN record_history.domain=excluded.domain AND record_history.record_key=excluded.record_key AND record_history.revision=excluded.revision AND record_history.payload=excluded.payload AND record_history.source=excluded.source THEN record_history.payload ELSE NULL END`).bind(o.id,o.domain,o.key,o.expectedRevision+1,JSON.stringify(o.record),JSON.stringify(o.source),actor));
  await env.DB.batch([recordSnapshot(env.DB,'before-write'),...writes,recordSnapshot(env.DB,'after-write')]);
  return out({accepted:ops.map(o=>({id:o.id,domain:o.domain,key:o.key,revision:o.expectedRevision+1}))});
 }
 if(path==='/records'&&req.method==='GET'){
  const domain=url.searchParams.get('domain'),key=url.searchParams.get('key'),after=url.searchParams.get('after')||'';
  if(domain)domainName(domain);if(key)entityKey(key);
  if(key&&!domain)return out({error:'Informe a categoria junto da chave'},400);
  if(after.length>180)return out({error:'Cursor inválido'},400);
  const {results}=await env.DB.prepare("SELECT * FROM records WHERE (? IS NULL OR domain=?) AND (? IS NULL OR record_key=?) AND domain||'/'||record_key>? ORDER BY domain,record_key LIMIT 100").bind(domain,domain,key,key,after).all();
  return out({records:results.map(rowRecord),next:results.length===100?results.at(-1).domain+'/'+results.at(-1).record_key:null});
 }
 if(path==='/records/history'&&req.method==='GET'){
  const domain=url.searchParams.get('domain'),key=url.searchParams.get('key'),after=Number(url.searchParams.get('after')||0);
  if(domain)domainName(domain);if(key)entityKey(key);
  if(!Number.isSafeInteger(after)||after<0)throw Error('Cursor inválido');
  const {results}=await env.DB.prepare('SELECT * FROM record_history WHERE (? IS NULL OR domain=?) AND (? IS NULL OR record_key=?) AND seq>? ORDER BY seq LIMIT 100').bind(domain,domain,key,key,after).all();
  return out({history:results.map(r=>({seq:r.seq,id:r.operation_id,domain:r.domain,key:r.record_key,revision:r.revision,record:JSON.parse(r.payload),source:JSON.parse(r.source),actor:r.actor,createdAt:r.created_at})),next:results.length===100?results.at(-1).seq:null});
 }
 if(path==='/record-backups'&&req.method==='GET'){const {results}=await env.DB.prepare('SELECT id,created_at,reason FROM record_backups ORDER BY id DESC LIMIT 100').all();return out({backups:results})}
 if(/^\/record-backups\/\d+$/.test(path)&&req.method==='GET'){const r=await env.DB.prepare('SELECT * FROM record_backups WHERE id=?').bind(Number(path.split('/')[2])).first();return r?out({format:'mr-bills-records-v1',createdAt:r.created_at,records:JSON.parse(r.payload)}):out({error:'Cópia não encontrada'},404)}
 return null;
}
