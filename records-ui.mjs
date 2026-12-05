const names={buildings:'Construções',research:'Pesquisa',inventory:'Inventário',heroes:'Heróis',army:'Tropas',events:'Eventos'};
const statuses={confirmed:'Confirmado',historical:'Histórico',derived:'Calculado',pending:'Pendente'};
let signature='';
let editing=false;
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
function fields(value){
 const list=node('dl');
 for(const [key,v] of Object.entries(value)){
  list.append(node('dt',key.replaceAll('_',' ')));
  const detail=node('dd');
  if(v&&typeof v==='object'&&!Array.isArray(v))detail.append(fields(v));
  else detail.textContent=v===null?'Não informado':Array.isArray(v)?v.map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(' · '):typeof v==='number'?v.toLocaleString('pt-BR'):String(v);
  list.append(detail);
 }return list;
}
function editFields(value,parent,path=''){
 const readers=[];
 for(const [key,v] of Object.entries(value)){
  const full=path?path+' / '+key:key;
  if(v&&typeof v==='object'){
   const group=node('fieldset'),legend=node('legend',key.replaceAll('_',' '));group.append(legend);parent.append(group);readers.push([key,editFields(v,group,full)]);
  }else{
   const label=node('label',full.replaceAll('_',' ')),input=node(typeof v==='string'&&v.length>100?'textarea':'input');input.dataset.field=full;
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
  cancel.onclick=()=>{editing=false;form.remove()};form.append(save,cancel);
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
    editing=false;signature='';await refreshRecords(request);
    const notice=node('p','Alteração salva e confirmada. A versão anterior está no histórico.');notice.setAttribute('role','status');document.getElementById('private-records').prepend(notice);
   }catch(e){message.textContent=e.message+' Os campos digitados foram mantidos. Em caso de conflito, cancele e abra a edição novamente para comparar a versão atual.';save.disabled=false}
  };
 }catch(e){message.textContent=e.message;const close=node('button','Fechar');close.type='button';close.onclick=()=>{editing=false;form.remove()};form.append(close)}
}
export function clearRecords(){signature='';editing=false;const container=document.getElementById('private-records');if(container)container.replaceChildren(node('p','Entre para consultar os registros privados atualizados.'))}
export async function refreshRecords(request){
 const container=document.getElementById('private-records');if(!container)return;
 if(editing)return;
 let records=[],next='';do{const p=await request('/records?after='+encodeURIComponent(next));records.push(...p.records);next=p.next}while(next);
 const current=JSON.stringify(records.map(r=>[r.domain,r.key,r.revision]));if(signature===current)return;signature=current;
 container.replaceChildren();
 if(!records.length){container.append(node('p','Ainda não há registros estruturados. O histórico anterior está preservado na seção Backup.'));return}
 for(const [domain,title] of Object.entries(names)){
  const group=records.filter(r=>r.domain===domain);if(!group.length)continue;
  const section=node('details');section.append(node('summary',title+' · '+group.length));
  for(const r of group){
   const card=node('article');card.className='card';card.dataset.recordKey=r.key;
   card.append(node('h3',r.record.label),node('p',statuses[r.record.status]+' · referência '+r.record.observedOn+' · revisão '+r.revision),fields(r.record.data));
   const button=node('button','Ver histórico'),history=node('div');
   button.onclick=async()=>{try{
    let rows=[],cursor='';do{const p=await request('/records/history?domain='+domain+'&key='+r.key+'&after='+cursor);rows.push(...p.history);cursor=p.next}while(cursor);
    history.replaceChildren();for(const h of rows){const item=node('details');item.append(node('summary','Revisão '+h.revision+' · '+h.createdAt),node('p',h.source.note),fields(h.record.data));history.append(item)}
   }catch(e){history.textContent=e.message}};
   const edit=node('button','Editar');edit.onclick=()=>showEditor(r,card,request);
   card.append(edit,button,history);section.append(card);
  }container.append(section);
 }
}
