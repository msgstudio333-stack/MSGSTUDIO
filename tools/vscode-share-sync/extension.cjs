const vscode=require('vscode');
const http=require('node:http');
const cp=require('node:child_process');
const path=require('node:path');
const crypto=require('node:crypto');
const REPO='msgstudio333-stack/MSGSTUDIO-OFFICIAL-SITE';
const LOCAL='http://127.0.0.1:4178';
const ORIGIN='vscode://msgstudio.github-preview';
let output,statusBar,child,contextRef,known=new Map(),chain=Promise.resolve(),polling=false,disposed=false,initializing;
function request(route,body){
  return new Promise((resolve,reject)=>{
    const bytes=body?Buffer.from(JSON.stringify(body)):null;
    const req=http.request(LOCAL+route,{method:bytes?'POST':'GET',headers:{Origin:ORIGIN,'X-MSGSTUDIO-Editor':'1',...(bytes?{'Content-Type':'application/json','Content-Length':bytes.length}:{})}},res=>{
      let data='';res.setEncoding('utf8');res.on('data',c=>data+=c);res.on('end',()=>{try{const value=JSON.parse(data);res.statusCode===200?resolve(value):reject(Error(value.error??'연결 실패'));}catch(e){reject(e);}});
    });
    req.on('error',reject);req.setTimeout(15000,()=>req.destroy(Error('연결 시간이 초과되었습니다.')));req.end(bytes);
  });
}
function folderFor(uri){
  return vscode.workspace.workspaceFolders?.find(folder=>folder.uri.scheme==='vscode-vfs'&&folder.uri.authority==='github'&&folder.uri.path.replace(/\/$/,'').toLowerCase()==='/'+REPO.toLowerCase()&&(!uri||uri.scheme===folder.uri.scheme&&uri.authority===folder.uri.authority&&uri.path.startsWith(folder.uri.path+'/')));
}
function relative(uri,folder){return uri.path.slice(folder.uri.path.length+1);}
function digest(text){return crypto.createHash('sha256').update(text).digest('hex');}
async function ensureBridge(){
  const config=vscode.workspace.getConfiguration('msgstudio.preview');
  const root=config.get('localProjectPath'),node=config.get('nodePath');
  let state;
  try{state=await request('/status');}
  catch{
    if(!child){
      child=cp.spawn(node,[path.join(contextRef.extensionPath,'bridge.cjs'),root],{shell:false,stdio:['ignore','pipe','pipe'],windowsHide:true});
      child.stdout.on('data',d=>output.append(d.toString()));child.stderr.on('data',d=>output.append(d.toString()));
      child.on('error',e=>output.appendLine('연결 서버 실행 실패: '+e.message));child.on('exit',()=>child=null);
    }
    for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,150));try{state=await request('/status');break;}catch{}}
  }
  if(!state)throw Error('GitHub 편집 연결 서버를 시작하지 못했습니다.');
  if(state.repository!==REPO||state.root!==root)throw Error('다른 프로젝트의 연결 서버가 실행 중입니다.');
  return state;
}
async function refresh(){
  if(polling||disposed||!folderFor())return;polling=true;
  try{
    const state=await ensureBridge();
    statusBar.text=state.share.connected?'$(sync) MSGSTUDIO 연결됨':'$(warning) MSGSTUDIO 관리자 연결 필요';
    statusBar.tooltip='GitHub 원격 HTML·CSS 저장 → 로컬 검사 → 공유 미리보기\n'+state.share.phase+(state.lastWrite?'\n최근 전달: '+state.lastWrite.path:'')+(state.share.error?'\n'+state.share.error:'');
  }catch(e){statusBar.text='$(warning) MSGSTUDIO 연결 확인';statusBar.tooltip=e.message;}
  finally{polling=false;}
}
async function syncFile(uri,text){
  const folder=folderFor(uri);if(!folder)return;
  const name=relative(uri,folder);
  if(!known.has(name))return;
  const content=text??Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
  if(digest(content)===known.get(name))return;
  const result=await request('/sync',{repository:REPO,path:name,content,expectedHash:known.get(name)});
  known.set(name,result.hash);output.appendLine('공유 검사 대상으로 전달: '+name);
  await refresh();
}
function enqueue(task){
  chain=chain.then(task).catch(e=>{output.appendLine('연결 오류: '+e.message);statusBar.text='$(warning) MSGSTUDIO 반영 오류';statusBar.tooltip=e.message;vscode.window.showErrorMessage('MSGSTUDIO: '+e.message);});
  return chain;
}
async function initialize(){
  const folder=folderFor();if(!folder)return;
  const state=await ensureBridge();
  if(!known.size)known=new Map(state.files.map(file=>[file.path,file.hash]));
  output.appendLine('원격 작업 공간: '+folder.uri.toString()+'\n대상: '+state.root+'\nGitHub 커밋은 별도이며 HTML·CSS 공유 미리보기만 자동 반영합니다.');
  // VS Code's filesystem provider includes saved, uncommitted GitHub edits.
  for(const name of known.keys()){
    const uri=vscode.Uri.joinPath(folder.uri,name),open=vscode.workspace.textDocuments.find(doc=>doc.uri.toString()===uri.toString());
    if(open?.isDirty)continue;
    await syncFile(uri,open?open.getText():undefined);
  }
  await refresh();
}
function activate(context){
  contextRef=context;output=vscode.window.createOutputChannel('MSGSTUDIO GitHub Preview');
  statusBar=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,10);statusBar.text='$(sync) MSGSTUDIO 연결 중';statusBar.command='msgstudio.preview.status';
  if(folderFor())statusBar.show();
  context.subscriptions.push(output,statusBar,
    vscode.workspace.onDidSaveTextDocument(doc=>{if(folderFor(doc.uri))enqueue(()=>syncFile(doc.uri,doc.getText()));}),
    vscode.workspace.onDidChangeWorkspaceFolders(()=>{if(folderFor()){statusBar.show();initializing=enqueue(initialize);}}),
    vscode.commands.registerCommand('msgstudio.preview.sync',()=>enqueue(initialize)),
    vscode.commands.registerCommand('msgstudio.preview.status',()=>{output.show();vscode.env.openExternal(vscode.Uri.parse('http://127.0.0.1:4177/share/'));}),
    vscode.window.registerUriHandler({handleUri:()=>enqueue(initialize)})
  );
  initializing=enqueue(initialize);
  const timer=setInterval(refresh,3000);context.subscriptions.push({dispose(){disposed=true;clearInterval(timer);if(child)child.kill();}});
  return initializing;
}
function deactivate(){disposed=true;if(child)child.kill();}
module.exports={activate,deactivate};
