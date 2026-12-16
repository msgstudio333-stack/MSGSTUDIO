(async () => {
  'use strict';
  const { readDesignRoute, designCategoryHash } = await import('./design-route.js');
  const view=document.querySelector('#design');
  const grid=view.querySelector('[data-design-grid]');
  const status=view.querySelector('[data-design-status]');
  const empty=view.querySelector('[data-design-empty]');
  const dialog=document.querySelector('#design-project-dialog');
  const content=dialog.querySelector('[data-design-project-content]');
  const menu=document.querySelector('#site-menu');
  const homeElements=[document.querySelector('.skip-link'),document.querySelector('.site-header'),document.querySelector('#main'),document.querySelector('.footer')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const palettes=['#202320','#3633e8','#ff7c47','#dce5ec','#184f3d','#581d34','#e8bd5c'];
  let projects=[...document.querySelectorAll('#design-preview .project')].map((node,index)=>({
    slug:node.dataset.slug,legacy:node.id,title:node.querySelector('h3').textContent,
    category:node.dataset.category,summary:node.querySelector(':scope > p').textContent,
    description:node.querySelector('details > p').textContent,cover:node.dataset.cover,hover:node.dataset.hover,
    background:palettes[index],ink:[0,1,4,5].includes(index)?'#fff':'#171717'
  }));
  let cmsRender=null,cmsDocuments=[];
  try{const {connectPortfolio}=await import('./cms-site.js');const live=await connectPortfolio(projects);projects=live.projects;cmsRender=live.renderDocument;cmsDocuments=live.documents;}catch{/* Keep the original gallery available if the CMS is temporarily unreachable. */}
  let category='All',active=false,currentSlug=null,mainScroll=0,mainHash='#home',lastMainHash=location.hash&&!location.hash.startsWith('#design')?location.hash:'#home',mainFocus=null;
  let closeAnimation=null,openAnimation=null,transitionId=0;
  let openedFromGrid=false;
  view.querySelector('[data-design-total]').textContent = projects.length;
  grid.innerHTML=projects.map((project,index)=>`<article class="design-tile" data-design-slug="${escape(project.slug)}" data-category="${escape(project.category)}" style="--cover-bg:${project.background};--reveal-delay:${(index%6)*55}ms"><a class="design-card" href="#design/${escape(project.slug)}" aria-label="${escape(project.title)} 프로젝트 보기"><span class="design-card-frame"><span class="design-card-visual"><img src="${escape(project.cover)}" width="600" height="969" alt="${escape(project.title)} 미리보기 커버" loading="lazy" decoding="async"><img class="design-hover-image" src="${escape(project.hover)}" width="600" height="969" alt="" loading="lazy" decoding="async"></span><span class="design-card-meta"><strong>${escape(project.title)}<small>${escape(project.category==='Uncategorized'?'PROJECT':project.category)}</small></strong><span aria-hidden="true">↗</span></span><span class="design-curtain" aria-hidden="true"></span></span></a></article>`).join('');
  const tiles=[...grid.children];
  const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)entry.target.classList.add('is-revealed');},{root:view,threshold:.04});
  tiles.forEach(tile=>observer.observe(tile));
  const focusWithoutScroll=node=>node?.focus({preventScroll:true});
  function animate(element,frames,options){return !reduced.matches&&element.animate?element.animate(frames,options):null;}
  function filter(next,withMotion=true){
    const before=new Map(tiles.filter(tile=>!tile.hidden).map(tile=>[tile,tile.getBoundingClientRect()]));
    category=next;
    let count=0;
    for(const tile of tiles){tile.hidden=next!=='All'&&tile.dataset.category!==next;if(!tile.hidden)count++;}
    view.querySelectorAll('[data-design-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.designFilter===next)));
    empty.hidden=count!==0;grid.hidden=count===0;status.textContent=`${next==='All'?'전체':next} · ${count}개 프로젝트`;
    if(withMotion)for(const tile of tiles.filter(tile=>!tile.hidden)){
      const previous=before.get(tile),rect=tile.getBoundingClientRect();
      animate(tile,previous?[{transform:`translate(${previous.left-rect.left}px,${previous.top-rect.top}px)`},{transform:'translate(0,0)'}]:[{opacity:0,transform:'translateY(25px)'},{opacity:1,transform:'translateY(0)'}],{duration:450,easing:'cubic-bezier(.215,.61,.355,1)'});
    }
  }
  function enter(){
    if(active)return;
    mainScroll=window.scrollY;mainHash=lastMainHash;mainFocus=document.activeElement;
    homeElements.forEach(element=>{element.hidden=true;element.inert=true;});
    view.hidden=false;document.body.classList.add('design-open');active=true;
    document.title='Tasty Design — MSGSTUDIO';filter(category,false);
    animate(view,[{opacity:0,transform:'translateY(30px)'},{opacity:1,transform:'translateY(0)'}],{duration:500,easing:'cubic-bezier(.215,.61,.355,1)'});
    const heading=view.querySelector('h1');heading.tabIndex=-1;focusWithoutScroll(heading);
  }
  function leave(hash){
    if(!active)return;
    active=false;view.hidden=true;document.body.classList.remove('design-open');homeElements.forEach(element=>{element.hidden=false;element.inert=false;});
    document.title='MSGSTUDIO — Tasty Everything';
    requestAnimationFrame(()=>{
      if(hash===mainHash){window.scrollTo({top:mainScroll,behavior:'instant'});focusWithoutScroll(mainFocus);}
      else {const target=document.getElementById(hash.slice(1)||'home');target?.scrollIntoView({behavior:'instant'});}
    });
  }
  async function closeProject(immediate=false){
    if(!dialog.open)return;
    openAnimation?.cancel();closeAnimation?.cancel();
    const id=++transitionId;currentSlug=null;
    closeAnimation=immediate?null:animate(dialog,[{transform:'translateY(0)'},{transform:'translateY(100%)'}],{duration:420,easing:'cubic-bezier(.65,0,.35,1)',fill:'forwards'});
    try{await closeAnimation?.finished;}catch{}
    if(id!==transitionId)return;
    const previous=dialog.dataset.slug;dialog.close();closeAnimation?.cancel();content.innerHTML='';
    focusWithoutScroll(grid.querySelector(`[data-design-slug="${previous}"] a`)??view.querySelector('[aria-pressed="true"]'));
  }
  function showProject(project){
    if(currentSlug===project.slug&&dialog.open)return;
    ++transitionId;closeAnimation?.cancel();openAnimation?.cancel();currentSlug=project.slug;dialog.dataset.slug=project.slug;
    if(!project.cms||!cmsRender)content.innerHTML=`<article><div class="design-project-hero" style="--project-bg:${project.background};color:${project.ink}"><div class="design-project-hero-copy"><span>MSGSTUDIO / ${escape(project.category==='Uncategorized'?'PROJECT':project.category)}</span><h2 id="design-project-title">${escape(project.title)}</h2><p>${escape(project.summary)}</p><small>COVER PREVIEW<br>실제 작업 이미지 등록 전의 미리보기 그래픽입니다.</small></div><img src="${escape(project.cover)}" width="600" height="969" alt="${escape(project.title)} 커버 미리보기"></div><div class="design-project-story"><span>ABOUT THE PROJECT</span><p>${escape(project.description)}</p><div class="design-project-pair"><img src="${escape(project.cover)}" width="600" height="969" alt="${escape(project.title)} 커버 구성"><img src="${escape(project.hover)}" width="600" height="969" alt="${escape(project.title)} 호버 커버 구성"></div><small>실제 프로젝트의 작업 과정과 결과 이미지는 추후 등록됩니다.</small><button class="design-project-return" type="button" data-project-return>← Tasty Design 목록으로</button></div></article>`;
    if(project.cms&&cmsRender)content.innerHTML=`<article class="design-cms-project"><header class="design-cms-heading"><span>MSGSTUDIO / PORTFOLIO</span><h2 id="design-project-title">${escape(project.title)}</h2><a href="${escape(project.publicURL)}" target="_blank" rel="noopener">페이지로 열기 ↗</a></header>${cmsRender(project.cms,cmsDocuments)}<div class="design-cms-return"><button class="design-project-return" type="button" data-project-return>← Tasty Design 목록으로</button></div></article>`;
    if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
    openAnimation=animate(dialog,[{transform:'translateY(100%)'},{transform:'translateY(0)'}],{duration:650,easing:'cubic-bezier(.215,.61,.355,1)'});
    focusWithoutScroll(dialog.querySelector('.design-project-close'));
  }
  function syncRoute(){
    let hash=location.hash;const legacy=projects.find(project=>`#${project.legacy}`===hash);
    if(legacy){hash=`#design/${legacy.slug}`;history.replaceState(null,'',hash);}
    const route=readDesignRoute(hash);
    if(route){
      const wasActive=active;if(route.type==='grid')category=route.category;
      enter();const project=route.type==='project'?projects.find(item=>item.slug===route.slug):null;
      if(route.type==='grid'){if(wasActive)filter(route.category);closeProject();}else if(project)showProject(project);else{closeProject();status.textContent='프로젝트를 찾을 수 없습니다. 목록에서 다른 작업을 선택해 주세요.';}
    }else{closeProject(true);leave(hash);lastMainHash=hash||'#home';}
  }
  function navigate(hash,{replace=false,parent=null}={}){
    if(location.hash===hash){syncRoute();return;}
    openedFromGrid=hash.startsWith('#design/')&&readDesignRoute(location.hash)?.type==='grid'&&active&&!replace;
    history[replace?'replaceState':'pushState']({msgDesign:true,parent},'',hash);syncRoute();
  }
  function returnToGrid(){
    if(openedFromGrid){openedFromGrid=false;history.back();}
    else navigate(designCategoryHash(category),{replace:true});
  }
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest('a[href^="#design"]');
    if(!link)return;event.preventDefault();if(menu.open)menu.close();navigate(link.hash,{parent:active?'design':null});
  });
  view.addEventListener('click',event=>{
    const button=event.target.closest('[data-design-filter]');if(button)navigate(designCategoryHash(button.dataset.designFilter));
    if(event.target.closest('[data-design-back]'))navigate(mainHash);
  });
  dialog.querySelector('.design-project-close').addEventListener('click',returnToGrid);
  dialog.addEventListener('click',event=>{if(event.target.closest('[data-project-return]'))returnToGrid();});
  dialog.addEventListener('cancel',event=>{event.preventDefault();returnToGrid();});
  window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);
  syncRoute();
})();
