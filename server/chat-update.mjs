// Usage: node server/chat-update.mjs path/to/update.json path/to/private-secrets.json
// Input: {entries:[{id,type:'note',text}]} or move entries; IDs must be stable on retries.
import {readFile} from 'node:fs/promises';
import {validateEntry} from '../sync-core.mjs';
const [input,credentials]=process.argv.slice(2);
if(!input||!credentials)throw Error('Informe arquivo de atualização e arquivo privado de credenciais');
const {CHAT_KEY}=JSON.parse(await readFile(credentials,'utf8'));
if(!CHAT_KEY)throw Error('Credencial de atualização ausente');
const {entries}=JSON.parse(await readFile(input,'utf8'));
const valid=entries.map(validateEntry);
const api='https://mr-bills-central.bot-orcamento-telegram.workers.dev';
for(let i=0;i<valid.length;i+=40){
 const response=await fetch(api+'/sync',{method:'POST',headers:{Authorization:'Bearer '+CHAT_KEY,'Content-Type':'application/json'},body:JSON.stringify({entries:valid.slice(i,i+40)})});
 if(!response.ok)throw Error('Atualização rejeitada: '+response.status);
 console.log('Registros confirmados:',(await response.json()).accepted.length);
}
