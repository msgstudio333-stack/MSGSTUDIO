import { readFile, writeFile, copyFile, mkdir, rm, lstat } from 'node:fs/promises';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { siteFiles, studioFiles } from './files.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),source=resolve(root,'site'),original=resolve(root,'..'),client=resolve(root,'.generated/public'),dist=resolve(root,'dist');
// Retain editable public source in this checkout as well as the parent workspace.
// A clean remote checkout can therefore rebuild without local sibling folders.
if(existsSync(resolve(original,'index.html'))){
  for(const file of siteFiles){await mkdir(dirname(resolve(source,file)),{recursive:true});await copyFile(resolve(original,file),resolve(source,file));}
}
await rm(client,{recursive:true,force:true});await mkdir(client,{recursive:true});
const assets={};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
async function add(file,path){if(!(await lstat(path)).isFile())throw Error(`일반 파일만 배포합니다: ${file}`);let data=await readFile(path);if(file==='index.html')data=Buffer.from(data.toString().replace('<head>','<head>\n    <meta name="robots" content="noindex, nofollow, noarchive" />'));await mkdir(dirname(resolve(client,file)),{recursive:true});await writeFile(resolve(client,file),data);assets[`/${file}`]=[types[extname(file)],data.toString('base64')];}
for(const file of siteFiles)await add(file,resolve(source,file));
for(const file of studioFiles)await add(file,resolve(root,'studio',file));
assets['/robots.txt']=['text/plain; charset=utf-8',Buffer.from('User-agent: *\nDisallow: /\n').toString('base64')];
await writeFile(resolve(root,'.generated/assets.json'),JSON.stringify(assets));
const manifest=JSON.parse(await readFile(resolve(root,'.openai/hosting.json'),'utf8'));
if(manifest.static||manifest.d1!=='DB'||manifest.r2!=='BUCKET')throw Error('Worker와 저장소 구성을 확인해 주세요.');
const cryptoImport="import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';\nimport { Buffer } from 'node:buffer';\n";
let output=cryptoImport+`const EMBEDDED_ASSETS=${JSON.stringify(assets)};\n`;
for(const file of ['studio/shared/media-utils.js',...['model','store','security','media','site-content','navigation','inquiry-mail','inquiries','news','app'].map(name=>`worker/${name}.mjs`)])output+=(await readFile(resolve(root,file),'utf8')).replace(/^import .+;\r?\n/gm,'').replace(/\bexport (?=(?:async )?(?:const|function|class)\b)/g,'')+'\n';
await rm(dist,{recursive:true,force:true});await mkdir(resolve(dist,'server'),{recursive:true});await mkdir(resolve(dist,'.openai'),{recursive:true});
await writeFile(resolve(dist,'server/index.js'),output);await copyFile(resolve(root,'.openai/hosting.json'),resolve(dist,'.openai/hosting.json'));
console.log(`Worker 빌드 완료: 공개 파일 ${Object.keys(assets).length}개를 명시적으로 포함했습니다. 관리자 데이터와 인증 비밀값은 포함하지 않습니다.`);
