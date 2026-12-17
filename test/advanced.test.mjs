import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../server.mjs';
import {PreviewStore,PreviewAuth} from '../lib/preview-store.mjs';
import {invoicePdf} from '../lib/pdf.mjs';
import {dashboardMetrics,financeMetrics,projectProgress,periodRange,monthlyRevenue} from '../public/analytics.js';
import {dayInZone} from '../lib/workflows.mjs';
import net from 'node:net';
const ownerId='11111111-1111-4111-8111-111111111111';
async function setup(fn){
 const store=new PreviewStore(),probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const origin='http://127.0.0.1:'+port,server=createServer({preview:true,live:{store,auth:new PreviewAuth(store),origin}});
 await new Promise(r=>server.listen(port,'127.0.0.1',r));
 function client(){let cookie='';return async(path,method='GET',body)=>{const r=await fetch(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:cookie,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});for(const c of r.headers.getSetCookie())cookie=c.split(';')[0];const type=r.headers.get('content-type')||'';return{status:r.status,headers:r.headers,data:type.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer())}}}
 try{await fn(client,store)}finally{await new Promise(r=>server.close(r));store.close()}
}
const login=(c,role)=>c('/preview/start','POST',{role});
const create=async(c,module,payload,assigned_user)=>{const r=await c('/records/'+module,'POST',{payload,assigned_user});assert.equal(r.status,200,JSON.stringify(r.data));return r.data};
test('related items: parent access, attachment signature, version checks, and author restrictions',async()=>setup(async(client)=>{
 const owner=client(),employee=client(),partner=client();await login(owner,'owner');await login(employee,'employee');await login(partner,'partner');
 const task=(await employee('/records/tasks')).data.rows[0];
 const path='/related/tasks/'+task.id;
 const item=await owner(path,'POST',{kind:'checklist',payload:{name:'Owner checklist',done:false}});assert.equal(item.status,200);
 assert.equal((await partner(path)).status,404);
 assert.equal((await employee(path+'/'+item.data.id,'PATCH',{version:1,payload:{name:'Changed name',done:true}})).status,403);
 assert.equal((await employee(path+'/'+item.data.id,'PATCH',{version:1,payload:{name:'Owner checklist',done:true}})).status,200);
 assert.equal((await owner(path+'/'+item.data.id,'PATCH',{version:1,payload:{name:'Old',done:false}})).status,409);
 assert.equal((await employee(path+'/'+item.data.id,'DELETE',{version:2})).status,403);
 const note=await employee(path,'POST',{kind:'comment',payload:{body:'Completed test'}});assert.equal(note.status,200);
 assert.equal((await employee(path,'POST',{kind:'milestone',payload:{name:'Invalid'}})).status,422);
 const pdf=invoicePdf({reference:1,payload:{amount:200,currency:'INR',issued:'2026-01-01',due:'2026-02-01',status:'Issued'}},{payload:{name:'Test'}},{payload:{company:'Example'}},[]);
 const file={base64:pdf.toString('base64'),mime:'application/pdf'};
 assert.equal((await owner(path,'POST',{kind:'attachment',payload:{name:'spoof.png'},file:{...file,mime:'image/png'}})).status,422);
 const saved=await owner(path,'POST',{kind:'attachment',payload:{name:'test.pdf'},file});assert.equal(saved.status,200);
 const download=await employee(path+'/'+saved.data.id+'/download');assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),'application/pdf');assert.deepEqual(download.data,pdf);
 assert.equal((await partner(path+'/'+saved.data.id+'/download')).status,404);
 const items=(await owner(path)).data;assert.ok(items.activity.some(a=>a.action==='related_item_created'));assert.equal(items.items.length,3);
 assert.equal((await owner(path+'/'+saved.data.id,'DELETE',{version:1})).status,200);assert.equal((await employee(path+'/'+saved.data.id+'/download')).status,404);
}));
test('finance documents and currency consistency; workspace settings are allowlisted and persistent',async()=>setup(async(client)=>{
 const owner=client(),employee=client();await login(owner,'owner');await login(employee,'employee');
 const setting=await create(owner,'settings',{name:'Default currency',value:'INR'});
 assert.equal((await owner('/records/settings','POST',{payload:{name:'Secret token',value:'not allowed'}})).status,422);
 assert.equal((await owner('/records/settings','POST',{payload:{name:'Default currency',value:'USD'}})).status,409);
 const project=(await owner('/records/projects')).data.rows[0];
 const view=await employee('/records/projects/'+project.id);assert.equal(view.status,200);assert.equal(Object.hasOwn(view.data.payload,'value'),false);
 const invoice=await create(owner,'invoices',{projectId:project.id,issued:'2026-01-01',due:'2026-01-30',status:'Issued',amount:500000});
 assert.equal(invoice.payload.currency,'INR');
 assert.equal((await owner('/records/payments','POST',{payload:{invoiceId:invoice.id,amount:100000,currency:'USD',date:'2026-01-15',method:'Cash'}})).status,422);
 const payment=await create(owner,'payments',{invoiceId:invoice.id,amount:100000,date:'2026-01-15',method:'Cash'});
 assert.equal(payment.payload.currency,'INR');
 assert.equal((await owner('/records/invoices/'+invoice.id,'PATCH',{version:invoice.version,payload:{...invoice.payload,currency:'USD'}})).status,409);
 const doc=await owner('/documents/invoice/'+invoice.id);assert.equal(doc.status,200);assert.match(doc.data.toString(),/^%PDF-1\.4/);assert.match(doc.data.toString(),/INR 4000\.00/);
 assert.equal((await owner('/documents/receipt/'+payment.id)).status,200);
 assert.equal((await employee('/documents/invoice/'+invoice.id)).status,403);
 assert.equal((await owner('/records/settings/'+setting.id,'PATCH',{version:1,payload:{name:'Workspace name',value:'Different'}})).status,422);
}));
test('workflow due checks are idempotent, condition-scoped and atomic; failed runs can retry',async()=>setup(async(client,store)=>{
 const owner=client();await login(owner,'owner');const project=(await owner('/records/projects')).data.rows[0];
 const task=await create(owner,'tasks',{name:'Unique overdue task',projectId:project.id,priority:'High',status:'Pending',due:'2000-01-01'});
 const good=await create(owner,'workflows',{name:'Overdue action',trigger:'Task overdue',action:'Create notification + follow-up task',conditionText:'Unique overdue task',status:'Enabled'});
 await create(owner,'workflows',{name:'Nonmatching rule',trigger:'Task overdue',action:'Create notification',conditionStatus:'Completed',status:'Enabled'});
 const m=store.member(ownerId),broken=store.insert('workflows',{name:'Broken',trigger:'Task overdue',action:'Invalid',conditionText:'Unique overdue task',status:'Enabled'},m,null);
 const first=await owner('/automation/run-due','POST',{});assert.equal(first.status,200);assert.deepEqual(first.data,{runs:2,failed:1});
 assert.deepEqual((await owner('/automation/run-due','POST',{})).data,{runs:0,failed:0});
 const runs=(await owner('/records/runs')).data.rows;const done=runs.find(r=>r.payload.workflowId===good.id);assert.equal(done.payload.status,'Success');assert.equal(done.payload.recordId,task.id);
 assert.equal((await owner('/records/tasks')).data.rows.filter(r=>r.payload.name==='Overdue action').length,1);
 const fail=runs.find(r=>r.payload.workflowId===broken.id);assert.equal(fail.payload.status,'Failed');
 await owner('/records/workflows/'+broken.id,'PATCH',{version:1,payload:{...broken.payload,action:'Create notification'}});
 const retry=await owner('/automation/retry','POST',{id:fail.id});assert.equal(retry.status,200,JSON.stringify(retry.data));assert.equal(retry.data.payload.status,'Success');
 assert.equal((await owner('/automation/retry','POST',{id:fail.id})).status,409);
}));
test('session revocation, profile preferences, disabled invitations, and role-change invalidation',async()=>setup(async(client)=>{
 const owner=client(),p=client(),e=client();await login(owner,'owner');await login(p,'partner');await login(e,'employee');
 const profile=(await owner('/profile','PATCH',{name:'Owner Preview',timezone:'UTC',notificationPreference:'Quiet'})).data;assert.equal(profile.timezone,'UTC');assert.equal(profile.notificationPreference,'Quiet');
 assert.equal((await owner('/profile','PATCH',{name:'Rename',timezone:'Europe/London'})).data.notificationPreference,'Quiet');
 assert.equal((await owner('/team/invite-status')).data.enabled,false);assert.equal((await owner('/team/invite','POST',{})).status,403);
 const sessions=(await owner('/sessions')).data.rows;assert.equal(sessions.length,3);assert.ok(sessions.every(x=>x.id&&!Object.hasOwn(x,'token')));assert.equal((await p('/sessions')).status,403);
 const partner=sessions.find(r=>r.userId==='22222222-2222-4222-8222-222222222222');assert.equal((await owner('/sessions/revoke','POST',{id:partner.id})).status,200);assert.equal((await p('/summary')).status,401);
 const employee=(await owner('/team')).data.rows.find(m=>m.role==='employee');await owner('/team','POST',{id:employee.user_id,name:employee.display_name,role:'employee',active:false});assert.equal((await e('/summary')).status,401);
}));
test('analytics keeps currencies separate, calculates ledger balances and task progress using real records',()=>{
 const r=(id,payload)=>({id,created_at:'2026-12-05T00:00:00Z',payload});
 const data={inquiries:[r('a',{status:'Converted'}),r('b',{status:'Lost'})],clients:[r('c',{})],projects:[r('p',{status:'In Progress',progress:20})],tasks:[r('t',{projectId:'p',status:'Completed'}),r('u',{projectId:'p',status:'Pending',due:'2026-12-10'})],invoices:[r('i',{currency:'INR',status:'Issued',amount:100000,issued:'2026-12-01',due:'2026-12-03'}),r('j',{currency:'USD',status:'Issued',amount:5000,issued:'2026-12-01',due:'2026-12-03'})],payments:[r('x',{invoiceId:'i',amount:30000,date:'2026-12-06'}),r('y',{invoiceId:'j',amount:1000,date:'2026-12-06'})],expenses:[r('z',{currency:'INR',amount:10000,date:'2026-12-07'})],teamPayments:[r('w',{currency:'INR',status:'Paid',amount:2000,date:'2026-12-07'})]};
 const range=periodRange('month',new Date('2026-12-17T00:00:00Z')),f=financeMetrics(data,range,'2026-12-17');assert.equal(f.INR.net,18000);assert.equal(f.INR.outstanding,70000);assert.equal(f.USD.revenue,1000);assert.equal(f.USD.outstanding,4000);assert.equal(projectProgress(data.projects[0],data.tasks),50);
 const dash=dashboardMetrics(data,'owner',range,'2026-12-17');assert.equal(dash.conversion,50);assert.equal(dash.overdue,1);assert.equal(monthlyRevenue(data,'INR',new Date('2026-12-17')).at(-1).value,30000);
 assert.equal(dayInZone(new Date('2026-12-17T20:00:00Z'),'Asia/Kolkata'),'2026-12-18');
});
