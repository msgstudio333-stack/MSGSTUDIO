import { escapeHTML as e, imageURL, renderDocument } from './render.js';
export const newsLabels={All:'전체',Studio:'스튜디오',Design:'디자인',Content:'콘텐츠',Goods:'굿즈'};
export const newsDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value??'')?value.replaceAll('-','.'):'발행일 미정';
export const newsURL=doc=>`/news/${encodeURIComponent(doc.slug)}`;
export function newsCard(doc,heading='h2'){
  const tag=heading==='h3'?'h3':'h2';
  return `<a class="news-card" data-news-ratio="${['square','portrait'].includes(doc.newsCoverRatio)?doc.newsCoverRatio:'landscape'}" href="${e(newsURL(doc))}"><div class="news-card-cover">${imageURL(doc.cover)?`<img src="${e(doc.cover)}" alt="" width="800" height="500" loading="lazy">`:`<div class="news-card-art theme-${['orange','pink','black'].includes(doc.theme)?e(doc.theme):'orange'}" aria-hidden="true"><span>MSGSTUDIO / NEWS</span><strong>${e(newsLabels[doc.newsCategory]??'스튜디오')}<br>STORIES.</strong><i></i></div>`}</div><div class="news-card-meta"><span>${e(newsLabels[doc.newsCategory]??'스튜디오')}</span><time datetime="${e(doc.newsDate??'')}">${e(newsDate(doc.newsDate))}</time></div><${tag}>${e(doc.title)}</${tag}><p>${e(doc.summary)}</p></a>`;
}
export function renderNewsArticle(doc,{selection=null,documents=[]}={}){
  const length=doc.blocks.reduce((total,block)=>total+(block.text??'').length+(block.heading??'').length,0),reading=Math.max(1,Math.ceil(length/450));
  const tags=(doc.newsTags??[]).map(tag=>selection!==null?`<span>#${e(tag)}</span>`:`<a href="/news/?tag=${e(encodeURIComponent(tag))}#news-results">#${e(tag)}</a>`).join('');
  return `<article class="news-article"><header class="news-article-heading"><p class="news-article-category">${e(newsLabels[doc.newsCategory]??'스튜디오')}</p><h1>${e(doc.title)}</h1><div class="news-article-meta"><span>${e(doc.newsAuthor||'MSGSTUDIO')}</span><time datetime="${e(doc.newsDate??'')}">${e(newsDate(doc.newsDate))}</time><span>약 ${reading}분</span></div>${doc.summary?`<p class="news-article-summary">${e(doc.summary)}</p>`:''}</header>${imageURL(doc.cover)?`<figure class="news-article-cover"><img src="${e(doc.cover)}" alt="${e(doc.title)}" width="1600" height="1000"></figure>`:''}<div class="news-article-body">${renderDocument(doc,documents,selection)}</div>${tags?`<nav class="news-article-tags" aria-label="뉴스 태그">${tags}</nav>`:''}</article>`;
}
