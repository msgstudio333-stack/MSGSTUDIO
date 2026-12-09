import { renderDocument, escapeHTML as e } from './shared/render.js';
const main=document.querySelector('#page-content');
try {
  const parts=location.pathname.split('/').filter(Boolean);
  const preview=parts[0]==='preview';
  const response=await fetch(preview?'/api/admin/state':'/api/site');
  const data=await response.json();
  if(!response.ok)throw new Error(data.error);
  const documents=preview?data.documents.filter(doc=>!doc.archived):data.documents;
  const kind=preview?parts[1]:parts[0]==='p'?'page':'project';
  const doc=documents.find(doc=>doc.kind===kind && (preview?doc.id===parts[2]:doc.slug===parts[1]));
  if(!doc)throw new Error('공개된 페이지를 찾을 수 없습니다.');
  document.title=`${doc.title} — MSGSTUDIO`;
  const indexPage=documents.find(item=>item.kind==='page' && item.blocks.some(block=>block.type==='projects'));
  document.querySelector('.cms-detail-project-link').href=indexPage?`/p/${indexPage.slug}`:'/#design';
  main.innerHTML=renderDocument(doc,documents);
  if(preview) {
    document.querySelector('#preview-banner').innerHTML='관리자 미리보기 · 저장한 초안입니다. <a href="/admin/" style="text-decoration:underline">관리자로 돌아가기 ↗</a>';
  } else document.querySelector('.cms-detail-nav').innerHTML=data.menus.map(menu=>menu.kind==='group'?`<details><summary>${e(menu.label)}</summary>${menu.children.map(child=>`<a href="${e(child.href)}"${child.newTab?' target="_blank" rel="noopener noreferrer"':''}>${e(child.label)}</a>`).join('')}</details>`:`<a href="${e(menu.href)}"${menu.newTab?' target="_blank" rel="noopener noreferrer"':''}>${e(menu.label)}</a>`).join('');
} catch(error) { main.innerHTML=`<div class="page-pad" style="padding-block:100px"><h1>페이지를 열 수 없습니다.</h1><p style="margin:25px 0">${e(error.message)}</p><a href="/">홈으로 돌아가기 ↗</a></div>`; }
