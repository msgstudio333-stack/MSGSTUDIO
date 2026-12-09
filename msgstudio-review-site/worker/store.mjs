import { seedDocuments, seedMenus } from './model.mjs';
export function cloudStore(db){
  const query=(sql,...values)=>db.prepare(sql).bind(...values);
  const one=(sql,...values)=>query(sql,...values).first();
  const all=async(sql,...values)=>(await query(sql,...values).all()).results;
  const run=(sql,...values)=>query(sql,...values).run();
  async function initialize(){
    // Seed product content separately from schema-only migrations. A D1 batch
    // is atomic; the menus marker makes initialization safe across isolates.
    const statements=seedDocuments().map((doc,index)=>query("INSERT INTO documents(id,kind,data,published,updated,published_at,position) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key='menus')",doc.id,doc.kind,JSON.stringify(doc.data),JSON.stringify(doc.data),Date.now(),Date.now(),index));
    statements.push(query("INSERT INTO settings(key,data) VALUES('menus',?) ON CONFLICT(key) DO NOTHING",JSON.stringify(seedMenus)));
    statements.push(query("INSERT INTO settings(key,data) SELECT 'menus-before-business-v1',data FROM settings WHERE key='menus' AND NOT EXISTS(SELECT 1 FROM settings WHERE key='business-menu-v1') ON CONFLICT(key) DO NOTHING"));
    statements.push(query("UPDATE settings SET data=?,version=version+1 WHERE key='menus' AND data<>? AND NOT EXISTS(SELECT 1 FROM settings WHERE key='business-menu-v1')",JSON.stringify(seedMenus),JSON.stringify(seedMenus)));
    statements.push(query("INSERT INTO settings(key,data) VALUES('business-menu-v1','true') ON CONFLICT(key) DO NOTHING"));
    await db.batch(statements);
  }
  async function documents(includeArchived=false){return (await all(`SELECT * FROM documents ${includeArchived?'':'WHERE archived=0'} ORDER BY position,id`)).map(row=>({...JSON.parse(row.data),id:row.id,kind:row.kind,version:row.version,hasPublished:!!row.published,publishedAt:row.published_at,updatedAt:row.updated,archived:!!row.archived}));}
  async function publicDocuments(){const seeds=new Map(seedDocuments().map(doc=>[doc.id,JSON.stringify(doc.data)]));return (await all('SELECT id,kind,published,published_at FROM documents WHERE archived=0 AND published IS NOT NULL ORDER BY position,id')).map(row=>({...JSON.parse(row.published),id:row.id,kind:row.kind,publishedAt:row.published_at,customized:seeds.get(row.id)!==row.published}));}
  async function menus(){const row=await one("SELECT * FROM settings WHERE key='menus'");return {items:JSON.parse(row.data),version:row.version};}
  return {db,query,one,all,run,initialize,documents,publicDocuments,menus};
}
