const navEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export async function publicNavigation(store){
  const documents=await store.publicDocuments(),settings=await store.menus();
  function resolve(items){
    return items.filter(item=>item.visible&&(item.kind!=='page'||documents.some(doc=>doc.id===item.target&&doc.kind==='page'))).map(item=>{
      if(item.kind==='group')return {...item,href:'',group:'business',children:resolve(item.children??[])};
      const page=item.kind==='page'?documents.find(doc=>doc.id===item.target):null;
      const href=page?'/p/'+page.slug:item.kind==='section'?(['about','contact','content','goods','news'].includes(item.target)?'/'+item.target+'/':'/#'+item.target):item.target;
      const group=item.kind==='section'?item.target:page?.blocks?.some(block=>block.type==='projects')?'design':null;
      return {...item,href,group};
    });
  }
  return {documents,menus:resolve(settings.items),menuVersion:settings.version};
}
export function renderNavigation(html,menus,currentPath='/'){
  return html.replace(/(<nav\b[^>]*class="menu-nav"[^>]*>)([\s\S]*?)(<\/nav>)/i,(_,open,inner,close)=>{
    const templates=new Map();let depth=0,start=0;
    for(const tag of inner.matchAll(/<\/?div\b[^>]*>/gi)){
      if(!tag[0].startsWith('</')){if(depth===0)start=tag.index;depth++;}
      else if(--depth===0){
        const block=inner.slice(start,tag.index+tag[0].length);
        const key=block.match(/data-menu-group="([^"]+)"/)?.[1]??(block.includes('href="/about/"')?'about':null);
        if(key && key!=='news')templates.set(key,block);
      }
    }
    const output=menus.map((item,index)=>{
      if(typeof item.label!=='string'||typeof item.href!=='string')return '';
      if(item.kind==='group'){
        const id='submenu-business-cms-'+index;
        const links=(item.children??[]).filter(child=>/^\/(?!\/)|^https?:\/\//i.test(child.href)).map(child=>'<li><a href="'+navEscape(child.href)+'"'+(child.newTab?' target="_blank" rel="noopener noreferrer"':'')+'>'+navEscape(child.label)+'</a></li>').join('');
        return '<div class="menu-item" data-menu-group="business"><div class="menu-primary"><button type="button" class="menu-link" data-menu-disclosure aria-controls="'+id+'" aria-expanded="false"><span class="menu-magnet"><span class="menu-mask"><span class="menu-label">'+navEscape(item.label)+'</span></span></span></button><button class="menu-submenu-toggle" type="button" aria-controls="'+id+'" aria-expanded="false" aria-label="'+navEscape(item.label+' 하위 메뉴')+'"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div><div class="menu-submenu-shell" id="'+id+'" inert aria-hidden="true"><ul class="menu-submenu" aria-label="'+navEscape(item.label+' 하위 메뉴')+'">'+links+'</ul></div></div>';
      }
      const href=item.href;
      if(!(/^\/(?!\/)/.test(href)||/^https?:\/\//i.test(href)))return '';
      let block=templates.get(item.group)??'<div class="menu-item"><a class="menu-link" href="/"><span class="menu-magnet"><span class="menu-mask"><span class="menu-label"></span></span></span></a></div>';
      block=block.replace(/\saria-current="[^"]*"/g,'');
      block=block.replace(/<a\b[^>]*>/,tag=>tag.replace(/href="[^"]*"/,()=>'href="'+navEscape(href)+'"'));
      if(item.newTab)block=block.replace(/<a\b[^>]*>/,tag=>tag.slice(0,-1)+' target="_blank" rel="noopener noreferrer">');
      block=block.replace(/(<span class="menu-label">)[\s\S]*?(<\/span>)/,(_,a,b)=>a+navEscape(item.label)+b);
      block=block.replace(/(<button\b[^>]*aria-label=")[^"]*"/,(_,a)=>a+navEscape(item.label+' 하위 메뉴')+'"');
      block=block.replace(/\b(id|aria-controls)="([^"]+)"/g,(_,attribute,id)=>attribute+'="'+id+'-cms-'+index+'"');
      if(href.startsWith('/')&&!href.includes('#')&&href.replace(/\/$/,'')===currentPath.replace(/\/$/,'')){
        block=block.replace(/<a\b[^>]*>/,tag=>tag.slice(0,-1)+' aria-current="page">');
      }
      return block;
    }).join('\n');
    return open+output+close;
  });
}
