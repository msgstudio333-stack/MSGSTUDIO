import assert from 'node:assert/strict';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { siteFiles, studioFiles } from './files.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),dist=resolve(root,'.generated/public');
async function files(dir,prefix=''){
  const output=[];
  for(const item of await readdir(dir)){const name=prefix+item,info=await lstat(resolve(dir,item));assert.ok(!info.isSymbolicLink(),`심볼릭 링크는 배포하지 않습니다: ${name}`);if(info.isDirectory())output.push(...await files(resolve(dir,item),name+'/'));else output.push(name);}
  return output;
}
assert.deepEqual((await files(dist)).sort(),[...siteFiles,...studioFiles].sort(),'허용한 공개 파일만 포함해야 합니다.');
for(const file of siteFiles){
  const originalPath=existsSync(resolve(root,'..','index.html'))?resolve(root,'..',file):resolve(root,'site',file);
  const original=await readFile(originalPath),copied=await readFile(resolve(dist,file));
  if(file==='index.html')assert.equal(copied.toString(),original.toString().replace('<head>','<head>\n    <meta name="robots" content="noindex, nofollow, noarchive" />'));
  else assert.ok(original.equals(copied),`원본 화면 파일이 일치해야 합니다: ${file}`);
}
for(const file of siteFiles){
  const content=await readFile(resolve(dist,file),'utf8');
  assert.doesNotMatch(content,/127\.0\.0\.1|localhost|msgstudio-admin-review|studio\.sqlite|auth\.key|msg_session|msg_challenge|msgstudio333@gmail\.com/i,`비공개 정보가 없어야 합니다: ${file}`);
}
const html=await readFile(resolve(dist,'index.html'),'utf8'),ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
const publicPages=['/admin/','https://msgstudio.workspace-478582.chatgpt.site/admin/','/about/','/content/','/goods/','/news/','/contact/','/contact/inquiry/'];
const contentHTML=await readFile(resolve(dist,'tasty-content.html'),'utf8');
const contentIds=new Set([...contentHTML.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
const goodsHTML=await readFile(resolve(dist,'tasty-goods.html'),'utf8');
const goodsIds=new Set([...goodsHTML.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
function publicPage(url){if(publicPages.includes(url)||url==='/admin/#news')return true;if(/^\/news\/\?category=(Studio|Design|Content|Goods)$/.test(url))return true;return (url.startsWith('/content/#')&&contentIds.has(url.slice('/content/#'.length)))||(url.startsWith('/goods/#')&&goodsIds.has(url.slice('/goods/#'.length)));}
function fragmentID(fragment){const [id,query]=fragment.split('?');if(query!==undefined)assert.ok(id==='design'&&/^category=(BX|UX|Web|CIP|Video|Package)$/.test(query),`디자인 분야 주소: ${fragment}`);return id;}
const projectSlugs=new Set([...html.matchAll(/\bdata-slug="([^"]+)"/g)].map(m=>m[1]));
for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g)){
  if(m[1].startsWith('#design/'))assert.ok(projectSlugs.has(m[1].slice('#design/'.length)),`프로젝트 상세 주소: ${m[1]}`);
  else if(m[1].startsWith('#'))assert.ok(ids.has(fragmentID(m[1].slice(1))),`내부 링크 대상: ${m[1]}`);
  else assert.ok(siteFiles.includes(m[1])||studioFiles.includes(m[1].replace(/^(?:\/|msgstudio-review-site\/studio\/)/,''))||publicPage(m[1]),`외부·비공개 파일 참조 금지: ${m[1]}`);
}
const about=await readFile(resolve(dist,'about.html'),'utf8'),aboutIds=new Set([...about.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
for(const [,url] of about.matchAll(/(?:src|href)="([^"]+)"/g)){
  if(url.startsWith('#'))assert.ok(aboutIds.has(url.slice(1)),`About 내부 링크 대상: ${url}`);
  else if(url.startsWith('/#'))assert.ok(ids.has(fragmentID(url.slice(2))),`About에서 홈으로 연결되는 대상: ${url}`);
  else assert.ok(siteFiles.includes(url.replace(/^\//,''))||studioFiles.includes(url.replace(/^(?:\/|msgstudio-review-site\/studio\/)/,''))||publicPage(url),`About 공개 파일 참조: ${url}`);
}
for(const file of ['contact.html','inquiry.html','tasty-content.html','tasty-goods.html','news.html']){
  const page=await readFile(resolve(dist,file),'utf8'),pageIds=new Set([...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  for(const [,url] of page.matchAll(/(?:src|href)="([^"]+)"/g)){
    if(url.startsWith('#'))assert.ok(pageIds.has(url.slice(1)),`${file} 내부 링크: ${url}`);
    else if(url.startsWith('/#'))assert.ok(ids.has(fragmentID(url.slice(2))),`${file} 홈 링크: ${url}`);
    else assert.ok(siteFiles.includes(url.replace(/^\//,''))||studioFiles.includes(url.replace(/^(?:\/|msgstudio-review-site\/studio\/)/,''))||publicPage(url),`${file} 공개 파일 참조: ${url}`);
  }
}
assert.ok(!ids.has('contact'),'홈 Contact 영역은 별도 페이지로 이동해야 합니다.');
assert.ok(ids.has('home'));
assert.equal(projectSlugs.size,7);
for(const slug of projectSlugs)for(const suffix of ['','-hover'])assert.ok(siteFiles.includes(`assets/work-${slug}${suffix}.svg`));
const indexRows=[...html.matchAll(/<a class="work-index-row" href="#design\/([^"]+)"><img class="work-index-thumb" src="([^"]+)"/g)];
assert.deepEqual(new Set(indexRows.map(row=>row[1])),projectSlugs,'프로젝트 인덱스와 상세 목록이 일치해야 합니다.');
assert.equal(indexRows.length,projectSlugs.size,'프로젝트 인덱스에 중복이나 누락이 없어야 합니다.');
for(const [,slug,cover] of indexRows)assert.equal(cover,`assets/work-${slug}.svg`,'인덱스 행에 해당 프로젝트 커버가 연결되어야 합니다.');
const manifest=JSON.parse(await readFile(resolve(root,'.openai/hosting.json'),'utf8'));
assert.equal(manifest.project_id,'appgprj_6ad8395b80cc8191940fe70ac9c09eef');assert.equal(manifest.static,undefined);assert.equal(manifest.d1,'DB');assert.equal(manifest.r2,'BUCKET');
assert.deepEqual((await files(resolve(root,'dist'))).sort(),['.openai/hosting.json','server/index.js']);
const worker=await readFile(resolve(root,'dist/server/index.js'),'utf8');assert.doesNotMatch(worker,/studio\.sqlite|BEGIN (?:RSA |EC )?PRIVATE KEY|MSG_PREVIEW_AUTH|Local-test-only|Test administrator|\/Users\/|\/__dev\/(?:live\.js|events)/);
console.log(`검증 통과: 공개 파일 ${siteFiles.length+studioFiles.length}개, 홈페이지 원본 일치, 비공개 데이터 미포함, Design·관리자 로그인 연결 정상.`);
