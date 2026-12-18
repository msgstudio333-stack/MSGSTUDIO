import { authView } from './auth-view.js';
import { portfolioEditor, portfolioEmpty } from './portfolio-editor.js';
import { mountInquiries } from './inquiries.js';
import { newsList, newsEditor } from './news-editor.js';
import { renderNewsArticle } from '../shared/news.js';
import { escapeHTML as e, renderDocument, imageURL } from '../shared/render.js';
import { normalizeEmbedURL, MEDIA_LIMITS } from '../shared/media-utils.js';
const app=document.querySelector('#app');
const labels={hero:'큰 제목',text:'텍스트',image:'이미지·GIF',gallery:'갤러리',video:'영상 파일',embed:'외부 영상·임베드',projects:'프로젝트 목록',divider:'구분선'};
const symbols={hero:'H',text:'T',image:'▧',gallery:'▦',video:'▶',embed:'↗',projects:'▤',divider:'—'};
const categories=['BX','UX','Web','CIP','Video','Package'];
const themeLabels={white:'화이트',orange:'오렌지',black:'블랙',pink:'마젠타'};
let state, auth, route='overview', currentDoc=null, selectedBlock=null, dirty=false, menuDraft=null, inspectorTab='block', device='desktop', mediaTarget=null, toastTimer, busy=false;
let activeUpload=null,uploadCancelled=false;
let portfolioPanel='content';
let menuBackRoute='overview';
const clone=value=>structuredClone(value);
const activeDocs=()=>state.documents.filter(doc=>!doc.archived);
const date=value=>new Date(value).toLocaleDateString('ko-KR',{month:'short',day:'numeric'});
const slugify=(title,kind)=>title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || `${kind}-${Date.now().toString(36)}`;
const badge=doc=>`<span class="badge ${doc.hasPublished?'published':'draft'}"><span class="status-dot" style="background:${doc.hasPublished?'#729358':'#b28a4e'}"></span>${doc.hasPublished?'공개 중':'초안'}</span>`;
const thumb=doc=>`<div class="recent-thumb theme-${e(doc.theme)}">${imageURL(doc.cover)?`<img src="${e(doc.cover)}" alt="">`:'↗'}</div>`;
const button=(text,action,extra='',kind='')=>`<button type="button" class="button ${kind}" data-action="${action}" ${extra}>${text}</button>`;
const option=(value,label,selected)=>`<option value="${e(value)}" ${value===selected?'selected':''}>${e(label)}</option>`;
const input=(label,key,value,{type='text',max=200,help='',textarea=false,rows=4,scope='doc'}={})=>`<label class="field">${e(label)}${textarea?`<textarea data-scope="${scope}" data-key="${e(key)}" maxlength="${max}" rows="${rows}">${e(value??'')}</textarea>`:`<input type="${type}" data-scope="${scope}" data-key="${e(key)}" value="${e(value??'')}" maxlength="${max}">`}${help?`<small>${e(help)}</small>`:''}</label>`;
const select=(label,key,value,values,scope='doc')=>`<label class="field">${e(label)}<select data-scope="${scope}" data-key="${e(key)}">${values.map(item=>Array.isArray(item)?option(item[0],item[1],value):option(item,item,value)).join('')}</select></label>`;
const checkbox=(label,key,value,disabled=false)=>`<label class="checkbox-label media-setting"><input type="checkbox" data-scope="block" data-key="${key}" ${value?'checked':''} ${disabled?'disabled':''}>${e(label)}</label>`;
const mediaHelp='이미지·GIF 최대 3MB · MP4·WebM 영상 최대 50MB';
const dropzone=target=>`<button type="button" class="media-dropzone" data-action="upload" data-target="${e(target)}" data-drop-target="${e(target)}"><strong>파일을 끌어놓거나 클릭해서 등록</strong><span>${targetKind(target)==='video'?'MP4·WebM 영상 최대 50MB':targetKind(target)==='image'?'PNG·JPG·WebP·GIF 최대 3MB':mediaHelp}</span></button>`;
function toast(message,isError=false){const node=document.querySelector('#toast');node.textContent=message;node.className=`visible${isError?' error':''}`;clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.className='',4500);}
async function api(path,method='GET',body){const response=await fetch(path,{method,headers:{'Content-Type':'application/json','X-MSGSTUDIO':'studio'},...(body===undefined?{}:{body:JSON.stringify(body)})});const value=await response.json();if(!response.ok)throw new Error(value.error??'요청을 처리하지 못했습니다.');return value;}
function setBusy(value){busy=value;document.querySelectorAll('[data-busy]').forEach(item=>item.disabled=value);}
function setDirty(){dirty=true;const label=document.querySelector('.save-state');if(label){label.textContent='저장하지 않은 변경사항';label.classList.add('dirty');}}
function markClean(){dirty=false;const label=document.querySelector('.save-state');if(label){label.textContent='모든 변경사항 저장됨';label.classList.remove('dirty');}}
function replaceDoc(doc){const index=state.documents.findIndex(item=>item.id===doc.id);if(index<0)state.documents.unshift(doc);else state.documents[index]=doc;}
async function load(){state=await api('/api/admin/state');}
function changeRoute(next){if(dirty&&!confirm('저장하지 않은 변경사항이 있습니다. 이동하면 변경사항이 사라집니다. 이동할까요?'))return;dirty=false;location.hash=next;if(route===next)render();}
let enrollmentSecret='', recoveryCodes=[];
function authScreen(message=''){app.innerHTML=authView(auth,{message,secret:enrollmentSecret,recoveryCodes});}
async function syncAuth(){
  auth=await api('/api/auth/status');
  // Login and MFA always run on the embedded server page. Local previews stay local.
  if(location.origin==='https://msgstudio.workspace-478582.chatgpt.site'){
    const destination=auth.authenticated?'/admin/ui/':'/admin/';
    if(location.pathname!==destination){location.replace(destination+location.hash);return;}
  }
  if(auth.authenticated){enrollmentSecret='';await load();render();}
  else {state=null;if(auth.stage==='enroll'){const result=await api('/api/auth/mfa/enroll','POST',{});enrollmentSecret=result.secret;}else enrollmentSecret='';authScreen();}
}

function shell(body){
  const nav=[['overview','◫','대시보드',''],['pages','▤','페이지',activeDocs().filter(doc=>doc.kind==='page').length],['menus','☷','메뉴',''],['projects','▦','포트폴리오',activeDocs().filter(doc=>doc.kind==='project').length],['news','▤','뉴스',activeDocs().filter(doc=>doc.kind==='news').length],['inquiries','↗','프로젝트 문의',state.inquiryCounts?.unread??0],['media','▧','미디어 보관함',''],['trash','⌑','휴지통','']];
  const current=route.startsWith('edit/')?(currentDoc?.kind==='news'?'뉴스 편집':'페이지 편집'):nav.find(item=>item[0]===route)?.[2]??'대시보드';
  const currentNav=route.startsWith('edit/')?(currentDoc?.kind==='project'?'projects':currentDoc?.kind==='news'?'news':'pages'):route;
  app.innerHTML=`<div class="app-shell"><aside class="sidebar"><a href="#overview" class="studio-brand" data-route="overview"><strong>MSGSTUDIO<span style="color:var(--orange)">.</span></strong><small>TASTY EVERYTHING</small></a><div class="workspace-tag"><span>Official website</span><span>STUDIO</span></div><p class="nav-heading">WORKSPACE</p><nav class="side-nav" aria-label="관리자 메뉴">${nav.map(([value,symbol,label,count])=>`<a href="#${value}" data-route="${value}" class="${currentNav===value?'active':''}" ${currentNav===value?'aria-current="page"':''}><span class="nav-symbol" aria-hidden="true">${symbol}</span>${label}${count!==''?`<span class="nav-count">${count}</span>`:''}</a>`).join('')}</nav><div class="sidebar-bottom"><a class="external-link" href="https://msgstudio333-stack.github.io/MSGSTUDIO/" target="_blank" rel="noopener">웹사이트 보기 <span>↗</span></a><div class="profile"><span class="avatar">${e(state.admin.name[0]?.toUpperCase()??'M')}</span><div><div class="profile-name">${e(state.admin.name)}</div><div class="profile-role">Administrator</div></div><button class="logout" data-action="logout" title="로그아웃" aria-label="로그아웃">↪</button></div></div></aside><div class="main-area"><header class="topbar"><span class="breadcrumb">STUDIO <span>/</span><strong>${e(current)}</strong></span><div class="actions"><span class="review-pill"><span class="status-dot"></span>관리자 스튜디오</span><button class="button small mobile-logout" data-action="logout">로그아웃</button></div></header><main class="workspace ${route.startsWith('edit/')?'editor-workspace':''}" id="workspace">${body}</main></div></div>`;
}
function overview(){
  const docs=activeDocs();const published=docs.filter(doc=>doc.hasPublished).length;
  const recent=[...docs].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5);
  return `<div class="page-heading"><div><span class="eyebrow">YOUR CREATIVE WORKSPACE</span><h1>안녕하세요, ${e(state.admin.name)}님.</h1><p>새로운 작업, 새로운 이야기. 오늘은 무엇을 만들어볼까요?</p></div><a class="button" href="https://msgstudio333-stack.github.io/MSGSTUDIO/" target="_blank" rel="noopener">웹사이트 보기 ↗</a></div><div class="welcome-grid"><section class="welcome-card"><span class="eyebrow">A LITTLE SENSE. A DIFFERENT TASTE.</span><h2>Make it<br>your taste.</h2><p>당신의 감각이 담긴 작업들을<br>MSGSTUDIO의 새로운 이야기로.</p>${button('포트폴리오 등록하기 ＋','new-doc','data-kind="project"')}<span class="welcome-star" aria-hidden="true">✳</span></section><div class="overview-stats">${[['페이지',docs.filter(doc=>doc.kind==='page').length,'직접 구성하는 페이지'],['포트폴리오',docs.filter(doc=>doc.kind==='project').length,'스튜디오의 작업 기록'],['공개 중',published,'웹사이트에 표시되는 콘텐츠'],['초안',docs.length-published,'아직 다듬고 있는 이야기']].map(([label,value,description])=>`<div class="stat-card"><span>${label} ↗</span><strong>${String(value).padStart(2,'0')}</strong><small>${description}</small></div>`).join('')}</div></div><div class="dashboard-bottom"><section class="panel"><div class="panel-heading"><h2>최근 작업한 콘텐츠</h2><a href="#projects" data-route="projects">모두 보기 ↗</a></div>${recent.map(doc=>`<a class="recent-item" href="#edit/${e(doc.id)}" data-route="edit/${e(doc.id)}">${thumb(doc)}<div><p class="recent-title">${e(doc.title)}</p><p class="recent-subtitle">${doc.kind==='page'?'페이지':doc.kind==='news'?'뉴스':'포트폴리오'} · ${date(doc.updatedAt)}</p></div>${badge(doc)}</a>`).join('')}</section><section class="panel"><div class="panel-heading"><h2>나만의 웹사이트 만드는 순서</h2><span style="font-size:11px">↗</span></div><div class="guide-list">${[['01','페이지를 만들어요','이미지와 텍스트 블록을 더해 이야기를 구성하세요.'],['02','메뉴에 연결해요','페이지를 메뉴에 연결하고 노출 순서를 정하세요.'],['03','미리 보고 공개해요','초안을 살펴본 뒤 공개하면 웹사이트에서 확인할 수 있습니다.']].map(([number,title,text])=>`<div class="guide-step"><span>${number}</span><div><h3>${title}</h3><p>${text}</p></div></div>`).join('')}</div><p class="guide-note">공개 전 미리보기로 내용을 확인하세요.<br>초안은 관리자에게만 표시됩니다.</p></section></div>`;
}
function documentRows(kind,query=''){
  const docs=(kind==='trash'?state.documents.filter(doc=>doc.archived):activeDocs().filter(doc=>doc.kind===kind)).filter(doc=>`${doc.title} ${doc.category} ${doc.summary}`.toLowerCase().includes(query.toLowerCase()));
  if(!docs.length)return `<div class="empty-panel"><h3>${query?'일치하는 콘텐츠가 없습니다.':kind==='trash'?'휴지통이 비어 있습니다.':'첫 번째 이야기를 만들어보세요.'}</h3><p>${query?'다른 검색어로 찾아보세요.':'만들고 싶은 작업을 차곡차곡 쌓아보세요.'}</p>${!query&&kind!=='trash'?button('새로 만들기 ＋','new-doc',`data-kind="${kind}"`,'primary'):''}</div>`;
  return `<div class="document-list">${docs.map(doc=>`<article class="document-row">${thumb(doc)}<div><button class="doc-title" data-action="${kind==='trash'?'restore':'edit'}" data-id="${e(doc.id)}">${e(doc.title)}</button><p class="doc-description">/${doc.kind==='page'?'p':doc.kind==='news'?'news':'work'}/${e(doc.slug)}</p></div><span class="doc-kind">${doc.kind==='page'?'PAGE':e(doc.category)}</span>${kind==='trash'?'<span class="badge">휴지통</span>':badge(doc)}<div class="row-actions">${kind==='trash'?`<button data-action="restore" data-id="${e(doc.id)}" title="복원">복원 ↗</button>`:`<button data-action="doc-up" data-id="${e(doc.id)}" aria-label="${e(doc.title)} 위로 이동">↑</button><button data-action="doc-down" data-id="${e(doc.id)}" aria-label="${e(doc.title)} 아래로 이동">↓</button><button data-action="archive" data-id="${e(doc.id)}" aria-label="${e(doc.title)} 휴지통으로 이동">×</button>`}</div></article>`).join('')}</div>`;
}
function listPage(kind){const isProject=kind==='project';return `<div class="page-heading"><div><span class="eyebrow">${isProject?'SELECTED WORK':'YOUR WEBSITE, YOUR WAY'}</span><h1>${isProject?'포트폴리오':'페이지'}</h1><p>${isProject?'스튜디오의 작업을 등록하고, 이야기를 완성하세요.':'블록을 조합해 MSGSTUDIO만의 페이지를 만들어보세요.'}</p></div>${button(`${isProject?'포트폴리오 등록':'페이지 만들기'} ＋`,'new-doc',`data-kind="${kind}"`,'primary')}</div><div class="list-tools"><input class="search-input" type="search" data-search="${kind}" placeholder="${isProject?'프로젝트':'페이지'} 이름으로 검색" aria-label="콘텐츠 검색"><span class="list-count">${activeDocs().filter(doc=>doc.kind===kind).length} ${isProject?'PROJECTS':'PAGES'}</span></div><div id="document-results">${documentRows(kind)}</div>`;}
function menuOptions(item){
  if(item.kind==='group')return '<span>아래에서 하위 메뉴를 편집하세요.</span>';
  if(item.kind==='section')return `<select data-menu="${e(item.id)}" data-menu-key="target">${[['home','Home'],['about','About'],['design','Design'],['content','Content'],['goods','Goods'],['news','News'],['contact','Contact']].map(([value,label])=>option(value,label,item.target)).join('')}</select>`;
  if(item.kind==='page')return `<select data-menu="${e(item.id)}" data-menu-key="target"><option value="">페이지 선택</option>${activeDocs().filter(doc=>doc.kind==='page').map(doc=>option(doc.id,`${doc.title}${doc.hasPublished?'':' (초안)'}`,item.target)).join('')}</select>`;
  return `<input data-menu="${e(item.id)}" data-menu-key="target" value="${e(item.target)}" placeholder="https://..." maxlength="500">`;
}
function childMenus(item){
  return '<section style="padding:16px;border:1px solid var(--line);margin-top:16px"><h3>하위 메뉴</h3>'+
    (item.children??[]).map(child=>'<article style="padding:16px 0;border-bottom:1px solid var(--line)"><label class="field">메뉴 이름<input data-menu="'+e(child.id)+'" data-menu-key="label" value="'+e(child.label)+'" maxlength="50"></label><div class="field-row"><label class="field">연결 방식<select data-menu="'+e(child.id)+'" data-menu-key="kind">'+[['section','기본 페이지·홈 섹션'],['page','직접 만든 페이지'],['external','외부 링크']].map(([value,label])=>option(value,label,child.kind)).join('')+'</select></label><label class="field">연결 대상'+menuOptions(child)+'</label></div><label class="checkbox-label"><input type="checkbox" data-menu="'+e(child.id)+'" data-menu-key="visible" '+(child.visible?'checked':'')+'>메뉴 표시</label><label class="checkbox-label"><input type="checkbox" data-menu="'+e(child.id)+'" data-menu-key="newTab" '+(child.newTab?'checked':'')+'>새 탭에서 열기</label><div class="actions"><button data-action="child-up" data-id="'+e(child.id)+'" data-parent="'+e(item.id)+'">위로</button><button data-action="child-down" data-id="'+e(child.id)+'" data-parent="'+e(item.id)+'">아래로</button><button data-action="remove-child" data-id="'+e(child.id)+'" data-parent="'+e(item.id)+'">삭제</button></div></article>').join('')+
    '<button data-action="add-child" data-id="'+e(item.id)+'">하위 메뉴 추가</button></section>';
}
function menusPage(){
  const saveIcon=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h9V3M7 21v-7h10v7"/></svg>`;
  return `<div class="page-heading menu-page-heading">
    <div><a class="button menu-back" href="#${e(menuBackRoute)}" data-route="${e(menuBackRoute)}">← 뒤로가기</a><div class="eyebrow">NAVIGATION</div><h1>메뉴</h1><p>방문자가 따라갈 길을 만들어요. 이름과 연결 페이지를 자유롭게 정하세요.</p></div>
    <div class="actions">${button('메뉴 추가 ＋','add-menu','','menu-add')}</div>
  </div><p class="save-state ${dirty?'dirty':''}" style="margin-bottom:20px">${dirty?'저장하지 않은 변경사항':'모든 변경사항 저장됨'}</p><div class="menu-layout"><div class="menu-list">${menuDraft.map((item,index)=>`<article class="menu-card"><div class="menu-card-top"><span>MENU ${String(index+1).padStart(2,'0')}</span><div><button data-action="menu-up" data-id="${e(item.id)}" aria-label="메뉴 위로 이동">↑</button><button data-action="menu-down" data-id="${e(item.id)}" aria-label="메뉴 아래로 이동">↓</button><button data-action="remove-menu" data-id="${e(item.id)}" aria-label="메뉴 제거">×</button></div></div><label class="field">메뉴 이름<input data-menu="${e(item.id)}" data-menu-key="label" value="${e(item.label)}" maxlength="50"></label><div class="field-row"><label class="field">연결 방식<select data-menu="${e(item.id)}" data-menu-key="kind">${[['group','하위 메뉴 묶음'],['page','직접 만든 페이지'],['section','기본 페이지·홈 섹션'],['external','외부 링크']].map(([value,label])=>option(value,label,item.kind)).join('')}</select></label><label class="field">연결 대상${menuOptions(item)}</label></div>${item.kind==='page'&&!activeDocs().find(doc=>doc.id===item.target)?.hasPublished?'<p class="inline-note">연결한 페이지를 공개하면 메뉴도 방문자에게 표시됩니다.</p>':''}${item.kind==='group'?childMenus(item):''}<div class="menu-card-bottom" style="margin-top:18px"><label class="checkbox-label"><input type="checkbox" data-menu="${e(item.id)}" data-menu-key="visible" ${item.visible?'checked':''}>메뉴 표시</label><label class="checkbox-label" ${item.kind==='group'?'hidden':''}><input type="checkbox" data-menu="${e(item.id)}" data-menu-key="newTab" ${item.newTab?'checked':''}>새 탭에서 열기</label></div></article>`).join('')||'<div class="empty-panel">새 메뉴를 추가해 주세요.</div>'}</div><aside><div class="menu-preview"><span class="brand-tag">TASTY<br>EVERYTHING</span><nav id="menu-live-preview">${menuDraft.filter(item=>item.visible).map(item=>`<span>${e(item.label)}</span>`).join('')}</nav><small>사이트 전체 메뉴의 미리보기입니다.<br>순서와 이름이 그대로 반영됩니다.</small></div></aside></div>
    ${button(saveIcon+'<span>메뉴 저장</span>','save-menus','data-busy','primary menu-save')}`;
}
function mediaGrid(items,selectable=false){return `<div class="media-grid">${items.map(item=>`<${selectable?'button':'a'} ${selectable?`type="button" data-action="select-media" data-id="${e(item.id)}"`:`href="${e(item.url)}" target="_blank" rel="noopener"`} class="media-item">${item.mime.startsWith('video/')?'<span class="media-video-thumb">▶<small>VIDEO</small></span>':`<img src="${e(item.url)}" alt="${e(item.name)}" loading="lazy">`}<strong>${e(item.name)}</strong><span>${item.mime.startsWith('video/')?'영상':'이미지'} · ${Math.ceil(item.size/1024)} KB${selectable?' · 선택하기 ↗':''}</span></${selectable?'button':'a'}>`).join('')}</div>`;}
function mediaPage(){return `<div class="page-heading"><div><span class="eyebrow">YOUR VISUAL INGREDIENTS</span><h1>미디어 보관함</h1><p>이미지, GIF, 영상을 등록하고 포트폴리오에서 사용하세요.</p></div>${button('파일 업로드 ＋','upload','data-target="library"','primary')}</div>${dropzone('library')}${state.media.length?mediaGrid(state.media):'<div class="empty-panel"><h3>첫 번째 파일을 더해보세요.</h3><p>이미지·GIF 3MB · MP4·WebM 50MB</p></div>'}`;}

function render(){
  if(!state)return;
  const next=location.hash.slice(1)||'overview';
  if(next==='menus'&&route!==next)menuBackRoute=route;
  route=next;
  if(route.startsWith('edit/')){
    const original=state.documents.find(doc=>doc.id===route.slice(5)&&!doc.archived);
    if(!original){location.hash='pages';return;}
    if(currentDoc?.id!==original.id){portfolioPanel='content';currentDoc=clone(original);selectedBlock=currentDoc.blocks[0]?.id??null;} else if(!dirty){currentDoc=clone(original);if(!currentDoc.blocks.some(block=>block.id===selectedBlock))selectedBlock=currentDoc.blocks[0]?.id??null;}
    if(currentDoc.kind==='project')renderPortfolio();else if(currentDoc.kind==='news')shell(newsEditor({doc:currentDoc,selectedBlock,dirty,device,badge:badge(currentDoc),inspector:blockInspector()}));else shell(editor());return;
  }
  currentDoc=null;
  if(route==='menus'){if(!dirty||!menuDraft)menuDraft=clone(state.menus.items);shell(menusPage());}
  else if(route==='pages')shell(listPage('page'));
  else if(route==='projects')shell(listPage('project'));
  else if(route==='news')shell(newsList(state.documents,badge));
  else if(route==='inquiries'){shell('<div id="inquiry-inbox"></div>');mountInquiries(document.querySelector('#inquiry-inbox'),api,async()=>{const latest=await api('/api/admin/state');state.inquiryCounts=latest.inquiryCounts;const count=document.querySelector('[data-route="inquiries"] .nav-count');if(count)count.textContent=state.inquiryCounts.unread;});}
  else if(route==='media')shell(mediaPage());
  else if(route==='trash')shell(`<div class="page-heading"><div><span class="eyebrow">ROOM FOR A SECOND THOUGHT</span><h1>휴지통</h1><p>삭제한 콘텐츠를 복원할 수 있습니다. 복원 후에는 초안 상태로 돌아옵니다.</p></div></div>${documentRows('trash')}`);
  else shell(overview());
}
function themeControls(value,scope='block'){return `<p class="property-label">배경색</p><div class="swatches">${Object.entries(themeLabels).map(([theme,label])=>`<button type="button" class="swatch theme-${theme}" data-action="theme" data-scope="${scope}" data-theme="${theme}" aria-label="${label}" aria-pressed="${theme===value}"></button>`).join('')}</div>`;}
function blockInspector(){
  const block=currentDoc.blocks.find(item=>item.id===selectedBlock);
  if(!block)return '<p class="inspector-help">왼쪽에서 블록을 추가하거나 화면에서 편집할 블록을 선택하세요.</p>';
  let fields='';
  if(['hero','text'].includes(block.type))fields=`${input('제목','heading',block.heading,{scope:'block',max:300,textarea:true,rows:3})}${input('본문','text',block.text,{scope:'block',max:15000,textarea:true,rows:7})}${themeControls(block.theme)}${select('텍스트 정렬','align',block.align,[['left','왼쪽'],['center','가운데']],'block')}`;
  if(block.type==='image')fields=`<p class="property-label">이미지</p><button type="button" class="cover-picker" data-action="choose-media" data-target="block/${e(block.id)}">${block.src?`<img src="${e(block.src)}" alt="선택한 이미지">`:'<span style="font-size:25px">＋</span><span>이미지를 선택하거나 업로드</span>'}</button>${input('이미지 설명 (대체 텍스트)','alt',block.alt,{scope:'block',max:300})}${input('이미지 캡션','caption',block.caption,{scope:'block',max:500,textarea:true,rows:3})}${select('이미지 표시','fit',block.fit,[['contain','전체 이미지 보기'],['cover','영역에 채우기']],'block')}`;
  if(block.type==='gallery')fields=`<p class="inspector-help">여러 이미지를 함께 보여줍니다. 각 이미지에 설명을 추가해 주세요.</p>${button('이미지 추가 ＋','choose-media',`data-target="block/${e(block.id)}"`)}<div>${block.images.map((image,index)=>`<div class="gallery-edit-item"><img src="${e(image.src)}" alt=""><input aria-label="${index+1}번째 이미지 설명" data-scope="block" data-key="images.${index}.alt" value="${e(image.alt)}" maxlength="300" placeholder="이미지 설명"><button data-action="remove-gallery-image" data-index="${index}" aria-label="이미지 제거">×</button></div>`).join('')}</div>${select('갤러리 열 수','columns',block.columns,[[2,'2열'],[3,'3열']],'block')}`;
  if(block.type==='video')fields=`<p class="property-label">영상 파일</p><button type="button" class="cover-picker video-picker" data-action="choose-media" data-target="video/${e(block.id)}" data-drop-target="video/${e(block.id)}"><span>▶</span><strong>${block.src?e(state.media.find(item=>item.url===block.src)?.name??'등록된 영상'):'MP4·WebM 영상 선택 또는 끌어놓기'}</strong><small>파일당 최대 50MB</small></button>${block.src?button('영상 제거','clear-video','','small'):''}${input('영상 제목','title',block.title,{scope:'block',max:200})}${input('영상 설명','caption',block.caption,{scope:'block',max:500,textarea:true,rows:3})}<p class="property-label">재생 전 대표 이미지</p><button type="button" class="cover-picker" data-action="choose-media" data-target="poster/${e(block.id)}" data-drop-target="poster/${e(block.id)}">${block.poster?`<img src="${e(block.poster)}" alt="영상 대표 이미지">`:'＋ 이미지·GIF 선택'}</button>${block.poster?button('대표 이미지 제거','clear-poster','','small'):''}${select('화면 비율','aspect',block.aspect,[['original','원본 비율'],['16:9','가로 16:9'],['4:3','4:3'],['9:16','세로 9:16'],['1:1','정사각형']],'block')}${checkbox('자동 재생', 'autoplay',block.autoplay)}${checkbox('반복 재생','loop',block.loop)}${checkbox('음소거','muted',block.muted,block.autoplay)}<p class="inspector-help">자동 재생은 음소거로 동작합니다. 브라우저 설정에 따라 재생 버튼을 눌러야 할 수 있습니다. 외부 영상 링크는 ‘외부 영상·임베드’ 블록에서 등록하세요.</p>`;
  if(block.type==='embed')fields=`${input('공유 주소','url',block.url,{scope:'block',max:2000,textarea:true,rows:4,help:'YouTube · Vimeo · Figma 링크 지원'})}<p class="embed-feedback" id="embed-feedback">${normalizeEmbedURL(block.url)?`${e(normalizeEmbedURL(block.url).provider)} 링크를 확인했습니다.`:'YouTube · Vimeo · Figma 공유 주소를 붙여 넣으세요.'}</p>${input('콘텐츠 제목','title',block.title,{scope:'block',max:200})}${input('설명','caption',block.caption,{scope:'block',max:500,textarea:true,rows:3})}${select('화면 비율','aspect',block.aspect,[['16:9','가로 16:9'],['4:3','4:3'],['9:16','세로 9:16'],['1:1','정사각형']],'block')}<p class="inspector-help">미리보기에서 콘텐츠를 눌러 확인할 수 있습니다. 외부 서비스에서도 공유·임베드가 허용되어 있어야 합니다.</p>`;
  if(block.type==='projects')fields=`${input('목록 제목','heading',block.heading,{scope:'block',max:150})}${select('표시할 분야','category',block.category,[['All','전체'],...categories],'block')}${select('데스크톱 열 수','columns',block.columns,[[2,'2열'],[3,'3열']],'block')}<p class="inspector-help">등록한 포트폴리오를 자동으로 표시합니다. 실제 웹사이트에는 공개한 작업만 나타납니다.</p>`;
  if(block.type==='divider')fields=select('구분선 위아래 여백','spacing',block.spacing,[['small','작게'],['normal','기본'],['large','넓게']],'block');
  return `<h3 class="inspector-title">${e(labels[block.type])}</h3>${fields}<div class="block-actions">${button('↑','block-up','aria-label="블록 위로 이동"','small')}${button('↓','block-down','aria-label="블록 아래로 이동"','small')}${button('복제','duplicate-block','','small')}${button('삭제','remove-block','','small danger')}</div>`;
}
function documentInspector(){return `${input('제목','title',currentDoc.title,{max:120})}${input('페이지 주소','slug',currentDoc.slug,{max:80,help:'영문 소문자·숫자·하이픈을 사용할 수 있습니다.'})}${input('짧은 설명','summary',currentDoc.summary,{max:1000,textarea:true,rows:3})}${currentDoc.kind==='project'?`${select('분야','category',currentDoc.category,[...categories,['Uncategorized','분류 예정']])}${input('작업 연도','year',currentDoc.year,{max:30})}${input('클라이언트','client',currentDoc.client,{max:150})}${input('담당 역할','role',currentDoc.role,{max:200})}<p class="property-label">대표 이미지</p><button type="button" class="cover-picker" data-action="choose-media" data-target="cover">${currentDoc.cover?`<img src="${e(currentDoc.cover)}" alt="대표 이미지">`:'＋ 대표 이미지 선택'}</button>${currentDoc.cover?button('대표 이미지 제거','clear-cover','','small'):''}${themeControls(currentDoc.theme,'doc')}`:''}<p class="inspector-help" style="margin-top:20px">초안 저장은 편집 내용만 저장합니다.<br>웹사이트 반영은 ‘공개하기’를 눌러주세요.</p>${currentDoc.hasPublished?button('공개 해제','unpublish','','small danger'):''}`;}
function canvas(){return `<div class="canvas-brand"><strong>TASTY<br>EVERYTHING</strong><span>MSGSTUDIO / OFFICIAL WEBSITE</span></div>${currentDoc.blocks.length?renderDocument(currentDoc,activeDocs(),selectedBlock):'<div class="empty-panel" style="border:0;margin:30px"><h3>첫 번째 블록을 추가해보세요.</h3><p>왼쪽에서 원하는 블록을 선택하세요.</p></div>'}<div class="canvas-footer"><span>MSGSTUDIO</span><span>TASTY EVERYTHING ↗</span></div>`;}
function editor(){return `<div class="editor-heading"><div><a class="back-link" href="#${currentDoc.kind==='project'?'projects':'pages'}" data-route="${currentDoc.kind==='project'?'projects':'pages'}">← ${currentDoc.kind==='project'?'포트폴리오':'페이지'} 목록</a><h1>${e(currentDoc.title)}</h1><span class="save-state ${dirty?'dirty':''}">${dirty?'저장하지 않은 변경사항':'모든 변경사항 저장됨'}</span></div><div class="actions">${badge(currentDoc)}${button('미리보기 ↗','preview')}${button('초안 저장','save-doc','data-busy')}${button('공개하기 ↗','publish','data-busy','orange')}</div></div><div class="editor-grid"><aside class="block-sidebar"><div class="panel-label">페이지 구성 <span>${String(currentDoc.blocks.length).padStart(2,'0')}</span></div><div class="block-list">${currentDoc.blocks.map((block,index)=>`<div class="block-item ${selectedBlock===block.id?'active':''}" role="button" tabindex="0" draggable="true" data-block-id="${e(block.id)}" data-select-block="${e(block.id)}"><span class="block-symbol">${symbols[block.type]}</span><span class="block-name">${e(block.heading||labels[block.type])}</span><span class="block-order">${index+1}</span></div>`).join('')}</div><div class="add-blocks"><p>블록 추가</p>${Object.entries(labels).map(([type,label])=>`<button class="block-add" data-action="add-block" data-type="${type}"><span>${e(label)}</span><span>＋</span></button>`).join('')}</div><p class="block-help">블록을 드래그하거나<br>화살표 버튼으로 순서를 바꿔보세요.</p></aside><section class="canvas-zone" aria-label="페이지 편집 캔버스"><div class="canvas-toolbar"><span>LIVE CANVAS</span><div class="device-switch"><button class="${device==='desktop'?'active':''}" data-action="device" data-device="desktop" aria-pressed="${device==='desktop'}">Desktop</button><button class="${device==='mobile'?'active':''}" data-action="device" data-device="mobile" aria-pressed="${device==='mobile'}">Mobile</button></div></div><div class="editor-canvas ${device}" id="editor-canvas">${canvas()}</div><p class="canvas-note">편집할 블록을 클릭해 주세요. 변경사항은 초안 저장 후 보관됩니다.</p></section><aside class="inspector"><div class="inspector-tabs"><button class="${inspectorTab==='block'?'active':''}" data-action="inspector-tab" data-tab="block">블록 설정</button><button class="${inspectorTab==='doc'?'active':''}" data-action="inspector-tab" data-tab="doc">${currentDoc.kind==='project'?'프로젝트':'페이지'} 정보</button></div><div class="inspector-body" id="inspector-body">${inspectorTab==='block'?blockInspector():documentInspector()}</div></aside></div>`;}
function portfolioCanvas(){return currentDoc.blocks.length?renderDocument(currentDoc,activeDocs(),selectedBlock):portfolioEmpty();}
function portfolioStyle(){
  const block=currentDoc.blocks.find(item=>item.id===selectedBlock);
  if(block&&['hero','text'].includes(block.type))return `<p class="portfolio-setting-intro">선택한 ${e(labels[block.type])} 블록의 스타일을 변경합니다.</p>${themeControls(block.theme)}${select('텍스트 정렬','align',block.align,[['left','왼쪽'],['center','가운데']],'block')}<button type="button" class="button" data-action="portfolio-panel" data-panel="block">텍스트 내용 편집 ↗</button>`;
  const texts=currentDoc.blocks.filter(item=>['hero','text'].includes(item.type));
  return `<p class="inspector-help">큰 제목 또는 텍스트 블록을 선택하면 MSGSTUDIO의 네 가지 배경색과 정렬을 적용할 수 있습니다.</p>${texts.length?texts.map(item=>`<button type="button" class="portfolio-style-target" data-select-block="${e(item.id)}">${e(item.heading||labels[item.type])} ↗</button>`).join(''):'<button type="button" class="button" data-action="add-block" data-type="text">텍스트 추가 ＋</button>'}`;
}
function renderPortfolio(){
  const previous=app.querySelector('.portfolio-editor'),same=previous?.dataset.document===currentDoc.id;
  const oldScroll=window.scrollY,railScroll=same&&previous.dataset.panel===portfolioPanel?previous.querySelector('.portfolio-toolrail').scrollTop:0;
  const outlineOpen=same&&previous.querySelector('.portfolio-outline').open;
  app.innerHTML=portfolioEditor({doc:currentDoc,selectedBlock,device,panel:portfolioPanel,dirty,badge:badge(currentDoc),canvas:portfolioCanvas(),inspector:portfolioPanel==='doc'?documentInspector():portfolioPanel==='style'?portfolioStyle():blockInspector(),outlineOpen});
  app.querySelector('.portfolio-toolrail').scrollTop=railScroll;
  if(same)window.scrollTo({top:oldScroll,behavior:'instant'});
}
function refreshCanvas(){const node=document.querySelector('#editor-canvas');if(node)node.innerHTML=currentDoc.kind==='project'?portfolioCanvas():currentDoc.kind==='news'?renderNewsArticle(currentDoc,{selection:selectedBlock??'editing'}):canvas();}
function revealPortfolioInspector(){if(matchMedia('(max-width:767px)').matches)app.querySelector('.portfolio-toolrail')?.scrollIntoView({block:'start',behavior:'instant'});}
function selectBlock(id){selectedBlock=id;inspectorTab='block';if(currentDoc.kind==='project')portfolioPanel='block';render();if(currentDoc.kind==='project'){revealPortfolioInspector();app.querySelector('.portfolio-inspector input,.portfolio-inspector textarea,.portfolio-inspector select')?.focus({preventScroll:true});}}
function newBlock(type){const block={id:crypto.randomUUID(),type};if(['hero','text'].includes(type))Object.assign(block,{heading:type==='hero'?'새로운 이야기.':'이야기의 시작',text:'이곳에 나만의 이야기를 작성해 주세요.',theme:type==='hero'?'orange':'white',align:'left'});if(type==='image')Object.assign(block,{src:'',alt:'',caption:'',fit:'contain'});if(type==='gallery')Object.assign(block,{images:[],columns:2});if(type==='video')Object.assign(block,{src:'',poster:'',title:'',caption:'',aspect:'original',autoplay:false,loop:false,muted:true});if(type==='embed')Object.assign(block,{url:'',title:'',caption:'',aspect:'16:9'});if(type==='projects')Object.assign(block,{heading:'Selected projects',category:'All',columns:3});if(type==='divider')block.spacing='normal';return block;}
function openCreate(kind){const dialog=document.querySelector('#create-dialog');dialog.innerHTML=`<div class="dialog-header"><h2 id="create-title">${kind==='page'?'새 페이지 만들기':kind==='news'?'뉴스 작성':'포트폴리오 등록'}</h2><button class="dialog-close" data-action="close-dialog" aria-label="닫기">×</button></div><form id="create-form" class="dialog-body" data-kind="${kind}"><label class="field">${kind==='page'?'페이지':kind==='news'?'뉴스':'프로젝트'} 이름<input name="title" required maxlength="120" placeholder="어떤 이야기를 만들고 싶나요?" autofocus></label><label class="field">페이지 주소<input name="slug" required maxlength="80" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="my-project"><small>영문 소문자·숫자·하이픈으로 입력해 주세요.</small></label><p class="inspector-help">처음에는 초안으로 만들어집니다.<br>구성을 마친 후 원하는 때에 공개할 수 있습니다.</p><div class="dialog-actions">${button('취소','close-dialog')}<button class="button primary" type="submit" data-busy>만들기 ↗</button></div></form>`;dialog.showModal();}
function targetKind(target){return target.startsWith('video/')?'video':target==='library'?'any':'image';}
function mediaAccept(target){return targetKind(target)==='video'?'video/mp4,video/webm':targetKind(target)==='image'?'image/png,image/jpeg,image/webp,image/gif':'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm';}
function allowMultiple(target){return target==='library'||(target.startsWith('block/')&&currentDoc?.blocks.find(item=>item.id===target.split('/')[1])?.type==='gallery');}
function openMedia(target){mediaTarget=target;const kind=targetKind(target),items=state.media.filter(item=>kind==='any'||item.mime.startsWith(`${kind}/`)),dialog=document.querySelector('#media-dialog');dialog.innerHTML=`<div class="dialog-header"><h2 id="media-title">${kind==='video'?'영상':'이미지·GIF'} 선택</h2><div class="actions">${button('업로드 ＋','upload',`data-target="${e(target)}"`,'small')}<button class="dialog-close" data-action="close-dialog" aria-label="닫기">×</button></div></div><div class="dialog-body">${dropzone(target)}${items.length?mediaGrid(items,true):'<div class="empty-panel"><h3>파일을 추가해 주세요.</h3><p>이미지·GIF 3MB · MP4·WebM 50MB</p></div>'}</div>`;if(!dialog.open)dialog.showModal();}
function applyMedia(items){if(!currentDoc||mediaTarget==='library')return;const [target,id]=mediaTarget.split('/');if(target==='cover')currentDoc.cover=items[0]?.url??'';else{const block=currentDoc.blocks.find(item=>item.id===id);if(!block)return;if(target==='poster')block.poster=items[0]?.url??'';else if(target==='video')block.src=items[0]?.url??'';else if(block.type==='gallery'){if(block.images.length+items.length>20)throw Error('갤러리에는 최대 20개 이미지를 넣을 수 있습니다.');block.images.push(...items.map(item=>({src:item.url,alt:''})));}else if(block.type==='image')block.src=items[0]?.url??'';}setDirty();render();}

async function saveDocument(notify=true){if(!currentDoc)return;const result=await api(`/api/admin/documents/${currentDoc.id}`,'PUT',currentDoc);replaceDoc(result.document);currentDoc=clone(result.document);markClean();render();if(notify)toast('초안을 저장했습니다. 공개 내용은 그대로 유지됩니다.');}
async function documentAction(id,action){const doc=state.documents.find(item=>item.id===id);const result=await api(`/api/admin/documents/${id}/${action}`,'POST',{version:doc.version});replaceDoc(result.document);return result.document;}
async function reorderDocument(id,direction){const list=activeDocs();const doc=list.find(item=>item.id===id);const same=list.filter(item=>item.kind===doc.kind);const index=same.findIndex(item=>item.id===id);const other=same[index+direction];if(!other)return;const a=list.findIndex(item=>item.id===id),b=list.findIndex(item=>item.id===other.id);[list[a],list[b]]=[list[b],list[a]];await api('/api/admin/order','PUT',{ids:list.map(item=>item.id)});state.documents=[...list,...state.documents.filter(item=>item.archived)];render();toast('순서를 변경했습니다.');}
async function action(name,node){
  if(name==='cancel-upload'){uploadCancelled=true;activeUpload?.abort();return;}
  if(busy)return;
  if(name==='cancel-auth'){await api('/api/auth/logout','POST',{});enrollmentSecret='';recoveryCodes=[];await syncAuth();return;}
  if(name==='new-doc')return openCreate(node.dataset.kind);
  if(name==='edit')return changeRoute(`edit/${node.dataset.id}`);
  if(name==='logout'){if(dirty&&!confirm('저장하지 않은 변경사항이 있습니다. 로그아웃할까요?'))return;await api('/api/auth/logout','POST',{});state=null;dirty=false;enrollmentSecret='';recoveryCodes=[];await syncAuth();return;}
  if(name==='close-dialog')return node.closest('dialog').close();
  if(name==='add-child'){
    const parent=menuDraft.find(item=>item.id===node.dataset.id);
    (parent.children??=[]).push({id:crypto.randomUUID(),label:'새 하위 메뉴',kind:'section',target:'about',visible:true});setDirty();render();return;
  }
  if(['remove-child','child-up','child-down'].includes(name)){
    const parent=menuDraft.find(item=>item.id===node.dataset.parent),items=parent.children,index=items.findIndex(item=>item.id===node.dataset.id);
    if(name==='remove-child')items.splice(index,1);
    else {const next=index+(name==='child-up'?-1:1);if(next<0||next>=items.length)return;[items[index],items[next]]=[items[next],items[index]];}
    setDirty();render();return;
  }
  if(name==='add-menu'){menuDraft.push({id:crypto.randomUUID(),label:'새 메뉴',kind:'page',target:activeDocs().find(doc=>doc.kind==='page')?.id??'',visible:true});setDirty();render();return;}
  if(name==='remove-menu'){menuDraft=menuDraft.filter(item=>item.id!==node.dataset.id);setDirty();render();return;}
  if(['menu-up','menu-down'].includes(name)){const index=menuDraft.findIndex(item=>item.id===node.dataset.id);const target=index+(name==='menu-up'?-1:1);if(target<0||target>=menuDraft.length)return;[menuDraft[index],menuDraft[target]]=[menuDraft[target],menuDraft[index]];setDirty();render();return;}
  if(name==='save-menus'){setBusy(true);try{const result=await api('/api/admin/menus','PUT',{version:state.menus.version,items:menuDraft});state.menus=result.menus;markClean();render();toast('메뉴를 저장했습니다.');}finally{setBusy(false);}return;}
  if(name==='choose-media')return openMedia(node.dataset.target);
  if(name==='upload'){mediaTarget=node.dataset.target;const fileInput=document.querySelector('#upload-input');fileInput.accept=mediaAccept(mediaTarget);fileInput.multiple=allowMultiple(mediaTarget);fileInput.value='';fileInput.click();return;}
  if(name==='select-media'){const item=state.media.find(item=>item.id===node.dataset.id);applyMedia([item]);document.querySelector('#media-dialog').close();return;}
  if(name==='clear-cover'){currentDoc.cover='';setDirty();render();return;}
  if(name==='clear-video'||name==='clear-poster'){const block=currentDoc.blocks.find(item=>item.id===selectedBlock);block[name==='clear-video'?'src':'poster']='';setDirty();render();return;}
  if(name==='portfolio-focus-canvas'&&currentDoc?.kind==='project'){app.querySelector('#portfolio-canvas-area').focus();return;}
  if(name==='portfolio-panel'&&currentDoc?.kind==='project'){portfolioPanel=node.dataset.panel;render();revealPortfolioInspector();app.querySelector(`.portfolio-tool-tabs [data-panel="${portfolioPanel==='style'?'block':portfolioPanel}"]`)?.focus({preventScroll:true});return;}
  if(name==='inspector-tab'){inspectorTab=node.dataset.tab;render();return;}
  if(name==='device'){device=node.dataset.device;render();return;}
  if(name==='theme'){const subject=node.dataset.scope==='doc'?currentDoc:currentDoc.blocks.find(item=>item.id===selectedBlock);subject.theme=node.dataset.theme;setDirty();render();return;}
  if(name==='add-block'){if(currentDoc.blocks.length>=80)throw Error('블록은 최대 80개까지 추가할 수 있습니다.');const block=newBlock(node.dataset.type);const index=currentDoc.blocks.findIndex(item=>item.id===selectedBlock);currentDoc.blocks.splice(index+1,0,block);selectedBlock=block.id;inspectorTab='block';if(currentDoc.kind==='project')portfolioPanel='block';setDirty();render();if(currentDoc.kind==='project'){revealPortfolioInspector();if(['image','gallery','video'].includes(block.type))openMedia(`${block.type==='video'?'video':'block'}/${block.id}`);else document.querySelector('.portfolio-inspector .field input,.portfolio-inspector .field textarea')?.focus({preventScroll:true});}return;}
  if(['block-up','block-down','duplicate-block','remove-block'].includes(name)){
    const index=currentDoc.blocks.findIndex(item=>item.id===selectedBlock);if(index<0)return;
    if(name==='remove-block'){currentDoc.blocks.splice(index,1);selectedBlock=currentDoc.blocks[Math.max(0,index-1)]?.id??null;}
    else if(name==='duplicate-block'){if(currentDoc.blocks.length>=80)throw Error('블록은 최대 80개입니다.');const block=clone(currentDoc.blocks[index]);block.id=crypto.randomUUID();currentDoc.blocks.splice(index+1,0,block);selectedBlock=block.id;}
    else{const next=index+(name==='block-up'?-1:1);if(next<0||next>=currentDoc.blocks.length)return;[currentDoc.blocks[index],currentDoc.blocks[next]]=[currentDoc.blocks[next],currentDoc.blocks[index]];}
    setDirty();render();return;
  }
  if(name==='remove-gallery-image'){currentDoc.blocks.find(item=>item.id===selectedBlock).images.splice(Number(node.dataset.index),1);setDirty();render();return;}
  if(name==='preview'){const dialog=document.querySelector('#preview-dialog');dialog.innerHTML=`<div class="dialog-header"><h2>미리보기 · ${e(currentDoc.title)}</h2><button class="dialog-close" data-action="close-dialog" aria-label="미리보기 닫기">×</button></div><div class="preview-body">${currentDoc.kind==='news'?renderNewsArticle(currentDoc):renderDocument(currentDoc,activeDocs())}</div>`;dialog.showModal();return;}
  if(name==='save-doc'){setBusy(true);try{await saveDocument();}finally{setBusy(false);}return;}
  if(name==='publish'){setBusy(true);try{if(dirty)await saveDocument(false);const updated=await documentAction(currentDoc.id,'publish');currentDoc=clone(updated);markClean();render();toast('웹사이트에 공개했습니다.');}finally{setBusy(false);}return;}
  if(name==='unpublish'){await documentAction(currentDoc.id,'unpublish');currentDoc=clone(state.documents.find(item=>item.id===currentDoc.id));markClean();render();toast('공개를 해제했습니다. 초안은 유지됩니다.');return;}
  if(name==='archive'){if(!confirm('휴지통으로 이동할까요? 공개된 콘텐츠는 사이트에서 숨겨지고, 나중에 복원할 수 있습니다.'))return;await documentAction(node.dataset.id,'archive');render();toast('휴지통으로 이동했습니다.');return;}
  if(name==='restore'){await documentAction(node.dataset.id,'restore');render();toast('초안으로 복원했습니다.');return;}
  if(name==='doc-up'||name==='doc-down')return reorderDocument(node.dataset.id,name==='doc-up'?-1:1);
}
document.addEventListener('click',event=>{
  const link=event.target.closest('[data-route]');if(link){event.preventDefault();changeRoute(link.dataset.route);return;}
  const control=event.target.closest('[data-action]');if(control){event.preventDefault();action(control.dataset.action,control).catch(error=>{setBusy(false);toast(error.message,true);});return;}
  const block=event.target.closest('[data-select-block]');if(block){event.preventDefault();selectBlock(block.dataset.selectBlock);}
});
document.addEventListener('keydown',event=>{
  if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-select-block]')){event.preventDefault();selectBlock(event.target.dataset.selectBlock);}
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'&&currentDoc){event.preventDefault();if(!busy){setBusy(true);saveDocument().catch(error=>toast(error.message,true)).finally(()=>setBusy(false));}}
});
document.addEventListener('input',event=>{
  const node=event.target;
  if(node.matches('[data-search]')){document.querySelector('#document-results').innerHTML=documentRows(node.dataset.search,node.value);return;}
  if(node.form?.id==='create-form' && node.name==='title'){
    const slug=node.form.elements.slug;if(slug.dataset.manual!=='true')slug.value=slugify(node.value,node.form.dataset.kind);return;
  }
  if(node.form?.id==='create-form' && node.name==='slug'){node.dataset.manual='true';return;}
  if(node.dataset.menu){
    const item=menuDraft.flatMap(item=>[item,...(item.children??[])]).find(item=>item.id===node.dataset.menu);const key=node.dataset.menuKey;
    item[key]=node.type==='checkbox'?node.checked:node.value;
    if(key==='kind'){if(node.value==='group')item.children??=[];item.target=node.value==='page'?activeDocs().find(doc=>doc.kind==='page')?.id??'':node.value==='section'?'about':'';setDirty();render();}
    else{setDirty();document.querySelector('#menu-live-preview').innerHTML=menuDraft.filter(item=>item.visible).map(item=>`<span>${e(item.label)}</span>`).join('');}
    return;
  }
  if(node.dataset.scope && currentDoc){
    const subject=node.dataset.scope==='doc'?currentDoc:currentDoc.blocks.find(item=>item.id===selectedBlock);if(!subject)return;
    const keys=node.dataset.key.split('.');let target=subject;keys.slice(0,-1).forEach(key=>{target=target[key];});target[keys.at(-1)]=node.type==='checkbox'?node.checked:node.dataset.key==='columns'?Number(node.value):node.dataset.key==='newsTags'?node.value.split(',').map(value=>value.trim().replace(/^#+/,'')).filter(Boolean):node.value;
    if(subject.type==='video'&&node.dataset.key==='autoplay'){if(subject.autoplay)subject.muted=true;const muted=document.querySelector('[data-key="muted"]');if(muted){muted.checked=subject.muted;muted.disabled=subject.autoplay;}}
    if(subject.type==='embed'&&node.dataset.key==='url'){const feedback=document.querySelector('#embed-feedback'),embed=normalizeEmbedURL(node.value);feedback.textContent=embed?`${embed.provider} 링크를 확인했습니다.`:node.value?'지원하는 HTTPS 공유 주소를 확인해 주세요.':'YouTube · Vimeo · Figma 공유 주소를 붙여 넣으세요.';feedback.classList.toggle('invalid',!!node.value&&!embed);}
    setDirty();refreshCanvas();
    if(node.dataset.scope==='block'&&node.dataset.key==='heading'){const label=document.querySelector('.block-item.active .block-name');if(label)label.textContent=subject.heading||labels[subject.type];}
    if(node.dataset.scope==='doc'&&node.dataset.key==='title'){document.querySelector('.editor-heading h1').textContent=currentDoc.title;}
  }
});
document.addEventListener('submit',async event=>{
  const form=event.target;if(!['auth-form','mfa-enroll-form','mfa-verify-form','mfa-recovery-form','recovery-saved-form','create-form'].includes(form.id))return;event.preventDefault();if(busy)return;
  const values=Object.fromEntries(new FormData(form));setBusy(true);
  try{
    if(form.id==='auth-form'){
      await api('/api/auth/login','POST',values);await syncAuth();
    }else if(form.id==='mfa-enroll-form'){
      const result=await api('/api/auth/mfa/confirm','POST',values);
      enrollmentSecret='';recoveryCodes=result.recoveryCodes;auth.stage='recovery';authScreen();
    }else if(['mfa-verify-form','mfa-recovery-form'].includes(form.id)){
      await api('/api/auth/mfa/verify','POST',values);await syncAuth();toast('MSGSTUDIO 스튜디오에 오신 것을 환영합니다.');
    }else if(form.id==='recovery-saved-form'){
      recoveryCodes=[];await syncAuth();toast('2단계 인증이 설정되었습니다.');
    }else{
      const kind=form.dataset.kind;const result=await api('/api/admin/documents','POST',{kind,title:values.title,slug:values.slug,category:'BX',...(kind==='news'?{newsCategory:'Studio',newsDate:new Date(Date.now()+9*60*60*1000).toISOString().slice(0,10),newsAuthor:'MSGSTUDIO',newsTags:[]}:{}),blocks:kind==='project'?[]:kind==='news'?[{...newBlock('text'),heading:'',text:''}]:[{...newBlock('hero'),heading:values.title}]});
      replaceDoc(result.document);document.querySelector('#create-dialog').close();currentDoc=null;changeRoute(`edit/${result.document.id}`);
    }
  }catch(error){if(form.id!=='create-form'){try{if(auth.stage!=='recovery'){auth=await api('/api/auth/status');if(auth.stage==='login')enrollmentSecret='';}}catch{}authScreen(error.message);}else toast(error.message,true);}
  finally{setBusy(false);}
});
function uploadFile(file,index,total){return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();activeUpload=xhr;xhr.open('POST','/api/admin/upload-file');xhr.responseType='json';xhr.timeout=600000;
  const fallback={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};
  xhr.setRequestHeader('Content-Type',file.type||fallback[file.name.split('.').at(-1).toLowerCase()]);xhr.setRequestHeader('X-MSGSTUDIO','studio');xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
  const label=document.querySelector('#upload-file-label'),progress=document.querySelector('#upload-progress'),status=document.querySelector('#upload-status');label.textContent=`${index+1} / ${total} · ${file.name}`;progress.value=0;status.textContent='업로드를 시작합니다.';
  xhr.upload.onprogress=event=>{if(event.lengthComputable){const percent=Math.round(event.loaded/event.total*100);progress.value=percent;status.textContent=percent===100?'파일을 확인하고 있습니다.':`${percent}% 업로드 중`;}};
  xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve(xhr.response.media):reject(Error(xhr.response?.error??'파일을 업로드하지 못했습니다.'));
  xhr.onerror=()=>reject(Error('네트워크 연결을 확인한 뒤 다시 업로드해 주세요.'));xhr.ontimeout=()=>reject(Error('업로드 시간이 초과되었습니다. 다시 시도해 주세요.'));xhr.onabort=()=>reject(Error('업로드를 취소했습니다.'));xhr.send(file);
});}
async function uploadFiles(files,target){
  if(busy||!files.length)return;mediaTarget=target;const kind=targetKind(target),fallback={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};
  try{
    if(!allowMultiple(target)&&files.length>1)throw Error('이 영역에는 파일을 하나씩 등록해 주세요.');
    const block=currentDoc?.blocks.find(item=>item.id===target.split('/')[1]);if(block?.type==='gallery'&&block.images.length+files.length>20)throw Error('갤러리에는 최대 20개 이미지를 넣을 수 있습니다.');
    for(const file of files){const type=file.type||fallback[file.name.split('.').at(-1).toLowerCase()];if(!Object.values(fallback).includes(type)||kind!=='any'&&!type.startsWith(`${kind}/`))throw Error(`${file.name}: 이 영역에 맞는 파일 형식을 선택해 주세요.`);const limit=type.startsWith('video/')?MEDIA_LIMITS.video:MEDIA_LIMITS.image;if(!file.size||file.size>limit)throw Error(`${file.name}: ${type.startsWith('video/')?'50MB 이하 영상':'3MB 이하 이미지'}를 선택해 주세요.`);}
  }catch(error){toast(error.message,true);return;}
  setBusy(true);uploadCancelled=false;const uploaded=[],dialog=document.querySelector('#upload-dialog');dialog.innerHTML=`<div class="dialog-header"><h2 id="upload-title">파일 업로드</h2></div><div class="dialog-body"><p id="upload-file-label"></p><progress id="upload-progress" max="100" value="0"></progress><p id="upload-status" role="status" aria-live="polite"></p><button type="button" class="button" data-action="cancel-upload">업로드 취소</button></div>`;dialog.showModal();let failure=null;
  try{for(let i=0;i<files.length;i++){if(uploadCancelled)break;const media=await uploadFile(files[i],i,files.length);state.media.unshift(media);uploaded.push(media);}}catch(error){failure=error;}finally{activeUpload=null;dialog.close();setBusy(false);}
  if(uploaded.length){if(target==='library')render();else{applyMedia(uploaded);document.querySelector('#media-dialog').close();}}
  toast(failure?`${uploaded.length?`${uploaded.length}개 저장 완료. `:''}${failure.message}`:`${uploaded.length}개 파일을 업로드했습니다.`,!!failure);
}
document.querySelector('#upload-input').addEventListener('change',event=>uploadFiles([...event.target.files],mediaTarget));
document.querySelector('#upload-dialog').addEventListener('cancel',event=>{event.preventDefault();uploadCancelled=true;activeUpload?.abort();});
document.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files')){event.preventDefault();event.dataTransfer.dropEffect=event.target.closest('[data-drop-target]')&&!busy?'copy':'none';}});
document.addEventListener('drop',event=>{if(![...event.dataTransfer.types].includes('Files'))return;event.preventDefault();const target=event.target.closest('[data-drop-target]');if(target)uploadFiles([...event.dataTransfer.files],target.dataset.dropTarget);});
let draggedBlock=null;
document.addEventListener('dragstart',event=>{const item=event.target.closest('[data-block-id]');if(item){draggedBlock=item.dataset.blockId;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',draggedBlock);}});
document.addEventListener('dragover',event=>{if(draggedBlock&&event.target.closest('[data-block-id]'))event.preventDefault();});
document.addEventListener('drop',event=>{const target=event.target.closest('[data-block-id]');if(!draggedBlock||!target||!currentDoc)return;event.preventDefault();const from=currentDoc.blocks.findIndex(item=>item.id===draggedBlock);const to=currentDoc.blocks.findIndex(item=>item.id===target.dataset.blockId);if(from<0||to<0)return;const [block]=currentDoc.blocks.splice(from,1);currentDoc.blocks.splice(to,0,block);draggedBlock=null;setDirty();render();});
document.addEventListener('dragend',()=>draggedBlock=null);
window.addEventListener('beforeunload',event=>{if(dirty||activeUpload){event.preventDefault();event.returnValue='';}});
window.addEventListener('hashchange',()=>{const next=location.hash.slice(1)||'overview';if(dirty&&next!==route){if(!confirm('저장하지 않은 변경사항이 있습니다. 이동할까요?')){history.replaceState(null,'',`#${route}`);return;}dirty=false;}render();});
try{await syncAuth();}catch(error){app.innerHTML=`<div class="loading-screen">스튜디오에 연결할 수 없습니다.<span>${e(error.message)}</span></div>`;}
