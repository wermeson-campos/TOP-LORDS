import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
const production=process.argv.includes('--production');
const base=production?'https://mr-bills-central.bot-orcamento-telegram.workers.dev':'http://127.0.0.1:8787';
const {ACCESS_KEY}=JSON.parse(await readFile(process.env.CENTRAL_CREDENTIALS));
const json=async(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
const meta=await(await fetch(base+'/.well-known/oauth-authorization-server')).json();
assert.ok(meta.registration_endpoint);
assert.equal((await fetch(base+'/mcp')).status,401);
assert.equal((await fetch(base+'/records')).status,401);
const client=await(await json('/oauth/register',{client_name:'Validação privada MR BILLS',redirect_uris:['http://127.0.0.1:9999/callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})).json();
assert.ok(client.client_id);
async function grant(scopes){
 const verifier=randomBytes(40).toString('base64url');
 const params=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://127.0.0.1:9999/callback',response_type:'code',scope:scopes.join(' '),state:'test-state',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',resource:base+'/mcp'});
 const page=await fetch(base+'/authorize?'+params),html=await page.text();
 assert.equal(page.status,200,html.slice(0,100));
 const handle=html.match(/name="handle" value="([^"]+)"/)[1];
 const cookie=page.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
 const form=new URLSearchParams({handle,password:ACCESS_KEY,decision:'approve'});for(const s of scopes)form.append('scope',s);
 assert.equal((await fetch(base+'/authorize',{method:'POST',headers:{Origin:base},body:form,redirect:'manual'})).status,400);
 const response=await fetch(base+'/authorize',{method:'POST',headers:{Cookie:cookie,Origin:base},body:form,redirect:'manual'});
 assert.equal(response.status,302,await response.clone().text());
 const code=new URL(response.headers.get('Location')).searchParams.get('code');
 const payload={grant_type:'authorization_code',code,client_id:client.client_id,redirect_uri:'http://127.0.0.1:9999/callback',code_verifier:verifier,resource:base+'/mcp'};
 const token=await(await fetch(meta.token_endpoint,{method:'POST',body:new URLSearchParams(payload)})).json();
 assert.ok(token.access_token,JSON.stringify(token));return token;
}
let id=0;
async function rpc(token,method,params={}){const response=await json('/mcp',{jsonrpc:'2.0',id:++id,method,params},{Authorization:'Bearer '+token,Accept:'application/json, text/event-stream'});assert.equal(response.status,200,await response.clone().text());return response.json();}
let token=await grant(['central:read','offline_access']);
const init=await rpc(token.access_token,'initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'local-test',version:'1'}});assert.ok(init.result.serverInfo);
assert.equal((await rpc(token.access_token,'tools/list')).result.tools.length,4);
const read=await rpc(token.access_token,'tools/call',{name:'consultar_registros',arguments:{domain:'research'}});assert.ok(read.result.structuredContent.records.length>=0);
const op={id:'oauth-test-'+Date.now(),domain:'research',key:'oauth-test-'+Date.now(),expectedRevision:0,record:{label:'Fixture local OAuth',observedOn:'2026-12-05',status:'confirmed',data:{speed:12.5}},source:{entryIds:[],note:'Teste fictício exclusivamente local'}};
const denied=await rpc(token.access_token,'tools/call',{name:'atualizar_registros',arguments:{operations:[op]}});assert.equal(denied.result.isError,true);
console.log('PASS discovery, 401, browser-bound consent, PKCE authorization, MCP initialize/tools/list/read, read-only scope');
if(!production){
 token=await grant(['central:read','central:write','offline_access']);
 const write=await rpc(token.access_token,'tools/call',{name:'atualizar_registros',arguments:{operations:[op]}});assert.equal(write.result.structuredContent?.verified,true,JSON.stringify(write));
 const retry=await rpc(token.access_token,'tools/call',{name:'atualizar_registros',arguments:{operations:[op]}});assert.equal(retry.result.structuredContent?.verified,true);
 const stale=await rpc(token.access_token,'tools/call',{name:'atualizar_registros',arguments:{operations:[{...op,id:op.id+'-stale'}]}});assert.equal(stale.result.isError,true);
 console.log('PASS local-only write/readback, idempotent retry, stale revision rejection');
}
assert.ok(token.refresh_token);
const refresh=await(await fetch(meta.token_endpoint,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:client.client_id,refresh_token:token.refresh_token})})).json();assert.ok(refresh.access_token);
await rpc(refresh.access_token,'tools/list');
assert.ok(meta.revocation_endpoint);
assert.ok((await fetch(meta.revocation_endpoint,{method:'POST',body:new URLSearchParams({client_id:client.client_id,token:refresh.refresh_token,token_type_hint:'refresh_token'})})).ok);
assert.equal((await json('/mcp',{jsonrpc:'2.0',id:100,method:'tools/list'},{Authorization:'Bearer '+refresh.access_token,Accept:'application/json, text/event-stream'})).status,401);
console.log('PASS refresh rotation and grant revocation; '+(production?'production read-only checks':'local integration checks'));

