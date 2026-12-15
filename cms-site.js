import { shared, siteData, publicMarkup, mediaURL, pageURL } from './public-site.js';
const { renderDocument, imageURL, escapeHTML:e } = await import(shared+'render.js');
function coverPlaceholder(title){const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="969" viewBox="0 0 600 969"><rect width="600" height="969" fill="#ff7314"/><text x="35" y="55" font-family="Arial" font-size="14">MSGSTUDIO / PORTFOLIO</text><text x="35" y="180" font-family="Arial" font-size="44" font-weight="bold">${e(title.slice(0,19))}</text><text x="35" y="240" font-family="Arial" font-size="44" font-weight="bold">${e(title.slice(19,38))}</text><text x="35" y="900" font-family="Arial" font-size="16">TASTY EVERYTHING.</text></svg>`;return `data:image/svg+xml,${encodeURIComponent(svg)}`;}
export async function connectPortfolio(fallback){
  const data=await siteData();if(!Array.isArray(data.documents))throw Error('CMS 응답 확인 필요');
  const projects=data.documents.filter(doc=>doc.kind==='project'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(doc.slug)&&typeof doc.title==='string').map((doc,index)=>{
    const base=fallback.find(item=>item.slug===doc.id||item.slug===doc.slug);
    const blockImage=doc.blocks?.map(block=>block.type==='image'?block.src:block.type==='video'?block.poster:block.type==='gallery'?block.images[0]?.src:'').find(imageURL);
    const realCover=mediaURL(imageURL(doc.cover)||imageURL(blockImage)),cover=realCover||base?.cover||coverPlaceholder(doc.title);
    return {...base,publicURL:pageURL('/work/'+doc.slug),slug:doc.slug,title:doc.title,summary:doc.summary,category:doc.category,cover,hover:realCover||base?.hover||cover,background:base?.background||'#ff7314',ink:base?.ink||'#171717',cms:doc.customized?doc:null,coverLabel:realCover?'PROJECT PREVIEW':base?'COVER PREVIEW\n실제 작업 이미지 등록 예정':'커버 이미지 등록 예정'};
  });
  syncHomepage(projects);
  return {projects,documents:data.documents,renderDocument:(...args)=>publicMarkup(renderDocument(...args))};
}
function syncHomepage(projects){
  const list=document.querySelector('.work-index-list');
  list.innerHTML=projects.map(project=>`<li><a class="work-index-row" href="#design/${e(project.slug)}" data-preview-caption="${e(project.coverLabel)}"><img class="work-index-thumb" src="${e(project.cover)}" width="600" height="969" alt="" loading="lazy" decoding="async"><span class="work-index-title">${e(project.title)}<small>${e(project.summary)}</small></span><span class="work-index-category">${e(project.category==='Uncategorized'?'—':project.category)}</span><span class="work-index-arrow" aria-hidden="true">↗</span></a></li>`).join('');
  document.querySelector('#work-index .section-top > span').textContent=`PROJECT INDEX / ${String(projects.length).padStart(2,'0')}`;
  document.querySelector('#design-preview .project-grid').innerHTML=projects.map(project=>`<article class="project" data-slug="${e(project.slug)}" data-category="${e(project.category)}"><a href="#design/${e(project.slug)}" aria-label="${e(project.title)} 프로젝트 보기"><div class="project-image has-cover"><img src="${e(project.cover)}" alt="${e(project.title)} 커버" loading="lazy" width="600" height="969"></div><div class="project-meta"><h3>${e(project.title)}</h3><span>${e(project.category==='Uncategorized'?'분류 예정':project.category)} ↗</span></div></a><p>${e(project.summary)}</p></article>`).join('');
  if(projects.some(project=>project.cms))document.querySelector('#design-preview .asset-note').textContent='프로젝트를 선택하면 이미지, 영상과 작업 이야기를 확인할 수 있습니다.';
  document.dispatchEvent(new CustomEvent('msg:projects-updated'));
}
