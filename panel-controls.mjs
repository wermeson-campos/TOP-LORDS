let serial=0;
function enhance(){
 for(const card of document.querySelectorAll('.card:not([data-collapsible])')){
  card.dataset.collapsible='true';
  const title=card.querySelector(':scope > h3, :scope > small, :scope > h2')||card.firstElementChild;
  if(!title)continue;
  const content=document.createElement('div');content.id='card-body-'+(++serial);
  for(const child of [...card.childNodes])if(child!==title)content.append(child);
  const button=document.createElement('button');button.type='button';button.className='card-toggle';button.textContent='Fechar card';button.setAttribute('aria-controls',content.id);button.setAttribute('aria-expanded','true');
  button.onclick=()=>{content.hidden=!content.hidden;button.textContent=content.hidden?'Abrir card':'Fechar card';button.setAttribute('aria-expanded',String(!content.hidden))};
  card.append(button,content);
 }
}
const css=document.createElement('style');css.textContent='body{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.card-toggle{font-size:13px;margin:0 0 10px}.live-domain{scroll-margin-top:75px}.live-domain>h3{color:#e5b85e}.live-domain dt{color:#aab7c9;margin-top:8px}.live-domain dd{margin:3px 0 8px;overflow-wrap:anywhere}.live-domain dl{margin:0}.live-domain button{margin-right:6px}#private-records nav{position:static;flex-wrap:wrap}#back-to-top{position:fixed;right:14px;bottom:18px;z-index:4;box-shadow:0 2px 12px #0008} .historical-reference{margin-top:20px}[hidden]{display:none!important}';document.head.append(css);
const top=document.createElement('button');top.id='back-to-top';top.type='button';top.textContent='↑ Voltar ao topo';top.onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});document.body.append(top);
document.addEventListener('central:records-rendered',enhance);enhance();
