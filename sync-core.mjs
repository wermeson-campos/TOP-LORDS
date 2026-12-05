export function validateEntry(e) {
 if (!e || typeof e.id !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(e.id)) throw Error('Identificador inválido');
 if (e.type === 'move') {
  if (!Number.isInteger(e.i) || e.i < 0 || e.i >= 21 || !Number.isSafeInteger(e.q) || Math.abs(e.q)>1e9 || !e.q || typeof e.date!=='string' || !Number.isFinite(Date.parse(e.date))) throw Error('Movimentação inválida');
  return {id:e.id,type:'move',i:e.i,q:e.q,date:e.date};
 }
 if(e.type==='note' && typeof e.text==='string' && e.text.trim() && e.text.length<=20000) return {id:e.id,type:'note',text:e.text};
 throw Error('Anotação inválida');
}
export async function legacyEntries(state) {
 if(!state || state.version!==5 || !Array.isArray(state.moves)||!Array.isArray(state.notes)) throw Error('Backup incompatível');
 const occurrences=new Map(), result=[];
 for(const value of [...state.moves.map(m=>({type:'move',i:m.i,q:m.q,date:m.date})),...state.notes.map(text=>({type:'note',text}))]) {
  const canonical=JSON.stringify(value), count=occurrences.get(canonical)||0;
  occurrences.set(canonical,count+1);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical+'#'+count));
  const id='v5_'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  result.push(validateEntry({id,...value}));
 }
 return result;
}
export function mergeEntries(...groups) {
 const map=new Map();
 for(const e of groups.flat()) {const clean=validateEntry(e);const prev=map.get(e.id);if(prev&&JSON.stringify(prev)!==JSON.stringify(clean))throw Error('Conflito de identificador; dados preservados');map.set(e.id,clean)}
 return [...map.values()];
}
export function toLegacy(entries) {
 return {version:5,moves:entries.filter(e=>e.type==='move').map(({i,q,date})=>({i,q,date})),notes:entries.filter(e=>e.type==='note').map(e=>e.text)};
}
