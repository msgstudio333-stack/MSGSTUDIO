import { normalizeEmbedURL } from '../studio/shared/media-utils.js';
export const categories = ['BX', 'UX', 'Web', 'CIP', 'Video', 'Package'];
export const themes = ['white', 'orange', 'black', 'pink'];
export const blockTypes = ['hero', 'text', 'image', 'gallery', 'video', 'embed', 'projects', 'divider'];
export class ValidationError extends Error {}
const fail = (message) => { throw new ValidationError(message); };
const string = (value, max = 2000) => {
  if (typeof value !== 'string' || value.length > max) fail(`입력 내용을 확인해 주세요. 최대 ${max}자입니다.`);
  return value.trim();
};
const choice = (value, options) => options.includes(value) ? value : fail('지원하지 않는 옵션입니다.');
export const mediaPath = (value) => {
  const path = string(value ?? '', 240);
  if (path && !/^\/media\/[a-f0-9-]+\.(png|jpg|webp|gif)$/.test(path)) fail('업로드한 이미지만 사용할 수 있습니다.');
  return path;
};
export const newsCategories = ['Studio', 'Design', 'Content', 'Goods'];
export function validateDocument(input, kind='page') {
  const title = string(input.title, 120);
  const slug = string(input.slug, 80);
  if (!title) fail('제목을 입력해 주세요.');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail('주소는 영문 소문자, 숫자, 하이픈으로 입력해 주세요.');
  if (!Array.isArray(input.blocks) || input.blocks.length > 80) fail('블록은 최대 80개까지 추가할 수 있습니다.');
  const ids = new Set();
  const blocks = input.blocks.map((block) => {
    const id = string(block.id, 80);
    if (!/^[a-zA-Z0-9-]+$/.test(id) || ids.has(id)) fail('블록 ID가 올바르지 않습니다.');
    ids.add(id);
    const type = choice(block.type, blockTypes);
    if(kind==='news'&&['hero','projects'].includes(type))fail('뉴스에는 텍스트·이미지·갤러리·영상·임베드·구분선 블록을 사용해 주세요.');
    const result = { id, type };
    if (['hero', 'text'].includes(type)) {
      result.heading = string(block.heading ?? '', 300);
      result.text = string(block.text ?? '', 15000);
      result.theme = choice(block.theme ?? 'white', themes);
      result.align = choice(block.align ?? 'left', ['left', 'center']);
    }
    if (type === 'image') {
      result.src = mediaPath(block.src);
      result.alt = string(block.alt ?? '', 300);
      result.caption = string(block.caption ?? '', 500);
      result.fit = choice(block.fit ?? 'contain', ['contain', 'cover']);
    }
    if (type === 'gallery') {
      if (!Array.isArray(block.images) || block.images.length > 20) fail('갤러리 이미지는 최대 20개입니다.');
      result.images = block.images.map((image) => ({ src: mediaPath(image.src), alt: string(image.alt ?? '', 300) }));
      result.columns = choice(Number(block.columns ?? 2), [2, 3]);
    }
    if(type==='video'){
      result.src=string(block.src??'',240);if(result.src&&!/^\/media\/[a-f0-9-]+\.(mp4|webm)$/.test(result.src))fail('업로드한 MP4 또는 WebM 영상을 선택해 주세요.');
      result.poster=mediaPath(block.poster);result.title=string(block.title??'',200);result.caption=string(block.caption??'',500);
      result.aspect=choice(block.aspect??'original',['original','16:9','4:3','9:16','1:1']);
      result.autoplay=block.autoplay===true;result.loop=block.loop===true;result.muted=result.autoplay||block.muted!==false;
    }
    if(type==='embed'){
      result.url=string(block.url??'',2000);if(result.url&&!normalizeEmbedURL(result.url))fail('YouTube, Vimeo, Figma의 HTTPS 공유 주소를 입력해 주세요.');
      result.title=string(block.title??'',200);result.caption=string(block.caption??'',500);result.aspect=choice(block.aspect??'16:9',['16:9','4:3','9:16','1:1']);
    }
    if (type === 'projects') {
      result.category = choice(block.category ?? 'All', ['All', ...categories]);
      result.columns = choice(Number(block.columns ?? 3), [2, 3]);
      result.heading = string(block.heading ?? 'Selected projects', 150);
    }
    if (type === 'divider') result.spacing = choice(block.spacing ?? 'normal', ['small', 'normal', 'large']);
    return result;
  });
  const metadata = {};
  if(kind==='news'){
    metadata.newsCategory=choice(input.newsCategory??'Studio',newsCategories);
    metadata.newsCoverRatio=choice(input.newsCoverRatio??'landscape',['landscape','square','portrait']);
    metadata.newsDate=string(input.newsDate??'',10);
    if(metadata.newsDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(metadata.newsDate)||!Number.isFinite(Date.parse(metadata.newsDate))||new Date(metadata.newsDate).toISOString().slice(0,10)!==metadata.newsDate))fail('발행일을 올바른 날짜로 입력해 주세요.');
    metadata.newsAuthor=string(input.newsAuthor??'MSGSTUDIO',120);
    if(!Array.isArray(input.newsTags??[])||(input.newsTags??[]).length>8)fail('뉴스 태그는 최대 8개까지 등록할 수 있습니다.');
    metadata.newsTags=[...new Set((input.newsTags??[]).map(tag=>string(tag,30).replace(/^#+/,'').replace(/\s+/g,' ')).filter(Boolean))];
  }
  return { ...metadata, title, slug, summary: string(input.summary ?? '', 1000), category: kind==='news'?'Uncategorized':choice(input.category ?? 'UX', [...categories, 'Uncategorized']), year: string(input.year ?? '', 30), client: string(input.client ?? '', 150), role: string(input.role ?? '', 200), cover: mediaPath(input.cover), theme: choice(input.theme ?? 'white', themes), blocks };
}
export function validateMenus(input, documents) {
  const ids=new Set();
  function parse(items,depth=0){
    if(!Array.isArray(items)||items.length>30)fail('메뉴는 단계별 최대 30개입니다.');
    return items.map(item=>{
      const id=string(item.id,80);
      if(!/^[a-zA-Z0-9-]+$/.test(id)||ids.has(id))fail('메뉴 ID를 확인해 주세요.');
      ids.add(id);
      const label=string(item.label,50);if(!label)fail('메뉴 이름을 입력해 주세요.');
      const kind=choice(item.kind,depth===0?['page','section','external','group']:['page','section','external']);
      if(kind==='group')return {id,label,kind,target:'',visible:item.visible!==false,children:parse(item.children??[],1)};
      const target=string(item.target,500);
      if(kind==='page'&&!documents.some(doc=>doc.id===target&&doc.kind==='page'&&!doc.archived))fail('메뉴에 연결할 페이지를 선택해 주세요.');
      if(kind==='section'&&!['home','about','design','content','goods','news','contact'].includes(target))fail('연결할 섹션을 확인해 주세요.');
      if(kind==='external'){
        let parsed;try{parsed=new URL(target);}catch{fail('외부 주소가 올바르지 않습니다.');}
        if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)fail('http 또는 https 주소만 연결할 수 있습니다.');
      }
      return {id,label,kind,target,visible:item.visible!==false,newTab:item.newTab===true};
    });
  }
  return parse(input);
}
export function seedDocuments() {
  const names = [
    ['sweat-box', 'Sweat Box', 'Crossfit service'], ['the-choom', 'The Choom', 'Dance edu'],
    ['yami-time', 'Yami Time', 'Local F&B matching'], ['weisure', 'Weisure', 'IT'],
    ['yeongdo', 'Yeongdo the elderly welfare center', 'Local F&B'], ['gunbae-plus', 'Gunbae Plus', 'Local F&B'],
    ['sun-eil-food', 'Sun Eil Food', 'Local honey'],
  ];
  const projects = names.map(([id, title, summary], index) => ({ id, kind: 'project', data: validateDocument({ title, slug: id, summary, category: index === 6 ? 'Uncategorized' : 'UX', blocks: [{id: 'intro', type: 'hero', heading: title, text: summary}, {id: 'story', type: 'text', heading: '프로젝트 소개', text: 'Figma 원본에 수록된 프로젝트입니다. 실제 작업 이미지와 상세 내용을 등록해 주세요.'}] }) }));
  return [{ id: 'tasty-design', kind: 'page', data: validateDocument({title: 'Tasty Design', slug: 'tasty-design', summary: '브랜드를 위한 다양한 디자인의 조합.', blocks: [{id:'hero',type:'hero',heading:'Tasty\nDesign.',text:'브랜드를 위한 다양한 디자인의 조합.',theme:'orange'}, {id:'projects',type:'projects',heading:'Selected projects',category:'All',columns:3}]}) }, ...projects];
}
export const seedMenus = [
  {
    "id": "about",
    "label": "About",
    "kind": "section",
    "target": "about",
    "visible": true
  },
  {
    "id": "business",
    "label": "Business",
    "kind": "group",
    "target": "",
    "visible": true,
    "children": [
      {
        "id": "design",
        "label": "Desing Consulting",
        "kind": "section",
        "target": "design",
        "visible": true
      },
      {
        "id": "content",
        "label": "Content Creating",
        "kind": "section",
        "target": "content",
        "visible": true
      },
      {
        "id": "goods",
        "label": "small branding",
        "kind": "section",
        "target": "goods",
        "visible": true
      }
    ]
  },
  {
    "id": "contact",
    "label": "Contact",
    "kind": "section",
    "target": "contact",
    "visible": true
  },
  {
    "id": "hiring",
    "label": "Hiring",
    "kind": "external",
    "target": "https://app.notion.com/p/msgstudio/Hiring-431687e1441f80099c59ef39e5a1fddc?source=copy_link",
    "visible": true,
    "newTab": true
  },
  {
    "id": "news",
    "label": "News",
    "kind": "section",
    "target": "news",
    "visible": true
  }
];

export function validateNewsPublication(doc){
  if(!doc.newsDate)fail('뉴스 발행일을 입력해 주세요.');
  if(!doc.summary)fail('목록에 표시할 뉴스 요약을 입력해 주세요.');
  if(!doc.blocks.some(block=>block.type==='text'&&(block.text||block.heading)||block.type==='image'&&block.src||block.type==='gallery'&&block.images.some(image=>image.src)||block.type==='video'&&block.src||block.type==='embed'&&block.url))fail('뉴스 본문이나 미디어를 추가해 주세요.');
}
