import { shared, pages, publicFetch, publicMarkup, updateLinks, pageURL } from './public-site.js';
const {escapeHTML:e} = await import(shared+'render.js');
const {newsLabels, newsCard:card, newsURL, renderNewsArticle:articleHTML} = await import(shared+'news.js');
const newsCard = (...args) => publicMarkup(card(...args));
const renderNewsArticle = article => publicMarkup(articleHTML(article));
const $=selector=>document.querySelector(selector);
const params=new URLSearchParams(location.search);
function listURL(patch={},anchor=true){
  const query=new URLSearchParams(location.search);for(const [key,value] of Object.entries(patch)){if(!value||value==='All'||key==='page'&&value===1)query.delete(key);else query.set(key,String(value));}
  return '/news/'+(query.size?'?'+query.toString():'')+(anchor?'#news-results':'');
}
async function getJSON(path){const response=await publicFetch(path,{cache:'no-store',signal:AbortSignal.timeout(10000)});let data;try{data=await response.json();}catch{throw Error('소식을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');}if(!response.ok)throw Error(data.error||'소식을 불러오지 못했습니다.');return data;}
function rememberList(){try{sessionStorage.setItem('msgstudio-news-list',location.pathname+location.search+'#news-results');}catch{}}
function lastList(){try{const saved=new URL(sessionStorage.getItem('msgstudio-news-list')||'/news/',location.origin);if(saved.origin===location.origin&&saved.pathname===(pages?location.pathname:'/news/'))return saved.pathname+saved.search+saved.hash;}catch{}return '/news/';}
async function list(){
  rememberList();
  const query=params.get('q')??'',tag=params.get('tag')??'',category=params.get('category')??'All',sort=params.get('sort')??'latest';
  $('#news-search-input').value=query;$('[data-news-sort]').value=sort;
  $('[data-news-query-title]').textContent=tag?`#${tag} 소식 모아보기`:query?`“${query}” 검색 결과`:'어떤 소식이 궁금한가요?';
  $('[data-news-search-hidden]').innerHTML=[['category',category==='All'?'':category],['tag',tag],['sort',sort]].filter(([,value])=>value).map(([name,value])=>`<input type="hidden" name="${name}" value="${e(value)}">`).join('');
  $('#news-sort-form').innerHTML=[['q',query],['tag',tag],['category',category==='All'?'':category]].filter(([,value])=>value).map(([name,value])=>`<input type="hidden" name="${name}" value="${e(value)}">`).join('');
  $('[data-news-sort]').addEventListener('change',()=>$('#news-sort-form').requestSubmit());
  try{
    const data=await getJSON('/api/news'+location.search);
    $('[data-news-categories]').innerHTML=Object.entries(newsLabels).map(([key,label])=>`<a href="${e(listURL({category:key,page:1}))}" ${category===key?'aria-current="page"':''}>${label} <span>${data.counts[key]}</span></a>`).join('');
    const tags=$('[data-news-tags]');tags.innerHTML=data.tags.map(value=>`<a href="${e(listURL({tag:value,page:1}))}" ${tag===value?'aria-current="true"':''}>#${e(value)}</a>`).join('')+(tag?`<a class="news-tag-reset" href="${e(listURL({tag:'',page:1}))}">태그 해제</a>`:'');tags.hidden=!data.tags.length&&!tag;
    $('[data-news-count]').textContent=`${data.total}개의 소식`;
    $('[data-news-grid]').innerHTML=data.items.map(doc=>newsCard(doc)).join('');
    const empty=$('[data-news-empty]');empty.hidden=!!data.items.length;
    if(!data.items.length)empty.innerHTML=`<div class="news-empty"><span class="news-empty-mark" aria-hidden="true">✳</span><h2>${query||tag||category!=='All'?'일치하는 소식이 없습니다.':'첫 소식을 준비하고 있습니다.'}</h2><p>${query||tag||category!=='All'?'다른 키워드나 분류로 찾아보세요.':'새로운 작업과 생각, 콘텐츠와 굿즈 이야기를 이곳에서 전하겠습니다.'}</p>${query||tag||category!=='All'?'<a href="/news/">전체 뉴스 보기</a>':'<a href="/content/">Tasty Content 둘러보기</a>'}</div>`;
    const pagination=$('[data-news-pagination]');pagination.hidden=data.totalPages<2;
    const pages=[...new Set([1,data.page-1,data.page,data.page+1,data.totalPages])].filter(value=>value>=1&&value<=data.totalPages).sort((a,b)=>a-b);
    pagination.innerHTML=(data.page>1?`<a href="${e(listURL({page:data.page-1}))}">이전</a>`:'')+pages.map(page=>`<a href="${e(listURL({page}))}" ${page===data.page?'aria-current="page"':''}>${page}</a>`).join('')+(data.page<data.totalPages?`<a href="${e(listURL({page:data.page+1}))}">다음</a>`:'');
  }catch(error){$('[data-news-count]').textContent='뉴스를 불러오지 못했습니다.';const node=$('[data-news-error]');node.hidden=false;node.innerHTML=`<h2>잠시 후 다시 확인해 주세요.</h2><p>${e(error.message)}</p><a href="/news/">뉴스 다시 열기</a>`;}
}
async function detail(parts){
  $('#news-list-page').hidden=true;$('#news-detail-page').hidden=false;
  const preview=parts[0]==='preview';
  try{
    let result;
    if(preview){const data=await getJSON('/api/admin/state');const article=data.documents.find(doc=>doc.kind==='news'&&doc.id===parts[2]&&!doc.archived);if(!article)throw Error('초안을 찾을 수 없습니다.');result={article,related:[]};$('[data-news-preview-notice]').hidden=false;}
    else result=await getJSON('/api/news/'+encodeURIComponent(parts[1]));
    const {article,related,previous,next}=result;
    document.title=`${article.title} — MSGSTUDIO News`;
    $('meta[name="description"]').content=article.summary||article.title;
    $('[data-news-detail-category]').textContent=newsLabels[article.newsCategory]??'스튜디오';
    $('[data-news-article]').innerHTML=renderNewsArticle(article);
    $('[data-news-detail-actions]').hidden=false;$('[data-news-back]').href=lastList();
    $('[data-news-copy]').hidden=preview;
    $('[data-news-copy]').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(pages?pageURL(newsURL(article)):location.origin+newsURL(article));$('[data-news-copy-status]').textContent='링크를 복사했습니다.';}catch{$('[data-news-copy-status]').textContent='주소창의 링크를 복사해 주세요.';}});
    const siblings=$('[data-news-siblings]');siblings.hidden=!previous&&!next;siblings.innerHTML=[[previous,'이전 소식'],[next,'다음 소식']].map(([item,label])=>item?`<a href="${e(newsURL(item))}"><span>${label}</span><strong>${e(item.title)}</strong></a>`:'<span></span>').join('');
    const relatedSection=$('[data-news-related]');relatedSection.hidden=!related?.length;$('[data-news-related-grid]').innerHTML=(related??[]).map(item=>newsCard(item,'h3')).join('');
  }catch(error){document.title='뉴스를 찾을 수 없습니다 — MSGSTUDIO';$('[data-news-article]').innerHTML=`<div class="news-empty news-pad"><h1>뉴스를 열 수 없습니다.</h1><p>${e(error.message)}</p><a href="/news/">뉴스 목록으로 돌아가기</a></div>`;}
}
document.querySelectorAll('[data-year]').forEach(node=>{node.textContent=new Date().getFullYear();});
const slug=params.get('article');
const parts=pages ? (slug && /^[a-z0-9-]+$/.test(slug) ? ['news',slug] : ['news']) : location.pathname.split('/').filter(Boolean);
if(parts[0]==='preview'&&parts[1]==='news'||parts[0]==='news'&&parts.length>1)await detail(parts);else await list();

if (pages) updateLinks(document);
