import {readFile} from 'node:fs/promises';
import {validateOperation} from '../records-core.mjs';
export const productionAPI='https://mr-bills-central.bot-orcamento-telegram.workers.dev';
export async function createClient(credentials,api=productionAPI){
 if(api!==productionAPI&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(api))throw Error('Destino não autorizado para a credencial');
 const {CHAT_KEY}=JSON.parse(await readFile(credentials,'utf8'));if(!CHAT_KEY)throw Error('Credencial ausente');
 async function request(path,data){
  const r=await fetch(api+path,{method:data?'POST':'GET',redirect:'error',headers:{Authorization:'Bearer '+CHAT_KEY,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(30000)});
  const result=await r.json();if(!r.ok)throw Error('HTTP '+r.status+': '+(result.error||'Pedido recusado'));return result;
 }
 async function pages(path,field){let result=[],next=null;do{const p=await request(path+(path.includes('?')?'&':'?')+'after='+encodeURIComponent(next??''));result.push(...p[field]);next=p.next??(p.more?p.cursor:null)}while(next!==null);return result}
 async function records(domain='',key=''){const p=new URLSearchParams();if(domain)p.set('domain',domain);if(key)p.set('key',key);return pages('/records?'+p,'records')}
 async function history(domain='',key=''){const p=new URLSearchParams();if(domain)p.set('domain',domain);if(key)p.set('key',key);return pages('/records/history?'+p,'history')}
 async function update(operations){
  const ops=operations.map(validateOperation);
  if(!ops.length||ops.length>20)throw Error('Cada lote deve conter de 1 a 20 operações');
  await Promise.all(ops.map(async op=>{
   const current=(await records(op.domain,op.key))[0];
   if((current?.revision||0)!==op.expectedRevision){
    const old=(await history(op.domain,op.key)).find(h=>h.id===op.id);
    if(!old||JSON.stringify(old.record)!==JSON.stringify(op.record)||JSON.stringify(old.source)!==JSON.stringify(op.source)||old.revision!==op.expectedRevision+1)throw Error('Revisão mudou: '+op.domain+'/'+op.key+'. Releia antes de atualizar.');
   }
  }));
  const result=await request('/records',{operations:ops});
  await Promise.all(ops.map(async op=>{
   const [journal,rows]=await Promise.all([history(op.domain,op.key),records(op.domain,op.key)]);
   const h=journal.find(h=>h.id===op.id);
   const current=rows[0];
   if(!h||h.revision!==op.expectedRevision+1||JSON.stringify(h.record)!==JSON.stringify(op.record)||JSON.stringify(h.source)!==JSON.stringify(op.source)||!current||current.revision<h.revision)throw Error('Não foi possível confirmar a atualização '+op.id);
  }));
  return {...result,verified:true};
 }
 return {request,records,history,update,legacy:()=>pages('/state','entries')};
}
