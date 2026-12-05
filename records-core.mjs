export const domains=['buildings','research','inventory','heroes','army','events'];
export function entityKey(value){if(typeof value!=='string'||!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value))throw Error('Chave inválida');return value}
export function domainName(value){if(!domains.includes(value))throw Error('Categoria inválida');return value}
export function canonical(value,depth=0){
 if(depth>8)throw Error('Dados muito profundos');
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=Number.MAX_SAFE_INTEGER)return value;
 if(typeof value==='string'&&value.length<=20000)return value;
 if(Array.isArray(value)){if(value.length>200)throw Error('Lista muito longa');return value.map(v=>canonical(v,depth+1))}
 if(value&&typeof value==='object'){
  const result={};for(const key of Object.keys(value).sort()){
   if(['__proto__','prototype','constructor'].includes(key)||key.length>100)throw Error('Campo inválido');
   result[key]=canonical(value[key],depth+1);
  }return result;
 }
 throw Error('Valor inválido');
}
export function validateOperation(op){
 if(!op||typeof op.id!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(op.id))throw Error('ID inválido');
 const domain=domainName(op.domain),key=entityKey(op.key);
 if(!Number.isSafeInteger(op.expectedRevision)||op.expectedRevision<0)throw Error('Informe a revisão lida antes de atualizar');
 const r=op.record;
 if(!r||typeof r.label!=='string'||!r.label.trim()||r.label.length>160)throw Error('Nome inválido');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(r.observedOn)||!Number.isFinite(Date.parse(r.observedOn))||new Date(r.observedOn).toISOString().slice(0,10)!==r.observedOn)throw Error('Data inválida');
 if(!['confirmed','historical','derived','pending'].includes(r.status))throw Error('Estado inválido');
 if(!r.data||typeof r.data!=='object'||Array.isArray(r.data))throw Error('Dados inválidos');
 const source=op.source;
 if(!source||typeof source.note!=='string'||!source.note.trim()||source.note.length>2000||!Array.isArray(source.entryIds)||source.entryIds.length>50||!source.entryIds.every(s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(s)))throw Error('Informe a origem da atualização');
 const record=canonical({label:r.label,observedOn:r.observedOn,status:r.status,data:r.data});
 if(JSON.stringify(record).length>50000)throw Error('Registro muito grande');
 return {id:op.id,domain,key,expectedRevision:op.expectedRevision,record,source:canonical(source)};
}
