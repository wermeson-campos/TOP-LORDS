import {legacyEntries,mergeEntries,toLegacy,validateEntry} from './sync-core.mjs';
import {refreshRecords,clearRecords} from './records-ui.mjs?v=20261206-1';
const API='https://mr-bills-central.bot-orcamento-telegram.workers.dev';
const CACHE='tl-v6-central', TOKEN='tl-v6-session';
const byId=id=>document.getElementById(id);
let entries=[],pending=[],cursor=0,token='',running=false,ready=false;
const status=text=>{byId('sync-status').textContent=text};
function persist(){localStorage.setItem(CACHE,JSON.stringify({version:6,entries,pending,cursor}))}
async function locked(change){
 const execute=async()=>{
  const raw=localStorage.getItem(CACHE);
  if(raw){const c=JSON.parse(raw);entries=mergeEntries(entries,c.entries);pending=mergeEntries(pending,c.pending);cursor=Math.max(cursor,c.cursor)}
  await change();persist();
 };
 return navigator.locks?navigator.locks.request('mr-bills-data',execute):execute();
}
function render(){state=toLegacy(entries);draw();byId('sync-pending').textContent=pending.length?pending.length+' registro(s) aguardando envio.':''}
async function commit(additions){
 await locked(()=>{
 const next=mergeEntries(entries,additions), ids=new Set(entries.map(e=>e.id));
 const fresh=additions.filter(e=>!ids.has(e.id));
 const oldEntries=entries,oldPending=pending;
 entries=next;pending=mergeEntries(pending,fresh);
 try{persist()}catch(e){entries=oldEntries;pending=oldPending;throw Error('Armazenamento cheio ou bloqueado. O registro não foi salvo; exporte um backup antes de continuar.')}
 });render();void sync();
}
async function request(path,options={}){
 const requestedToken=token;
 const response=await fetch(API+path,{...options,cache:'no-store',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers},signal:AbortSignal.timeout(20000)});
 const data=await response.json();
 if(requestedToken&&requestedToken!==token)throw Error('Sessão alterada; entre novamente para consultar');
 if(response.status===401){token='';localStorage.removeItem(TOKEN);byId('sync-login').hidden=false;clearRecords()}
 if(!response.ok)throw Error(data.error||'Falha na conexão');return data;
}
async function syncLegacy(){
 if(!ready)throw Error('Histórico local indisponível; dados privados continuam acessíveis');
 while(pending.length){
  const result=await request('/sync',{method:'POST',body:JSON.stringify({entries:pending.slice(0,40)})});
  const accepted=new Set(result.accepted);await locked(()=>{pending=pending.filter(e=>!accepted.has(e.id))});
 }
 let page;do{page=await request('/state?after='+cursor);await locked(()=>{entries=mergeEntries(entries,page.entries);cursor=Math.max(cursor,page.cursor)})}while(page.more);
 render();
}
async function sync(){
 if(running)return;
 if(!token){status('Dados preservados neste dispositivo. Entre para sincronizar.');return}
 running=true;status('Sincronizando…');
 try{
  const results=await Promise.allSettled([refreshRecords(request),syncLegacy()]);
  if(token)byId('sync-login').hidden=true;
  const errors=results.map((r,i)=>r.status==='rejected'?(i===0?'Registros privados: ':'Histórico: ')+r.reason.message:null).filter(Boolean);
  status(errors.length?errors.join(' · '):'Sincronizado em '+new Date().toLocaleTimeString('pt-BR')+' · PC e iPhone');
 }finally{running=false}
}
function download(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function perform(fn){return async()=>{try{await fn()}catch(e){status(e.message)}}}
byId('sync-enter').onclick=perform(async()=>{
 const password=byId('sync-password').value.trim();if(!password)return;
 const result=await request('/login',{method:'POST',body:JSON.stringify({password})});
 token=result.token;localStorage.setItem(TOKEN,token);byId('sync-password').value='';await sync();
});
byId('sync-now').onclick=()=>sync();
byId('sync-exit').onclick=()=>{token='';localStorage.removeItem(TOKEN);byId('sync-login').hidden=false;clearRecords();status('Sessão encerrada. A cópia local foi preservada neste dispositivo.')};
byId('move').onclick=perform(async()=>{
 if(!ready)throw Error('Aguarde a leitura dos dados');
 const i=Number(byId('item').value),q=Number(byId('delta').value);
 if(!Number.isSafeInteger(q)||!q)throw Error('Informe uma quantidade inteira diferente de zero');
 const balance=stock[i][1]+state.moves.filter(m=>m.i===i).reduce((a,m)=>a+m.q,0);
 if(balance+q<0)throw Error('Saldo de referência insuficiente');
 await commit([validateEntry({id:crypto.randomUUID(),type:'move',i,q,date:new Date().toISOString()})]);byId('delta').value='';
});
byId('addnote').onclick=perform(async()=>{
 if(!ready)throw Error('Aguarde a leitura dos dados');
 const text=byId('note').value.trim();if(!text)return;
 await commit([validateEntry({id:crypto.randomUUID(),type:'note',text:new Date().toISOString()+' — '+text})]);byId('note').value='';
});
byId('export').onclick=()=>download({version:6,entries,pending,exportedAt:new Date().toISOString()},'mr-bills-backup.json');
byId('import').onchange=async event=>{
 try{
  if(!ready)throw Error('Dados locais ainda indisponíveis');
  const file=event.target.files[0];if(!file)return;if(file.size>5000000)throw Error('Backup grande demais');
  const value=JSON.parse(await file.text());
  const incoming=value.version===5?await legacyEntries(value):value.version===6&&Array.isArray(value.entries)?value.entries.map(validateEntry):null;
  if(!incoming)throw Error('Backup incompatível');await commit(incoming);status('Backup incorporado sem apagar registros existentes.');
 }catch(e){status('Importação não aplicada: '+e.message)}finally{event.target.value=''}
};
byId('sync-backups').onclick=perform(async()=>{
 const data=await request('/backups'),container=byId('sync-backup-list');container.replaceChildren();
 for(const b of data.backups){const button=document.createElement('button');button.textContent='Baixar cópia '+b.created_at+' · '+b.reason;button.onclick=perform(async()=>download(await request('/backups/'+b.id),'mr-bills-copia-'+b.id+'.json'));container.append(button,document.createElement('br'))}
 if(!data.backups.length)container.textContent='As cópias serão criadas ao salvar os primeiros registros.';
 const structured=await request('/record-backups');
 for(const b of structured.backups){const button=document.createElement('button');button.textContent='Baixar registros estruturados '+b.created_at;button.onclick=perform(async()=>download(await request('/record-backups/'+b.id),'mr-bills-registros-'+b.id+'.json'));container.append(button,document.createElement('br'))}
});
async function initialize(){
 token=localStorage.getItem(TOKEN)||'';
 try{
  const raw=localStorage.getItem(CACHE);
  if(raw){const c=JSON.parse(raw);if(c.version!==6||!Array.isArray(c.entries)||!Array.isArray(c.pending)||!Number.isSafeInteger(c.cursor)||c.cursor<0)throw Error('Cópia local inválida');entries=mergeEntries(c.entries);pending=mergeEntries(c.pending);cursor=c.cursor}
  const legacy=localStorage.getItem('tl-v5-20261204');
  if(legacy){const imported=await legacyEntries(JSON.parse(legacy));const ids=new Set(entries.map(e=>e.id));pending=mergeEntries(pending,imported.filter(e=>!ids.has(e.id)));entries=mergeEntries(entries,imported)}
  persist();token=localStorage.getItem(TOKEN)||'';ready=true;render();await sync();
 }catch(e){status('Não foi possível preparar a sincronização: '+e.message+'. Os dados originais não foram apagados.');byId('move').disabled=byId('addnote').disabled=true;await sync()}
}
window.addEventListener('online',()=>sync());
window.addEventListener('focus',()=>sync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync()});
// Another tab may have saved pending records; merge them before any network write.
window.addEventListener('storage',event=>{
 if(event.key===TOKEN){token=localStorage.getItem(TOKEN)||'';if(!token)clearRecords();void sync()}
 if(event.key===CACHE&&event.newValue){try{const c=JSON.parse(event.newValue);entries=mergeEntries(entries,c.entries);pending=mergeEntries(pending,c.pending);cursor=Math.min(cursor,c.cursor);render();void sync()}catch(e){status('Conflito entre abas: '+e.message)}}
});
setInterval(()=>{if(!document.hidden)void sync()},30000);
void initialize();
