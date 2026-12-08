import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';

const syncError=(status,message)=>Object.assign(new Error(message),{status});
async function command(root,args){
  await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{cwd:root,stdio:['ignore','pipe','pipe']});
    let output='';
    const collect=data=>{output=(output+data.toString()).slice(-4000);};
    child.stdout.on('data',collect);child.stderr.on('data',collect);
    child.once('error',reject);
    child.once('exit',code=>code===0?resolve():reject(Error('검증 실패: '+output)));
  });
}
export async function prepareSharedFiles(root,files,paths){
  if(paths.some(path=>!files.has(path)))throw Error('새 파일은 먼저 코드 배포가 필요합니다.');
  async function fingerprint(){return createHash('sha256').update(Buffer.concat(await Promise.all(paths.map(path=>readFile(files.get(path)))))).digest('hex');}
  const before=await fingerprint();
  await command(root,['scripts/build.mjs']);
  await command(root,['scripts/check.mjs']);
  const tests=(await readdir(resolve(root,'tests'))).filter(name=>name.endsWith('.test.mjs')).sort();
  await command(root,['--test',...tests.map(name=>'tests/'+name)]);
  if(before!==await fingerprint())throw syncError(409,'검사 중 파일이 다시 저장되었습니다. 최신 파일로 다시 검사합니다.');
  const generated=JSON.parse(await readFile(resolve(root,'.generated/assets.json'),'utf8'));
  return paths.map(path=>({path,content:Buffer.from(generated[path][1],'base64').toString()}));
}

export function createShareSync({origin,root,files,fetcher=fetch,prepare=paths=>prepareSharedFiles(root,files,paths),delay=1500}){
  const target=new URL(origin);
  if(target.protocol!=='https:'||target.origin!==origin)throw Error('공유 사이트의 정확한 HTTPS 주소가 필요합니다.');
  const state={connected:false,busy:false,pending:false,phase:'연결 대기',lastSyncedAt:null,error:null,origin};
  let session='',timer,running,closed=false,epoch=0;
  async function remote(path,method='GET',body,authenticated=true){
    const response=await fetcher(origin+path,{method,headers:{'Origin':origin,'X-MSGSTUDIO':'studio',...(body?{'Content-Type':'application/json'}:{}),...(authenticated&&session?{'Cookie':session}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
    let data;try{data=await response.json();}catch{throw Error('공유 사이트 응답을 확인하지 못했습니다.');}
    if(!response.ok){
      if(response.status===401&&authenticated){session='';state.connected=false;epoch++;}
      throw syncError(response.status,data.error??'공유 사이트 연결에 실패했습니다.');
    }
    return {data,response};
  }
  function snapshot(){return {...state};}
  function changed(paths){
    if(closed||!paths.some(path=>!path.startsWith('/admin/')&&/\.(html|css)$/.test(path)))return;
    state.pending=true;
    clearTimeout(timer);
    if(state.connected&&!state.busy)timer=setTimeout(()=>flush(),delay);
  }
  function flush(){
    if(running||closed||!session)return running;
    running=(async()=>{
      const connection=epoch;state.busy=true;state.pending=false;state.error=null;state.phase='파일 검사 중';
      try{
        const {data:info}=await remote('/api/admin/site-content');
        const prepared=await prepare(info.allowedPaths);
        if(closed||connection!==epoch)return;
        state.phase='공유 사이트에 반영 중';
        const {data:result}=await remote('/api/admin/site-content','PUT',{baseRevision:info.baseRevision,version:info.version,files:prepared});
        const {data:verified}=await remote('/api/admin/site-content');
        if(result.revision!==verified.revision)throw Error('다른 동기화가 반영되었습니다. 다시 확인해 주세요.');
        state.lastSyncedAt=Date.now();state.phase=result.unchanged?'최신 상태':'자동 반영 완료';
      }catch(error){
        state.error=error.message;state.phase=state.connected?'마지막 정상 화면 유지':'관리자 재연결 필요';
        if(error.status===409&&state.connected)state.pending=true;
      }finally{
        state.busy=false;
      }
    })().finally(()=>{
      running=undefined;
      if(state.pending&&state.connected&&!closed){clearTimeout(timer);timer=setTimeout(()=>flush(),delay);}
    });
    return running;
  }
  async function connect(email,password){
    if(state.connected)return snapshot();
    if(typeof email!=='string'||typeof password!=='string'||password.length>128)throw syncError(400,'이메일과 비밀번호를 확인해 주세요.');
    const {data,response}=await remote('/api/auth/login','POST',{email,password},false);
    if(data.stage!=='complete')throw syncError(409,'이 계정은 2단계 인증이 필요합니다. 현재 자동 연결은 비밀번호 전용 로그인에서 지원합니다.');
    const cookie=response.headers.getSetCookie().find(value=>/^msg_session=[a-f0-9]{64};/.test(value));
    if(!cookie)throw Error('관리자 세션을 발급받지 못했습니다.');
    session=cookie.split(';')[0];epoch++;state.connected=true;state.error=null;state.phase='검사 대기';
    changed(['/about.html']);return snapshot();
  }
  async function disconnect(){
    clearTimeout(timer);epoch++;state.pending=false;
    if(session){try{await remote('/api/auth/logout','POST',{});}catch{}}
    session='';state.connected=false;state.phase='연결 해제';return snapshot();
  }
  async function close(){closed=true;clearTimeout(timer);epoch++;if(running)await running;await disconnect();}
  const page=readFile(new URL('./share.html',import.meta.url));
  const script=readFile(new URL('./share-client.js',import.meta.url));
  async function serve(request,response){
    const path=new URL(request.url,'http://local').pathname;
    if(!['/share','/share/','/__dev/share.js','/__dev/share/status','/__dev/share/connect','/__dev/share/disconnect','/__dev/share/retry'].includes(path))return false;
    response.setHeader('Cache-Control','no-store');response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'");
    try{
      if(path==='/share'||path==='/share/'||path==='/__dev/share.js'){
        if(!['GET','HEAD'].includes(request.method))throw syncError(405,'지원하지 않는 요청입니다.');
        response.setHeader('Content-Type',path.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');
        response.end(request.method==='HEAD'?undefined:await (path.endsWith('.js')?script:page));return true;
      }
      response.setHeader('Content-Type','application/json; charset=utf-8');
      let result;
      if(path==='/__dev/share/status'&&request.method==='GET')result=snapshot();
      else if(request.method==='POST'){
        if(path.endsWith('/connect')){
          if(!(request.headers['content-type']??'').startsWith('application/json'))throw syncError(415,'JSON 요청이 필요합니다.');
          let body='',size=0;for await(const chunk of request){size+=chunk.length;if(size>4096)throw syncError(413,'입력값이 너무 깁니다.');body+=chunk.toString();}
          let input;try{input=JSON.parse(body);}catch{throw syncError(400,'입력값을 확인해 주세요.');}
          result=await connect(input.email,input.password);
        }else if(path.endsWith('/disconnect'))result=await disconnect();
        else if(path.endsWith('/retry')){changed(['/about.html']);result=snapshot();}
        else throw syncError(405,'지원하지 않는 요청입니다.');
      }else throw syncError(405,'지원하지 않는 요청입니다.');
      response.end(JSON.stringify(result));
    }catch(error){response.statusCode=error.status??500;response.setHeader('Content-Type','application/json; charset=utf-8');response.end(JSON.stringify({error:error.message}));}
    return true;
  }
  return {changed,flush,connect,disconnect,snapshot,serve,close};
}
