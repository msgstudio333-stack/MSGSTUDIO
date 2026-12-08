import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './cloud-fixture.mjs';
import { validateDocument, validateNewsPublication } from '../worker/model.mjs';
import { newsFeed, newsArticle } from '../worker/news.mjs';
import { newsEditor, newsSettings, newsList } from '../studio/admin/news-editor.js';
import { renderNewsArticle, newsCard } from '../studio/shared/news.js';
const input=(patch={})=>({kind:'news',title:'새로운 스튜디오 이야기',slug:'studio-story',summary:'작은 브랜드의 이야기를 나눕니다.',newsCategory:'Studio',newsDate:'2026-11-19',newsAuthor:'MSGSTUDIO',newsTags:['로컬','디자인'],cover:'',blocks:[{id:'body',type:'text',heading:'우리의 생각',text:'충분히 듣고, 함께 고르고, 구체적으로 만듭니다.'}],...patch});
async function owner(f){f.env.MSG_REQUIRE_MFA='false';const admin=f.client();await f.login(admin);return admin;}
async function create(admin,patch={}){const r=await admin.call('/api/admin/documents','POST',input(patch));assert.equal(r.status,201);return r.data.document;}
async function action(admin,doc,name){const r=await admin.call(`/api/admin/documents/${doc.id}/${name}`,'POST',{version:doc.version});assert.equal(r.status,200,r.text);return r.data.document;}
test('news metadata validates dates, tags, category and article-specific blocks',()=>{
  const value=validateDocument(input({newsTags:['#디자인','디자인','  로컬  ']}),'news');assert.deepEqual(value.newsTags,['디자인','로컬']);assert.equal(value.category,'Uncategorized');
  for(const patch of [{newsDate:'2026-02-30'},{newsDate:'not-a-date'},{newsCategory:'unknown'},{newsCoverRatio:'huge'},{newsTags:Array(9).fill('tag')},{newsTags:['x'.repeat(31)]},{blocks:[{id:'projects',type:'projects'}]},{blocks:[{id:'hero',type:'hero'}]}])assert.throws(()=>validateDocument(input(patch),'news'));
  for(const patch of [{newsDate:''},{summary:''},{blocks:[]}])assert.throws(()=>validateNewsPublication(validateDocument(input(patch),'news')));
  assert.doesNotThrow(()=>validateDocument(input({blocks:[]}), 'news'),'empty drafts are allowed');
});
test('news drafts, previews and uploaded media remain private until publication and can be withdrawn',async t=>{
  const f=fixture();t.after(()=>f.close());const visitor=f.client(),admin=await owner(f);
  assert.equal((await visitor.call('/api/admin/documents','POST',input())).status,401);
  assert.equal((await admin.call('/api/admin/documents','POST',input(),{headers:{Origin:'https://evil.test'}})).status,403);
  for(const path of ['/news','/news/','/news.html'])assert.equal((await visitor.call(path)).status,200);
  let doc=await create(admin);assert.equal(doc.kind,'news');assert.equal((await visitor.call('/api/news')).data.total,0);
  assert.equal((await visitor.call('/api/news/studio-story')).status,404);assert.equal((await visitor.call('/news/studio-story')).status,404);
  assert.equal((await visitor.call(`/preview/news/${doc.id}`)).status,401);assert.equal((await admin.call(`/preview/news/${doc.id}`)).status,200);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5+9XcAAAAASUVORK5CYII=','base64');
  const cover=(await admin.call('/api/admin/upload','POST',{name:'news-cover.png',data:png.toString('base64')})).data.media.url;
  doc=(await admin.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,cover})).data.document;assert.equal((await visitor.call(cover)).status,404);
  doc=await action(admin,doc,'publish');
  const feed=(await visitor.call('/api/news')).data;assert.equal(feed.total,1);assert.equal(feed.items[0].cover,cover);assert.equal(feed.items[0].blocks,undefined);
  assert.equal((await visitor.call('/news/studio-story')).status,200);assert.equal((await visitor.call('/news/studio-story/','HEAD')).status,200);assert.equal((await visitor.call(cover)).status,200);
  const publicArticle=(await visitor.call('/api/news/studio-story')).data.article;assert.equal(publicArticle.newsAuthor,'MSGSTUDIO');assert.equal(publicArticle.blocks[0].text,input().blocks[0].text);
  const original=doc;doc=(await admin.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,title:'편집 중인 비공개 제목',summary:'편집 중인 비공개 요약'})).data.document;
  assert.equal((await visitor.call('/api/news/studio-story')).data.article.title,original.title);
  assert.equal((await admin.call(`/api/admin/documents/${doc.id}`,'PUT',original)).status,409);
  f.restart();assert.equal((await visitor.call('/api/news')).data.total,1);
  doc=await action(admin,doc,'unpublish');assert.equal((await visitor.call('/api/news')).data.total,0);assert.equal((await visitor.call(cover)).status,404);assert.equal((await visitor.call('/news/studio-story')).status,404);
  doc=await action(admin,doc,'archive');doc=await action(admin,doc,'restore');assert.equal(doc.hasPublished,false);assert.equal((await visitor.call('/api/news')).data.total,0);
});
test('news publication rejects incomplete articles and cannot bypass the stored document kind',async t=>{
  const f=fixture();t.after(()=>f.close());const admin=await owner(f);let doc=await create(admin,{summary:'',blocks:[]});
  assert.equal((await admin.call(`/api/admin/documents/${doc.id}/publish`,'POST',{version:doc.version})).status,422);
  assert.equal((await admin.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,kind:'page',blocks:[{id:'escape',type:'projects'}]})).status,422);
  assert.equal((await f.client().call('/api/news')).data.total,0);
});
test('news search, classification, tags, sorting, pagination and related articles use published news only',()=>{
  const documents=Array.from({length:12},(_,index)=>({...validateDocument(input({slug:'story-'+index,title:'소식 '+index,newsDate:'2026-11-'+String(index+1).padStart(2,'0'),newsCategory:index%2?'Design':'Studio',newsTags:index%2?['디자인']:['로컬']}),'news'),id:'doc-'+index,kind:'news',publishedAt:index}));
  documents.push({...documents[0],id:'project',kind:'project'});
  const first=newsFeed(documents,new URLSearchParams());assert.equal(first.total,12);assert.equal(first.items.length,9);assert.equal(first.items[0].slug,'story-11');
  const second=newsFeed(documents,new URLSearchParams('page=2'));assert.equal(second.items.length,3);assert.equal(new Set([...first.items,...second.items].map(doc=>doc.id)).size,12);
  const selected=newsFeed(documents,new URLSearchParams('category=Design&tag=디자인&sort=oldest'));assert.equal(selected.total,6);assert.equal(selected.items[0].slug,'story-1');assert.equal(selected.counts.Studio,0);
  assert.equal(newsFeed(documents,new URLSearchParams('q=소식+11')).total,1);assert.equal(newsFeed(documents,new URLSearchParams('tag=없음')).total,0);
  for(const value of ['page=0','page=NaN','page=1.5','category=Unknown','sort=views','q='+('x'.repeat(121))])assert.throws(()=>newsFeed(documents,new URLSearchParams(value)));
  const article=newsArticle(documents,'story-10');assert.equal(article.previous.slug,'story-9');assert.equal(article.next.slug,'story-11');assert.ok(article.related.every(doc=>doc.newsCategory==='Studio'));
  assert.equal(newsArticle(documents,'not-found'),null);
});
test('news editor, cards and article escape untrusted text and preserve media validation',()=>{
  const attack='\"><img src=x onerror=alert(1)><script>alert(2)</script>',doc={...input({title:attack,summary:attack,newsAuthor:attack,newsTags:[attack],cover:'javascript:alert(1)',blocks:[{id:'body',type:'text',heading:attack,text:attack,theme:'white',align:'left'}]}),id:attack,kind:'news'};
  const html=[newsSettings(doc),newsEditor({doc,selectedBlock:'body',dirty:true,device:'desktop',badge:'',inspector:''}),newsList([doc],()=>''),renderNewsArticle(doc),newsCard(doc)].join('');
  assert.doesNotMatch(html,/<script>|<img src=x|src="javascript:|onerror=alert\(1\)>/);assert.match(html,/&lt;script&gt;/);assert.match(html,/data-action="publish"/);
});
