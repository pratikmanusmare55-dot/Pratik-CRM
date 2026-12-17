import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../server.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {allowedScreen,schemas} from '../public/model.js';
import {validatePayload} from '../lib/validate.mjs';
const owner=randomUUID(),partner=randomUUID(),employee=randomUUID(),workspace=randomUUID();
const origin='https://crm.test';
const digest=v=>createHash('sha256').update(v).digest('hex');
const ids={owner,partner,employee};
function fixture(){
 const members=Object.entries(ids).map(([role,id])=>({user_id:id,role,display_name:role,active:true}));
 const records=[],audits=[],devices=[],codes=new Map();
 const factor=randomUUID(),tokens=new Map();
 function token(id,aal){
  const t='mock.'+Buffer.from(JSON.stringify({sub:id,aal,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test-'+randomUUID();tokens.set(t,{id,factors:[{id:factor,factor_type:'totp',status:'verified'}]});return t
 }
 const auth={
  async signIn(email,password){assert.equal(password,'test-password');return{access_token:token(ids[email.split('@')[0]],'aal1')}},
  async user(t){if(!tokens.has(t))throw Error('Invalid test token');return tokens.get(t)},
  async challenge(){return{id:'test-challenge'}},
  async verify(t,id,c,code){assert.equal(code,'123456');return{access_token:token(tokens.get(t).id,'aal2')}},
  async logout(t){tokens.delete(t)},
 };
 const store={
  async member(id){return members.find(m=>m.user_id===id&&m.active)||null},
  async members(){return members},
  async device(user,token){return devices.find(d=>d.user_id===user&&d.token_hash===token&&!d.revoked_at)||null},
  async devices(id){return devices.filter(d=>d.user_id===id).map(({token_hash,...d})=>d)},
  async createCode(user,h){codes.set(h,user)},
  async redeemCode(user,h,token,label){if(codes.get(h)!==user)return false;codes.delete(h);devices.push({id:randomUUID(),user_id:user,token_hash:token,label,created_at:new Date().toISOString()});return true},
  async revokeDevice(user,id){const d=devices.find(d=>d.user_id===user&&d.id===id);if(d)d.revoked_at=new Date().toISOString();return d},
  async records(module,m){return records.filter(r=>r.workspace_id===workspace&&r.module===module&&!r.archived&&(m.role==='owner'||r.assigned_user===m.user_id))},
  async record(id){return records.find(r=>r.workspace_id===workspace&&r.id===id&&!r.archived)||null},
  async insert(module,payload,m,assigned_user){const r={id:randomUUID(),workspace_id:workspace,module,payload,created_by:m.user_id,assigned_user,reference:records.length+1,version:1,created_at:new Date().toISOString()};records.push(r);audits.push({action:'record_created',actor_id:m.user_id,target:r.id});return r},
  async update(id,version,fields){const r=records.find(r=>r.id===id&&r.version===version);assert.ok(r);Object.assign(r,fields,{version:version+1});return r},
  async audit(actor_id,action,target,detail){audits.push({actor_id,action,target,detail})},
  async audits(){return audits},
  async hasLinks(id){return records.some(r=>!r.archived&&Object.values(r.payload).includes(id))},
  async convertInquiry(r,m){const existing=records.find(c=>c.payload.inquiryId===r.id);if(existing)return existing;const c=await this.insert('clients',{company:r.payload.company,contact:r.payload.contact,inquiryId:r.id,status:'Active'},m,r.assigned_user);r.payload.status='Converted';r.version++;return c}
 };
 return{auth,store,records,codes,devices,members}
}
async function server(f,work,managed=false){
 const s=createServer({live:{auth:f.auth,store:f.store,origin,verifyManagedDesktop:async()=>managed}});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{await work('http://127.0.0.1:'+s.address().port)}finally{await new Promise(r=>s.close(r))}
}
function client(url){
 const jar=new Map();
 return async(path,method='GET',body,customOrigin=origin)=>{
  const r=await fetch(url+path,{method,headers:{Cookie:[...jar.entries()].map(([k,v])=>k+'='+v).join('; '),Origin:customOrigin,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  for(const c of r.headers.getSetCookie()){const [kv]=c.split(';'),i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));assert.match(c,/HttpOnly/);assert.match(c,/Secure/);assert.match(c,/SameSite=Strict/)}
  const data=await r.json().catch(()=>null);return{status:r.status,data,headers:r.headers}
 }
}
async function login(c,role){const a=await c('/api/login','POST',{email:role+'@example.test',password:'test-password'});assert.equal(a.status,200);assert.equal(a.data.step,'mfa');return await c('/api/mfa/verify','POST',{code:'123456'})}
const inquiry={company:'Example test',contact:'Test user',service:'Automation',source:'Website',status:'Qualified'};
test('all runtime definitions and role-specific route gates',async()=>{
 const manifest=JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../public/manifest.json',import.meta.url)));
 assert.equal(manifest.length,54);assert.ok(manifest.every(x=>allowedScreen('owner',x.id)||['DASH-02','DASH-03'].includes(x.id)));
 assert.equal(allowedScreen('employee','FIN-01'),false);
 assert.equal(allowedScreen('partner','MOB-01'),false);
 assert.throws(()=>validatePayload('projects',{name:'Project',clientId:'not-uuid',status:'Planning'}));
 assert.throws(()=>validatePayload('inquiries',{...inquiry,secret:'not allowed'}));
 assert.throws(()=>validatePayload('invoices',{projectId:randomUUID(),issued:'2026-02-31',due:'2026-03-01',amount:100,status:'Issued'}));
});
test('live runtime requires authentication + MFA + approved owner device, rejects cross-site writes',async()=>{
 const f=fixture();await server(f,async url=>{
  const c=client(url);
  assert.equal((await c('/api/records/inquiries')).status,401);
  assert.equal((await c('/screens/DASH-01.html')).status,404);
  const cross=await c('/api/login','POST',{email:'owner@example.test',password:'test-password'},'https://evil.test');assert.equal(cross.status,403);
  assert.equal((await c('/api/login','POST',{email:'owner@example.test',password:'test-password'})).data.step,'mfa');
  assert.equal((await c('/api/records/inquiries')).status,401);
  assert.equal((await c('/api/mfa/verify','POST',{code:'123456'})).data.step,'device');
  assert.equal((await c('/api/records/inquiries')).status,403);
  const code='test-code-12345678901234567890';f.codes.set(digest(code),owner);
  assert.equal((await c('/api/device/redeem','POST',{code,label:'Test browser'})).data.step,'ready');
  assert.equal((await c('/api/device/redeem','POST',{code,label:'Replay'})).status,403);
  assert.equal((await c('/api/records/inquiries')).status,200);
  assert.equal((await c('/api/records/inquiries','POST',{payload:{...inquiry,unknown:'x'}})).status,422);
  const created=await c('/api/records/inquiries','POST',{payload:inquiry,assigned_user:partner});assert.equal(created.status,200);
  const item=created.data;
  const converted=await c('/api/records/inquiries/'+item.id+'/convert','POST',{});assert.equal(converted.status,200);assert.equal(converted.data.payload.inquiryId,item.id);
  const project=await c('/api/records/projects','POST',{payload:{name:'Project',status:'Planning',clientId:converted.data.id},assigned_user:employee});assert.equal(project.status,200);
  const badLink=await c('/api/records/projects','POST',{payload:{name:'Project',status:'Planning',clientId:randomUUID()}});assert.equal(badLink.status,422);
  const updated=await c('/api/records/projects/'+project.data.id,'PATCH',{version:project.data.version,payload:{...project.data.payload,status:'In Progress'}});assert.equal(updated.data.version,2);
  assert.equal((await c('/api/records/projects/'+project.data.id,'PATCH',{version:1,payload:project.data.payload})).status,409);
  assert.equal((await c('/api/records/clients/'+converted.data.id,'DELETE',{version:converted.data.version})).status,409);
  assert.equal((await c('/api/audit')).status,200);
  assert.ok((await c('/api/summary')).data.data.projects.length);
  const generate=await c('/api/device/code','POST',{});assert.ok(generate.data.code.length>=20);
  const other=client(url);assert.equal((await login(other,'owner')).data.step,'device');
  assert.equal((await other('/api/device/redeem','POST',{code:generate.data.code,label:'Second device'})).data.step,'ready');
  const dev=(await c('/api/devices')).data.rows.find(d=>d.label==='Second device');
  assert.equal((await c('/api/devices/revoke','POST',{id:dev.id})).status,200);
  assert.equal((await other('/api/records/inquiries')).status,403);
  assert.equal((await c('/api/logout','POST',{})).status,200);
  assert.equal((await c('/api/records/inquiries')).status,401);
 })
});
test('partner and employee denied without verified managed desktop even with MFA',async()=>{
 const f=fixture();await server(f,async url=>{for(const role of ['partner','employee']){const c=client(url);const r=await login(c,role);assert.equal(r.data.step,'device');assert.equal((await c('/api/summary')).status,403);assert.equal((await c('/api/device/redeem','POST',{code:'test-code-12345678901234567890',label:'Fake desktop'})).status,403)}})
});
test('attested role permission tests: assigned scope, employee edit allowlist, finance denied',async()=>{
 const f=fixture(),ownerMember=await f.store.member(owner);
 const clientRecord=await f.store.insert('clients',{company:'Company',contact:'Person',status:'Active'},ownerMember,employee);
 const project=await f.store.insert('projects',{name:'Project',clientId:clientRecord.id,status:'Planning'},ownerMember,employee);
 const task=await f.store.insert('tasks',{name:'Assigned task',projectId:project.id,priority:'Normal',status:'Pending'},ownerMember,employee);
 await f.store.insert('tasks',{name:'Not assigned',projectId:project.id,priority:'Normal',status:'Pending'},ownerMember,partner);
 await server(f,async url=>{
  const c=client(url);assert.equal((await login(c,'employee')).data.step,'ready');
  assert.equal((await c('/api/records/tasks')).data.rows.length,1);
  assert.equal((await c('/api/records/invoices')).status,403);
  assert.equal((await c('/api/team')).status,403);
  assert.equal((await c('/api/records/tasks','POST',{payload:task.payload})).status,403);
  assert.equal((await c('/api/records/tasks/'+task.id,'PATCH',{version:1,payload:{name:'Unauthorized change'}})).status,403);
  assert.equal((await c('/api/records/tasks/'+task.id,'PATCH',{version:1,payload:{status:'Completed'}})).data.payload.status,'Completed');
  const p=client(url);assert.equal((await login(p,'partner')).data.step,'ready');
  assert.equal((await p('/api/records/tasks/'+task.id)).status,404);
  assert.equal((await p('/api/records/finance')).status,404);
  assert.equal((await p('/api/audit')).status,403);
 },true)
});
