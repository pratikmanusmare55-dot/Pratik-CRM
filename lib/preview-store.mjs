// Loopback-only fictional preview. This adapter is NEVER an identity provider for deployment.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {canRead,fail,validatePayload} from './validate.mjs';
import {schemas} from '../public/model.js';
const IDS={owner:'11111111-1111-4111-8111-111111111111',partner:'22222222-2222-4222-8222-222222222222',employee:'33333333-3333-4333-8333-333333333333'};
const workspace='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const stamp=()=>new Date().toISOString();
const asJson=r=>r?{...r,payload:JSON.parse(r.payload),archived:!!r.archived}:null;
export class PreviewStore{
 constructor(path=':memory:'){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
  this.db=new DatabaseSync(path);
  this.db.exec(`PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS members(user_id TEXT PRIMARY KEY,display_name TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS records(reference INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,workspace_id TEXT NOT NULL,module TEXT NOT NULL,payload TEXT NOT NULL,
   assigned_user TEXT REFERENCES members(user_id),created_by TEXT NOT NULL REFERENCES members(user_id),updated_by TEXT NOT NULL REFERENCES members(user_id),
   archived INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,external_id TEXT UNIQUE);
   CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,actor_id TEXT,action TEXT NOT NULL,target TEXT,detail TEXT NOT NULL,created_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,token_hash TEXT UNIQUE,label TEXT NOT NULL,created_at TEXT NOT NULL,expires_at TEXT NOT NULL,revoked_at TEXT);
   CREATE TABLE IF NOT EXISTS codes(code_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS media_files(key TEXT PRIMARY KEY,data BLOB NOT NULL,mime TEXT NOT NULL);`);
  for(const [role,id] of Object.entries(IDS))this.db.prepare('INSERT OR IGNORE INTO members VALUES(?,?,?,1)').run(id,role==='owner'?'Pratik (preview)':role==='partner'?'Preview Partner':'Preview Employee',role);
  if(!this.db.prepare("SELECT value FROM meta WHERE key='seeded'").get())this.seed();
 }
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result}catch(e){this.db.exec('ROLLBACK');throw e}}
 member(id){return this.db.prepare('SELECT * FROM members WHERE user_id=? AND active=1').get(id)||null}
 members(){return this.db.prepare('SELECT * FROM members ORDER BY role').all().map(m=>({...m,active:!!m.active}))}
 updateProfile(id,name){this.db.prepare('UPDATE members SET display_name=? WHERE user_id=?').run(name,id);return this.member(id)}
 upsertMember(id,name,role,active){if(this.db.prepare("SELECT role FROM members WHERE user_id=?").get(id)?.role==='owner')fail(403,'Owner cannot be changed');this.db.prepare('INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,role=excluded.role,active=excluded.active').run(id,name,role,Number(active));return this.db.prepare('SELECT * FROM members WHERE user_id=?').get(id)}
 device(id,hash){return this.db.prepare('SELECT * FROM devices WHERE user_id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>?').get(id,hash,stamp())||null}
 devices(id){return this.db.prepare('SELECT id,label,created_at,expires_at,revoked_at FROM devices WHERE user_id=?').all(id)}
 revokeDevice(id,device){return this.db.prepare('UPDATE devices SET revoked_at=? WHERE user_id=? AND id=? AND revoked_at IS NULL RETURNING id').get(stamp(),id,device)||null}
 createCode(id,hash){this.db.prepare('INSERT INTO codes VALUES(?,?,?)').run(hash,id,new Date(Date.now()+600000).toISOString())}
 redeemCode(id,hash,deviceHash,label){return this.transaction(()=>{if(!this.db.prepare('DELETE FROM codes WHERE user_id=? AND code_hash=? AND expires_at>? RETURNING code_hash').get(id,hash,stamp()))return false;this.db.prepare('INSERT INTO devices VALUES(?,?,?,?,?,?,NULL)').run(randomUUID(),id,deviceHash,label,stamp(),new Date(Date.now()+30*86400000).toISOString());return true})}
 records(module,member){return this.db.prepare('SELECT * FROM records WHERE module=? AND archived=0 ORDER BY reference DESC').all(module).map(asJson).filter(r=>canRead(member,module,r))}
 record(id){return asJson(this.db.prepare('SELECT * FROM records WHERE id=? AND archived=0').get(id))}
 audit(actor,action,target,detail={}){this.db.prepare('INSERT INTO audit(actor_id,action,target,detail,created_at) VALUES(?,?,?,?,?)').run(actor,action,target,JSON.stringify(detail),stamp())}
 audits(){return this.db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 500').all().map(r=>({...r,detail:JSON.parse(r.detail)}))}
 hasLinks(id){return this.db.prepare('SELECT 1 FROM records WHERE archived=0 AND (json_extract(payload,\'$.inquiryId\')=? OR json_extract(payload,\'$.clientId\')=? OR json_extract(payload,\'$.projectId\')=? OR json_extract(payload,\'$.invoiceId\')=?) LIMIT 1').get(id,id,id,id)!==undefined}
 checkLinks(module,payload){
  for(const [key,field] of Object.entries(schemas[module].fields))if(field.type.startsWith('ref:')&&payload[key]){const target=this.record(payload[key]);if(!target||target.module!==field.type.slice(4))fail(422,'Linked record unavailable')}
 }
 checkLedger(module,payload,id){
  if(module==='payments'){
   if(id&&this.record(id)?.payload.invoiceId!==payload.invoiceId)fail(409,'Payment invoice is immutable');
   const invoice=this.record(payload.invoiceId);if(!invoice||invoice.module!=='invoices'||invoice.payload.status!=='Issued')fail(409,'Payment requires an issued invoice');
   const existing=this.db.prepare("SELECT * FROM records WHERE module='payments' AND archived=0 AND json_extract(payload,'$.invoiceId')=?").all(payload.invoiceId).map(asJson).filter(r=>r.id!==id).reduce((a,r)=>a+r.payload.amount,0);
   if(payload.amount<=0||existing+payload.amount>invoice.payload.amount)fail(409,'Payment exceeds outstanding invoice amount');
  }
  if(module==='invoices'&&id){const paid=this.db.prepare("SELECT * FROM records WHERE module='payments' AND archived=0 AND json_extract(payload,'$.invoiceId')=?").all(id).map(asJson).reduce((a,r)=>a+r.payload.amount,0);if(paid>0&&(payload.amount<paid||payload.status!=='Issued'||payload.projectId!==this.record(id)?.payload.projectId))fail(409,'Invoice has recorded payments')}
 }
 insertRaw(module,payload,member,assigned,externalId=null){
  this.checkLinks(module,payload);this.checkLedger(module,payload);
  const id=randomUUID(),t=stamp();this.db.prepare('INSERT INTO records(id,workspace_id,module,payload,assigned_user,created_by,updated_by,created_at,updated_at,external_id) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,workspace,module,JSON.stringify(payload),assigned??null,member.user_id,member.user_id,t,t,externalId);
  const r=this.record(id);this.audit(member.user_id,'record_created',id,{module,version:1});this.workflows(r,null);return r
 }
 insert(module,payload,member,assigned){return this.transaction(()=>this.insertRaw(module,payload,member,assigned))}
 updateRaw(id,version,fields){
  const r=this.record(id);if(!r||r.version!==version)fail(409,'Record changed. Refresh and retry.');
  const updated={...r,...fields};
  if(updated.archived&&this.hasLinks(id))fail(409,'Record has linked records');
  if(!updated.archived){this.checkLinks(r.module,updated.payload);this.checkLedger(r.module,updated.payload,id)}
  this.db.prepare('UPDATE records SET payload=?,assigned_user=?,archived=?,version=?,updated_at=?,updated_by=? WHERE id=? AND version=?').run(JSON.stringify(updated.payload),updated.assigned_user??null,Number(updated.archived),version+1,stamp(),updated.updated_by,id,version);
  const next=asJson(this.db.prepare('SELECT * FROM records WHERE id=?').get(id));this.audit(next.updated_by,next.archived?'record_archived':'record_updated',id,{module:r.module,version:next.version});this.workflows(next,r);return next;
 }
 update(id,version,fields){return this.transaction(()=>this.updateRaw(id,version,fields))}
 convertInquiry(r,member){return this.transaction(()=>{
  const actual=this.record(r.id);if(!actual||!canRead(member,'inquiries',actual)||actual.payload.status==='Lost')fail(409,'Inquiry not convertible');
  const existing=asJson(this.db.prepare("SELECT * FROM records WHERE module='clients' AND archived=0 AND json_extract(payload,'$.inquiryId')=?").get(r.id));if(existing)return existing;
  if(actual.version!==r.version)fail(409,'Record changed.');
  const p=actual.payload,c=this.insertRaw('clients',{company:p.company,contact:p.contact,...(p.email?{email:p.email}:{}),inquiryId:r.id,status:'Active'},member,r.assigned_user);
  this.updateRaw(r.id,r.version,{payload:{...p,status:'Converted'},updated_by:member.user_id});return c;
 })}
 ingestInquiry(payload,id){return this.transaction(()=>{const existing=this.db.prepare('SELECT id FROM records WHERE external_id=?').get(id);if(existing)return{accepted:true,id:existing.id};const m=this.member(IDS.owner);return{accepted:true,id:this.insertRaw('inquiries',payload,m,m.user_id,id).id}})}
 workflows(next,old){
  if(next.archived)return;
  const event=!old&&next.module==='inquiries'?'Inquiry created':old&&['projects','tasks'].includes(next.module)&&next.payload.status==='Completed'&&old.payload.status!=='Completed'?(next.module==='projects'?'Project completed':'Task completed'):null;
  if(!event)return;
  const m=this.member(IDS.owner);if(!m)return;
  for(const w of this.records('workflows',m).filter(x=>x.payload.status==='Enabled'&&x.payload.trigger===event&&x.payload.action==='Create notification')){
   this.insertRaw('notifications',{name:w.payload.name,category:'Automation',status:'Unread',details:event},m,m.user_id);
   this.insertRaw('runs',{name:w.payload.name,status:'Success',details:event},m,m.user_id)
  }
 }
 seed(){this.transaction(()=>{
  const m=this.member(IDS.owner),person=IDS.partner,staff=IDS.employee;
  const i=this.insertRaw('inquiries',{company:'Example Studio',contact:'Demo contact',email:'demo@example.test',service:'Workflow Automation',source:'Website',status:'Qualified',budget:450000},m,person);
  const c=this.insertRaw('clients',{company:'Example Studio',contact:'Demo contact',email:'demo@example.test',status:'Active'},m,staff);
  const p=this.insertRaw('projects',{name:'Sample CRM Setup',clientId:c.id,service:'Automation',value:450000,status:'In Progress',priority:'Normal',progress:65},m,staff);
  this.insertRaw('tasks',{name:'Validate example form',projectId:p.id,status:'In Progress',priority:'High',description:'Fictional test task'},m,staff);
  this.insertRaw('inquiries',{company:'Example Labs',contact:'Demo user',service:'Data Operations',source:'Referral',status:'New',budget:220000},m,person);
  this.insertRaw('workflows',{name:'Notify owner of new inquiry',trigger:'Inquiry created',action:'Create notification',status:'Enabled'},m,m.user_id);
  this.insertRaw('notifications',{name:'Preview workspace created',category:'Workspace',status:'Unread'},m,m.user_id);
  this.db.prepare("INSERT INTO meta VALUES('seeded','yes')").run()
 })}
 async uploadMedia(key,bytes,mime){this.db.prepare('INSERT INTO media_files VALUES(?,?,?)').run(key,bytes,mime)}
 async downloadMedia(key){const row=this.db.prepare('SELECT data FROM media_files WHERE key=?').get(key);if(!row)fail(404,'Image unavailable');return Buffer.from(row.data)}
 async removeMedia(key){this.db.prepare('DELETE FROM media_files WHERE key=?').run(key)}
 close(){this.db.close()}
}
export class PreviewAuth{
 constructor(store){this.store=store;this.tokens=new Map()}
 select(role){const id=IDS[role];if(!id||!this.store.member(id))fail(403,'Preview role unavailable');const token='preview.'+Buffer.from(JSON.stringify({sub:id,aal:'aal2',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.'+randomUUID();this.tokens.set(token,{id});return{userId:id,token,expires:Date.now()+3600000}}
 user(token){const u=this.tokens.get(token);if(!u)fail(401,'Preview session expired');return u}
 async logout(token){this.tokens.delete(token)}
}
