// list|history <credentials> [domain] [key]
// legacy <credentials>
// update <credentials> <private-operations.json>
import {readFile} from 'node:fs/promises';
import {createClient} from './central-client.mjs';
const [command,credentials,arg1,arg2]=process.argv.slice(2);
try{
 if(!credentials||!['list','history','legacy','update'].includes(command))throw Error('Uso: list|history|legacy|update <credenciais privadas> [categoria chave | arquivo privado]');
 const client=await createClient(credentials);
 const result=command==='list'?await client.records(arg1,arg2):command==='history'?await client.history(arg1,arg2):command==='legacy'?await client.legacy():await client.update(JSON.parse(await readFile(arg1,'utf8')).operations);
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1}
