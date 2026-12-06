const names={buildings:'Construções',research:'Pesquisa',inventory:'Inventário',heroes:'Heróis',army:'Tropas',events:'Eventos'};
const statuses={confirmed:'Confirmado',historical:'Histórico',derived:'Calculado',pending:'Pendente'};
let generation=0;
const cards=new Map();
const hosts=new Map();
let editing=false;
const internalFields=new Set(['construcao','registro_pesquisa','indice_movimentacoes']);
const fieldNames={nivel:'Nível',quantidade:'Quantidade',observacao:'Observação',velocidade_pesquisa_percentual:'Velocidade de pesquisa (%)',aceleracao_gratuita_minutos:'Aceleração gratuita (minutos)',proxima_melhoria:'Próxima melhoria',producao_por_hora_por_edificio:'Produção por hora, por edifício',limite_acumulacao_horas:'Limite de acumulação (horas)',saldo_atual_confirmado:'Saldo atual confirmado',saldo_confirmado:'Saldo confirmado',quantidade_historica:'Quantidade histórica',valor_unitario:'Valor unitário',capacidade_treino_por_quartel:'Capacidade de treino por quartel',nivel_soldados:'Nível dos soldados'};
const fieldLabel=key=>fieldNames[key]||key.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const displayDate=value=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
function fields(value){
 const list=node('dl');
 for(const [key,v] of Object.entries(value)){
  if(internalFields.has(key))continue;
  list.append(node('dt',fieldLabel(key)));
  const detail=node('dd');
  if(v&&typeof v==='object'&&!Array.isArray(v))detail.append(fields(v));
  else detail.textContent=v===null?'Não informado':Array.isArray(v)?v.map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(' · '):typeof v==='number'?v.toLocaleString('pt-BR'):String(v);
  list.append(detail);
 }return list;
}
function editFields(value,parent,path=''){
 const readers=[];
 for(const [key,v] of Object.entries(value)){
  if(internalFields.has(key)){readers.push([key,()=>v]);continue}
  const full=path?path+' / '+key:key;
  if(v&&typeof v==='object'){
   const group=node('fieldset'),legend=node('legend',fieldLabel(key));group.append(legend);parent.append(group);readers.push([key,editFields(v,group,full)]);
  }else{
   const label=node('label',fieldLabel(key)),input=node(typeof v==='string'&&v.length>100?'textarea':'input');input.dataset.field=full;
   if(input.tagName==='INPUT'){input.type=typeof v==='number'?'number':typeof v==='boolean'?'checkbox':'text';if(input.type==='number')input.step='any'}
   if(typeof v==='boolean')input.checked=v;else input.value=v??'';
   if(v===null)input.placeholder='Não informado';
   label.append(input);parent.append(label);
   readers.push([key,()=>{
    if(typeof v==='boolean')return input.checked;
    if(typeof v==='number'){if(input.value==='')throw Error('Preencha '+full);const n=Number(input.value);if(!Number.isFinite(n))throw Error('Número inválido em '+full);return n}
    if(v===null){const t=input.value.trim();if(!t)return null;return /^-?\d+(?:[.,]\d+)?$/.test(t)?Number(t.replace(',','.')):t}
    return input.value;
   }]);
  }
 }
 return ()=>{const result=Array.isArray(value)?[]:{};for(const [key,read]of readers)result[key]=read();return result};
}
async function showEditor(row,card,request){
 if(editing)return;
 editing=true;
 const form=node('form'),message=node('p');message.setAttribute('role','status');card.append(form);form.append(message);
 try{
  const latest=(await request('/records?domain='+row.domain+'&key='+row.key)).records[0];if(!latest)throw Error('Registro não encontrado');
  form.append(node('h4','Editar '+latest.record.label),node('p','As alterações ficam privadas e a versão anterior permanece no histórico.'));
  const dateLabel=node('label','Data de referência'),date=node('input');date.type='date';date.value=latest.record.observedOn;date.required=true;dateLabel.append(date);form.append(dateLabel);
  const statusLabel=node('label','Situação da informação'),status=node('select');for(const [v,label]of Object.entries(statuses)){const option=node('option',label);option.value=v;status.append(option)}status.value=latest.record.status;statusLabel.append(status);form.append(statusLabel);
  const read=editFields(latest.record.data,form);
  const reasonLabel=node('label','Observação sobre a alteração'),reason=node('input');reason.maxLength=1000;reason.placeholder='Opcional';reasonLabel.append(reason);form.append(reasonLabel);
  const save=node('button','Salvar alterações');save.type='submit';save.className='primary';const cancel=node('button','Cancelar');cancel.type='button';
  cancel.onclick=()=>{editing=false;form.remove();void refreshRecords(request)};form.append(save,cancel);
  let previousPayload='',operationId='';
  form.onsubmit=async event=>{
   event.preventDefault();save.disabled=true;message.textContent='Salvando…';
   try{
    const record={...latest.record,observedOn:date.value,status:status.value,data:read()};
    const source={entryIds:[],note:'Edição manual autenticada no painel.'+(reason.value.trim()?' '+reason.value.trim():'')};
    const serialized=JSON.stringify({record,source});if(serialized!==previousPayload){operationId=crypto.randomUUID();previousPayload=serialized}
    await request('/records',{method:'POST',body:JSON.stringify({operations:[{id:operationId,domain:row.domain,key:row.key,expectedRevision:latest.revision,record,source}]})});
    // Read the committed revision back before reporting success.
    const saved=(await request('/records?domain='+row.domain+'&key='+row.key)).records[0];if(!saved||saved.revision<latest.revision+1)throw Error('Gravação ainda não confirmada; tente novamente');
    editing=false;form.remove();await refreshRecords(request);
    const notice=node('p','Alteração salva e confirmada. A versão anterior está no histórico.');notice.setAttribute('role','status');document.getElementById('private-records').prepend(notice);
   }catch(e){message.textContent=e.message+' Os campos digitados foram mantidos. Em caso de conflito, cancele e abra a edição novamente para comparar a versão atual.';save.disabled=false}
  };
 }catch(e){message.textContent=e.message;const close=node('button','Fechar');close.type='button';close.onclick=()=>{editing=false;form.remove()};form.append(close)}
}
function setup(){
 const root=document.getElementById('private-records');if(!root||hosts.size)return;
 root.replaceChildren();
 const index=node('nav');index.setAttribute('aria-label','Categorias dos registros privados');root.append(index);
 const targets={buildings:root,research:root,inventory:document.getElementById('estoque'),heroes:document.getElementById('herois'),army:document.getElementById('tropas'),events:root};
 for(const [domain,title]of Object.entries(names)){
  const target=targets[domain];
  if(target!==root){
   const old=node('details');old.className='historical-reference';old.append(node('summary','Referência histórica e ferramentas anteriores'));
   for(const child of [...target.children])if(!child.matches('h2,.section-toggle'))old.append(child);
   target.append(old);
  }
  const section=node('div');section.id='live-'+domain;section.className='live-domain';
  section.append(node('h3',title+' — registros privados'),node('p','Entre para consultar os registros privados atualizados.'));
  target===root?target.append(section):target.insertBefore(section,target.querySelector('.historical-reference'));
  hosts.set(domain,section);
  const link=node('a',title);link.href='#live-'+domain;index.append(link);
 }
}
export function clearRecords(){
 generation++;editing=false;cards.clear();setup();
 for(const [domain,host]of hosts){host.replaceChildren(node('h3',names[domain]+' — registros privados'),node('p','Entre para consultar os registros privados atualizados.'));}
}
function makeCard(r,request){
 const card=node('article');card.className='card';card.dataset.recordKey=r.key;card.dataset.domain=r.domain;
 const title=node('h3',r.record.label),meta=node('p'),body=node('div'),values=node('div'),history=node('div');
 card.append(title,meta,body);body.append(values);
 const button=node('button','Ver histórico');button.type='button';
 button.onclick=async()=>{try{
  let rows=[],cursor='';do{const p=await request('/records/history?domain='+r.domain+'&key='+r.key+'&after='+cursor);rows.push(...p.history);cursor=p.next}while(cursor);
  if(!card.isConnected)return;
  history.replaceChildren();for(const h of rows){const item=node('details');item.append(node('summary','Revisão '+h.revision+' · '+displayDate(h.createdAt)),node('p',h.source.note),fields(h.record.data));history.append(item)}
 }catch(e){if(card.isConnected)history.textContent=e.message}};
 const edit=node('button','Editar');edit.type='button';edit.onclick=()=>showEditor(r,body,request);
 body.append(edit,button,history);
 return {card,title,meta,values,body,revision:0};
}
export async function refreshRecords(request){
 setup();const epoch=generation;
 let records=[],next='';do{const p=await request('/records?after='+encodeURIComponent(next));records.push(...p.records);next=p.next}while(next);
 if(epoch!==generation)return;
 // Update individual cards: an open editor never freezes other records/domains.
 const seen=new Set();
 for(const r of records){
  const id=r.domain+'/'+r.key,host=hosts.get(r.domain);if(!host)continue;seen.add(id);
  let view=cards.get(id);
  if(!view){view=makeCard(r,request);cards.set(id,view);host.append(view.card);}
  if(view.revision<r.revision&&!view.body.querySelector('form')){
   view.title.textContent=r.record.label;
   view.meta.textContent=(statuses[r.record.status]||r.record.status)+' · referência '+r.record.observedOn+' · revisão '+r.revision;
   view.values.replaceChildren(fields(r.record.data));view.revision=r.revision;view.card.dataset.revision=r.revision;
  }
 }
 for(const [id,view]of cards)if(!seen.has(id)&&!view.body.querySelector('form')){view.card.remove();cards.delete(id)}
 for(const [domain,host]of hosts){
  const count=records.filter(r=>r.domain===domain).length;
  host.querySelector('h3').textContent=names[domain]+' — '+count+' registro(s)';
  for(const p of host.querySelectorAll(':scope > p'))p.remove();
  if(!count)host.append(node('p','Nenhum registro nesta categoria. Novos registros aparecerão automaticamente.'));
 }
 document.dispatchEvent(new CustomEvent('central:records-rendered'));
}
setup();
