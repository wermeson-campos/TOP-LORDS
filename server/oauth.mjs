import OAuthProvider,{AuthorizationError} from '@cloudflare/workers-oauth-provider';
import legacy from './worker.mjs';
import {mcpFetch} from './mcp.mjs';
const escape=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
async function authorize(req,env){
 const oauth=env.OAUTH_PROVIDER;
 try{
  if(req.method==='GET'){
   const request=await oauth.parseAuthRequest(req);
   const details=await oauth.describeConsent(request);
   const consent=await oauth.beginConsent(request);
   consent.headers.set('Content-Type','text/html; charset=utf-8');
   // Chromium applies form-action to the OAuth 302 destination as well.
   // parseAuthRequest already validated this client's exact callback URI.
   const callbackOrigin=new URL(request.redirectUri).origin;
   consent.headers.set('Content-Security-Policy',`default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${callbackOrigin}; frame-ancestors 'none'; base-uri 'none'`);
   consent.headers.set('Referrer-Policy','same-origin');
   return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Conectar Central MR BILLS</title><style>body{font:18px system-ui;max-width:640px;margin:40px auto;padding:24px;background:#101725;color:#eee}input,button{font:inherit;padding:12px;margin:8px 0}input[type=password]{width:90%}button{cursor:pointer}label{display:block}</style><h1>Central MR BILLS</h1><p>Autorizar <strong>${escape(details.clientName)}</strong> a acessar seus registros privados?</p><p>Destino: <strong>${escape(details.redirectHost)}</strong>. ${details.clientDomain?'Domínio do aplicativo: '+escape(details.clientDomain):'O nome do aplicativo foi informado por ele e não é verificado.'}</p>${details.redirectIsLoopback?'<p>Destino local: continue apenas se você iniciou essa conexão no seu computador.</p>':''}<form method="post"><input type="hidden" name="handle" value="${escape(consent.handle)}"><label><input type="checkbox" name="scope" value="central:read" checked> Consultar dados e histórico</label><label><input type="checkbox" name="scope" value="central:write" checked> Atualizar dados com histórico e backups</label><label><input type="checkbox" name="scope" value="offline_access" checked> Manter a conexão entre conversas</label><label>Código privado do proprietário<input type="password" name="password" autocomplete="current-password" required maxlength="200"></label><p>As alterações ficam registradas. Você pode desconectar o aplicativo nas configurações do ChatGPT.</p><button name="decision" value="approve">Autorizar acesso</button> <button name="decision" value="deny" formnovalidate>Cancelar</button></form></html>`,{headers:consent.headers});
  }
  if(req.method!=='POST')return new Response(null,{status:405});
  if(req.headers.get('Origin')!==new URL(req.url).origin)return new Response('Origem inválida',{status:403});
  if(Number(req.headers.get('Content-Length'))>10000)return new Response(null,{status:413});
  const form=await req.formData(),handle=String(form.get('handle')||'');
  if(form.get('decision')!=='approve'){const denied=await oauth.denyConsent(req,handle);return new Response(null,{status:302,headers:denied.headers});}
  const login=await legacy.fetch(new Request(new URL('/login',req.url),{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||'local'},body:JSON.stringify({password:form.get('password')})}),env);
  if(!login.ok)return new Response('Código inválido ou limite de tentativas atingido. Volte e tente novamente.',{status:login.status,headers:{'Cache-Control':'no-store'}});
  const approved=await oauth.approveConsent(req,handle,{scope:form.getAll('scope').map(String)});
  const {redirectTo}=await oauth.completeAuthorization({request:approved.request,userId:'owner',metadata:{},scope:approved.request.scope,props:{userId:'owner'}});
  approved.headers.set('Location',redirectTo);return new Response(null,{status:302,headers:approved.headers});
 }catch(error){if(error instanceof AuthorizationError)return new Response('Autorização inválida ou expirada. Inicie a conexão novamente.',{status:400});throw error;}
}
const providers=new Map();
function provider(env){
 const origin=env.OAUTH_ORIGIN;
 if(!providers.has(origin))providers.set(origin,new OAuthProvider({apiRoute:'/mcp',apiHandler:{fetch:mcpFetch},defaultHandler:{fetch:(req,env,ctx)=>new URL(req.url).pathname==='/authorize'?authorize(req,env):legacy.fetch(req,env,ctx)},authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',clientRegistrationEndpoint:'/oauth/register',scopesSupported:['central:read','central:write','offline_access'],requiredScopes:['central:read'],resourceMetadata:{resource:origin+'/mcp',authorization_servers:[origin]},accessTokenTTL:3600}));
 return providers.get(origin);
}
export default {fetch:(req,env,ctx)=>provider(env).fetch(req,env,ctx),scheduled:legacy.scheduled};
