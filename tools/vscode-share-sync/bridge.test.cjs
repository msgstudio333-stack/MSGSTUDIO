const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),vm=require('node:vm');
const {createEditorBridge,digest,REPOSITORY,ORIGIN}=require('./bridge.cjs');
async function fixture(t){
  const root=await fs.mkdtemp('/private/tmp/msgstudio-editor-test-');
  await fs.writeFile(root+'/contact.html','<html><body>Original</body></html>');
  await fs.writeFile(root+'/contact.css','body{color:black}');
  const peer=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({connected:true,phase:'최신 상태'}));});
  await new Promise(r=>peer.listen(0,'127.0.0.1',r));
  const bridge=createEditorBridge({root,allowed:['contact.html','contact.css'],port:0,shareOrigin:'http://127.0.0.1:'+peer.address().port});
  const port=await bridge.start();t.after(async()=>{await bridge.close();await new Promise(r=>peer.close(r));await fs.rm(root,{recursive:true,force:true});});
  const endpoint='http://127.0.0.1:'+port;
  const send=(data,origin=ORIGIN)=>fetch(endpoint+'/sync',{method:'POST',headers:{Origin:origin,'X-MSGSTUDIO-Editor':'1','Content-Type':'application/json'},body:JSON.stringify(data)});
  return {root,bridge,endpoint,send};
}
test('only the intended repository and allowlisted public HTML/CSS can be synchronized',async t=>{
  const f=await fixture(t),old=await fs.readFile(f.root+'/contact.html','utf8');
  const input={repository:REPOSITORY,path:'contact.html',expectedHash:digest(old),content:'<html><body>안녕하세요</body></html>'};
  assert.equal((await f.send(input,'https://outside.test')).status,403);
  assert.equal((await f.send({...input,repository:'other/repository'})).status,403);
  for(const path of ['../contact.html','.env','auth.key','interaction_reference.mov','server.js'])
    assert.equal((await f.send({...input,path})).status,403);
  assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),old);
  const response=await f.send(input);assert.equal(response.status,200);
  assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),input.content);
  const status=await (await fetch(f.endpoint+'/status')).json();
  assert.equal(status.lastWrite.path,'contact.html');assert.equal(status.share.connected,true);
  assert.equal((await f.send({...input,expectedHash:digest(input.content)})).status,200);
});
test('conflicting local edits and incomplete or overlarge documents preserve the existing file',async t=>{
  const f=await fixture(t),old=await fs.readFile(f.root+'/contact.html','utf8');
  const input={repository:REPOSITORY,path:'contact.html',expectedHash:digest(old),content:'<html><body>remote</body></html>'};
  await fs.writeFile(f.root+'/contact.html','<html><body>local edit</body></html>');
  assert.equal((await f.send(input)).status,409);
  assert.equal((await f.send({...input,content:'<html><body>broken'})).status,422);
  assert.equal((await f.send({...input,content:'x'.repeat(262145)})).status,422);
  assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),'<html><body>local edit</body></html>');
  await fs.symlink(f.root+'/contact.css',f.root+'/linked.html');
  const other=createEditorBridge({root:f.root,allowed:['linked.html'],port:0});
  await assert.rejects(other.save({...input,path:'linked.html'}),/일반 공개 파일/);
});
test('chunked UTF-8 input is preserved and concurrent stale writes cannot overwrite each other',async t=>{
  const f=await fixture(t),old=await fs.readFile(f.root+'/contact.html','utf8');
  const content='<html><body>한글 원격 수정</body></html>';
  const bytes=Buffer.from(JSON.stringify({repository:REPOSITORY,path:'contact.html',expectedHash:digest(old),content}));
  const response=await new Promise((resolve,reject)=>{
    const req=http.request(f.endpoint+'/sync',{method:'POST',headers:{Origin:ORIGIN,'X-MSGSTUDIO-Editor':'1','Content-Type':'application/json'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
    req.on('error',reject);for(let i=0;i<bytes.length;i+=2)req.write(bytes.subarray(i,i+2));req.end();
  });
  assert.equal(response,200);assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),content);
  const input={repository:REPOSITORY,path:'contact.html',expectedHash:digest(content)};
  const result=await Promise.all([f.send({...input,content:'<html><body>A</body></html>'}),f.send({...input,content:'<html><body>B</body></html>'})]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
});
function uri(path,repo=REPOSITORY){return {scheme:'vscode-vfs',authority:'github',path:'/'+repo+(path?'/'+path:''),toString(){return 'vscode-vfs://github'+this.path;}};}
test('the VS Code virtual filesystem save event updates the bridge without a clone or Git commit',async t=>{
  const f=await fixture(t),source=await fs.readFile(__dirname+'/extension.cjs','utf8');
  const listeners={},documents=new Map([['contact.html','<html><body>Saved in GitHub workspace</body></html>'],['contact.css','body{color:black}']]);
  const errors=[],commands={},rootUri=uri('');
  const disposable=()=>({dispose(){}});
  const api={
    workspace:{
      workspaceFolders:[{uri:rootUri}],textDocuments:[],
      fs:{readFile:async file=>Buffer.from(documents.get(file.path.slice(rootUri.path.length+1)))},
      getConfiguration:()=>({get:name=>name==='localProjectPath'?f.root:process.execPath}),
      onDidSaveTextDocument:fn=>{listeners.save=fn;return disposable();},
      onDidChangeWorkspaceFolders:()=>disposable()
    },
    Uri:{joinPath:(base,name)=>uri(name),parse:s=>s},
    window:{
      createOutputChannel:()=>({...disposable(),append(){},appendLine(){},show(){}}),
      createStatusBarItem:()=>({...disposable(),show(){}}),
      showErrorMessage:message=>errors.push(message),registerUriHandler:()=>disposable()
    },
    StatusBarAlignment:{Left:1},
    commands:{registerCommand:(name,fn)=>{commands[name]=fn;return disposable();}},
    env:{openExternal(){}}
  };
  const mod={exports:{}};
  vm.runInNewContext(source.replace("http://127.0.0.1:4178",f.endpoint),{module:mod,exports:mod.exports,require:name=>name==='vscode'?api:require(name),Buffer,Promise,setTimeout,setInterval:()=>1,clearInterval(){},console});
  const context={extensionPath:__dirname,subscriptions:[]};
  await mod.exports.activate(context);t.after(()=>mod.exports.deactivate());
  assert.deepEqual(errors,[]);
  assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),documents.get('contact.html'));
  const edited='<html><body>Next save</body></html>';documents.set('contact.html',edited);
  listeners.save({uri:uri('contact.html'),getText:()=>edited});
  for(let i=0;i<40;i++){if(await fs.readFile(f.root+'/contact.html','utf8')===edited)break;await new Promise(r=>setTimeout(r,20));}
  assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),edited);
  listeners.save({uri:uri('contact.html','someone/else'),getText:()=>'<html><body>wrong repo</body></html>'});
  await new Promise(r=>setTimeout(r,30));assert.equal(await fs.readFile(f.root+'/contact.html','utf8'),edited);
});
