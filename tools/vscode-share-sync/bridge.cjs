const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const REPOSITORY='msgstudio333-stack/MSGSTUDIO-OFFICIAL-SITE';
const PROJECT='appgprj_6ad8395b80cc8191940fe70ac9c09eef';
const ORIGIN='vscode://msgstudio.github-preview';
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
function createEditorBridge({root,allowed,port=4178,shareOrigin='http://127.0.0.1:4177'}){
  root=path.resolve(root);const paths=new Set(allowed);
  let lastWrite=null,queue=Promise.resolve();
  const fileFor=relative=>{
    if(!paths.has(relative)||!/\.(html|css)$/.test(relative))throw Object.assign(Error('HTML·CSS 허용 목록 밖의 파일입니다.'),{status:403});
    return path.join(root,relative);
  };
  async function source(relative){
    const file=fileFor(relative),stat=await fs.lstat(file);
    if(!stat.isFile()||stat.isSymbolicLink()||await fs.realpath(file)!==file)throw Object.assign(Error('일반 공개 파일만 연결할 수 있습니다.'),{status:403});
    return fs.readFile(file);
  }
  async function status(){
    const files=await Promise.all([...paths].map(async name=>({path:name,hash:digest(await source(name))})));
    let share;
    try{
      const response=await fetch(shareOrigin+'/__dev/share/status',{signal:AbortSignal.timeout(2000)});
      const s=await response.json();share={connected:s.connected,busy:s.busy,pending:s.pending,phase:s.phase,error:s.error,lastSyncedAt:s.lastSyncedAt};
    }catch{share={connected:false,phase:'자동 반영 서버(4177)를 실행해 주세요.'};}
    return {repository:REPOSITORY,project:PROJECT,root,files,lastWrite,share};
  }
  async function save(input){
    if(!input||typeof input.path!=='string'||typeof input.expectedHash!=='string')throw Object.assign(Error('파일 경로와 기준 해시가 필요합니다.'),{status:422});
    if(input.repository!==REPOSITORY)throw Object.assign(Error('연결된 GitHub 저장소가 다릅니다.'),{status:403});
    if(typeof input.content!=='string'||Buffer.byteLength(input.content)>256*1024||input.content.includes('\0'))throw Object.assign(Error('파일 내용 또는 용량을 확인해 주세요.'),{status:422});
    if(input.path.endsWith('.html')&&!/<html\b/i.test(input.content))throw Object.assign(Error('전체 HTML 문서가 필요합니다.'),{status:422});
    if(input.path.endsWith('.html')&&(!/<body\b/i.test(input.content)||!/<\/body>/i.test(input.content)))throw Object.assign(Error('HTML body 여닫는 태그를 확인해 주세요.'),{status:422});
    const current=await source(input.path),hash=digest(current),next=digest(input.content);
    if(next===hash)return {path:input.path,hash,changed:false};
    if(input.expectedHash!==hash)throw Object.assign(Error('로컬 파일도 변경되었습니다. 덮어쓰지 않았습니다. 연결 상태를 다시 확인해 주세요.'),{status:409});
    const file=fileFor(input.path),temp=file+'.msgstudio-'+crypto.randomUUID()+'.tmp';
    try{await fs.writeFile(temp,input.content,{flag:'wx',mode:0o600});await fs.rename(temp,file);}
    finally{await fs.rm(temp,{force:true});}
    lastWrite={path:input.path,hash:next,at:Date.now(),source:'VS Code GitHub'};
    return {path:input.path,hash:next,changed:true};
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(code,data)=>{res.statusCode=code;res.end(JSON.stringify(data));};
    try{
      const host=req.headers.host;
      if(host!=='127.0.0.1:'+server.address().port)throw Object.assign(Error('Loopback host only'),{status:403});
      if(req.headers.origin&&req.headers.origin!==ORIGIN)throw Object.assign(Error('Origin rejected'),{status:403});
      if(req.url==='/status'&&req.method==='GET'){send(200,await status());return;}
      if(req.url!=='/sync'||req.method!=='POST'){send(404,{error:'Not found'});return;}
      if(req.headers.origin!==ORIGIN||req.headers['x-msgstudio-editor']!=='1'||!req.headers['content-type']?.startsWith('application/json'))throw Object.assign(Error('Editor requests only'),{status:403});
      const chunks=[];let bytes=0;
      for await(const chunk of req){bytes+=chunk.length;if(bytes>1024*1024)throw Object.assign(Error('Request too large'),{status:413});chunks.push(chunk);}
      let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}
      const task=queue.then(()=>save(input));queue=task.catch(()=>{});send(200,await task);
    }catch(e){send(e.status??500,{error:e.message});}
  });
  return {server,status,save,start:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve(server.address().port));}),close:()=>new Promise(resolve=>server.close(resolve))};
}
module.exports={createEditorBridge,digest,REPOSITORY,PROJECT,ORIGIN};
if(require.main===module){
  (async()=>{
    const root=path.resolve(process.argv[2]??'');
    const manifest=JSON.parse(await fs.readFile(path.join(root,'msgstudio-review-site/.openai/hosting.json'),'utf8'));
    if(manifest.project_id!==PROJECT)throw Error('MSGSTUDIO 프로젝트 경로를 확인해 주세요.');
    const allowed=JSON.parse(await fs.readFile(path.join(__dirname,'allowlist.json'),'utf8'));
    const bridge=createEditorBridge({root,allowed});await bridge.start();
    process.stdout.write('MSGSTUDIO GitHub editor bridge ready on 127.0.0.1:4178\n');
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>bridge.close().then(()=>process.exit(0)));
  })().catch(e=>{process.stderr.write(e.message+'\n');process.exitCode=1;});
}
