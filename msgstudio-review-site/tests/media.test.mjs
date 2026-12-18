import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './cloud-fixture.mjs';
import { normalizeEmbedURL } from '../studio/shared/media-utils.js';
import { validateDocument } from '../worker/model.mjs';
import { renderDocument } from '../studio/shared/render.js';
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(80)]);
const webm=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.from('webm'),Buffer.alloc(80)]);
const headers={'Content-Type':'video/mp4','X-File-Name':encodeURIComponent('포트폴리오 영상.mp4')};
const document=(blocks)=>({kind:'project',title:'Motion portfolio',slug:'motion-portfolio',category:'Video',blocks});

test('embed normalization accepts share links and discards unsafe URLs and parameters',()=>{
  assert.equal(normalizeEmbedURL('https://youtu.be/abcdefghijk?t=12').src,'https://www.youtube-nocookie.com/embed/abcdefghijk?playsinline=1&rel=0&start=12');
  assert.equal(normalizeEmbedURL('https://www.youtube.com/shorts/abcdefghijk?redirect=https://evil.test').provider,'YouTube');
  assert.equal(normalizeEmbedURL('https://vimeo.com/123456789/abc123def4').src,'https://player.vimeo.com/video/123456789?h=abc123def4&dnt=1');
  assert.match(normalizeEmbedURL('https://www.figma.com/design/ABCdef123/File?node-id=1-2').src,/^https:\/\/embed\.figma\.com\/design\/ABCdef123\?embed-host=msgstudio&node-id=1-2$/);
  for(const url of ['javascript:alert(1)','data:text/html,test','http://youtube.com/watch?v=abcdefghijk','https://www.youtube.com.evil.test/watch?v=abcdefghijk','https://evil.test/','https://user:password@vimeo.com/123','https://player.vimeo.com:444/video/123','<iframe src="https://evil.test"></iframe>','https://www.figma.com/embed?url=https%3A%2F%2Fevil.test'])assert.equal(normalizeEmbedURL(url),null,url);
});

test('video and embed blocks validate options and render escaped, deferred content',()=>{
  const doc=validateDocument(document([{id:'motion',type:'video',src:'/media/abc-123.mp4',title:'<script>bad</script>',autoplay:true,muted:false,loop:true},{id:'external',type:'embed',url:'https://youtu.be/abcdefghijk',title:'<img onerror=bad>',caption:'A & B'}]));
  assert.equal(doc.blocks[0].muted,true);assert.equal(doc.blocks[0].loop,true);
  const html=renderDocument({...doc,kind:'project'});assert.match(html,/data-src="\/media\/abc-123.mp4"/);assert.match(html,/controls playsinline/);assert.match(html,/data-embed-load/);assert.doesNotMatch(html,/<iframe|<script>|<img onerror/);assert.match(html,/&lt;img onerror=bad&gt;/);
  assert.doesNotMatch(renderDocument({...doc,kind:'project'},[],'motion'),/<video|<iframe/,'editing does not start media downloads');
  assert.throws(()=>validateDocument(document([{id:'bad',type:'video',src:'https://evil.test/movie.mp4'}])));
  assert.throws(()=>validateDocument(document([{id:'bad',type:'embed',url:'https://evil.test/'}])));
  assert.throws(()=>validateDocument({...document([]),cover:'/media/abc-123.mp4'}));
});

test('raw uploads require MFA, check file signatures and enforce separate image/video limits',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers})).status,401);
  await f.enroll(c);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:Buffer.from('<script>bad</script>'),headers})).status,422);assert.equal(f.BUCKET.values.size,0);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers:{...headers,'Content-Length':String(50*1024*1024+1)}})).status,413);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers:{...headers,'Content-Type':'image/png','Content-Length':String(3*1024*1024+1)}})).status,413);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers:{...headers,'Content-Type':'text/html'}})).status,415);
  const result=await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers});assert.equal(result.status,201);assert.equal(result.data.media.mime,'video/mp4');assert.equal(result.data.media.name,'포트폴리오 영상.mp4');assert.equal(result.data.media.size,mp4.length);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:webm,headers:{...headers,'Content-Type':'video/webm','X-File-Name':'test.webm'}})).status,201);
  assert.equal((await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers:{...headers,Origin:'https://evil.test'}})).status,403);
});

test('video ranges respect draft privacy, publication and unpublication',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();await f.enroll(c);const visitor=f.client();
  const uploaded=await c.call('/api/admin/upload-file','POST',undefined,{raw:mp4,headers}),src=uploaded.data.media.url;
  assert.equal((await visitor.call(src)).status,404);assert.equal((await visitor.call(src,'GET',undefined,{headers:{Range:'bytes=0-7'}})).status,404);
  const ranged=await c.call(src,'GET',undefined,{headers:{Range:'bytes=4-11'}});assert.equal(ranged.status,206);assert.equal(ranged.headers.get('content-range'),`bytes 4-11/${mp4.length}`);assert.deepEqual(ranged.bytes,mp4.subarray(4,12));
  const suffix=await c.call(src,'GET',undefined,{headers:{Range:'bytes=-4'}});assert.deepEqual(suffix.bytes,mp4.subarray(-4));
  for(const range of ['bytes=999-','bytes=5-1','bytes=0-1,4-5','bytes=-0'])assert.equal((await c.call(src,'GET',undefined,{headers:{Range:range}})).status,416);
  const head=await c.call(src,'HEAD');assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(mp4.length));assert.equal(head.bytes.length,0);
  let doc=(await c.call('/api/admin/documents','POST',document([{id:'video',type:'video',src,loop:true},{id:'embed',type:'embed',url:'https://vimeo.com/123456789'}]))).data.document;
  assert.equal((await visitor.call('/api/site')).data.documents.some(d=>d.id===doc.id),false);
  doc=(await c.call(`/api/admin/documents/${doc.id}/publish`,'POST',{version:doc.version})).data.document;
  const published=(await visitor.call('/api/site')).data.documents.find(d=>d.id===doc.id);assert.equal(published.customized,true);assert.equal(published.blocks[0].src,src);
  assert.equal((await visitor.call(src,'GET',undefined,{headers:{Range:'bytes=0-'}})).status,206);
  await c.call(`/api/admin/documents/${doc.id}/unpublish`,'POST',{version:doc.version});assert.equal((await visitor.call(src)).status,404);
});

test('unpublished edits do not change the published customization state',async t=>{
  const f=fixture();t.after(()=>f.close());const c=f.client();await f.enroll(c);
  assert.equal((await c.call('/api/site')).data.documents.find(d=>d.id==='sweat-box').customized,false);
  let doc=(await c.call('/api/admin/state')).data.documents.find(d=>d.id==='sweat-box');
  doc=(await c.call(`/api/admin/documents/${doc.id}`,'PUT',{...doc,title:'Updated title'})).data.document;
  assert.equal((await c.call('/api/site')).data.documents.find(d=>d.id==='sweat-box').customized,false);
  await c.call(`/api/admin/documents/${doc.id}/publish`,'POST',{version:doc.version});assert.equal((await c.call('/api/site')).data.documents.find(d=>d.id==='sweat-box').customized,true);
});
