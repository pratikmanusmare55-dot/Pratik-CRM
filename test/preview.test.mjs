import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from '../server.mjs';
import {PreviewStore,PreviewAuth} from '../lib/preview-store.mjs';
import net from 'node:net';
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port}
async function launch(path,run){
 const store=new PreviewStore(path);const port=await freePort(),url='http://127.0.0.1:'+port,s=createServer({preview:true,live:{auth:new PreviewAuth(store),store,origin:url}});
 await new Promise(r=>s.listen(port,'127.0.0.1',r));
 try{await run(url,store)}finally{await new Promise(r=>s.close(r));store.close()}
}
function client(url){
 let cookie='';
 return async(path,method='GET',body,origin=url)=>{
  const r=await fetch(url+path,{method,headers:{Cookie:cookie,Origin:origin,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  for(const c of r.headers.getSetCookie()){assert.match(c,/pratik_preview_session=/);cookie=c.split(';')[0]}
  return{status:r.status,headers:r.headers,data:r.headers.get('content-type')?.startsWith('image/')?Buffer.from(await r.arrayBuffer()):await r.json().catch(()=>null)}
 }
}
test('persistent no-credential preview runs real CRUD and local automation across restarts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pratik-preview-')),path=join(dir,'db.sqlite');let id,projectId,taskId,mediaId;
 try{
 await launch(path,async(url,store)=>{
  const c=client(url);
  assert.equal((await c('/api/config')).data.preview,true);
  assert.equal((await c('/api/config')).data.liveAuthentication,false);
  assert.equal((await c('/api/summary')).status,401);
  assert.equal((await c('/api/login','POST',{email:'test@example.test',password:'throwaway'})).status,403);
  assert.equal((await c('/api/preview/start','POST',{role:'owner'},'http://other.test')).status,403);
  assert.equal((await c('/api/preview/start','POST',{role:'owner'})).data.step,'ready');
  const member=(await c('/api/team')).data.rows.find(x=>x.role==='employee');
  const created=await c('/api/records/inquiries','POST',{payload:{company:'Fictional Persistence Test',contact:'Test',service:'CRM',source:'Website',status:'Qualified'},assigned_user:member.user_id});assert.equal(created.status,200);id=created.data.id;
  assert.ok((await c('/api/records/runs')).data.rows.length);
  const conversion=await c('/api/records/inquiries/'+id+'/convert','POST',{});assert.equal(conversion.status,200);
  const repeat=await c('/api/records/inquiries/'+id+'/convert','POST',{});assert.equal(repeat.data.id,conversion.data.id);
  const project=await c('/api/records/projects','POST',{payload:{name:'Persistent project',clientId:conversion.data.id,status:'Planning'},assigned_user:member.user_id});projectId=project.data.id;
  const task=await c('/api/records/tasks','POST',{payload:{name:'Persistent task',projectId,priority:'Normal',status:'Pending'},assigned_user:member.user_id});taskId=task.data.id;
  const invoice=await c('/api/records/invoices','POST',{payload:{projectId,issued:'2026-12-17',due:'2027-01-01',amount:50000,status:'Issued'}});assert.equal(invoice.status,200);
  assert.equal((await c('/api/records/payments','POST',{payload:{invoiceId:invoice.data.id,amount:60000,date:'2026-12-17',method:'Bank transfer'}})).status,409);
  assert.equal((await c('/api/records/payments','POST',{payload:{invoiceId:invoice.data.id,amount:25000,date:'2026-12-17',method:'Bank transfer'}})).status,200);
  assert.equal((await c('/api/records/invoices/'+invoice.data.id,'PATCH',{version:invoice.data.version,payload:{...invoice.data.payload,status:'Cancelled'}})).status,409);
  const base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7ZndcAAAAASUVORK5CYII=';
  assert.equal((await c('/api/media/upload','POST',{name:'not-image.svg',mime:'image/svg+xml',base64})).status,422);
  const image=await c('/api/media/upload','POST',{name:'fictional.png',mime:'image/png',base64,alt:'Fictional test image'});assert.equal(image.status,200);mediaId=image.data.id;
  const dl=await c('/api/media/'+mediaId+'/download');assert.equal(dl.status,200);assert.match(dl.headers.get('content-disposition'),/attachment/);assert.equal(dl.data.toString('base64'),base64);
  assert.equal((await c('/api/profile','PATCH',{name:'Pratik Preview Updated'})).status,200);
 });
 await launch(path,async(url)=>{
  const c=client(url);await c('/api/preview/start','POST',{role:'owner'});
  assert.equal((await c('/api/records/inquiries/'+id)).data.payload.status,'Converted');
  assert.equal((await c('/api/profile')).data.name,'Pratik Preview Updated');
  assert.equal((await c('/api/records/projects/'+projectId)).status,200);
  assert.equal((await c('/api/media/'+mediaId+'/download')).status,200);
  const employee=client(url);await employee('/api/preview/start','POST',{role:'employee'});
  const task=(await employee('/api/records/tasks/'+taskId)).data;
  assert.equal((await employee('/api/records/tasks/'+taskId,'PATCH',{version:task.version,payload:{status:'Completed'}})).status,200);
  assert.equal((await employee('/api/records/invoices')).status,403);
  assert.equal((await employee('/api/devices')).status,403);
  assert.equal((await employee('/api/media/'+mediaId+'/download')).status,403);
  const partner=client(url);await partner('/api/preview/start','POST',{role:'partner'});
  assert.equal((await partner('/api/records/inquiries/'+id)).status,404);
 });
 }finally{await rm(dir,{recursive:true,force:true})}
});
