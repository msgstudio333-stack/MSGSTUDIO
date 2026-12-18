import http from 'node:http';
import { fixture } from '../tests/cloud-fixture.mjs';
import { createHandler } from '../worker/app.mjs';
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteFiles, studioFiles } from './files.mjs';
const live=process.argv.includes('--live'),port=live?Number(process.env.MSG_DEV_PORT??4177):4176;
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('MSG_DEV_PORT는 1024~65535 정수여야 합니다.');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const publicRoot=existsSync(resolve(root,'../index.html'))?resolve(root,'..'):resolve(root,'site');
const sourceFiles=new Map([
  ...siteFiles.map(file=>['/'+file,resolve(publicRoot,file)]),
  ...studioFiles.map(file=>['/'+file,resolve(root,'studio',file)])
]);
const dev=live?await (await import('./live-assets.mjs')).liveAssets(sourceFiles):null;
let share=null;
if(dev&&process.argv.includes('--legacy-sites-sync')&&existsSync(resolve(root,'.openai/share.json'))){
  const config=JSON.parse(readFileSync(resolve(root,'.openai/share.json'),'utf8'));
  if(config.project_id!==JSON.parse(readFileSync(resolve(root,'.openai/hosting.json'),'utf8')).project_id)throw Error('공유 대상 사이트 ID를 확인해 주세요.');
  share=(await import('./share-sync.mjs')).createShareSync({origin:config.origin,root,files:sourceFiles});
  dev.onChange(paths=>share.changed(paths));
}
const assets=dev?.assets??JSON.parse(readFileSync(new URL('../.generated/assets.json',import.meta.url),'utf8'));
const f=fixture(assets),handler=createHandler(assets);
if(process.env.MSG_REQUIRE_MFA!==undefined)f.env.MSG_REQUIRE_MFA=process.env.MSG_REQUIRE_MFA;
let previewCookie='';
if(process.env.MSG_PREVIEW_AUTH==='1'){const client=f.client();if(f.env.MSG_REQUIRE_MFA==='false')await f.login(client);else await f.enroll(client);previewCookie=[...client.jar].map(([key,value])=>`${key}=${value}`).join('; ');}
const local=`http://127.0.0.1:${port}`;
const server=http.createServer(async(req,res)=>{
  try{
    if(req.headers.host!==`127.0.0.1:${port}`||(req.headers.origin&&req.headers.origin!==local)){res.writeHead(403);res.end();return;}
    if(share&&await share.serve(req,res))return;
    if(dev?.serve(req,res))return;
    if(dev)await dev.refresh();
    const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,String(value));
    if(previewCookie)headers.set('cookie',previewCookie);
    headers.set('host',new URL(f.env.MSG_PUBLIC_ORIGIN).host);if(headers.get('origin')===local)headers.set('origin',f.env.MSG_PUBLIC_ORIGIN);
    const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>(req.url==='/api/admin/upload-file'?50:12)*1024*1024){res.writeHead(413);res.end();return;}chunks.push(chunk);}
    const request=new Request(new URL(req.url,f.env.MSG_PUBLIC_ORIGIN),{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})});
    const response=await handler.fetch(request,f.env);response.headers.forEach((value,key)=>{if(key!=='set-cookie')res.setHeader(key,value);});
    const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
    res.writeHead(response.status);res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('미리보기 오류');}
});
server.once('error',async error=>{await share?.close();dev?.close();f.close();console.error(error.code==='EADDRINUSE'?`${port} 포트가 사용 중입니다. 실행 중인 서버를 종료하거나 MSG_DEV_PORT를 바꿔 주세요.`:error.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>{
  console.log((live?'저장 시 자동 반영 개발 서버: ':'웹 관리자·푸터 미리보기: ')+local+' (일회용 테스트 저장소, 실제 계정과 무관)');
  if(live)console.log('HTML·CSS 편집 폴더: '+publicRoot+'\nAbout: '+local+'/about/');
  if(share)console.log('공유 사이트 자동 반영 연결: '+local+'/share/');
});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await share?.close();dev?.close();server.close(()=>{f.close();process.exit(0);});});
