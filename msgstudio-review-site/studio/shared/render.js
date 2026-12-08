import { videoURL, normalizeEmbedURL, mediaAspect } from './media-utils.js';
export const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const imageURL = (value) => /^\/media\/[a-f0-9-]+\.(png|jpg|gif|webp)$/.test(value ?? '') ? value : '';
const e = escapeHTML;
const lines = value => e(value).replace(/\n/g, '<br>');
export function projectCards(documents, category = 'All', columns = 3) {
  const projects = documents.filter(doc => doc.kind === 'project' && (category === 'All' || doc.category === category));
  if (!projects.length) return '<p class="cms-empty">이 분야의 프로젝트를 준비하고 있습니다.</p>';
  return `<div class="cms-projects" style="--columns:${Number(columns)===2?2:3}">${projects.map((doc,index) => `<a class="cms-project" href="/work/${e(doc.slug)}"><div class="cms-cover theme-${e(doc.theme)}">${imageURL(doc.cover)?`<img src="${e(doc.cover)}" alt="${e(doc.title)}" loading="lazy">`:`<span>${String(index+1).padStart(2,'0')}</span><strong>${e(doc.title)}</strong><small>MSGSTUDIO / ${e(doc.category === 'Uncategorized'?'PROJECT':doc.category)}</small>`}</div><div class="cms-card-meta"><h3>${e(doc.title)}</h3><span>${e(doc.category==='Uncategorized'?'':doc.category)} ↗</span></div><p>${e(doc.summary)}</p></a>`).join('')}</div>`;
}
export function renderBlock(block, documents = [], editing=false) {
  if(block.type==='hero')return `<section class="cms-block cms-hero theme-${e(block.theme)} align-${e(block.align)}"><span class="cms-kicker">MSGSTUDIO / TASTY EVERYTHING</span><h1>${lines(block.heading)}</h1><p>${lines(block.text)}</p></section>`;
  if(block.type==='text')return `<section class="cms-block cms-text theme-${e(block.theme)} align-${e(block.align)}">${block.heading?`<h2>${lines(block.heading)}</h2>`:''}<div>${lines(block.text)}</div></section>`;
  if(block.type==='image')return `<figure class="cms-block cms-image">${imageURL(block.src)?`<img src="${e(block.src)}" alt="${e(block.alt)}" style="object-fit:${block.fit==='cover'?'cover':'contain'}">`:'<div class="cms-image-empty"><span>IMAGE</span><p>이미지를 추가해 주세요.</p></div>'}${block.caption?`<figcaption>${e(block.caption)}</figcaption>`:''}</figure>`;
  if(block.type==='gallery')return `<section class="cms-block cms-gallery" style="--columns:${block.columns===3?3:2}">${block.images.length?block.images.map(image=>`<figure>${imageURL(image.src)?`<img src="${e(image.src)}" alt="${e(image.alt)}" loading="lazy">`:''}</figure>`).join(''):'<div class="cms-image-empty"><span>GALLERY</span><p>이미지를 여러 장 추가해 주세요.</p></div>'}</section>`;
  if(block.type==='video'){
    const src=videoURL(block.src),poster=imageURL(block.poster),caption=block.caption?`<figcaption>${e(block.caption)}</figcaption>`:'';
    if(!src)return '<figure class="cms-block cms-media"><div class="cms-image-empty"><span>VIDEO</span><p>MP4 또는 WebM 영상을 추가해 주세요.</p></div></figure>';
    const preview=`<div class="cms-video-placeholder">${poster?`<img src="${e(poster)}" alt="">`:''}<span>▶ ${e(block.title||'VIDEO')}<small>미리보기에서 재생</small></span></div>`;
    return `<figure class="cms-block cms-media" style="--media-aspect:${mediaAspect(block.aspect)}">${editing?preview:`<video data-cms-video data-src="${e(src)}" data-autoplay="${block.autoplay===true}" ${poster?`poster="${e(poster)}"`:''} controls playsinline preload="metadata" ${block.muted!==false||block.autoplay?'muted':''} ${block.loop?'loop':''} aria-label="${e(block.title||'포트폴리오 영상')}"></video><a class="cms-media-fallback" href="${e(src)}" target="_blank" rel="noopener">영상 파일 열기 ↗</a>`}${caption}</figure>`;
  }
  if(block.type==='embed'){
    const embed=normalizeEmbedURL(block.url);if(!embed)return '<figure class="cms-block cms-media"><div class="cms-image-empty"><span>EMBED</span><p>YouTube · Vimeo · Figma 공유 주소를 추가해 주세요.</p></div></figure>';
    return `<figure class="cms-block cms-media" style="--media-aspect:${mediaAspect(block.aspect)}"><div class="cms-embed-frame"><button class="cms-embed-load" type="button" data-embed-load data-embed-src="${e(embed.src)}" data-embed-title="${e(block.title||`${embed.provider} 콘텐츠`)}" ${editing?'tabindex="-1"':''}><span class="cms-embed-symbol">${embed.provider==='Figma'?'↗':'▶'}</span><strong>${e(block.title||embed.provider)}</strong><small>${editing?'미리보기에서 열기':`${embed.provider} ${embed.provider==='Figma'?'열기':'영상 불러오기'}`}</small></button></div><figcaption>${block.caption?`${e(block.caption)} · `:''}<a href="${e(embed.url)}" target="_blank" rel="noopener noreferrer">${e(embed.provider)}에서 열기 ↗</a></figcaption></figure>`;
  }
  if(block.type==='projects')return `<section class="cms-block cms-work"><div class="cms-section-heading"><h2>${e(block.heading)}</h2><span>${e(block.category)}</span></div>${projectCards(documents,block.category,block.columns)}</section>`;
  if(block.type==='divider')return `<div class="cms-block cms-divider space-${e(block.spacing)}"><hr></div>`;
  return '';
}
export function renderDocument(doc, documents = [], selection = null) {
  const fields = [['CATEGORY',doc.category==='Uncategorized'?'':doc.category],['CLIENT',doc.client],['YEAR',doc.year],['ROLE',doc.role]].filter(([,value])=>value);
  const metadata = doc.kind==='project' && fields.length ? `<dl class="cms-project-info">${fields.map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>` : '';
  return doc.blocks.map((block,index) => {
    const content = selection===null ? renderBlock(block,documents) : `<div class="canvas-block ${selection===block.id?'is-selected':''}" data-select-block="${e(block.id)}" ${['video','image','gallery'].includes(block.type)?`data-drop-target="${block.type==='video'?'video':'block'}/${e(block.id)}"`:''} role="button" tabindex="0" aria-label="${e(block.type)} 블록 편집">${renderBlock(block,documents,true)}<span class="canvas-label">${e(block.type.toUpperCase())}</span></div>`;
    return content + (index===0 ? metadata : '');
  }).join('');
}
