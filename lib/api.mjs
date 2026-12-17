import {randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {randomUUID} from 'node:crypto';
import {allowedKind,checkRelated,attachmentBytes} from './related.mjs';
import {dayInZone} from './workflows.mjs';
import {invoicePdf,paymentPdf} from './pdf.mjs';
import {imagePayload,MEDIA_MAX} from './media.mjs';
import {schemas,access} from '../public/model.js';
import {ApiError,fail,uuid,text,validatePayload,canRead,canWrite} from './validate.mjs';
const random=()=>randomBytes(32).toString('base64url');
const hash=v=>createHash('sha256').update(v).digest('hex');
const cookie=(req,name)=>{const pairs=(req.headers.cookie||'').split(';').map(x=>x.trim());return pairs.find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''};
const SID='__Host-pratik_session',DEV='__Host-pratik_device';
const makeCookie=(name,value,seconds)=>name+'='+value+'; Path=/; Max-Age='+seconds+'; HttpOnly; Secure; SameSite=Strict';
const parseClaims=token=>{try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{return {}}};
const email=v=>{const e=text(v,320).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))fail(422,'Enter a valid email');return e};
async function rawBody(req,max=65536){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'JSON request required');
 let len=0;const chunks=[];for await(const c of req){len+=c.length;if(len>max)fail(413,'Request too large');chunks.push(c)}
 return Buffer.concat(chunks)
}
function parseBody(raw){
 try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{fail(400,'Invalid JSON')}
}
async function body(req,max){return parseBody(await rawBody(req,max))}
export function createAPI({auth,store,origin,recoveryEnabled=false,invitesEnabled=false,webhookSecret,google=null,preview=false,verifyManagedDesktop=async()=>false,now=()=>Date.now()}){
 const sessions=new Map(),limits=new Map();
 const sid=preview?'pratik_preview_session':SID;
 const sessionCookie=(value,seconds)=>preview?sid+'='+value+'; Path=/; Max-Age='+seconds+'; HttpOnly; SameSite=Strict':makeCookie(sid,value,seconds);
 function rate(key,max,windowMs){const at=now(),r=limits.get(key);if(!r||r.until<at){if(limits.size>10000)for(const [k,v] of limits)if(v.until<at)limits.delete(k);if(limits.size>15000)fail(429,'Try again later');limits.set(key,{n:1,until:at+windowMs});return}if(++r.n>max)fail(429,'Too many attempts; try again later')}
 function session(req){const id=cookie(req,sid),s=sessions.get(id);if(!s)return null;if(s.expires<=now()||s.last+30*60000<=now()){sessions.delete(id);return null}return {...s,id}}
 function setSession(res,req,s){const prior=cookie(req,sid);if(prior)sessions.delete(prior);for(const [id,v] of sessions)if(v.expires<now())sessions.delete(id);if(sessions.size>=10000)fail(503,'Workspace busy');const id=random();const expires=Math.min(now()+55*60000,s.expires||Number.MAX_SAFE_INTEGER);sessions.set(id,{...s,publicId:randomUUID(),createdAt:now(),expires,last:now()});res.setHeader('Set-Cookie',[sessionCookie(id,Math.max(1,Math.floor((expires-now())/1000)))])}
 function appendCookie(res,v){res.setHeader('Set-Cookie',[...(res.getHeader('Set-Cookie')||[]),v])}
 function touch(s){const v=sessions.get(s.id);if(v)v.last=now()}
 async function getMember(s){const m=s&&await store.member(s.userId);if(!m||!access[m.role])fail(403,'Workspace access unavailable');return m}
 async function assurance(s){if(!s||s.stage!=='aal2')fail(401,'Sign in and verify identity');const user=await auth.user(s.token);const c=parseClaims(s.token);if(user.id!==s.userId||c.sub!==user.id||c.aal!=='aal2'||!Number.isFinite(c.exp)||c.exp*1000<=now())fail(401,'Session expired');return user}
 async function trusted(req,s,member){
  if(preview)return {id:'fictional-preview-device'};
  if(member.role==='owner'){const device=cookie(req,DEV);if(!device||device.length>100)return null;return await store.device(member.user_id,hash(device))}
  // A browser string, media query or user-agent is never desktop attestation.
  return await verifyManagedDesktop(req,s,member)?{id:'managed-desktop'}:null
 }
 async function requireAccess(req){const s=session(req);await assurance(s);const member=await getMember(s);const device=await trusted(req,s,member);if(!device)fail(403,'An approved device is required');touch(s);return{s,member,device}}
 async function checkLinks(module,payload,member){for(const [k,f] of Object.entries(schemas[module].fields)){if(f.type.startsWith('ref:')&&payload[k]){const ref=await store.record(payload[k]);if(!ref||ref.module!==f.type.slice(4)||!canRead(member,ref.module,ref))fail(422,'Linked record unavailable')}}}
 async function assign(member,v){if(member.role!=='owner')return member.user_id;if(v===null||v===undefined||v==='')return null;if(!uuid(v)||!await store.member(v))fail(422,'Assigned member unavailable');return v}
 async function getRecord(id,member,module){if(!uuid(id))fail(404,'Record not found');const r=await store.record(id);if(!r||r.module!==module||!canRead(member,module,r))fail(404,'Record not found');return r}
 async function list(member,module){if(!access[member.role].read.includes(module))fail(403,'Module access denied');return (await store.records(module,member)).filter(r=>canRead(member,module,r))}
 const publicRecord=(r,member)=>{if(member.role!=='employee')return r;const payload={...r.payload};if(r.module==='projects'){delete payload.value;delete payload.currency}if(r.module==='clients')delete payload.address;return {...r,payload}};
 const safe=m=>({id:m.user_id,name:m.display_name,role:m.role,timezone:m.timezone||'Asia/Kolkata',notificationPreference:m.notification_preference||'In-app'});
 async function afterMfa(req,res,s,token){
  const u=await auth.user(token),c=parseClaims(token);
  if(u.id!==s.userId||c.sub!==u.id||c.aal!=='aal2'||!Number.isFinite(c.exp)||c.exp*1000<=now())fail(401,'MFA verification failed');
  const member=await getMember(s),next={userId:u.id,token,stage:'aal2',expires:c.exp*1000-1000};
  setSession(res,req,next);const device=await trusted(req,next,member);
  await store.audit(u.id,'mfa_verified',null,{deviceApproved:!!device});
  return {step:device?'ready':'device',member:safe(member)}
 }
 async function dispatch(req,res,path){
  const method=req.method;
  rate('all:'+req.socket.remoteAddress,600,60000);
  if(path==='/api/webhooks/inquiry'&&method==='POST'){
   if(typeof webhookSecret!=='string'||webhookSecret.length<32)fail(404,'Not found');
   rate('webhook:'+req.socket.remoteAddress,60,60000);
   const stamp=req.headers['x-pratik-timestamp'],signature=req.headers['x-pratik-signature'];
   if(typeof stamp!=='string'||!/^\d{10}$/.test(stamp)||Math.abs(now()/1000-Number(stamp))>300||typeof signature!=='string'||!/^sha256=[a-f0-9]{64}$/.test(signature))fail(401,'Webhook signature rejected');
   const raw=await rawBody(req),expected=createHmac('sha256',webhookSecret).update(stamp+'.').update(raw).digest();
   if(!timingSafeEqual(expected,Buffer.from(signature.slice(7),'hex')))fail(401,'Webhook signature rejected');
   const b=parseBody(raw),externalId=text(b.id,128);
   if(!/^[a-zA-Z0-9_-]{8,128}$/.test(externalId))fail(422,'Invalid submission ID');
   const payload=validatePayload('inquiries',{...b.payload,source:'Website',status:'New'});
   return store.ingestInquiry(payload,externalId);
  }
  if(!['GET','HEAD'].includes(method)){
   if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')fail(403,'Invalid request origin');
  }
  if(path==='/api/preview/start'&&method==='POST'){
   if(!preview)fail(404,'Not found');
   const b=await body(req);const v=await auth.select(b.role),member=await store.member(v.userId);
   if(!member)fail(403,'Preview role unavailable');
   setSession(res,req,{...v,stage:'aal2'});return{step:'ready',member:safe(member)}
  }
  if(preview&&['/api/login','/api/mfa/enroll','/api/mfa/verify','/api/recovery/request','/api/recovery/reset','/api/device/redeem'].includes(path))fail(403,'Real authentication is disabled in fictional preview');
  if(path==='/api/session'&&method==='GET'){
   const s=session(req);if(!s)return{step:'login'};
   const member=await getMember(s);
   if(s.stage==='mfa')return{step:'mfa',member:safe(member),hasFactor:!!s.factor};
   await assurance(s);const d=await trusted(req,s,member);touch(s);
   return{step:d?'ready':'device',member:safe(member)}
  }
  if(path==='/api/login'&&method==='POST'){
   const b=await body(req),e=email(b.email);rate('login-ip:'+req.socket.remoteAddress,20,600000);rate('login-user:'+hash(e),6,600000);
   if(typeof b.password!=='string'||!b.password||b.password.length>1024)fail(422,'Enter your password');
   const data=await auth.signIn(e,b.password),u=await auth.user(data.access_token),claims=parseClaims(data.access_token);
   const member=await store.member(u.id);if(!member||!access[member.role]||claims.sub!==u.id||!Number.isFinite(claims.exp))fail(401,'Sign-in unavailable');
   const factor=(u.factors||[]).find(f=>f.factor_type==='totp'&&f.status==='verified');
   const s={userId:u.id,token:data.access_token,stage:'mfa',factor:factor?.id||null,expires:Math.min(now()+300000,claims.exp*1000-1000)};
   if(claims.aal==='aal2')return afterMfa(req,res,s,data.access_token);
   setSession(res,req,s);return{step:'mfa',hasFactor:!!factor,member:safe(member)}
  }
  if(path==='/api/mfa/enroll'&&method==='POST'){
   const s=session(req);if(!s||s.stage!=='mfa'||s.factor)fail(409,'Enrollment unavailable');
   await body(req);rate('mfa:'+s.userId,8,600000);
   const v=await auth.enroll(s.token);if(!uuid(v.id)||!v.totp?.secret)fail(503,'MFA enrollment unavailable');
   sessions.get(s.id).factor=v.id;return{secret:v.totp.secret};
  }
  if(path==='/api/mfa/verify'&&method==='POST'){
   const s=session(req);if(!s||s.stage!=='mfa'||!s.factor)fail(401,'Start verification again');
   const b=await body(req);rate('mfa:'+s.userId,8,600000);if(!/^\d{6}$/.test(b.code||''))fail(422,'Enter a six-digit code');
   const challenge=await auth.challenge(s.token,s.factor);const v=await auth.verify(s.token,s.factor,challenge.id,b.code);
   return afterMfa(req,res,s,v.access_token)
  }
  if(path==='/api/logout'&&method==='POST'){
   await body(req);const s=session(req);if(s){sessions.delete(s.id);await auth.logout(s.token).catch(()=>{});}appendCookie(res,sessionCookie('',0));return{ok:true}
  }
  if(path==='/api/recovery/request'&&method==='POST'){
   if(!recoveryEnabled)fail(503,'Email recovery is not configured. Contact the workspace administrator.');
   const b=await body(req),e=email(b.email);rate('recover:'+hash(e),3,3600000);rate('recover-ip:'+req.socket.remoteAddress,8,3600000);
   await auth.recover(e).catch(()=>{});return{ok:true}
  }
  if(path==='/api/invite/accept'&&method==='POST'){
   if(preview||!invitesEnabled)fail(503,'Invite acceptance is not configured');
   const b=await body(req);rate('invite-accept:'+req.socket.remoteAddress,8,600000);
   if(typeof b.token!=='string'||!b.token||b.token.length>1024||typeof b.password!=='string'||b.password.length<12||b.password.length>1024)fail(422,'Enter an invitation token and a strong password');
   const v=await auth.verifyInvite(b.token),u=await auth.user(v.access_token);
   const list=await store.members(),m=list.find(x=>x.user_id===u.id&&['partner','employee'].includes(x.role));
   if(!m)fail(403,'Invitation not associated with this workspace');
   await auth.updatePassword(v.access_token,b.password);await auth.logout(v.access_token).catch(()=>{});
   await store.audit(u.id,'invite_accepted',null);return{ok:true,active:m.active}
  }
  if(path==='/api/recovery/reset'&&method==='POST'){
   if(!recoveryEnabled)fail(503,'Email recovery is not configured');
   const b=await body(req);rate('reset:'+req.socket.remoteAddress,8,600000);
   if(typeof b.token!=='string'||!b.token||b.token.length>1024||typeof b.password!=='string'||b.password.length<12||b.password.length>1024)fail(422,'Enter the recovery token and a password of at least 12 characters');
   const v=await auth.verifyRecovery(b.token),u=await auth.user(v.access_token);if(!await store.member(u.id))fail(403,'Workspace access unavailable');
   await auth.updatePassword(v.access_token,b.password);for(const [id,s] of sessions)if(s.userId===u.id)sessions.delete(id);
   await auth.logout(v.access_token).catch(()=>{});return{ok:true}
  }
  if(path==='/api/device/redeem'&&method==='POST'){
   const s=session(req);await assurance(s);const member=await getMember(s);if(member.role!=='owner')fail(403,'Managed desktop access is required');
   const b=await body(req);rate('device:'+s.userId,6,600000);
   const code=text(b.code,128);if(code.length<20)fail(422,'Invalid approval code');
   const token=random(),ok=await store.redeemCode(s.userId,hash(code),hash(token),text(b.label||'Owner device',100));
   if(!ok)fail(403,'Approval code invalid or expired');
   appendCookie(res,makeCookie(DEV,token,30*86400));await store.audit(s.userId,'device_approved',null);return{step:'ready',member:safe(member)}
  }
  const {member,s,device}=await requireAccess(req);
  if(path==='/api/automation/run-due'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');await body(req);rate('automation:'+s.userId,10,3600000);return store.runDue(dayInZone(new Date(now()),await store.workspaceSetting?.('Time zone')||'Asia/Kolkata'))
  }
  if(path==='/api/automation/retry'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');const b=await body(req),run=await getRecord(b.id,member,'runs');if(run.payload.status!=='Failed')fail(409,'Only failed runs can be retried');return store.retryRun(run,member)
  }
  const related=path.match(/^\/api\/related\/(inquiries|clients|projects|tasks)\/([0-9a-f-]+)(?:\/([0-9a-f-]+))?(?:\/(download))?$/);
  if(related){
   const [,module,parentId,itemId,download]=related,parent=await getRecord(parentId,member,module);
   const items=await store.related(parent),item=itemId?items.find(x=>x.id===itemId):null;
   if(method==='GET'){
    if(download){if(!item||item.kind!=='attachment'||!item.payload.storageKey)fail(404,'Attachment not found');const bytes=await store.downloadAttachment(item.payload.storageKey);if(bytes.length>MEDIA_MAX)fail(503,'Attachment exceeds limit');return{binary:bytes,mime:item.payload.mime,filename:'pratik-crm-attachment.'+({'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[item.payload.mime]||'bin')}}
    if(itemId){if(!item)fail(404,'Item not found');return item}
    return{items,activity:await store.activity(parent)}
   }
   if(!canWrite(member,module,parent)||member.role==='employee'&&module!=='tasks')fail(403,'Related record write denied');
   if(method==='POST'&&!itemId){
    const b=await body(req,Math.ceil(MEDIA_MAX*4/3)+8192),kind=b.kind;if(!allowedKind(module,kind))fail(422,'Unsupported item');
    let payload=checkRelated(module,kind,b.payload);
    if(kind==='attachment'){
     rate('attachment:'+s.userId,20,3600000);const {bytes,mime,ext}=attachmentBytes(b.file),storageKey=randomUUID()+'.'+ext;
     await store.uploadAttachment(storageKey,bytes,mime);
     try{return await store.insertItem(parent,kind,{...payload,storageKey,mime},member)}catch(e){await store.removeAttachment(storageKey).catch(()=>{});throw e}
    }
    return await store.insertItem(parent,kind,payload,member)
   }
   if((method==='PATCH'||method==='DELETE')&&item){
    const b=await body(req);if(!Number.isSafeInteger(b.version)||b.version!==item.version)fail(409,'Item changed. Refresh and retry.');
    if(member.role!=='owner'&&item.actor_id!==s.userId&&item.kind!=='checklist')fail(403,'Only the author or owner can change this item');
    if(method==='DELETE'){if(member.role!=='owner'&&item.kind==='checklist'&&item.actor_id!==s.userId)fail(403,'Only the author or owner can archive this item');return store.updateItem(parent,item.id,item.version,{archived:true,updated_by:s.userId})}
    let payload=checkRelated(module,item.kind,b.payload);
    if(item.kind==='checklist'&&member.role==='employee'&&item.actor_id!==s.userId&&payload.name!==item.payload.name)fail(403,'Only checklist completion can be changed');
    if(item.kind==='attachment')payload={...payload,storageKey:item.payload.storageKey,mime:item.payload.mime};
    return store.updateItem(parent,item.id,item.version,{payload,updated_by:s.userId})
   }
   fail(404,'Related item unavailable')
  }
  const doc=path.match(/^\/api\/documents\/(invoice|receipt)\/([0-9a-f-]+)$/);
  if(doc&&method==='GET'){
   if(member.role!=='owner')fail(403,'Owner only');
   const payment=doc[1]==='receipt'?await getRecord(doc[2],member,'payments'):null;
   const invoice=payment?await getRecord(payment.payload.invoiceId,member,'invoices'):await getRecord(doc[2],member,'invoices');
   const project=await getRecord(invoice.payload.projectId,member,'projects'),client=await getRecord(project.payload.clientId,member,'clients');
   const payments=(await list(member,'payments')).filter(r=>r.payload.invoiceId===invoice.id);
   return{binary:payment?paymentPdf(payment,invoice,client):invoicePdf(invoice,project,client,payments),mime:'application/pdf',filename:'pratik-crm-'+doc[1]+'.pdf'}
  }
  if(path==='/api/integrations/status'&&method==='GET'){if(member.role!=='owner')fail(403,'Owner only');return{googleSheets:!!google,googleCalendar:!!google?.calendarId}}
  if(path==='/api/integrations/google-sheets/export'&&method==='POST'){
   if(member.role!=='owner'||preview)fail(403,'Owner-only live action');
   if(!google)fail(503,'Google authorization is not configured');
   const b=await body(req);if(b.confirmed!==true||!['inquiries','clients','projects','tasks','events'].includes(b.module))fail(422,'Confirm the export and choose a supported module');
   rate('sheets:'+s.userId,5,3600000);
   const result=await google.snapshot(b.module,await list(member,b.module));await store.audit(s.userId,'google_sheet_snapshot',result.spreadsheetId,{module:b.module,rows:result.rows});return result
  }
  if(path==='/api/integrations/google-calendar/sync'&&method==='POST'){
   if(member.role!=='owner'||preview)fail(403,'Owner-only live action');
   if(!google)fail(503,'Google authorization is not configured');
   const b=await body(req);if(b.confirmed!==true)fail(422,'Confirm calendar sync');
   const record=await getRecord(b.id,member,'events');rate('calendar:'+s.userId,30,3600000);
   const result=await google.syncEvent(record);await store.audit(s.userId,'google_calendar_sync',record.id);return result
  }
  if(path==='/api/media/upload'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');if(!store.uploadMedia)fail(503,'Private storage requires configuration');
   rate('media:'+s.userId,20,3600000);
   const b=await body(req,Math.ceil(MEDIA_MAX*4/3)+8192),name=text(b.name,180),alt=text(b.alt||'',500);
   if(!name)fail(422,'File name required');
   const {bytes,mime,ext}=imagePayload(b),storageKey=randomUUID()+'.'+ext;
   await store.uploadMedia(storageKey,bytes,mime);
   try{return await store.insert('media',{name,type:'Image',alt,storageKey,mime},member,s.userId)}
   catch(e){await store.removeMedia(storageKey).catch(()=>{});throw e}
  }
  const mediaDownload=path.match(/^\/api\/media\/([0-9a-f-]+)\/download$/);
  if(mediaDownload&&method==='GET'){
   if(member.role!=='owner')fail(403,'Owner only');
   const r=await getRecord(mediaDownload[1],member,'media');
   if(!r.payload.storageKey||!store.downloadMedia)fail(404,'Private image unavailable');
   const bytes=await store.downloadMedia(r.payload.storageKey);
   if(!Buffer.isBuffer(bytes)||bytes.length>MEDIA_MAX)fail(503,'Stored image unavailable');
   await store.audit(s.userId,'media_downloaded',r.id);
   return {binary:bytes,mime:r.payload.mime}
  }
  if(path==='/api/profile'&&method==='GET')return safe(member);
  if(path==='/api/profile'&&method==='PATCH'){const b=await body(req),name=text(b.name,150);if(!name)fail(422,'Name is required');const prefs={};if(b.timezone!==undefined){try{new Intl.DateTimeFormat('en',{timeZone:b.timezone})}catch{fail(422,'Invalid time zone')}prefs.timezone=text(b.timezone,100)}if(b.notificationPreference!==undefined){if(!['In-app','Quiet'].includes(b.notificationPreference))fail(422,'Invalid preference');prefs.notification_preference=b.notificationPreference}const updated=await store.updateProfile(s.userId,name,prefs);await store.audit(s.userId,'profile_updated',null);return safe(updated)}

  if(path==='/api/device/code'&&method==='POST'){
   if(preview)fail(403,'Device enrollment is simulated in preview');if(member.role!=='owner')fail(403,'Owner only');await body(req);rate('code:'+s.userId,5,3600000);
   const code=random();await store.createCode(s.userId,hash(code));await store.audit(s.userId,'device_code_created',null);return{code,expiresIn:600}
  }
  if(path==='/api/devices'&&method==='GET'){if(member.role!=='owner')fail(403,'Owner only');return{rows:await store.devices(s.userId),current:device.id}}
  if(path==='/api/devices/revoke'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');const b=await body(req);if(!uuid(b.id)||b.id===device.id)fail(422,'Cannot revoke this active device from itself');
   if(!await store.revokeDevice(s.userId,b.id))fail(404,'Device unavailable');await store.audit(s.userId,'device_revoked',b.id);return{ok:true}
  }
  if(path==='/api/team/invite-status'&&method==='GET'){if(member.role!=='owner')fail(403,'Owner only');return{enabled:!!invitesEnabled&&!preview}}
  if(path==='/api/team/invite'&&method==='POST'){
   if(member.role!=='owner'||preview)fail(403,'Owner-only live action');if(!invitesEnabled)fail(503,'Invitation email is not configured');
   const b=await body(req),name=text(b.name,150);if(!name||!['partner','employee'].includes(b.role)||b.confirmed!==true)fail(422,'Confirm invitation and role');const e=email(b.email);
   rate('invite:'+s.userId,10,3600000);const result=await auth.invite(e,name),uid=result?.user?.id||result?.id;
   if(!uuid(uid))fail(503,'Invitation provider did not return a user ID');
   if((await store.members()).some(m=>m.user_id===uid))fail(409,'An existing membership cannot be replaced by invitation');
   const m=await store.upsertMember(uid,name,b.role,false);await store.audit(s.userId,'team_invited',uid,{role:b.role});return m
  }
  if(path==='/api/sessions'&&method==='GET'){
   if(member.role!=='owner')fail(403,'Owner only');
   return{rows:[...sessions.values()].filter(v=>v.stage==='aal2'&&v.expires>now()&&v.last+30*60000>now()).map(v=>({id:v.publicId,userId:v.userId,createdAt:v.createdAt,last:v.last,expires:v.expires,current:v.publicId===s.publicId}))}
  }
  if(path==='/api/sessions/revoke'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');const b=await body(req);if(b.id===s.publicId)fail(422,'Use sign out for the current session');
   for(const [id,v] of sessions)if(v.publicId===b.id){sessions.delete(id);await auth.logout(v.token).catch(()=>{});await store.audit(s.userId,'session_revoked',v.userId);return{ok:true}}
   fail(404,'Session unavailable')
  }
  if(path==='/api/team'&&method==='GET'){if(member.role==='employee')fail(403,'Team access denied');return{rows:await store.members()}}
  if(path==='/api/team'&&method==='POST'){
   if(member.role!=='owner')fail(403,'Owner only');const b=await body(req);
   if(!uuid(b.id)||b.id===s.userId||!['partner','employee'].includes(b.role)||typeof b.active!=='boolean'||!text(b.name,150))fail(422,'Invalid member');
   const m=await store.upsertMember(b.id,text(b.name,150),b.role,b.active);for(const [id,v] of sessions)if(v.userId===b.id){sessions.delete(id);await auth.logout(v.token).catch(()=>{})}await store.audit(s.userId,'team_membership_updated',b.id);return m
  }
  if(path==='/api/audit'&&method==='GET'){if(member.role!=='owner')fail(403,'Owner only');return{rows:await store.audits()}}
  if(path==='/api/summary'&&method==='GET'){
   const data=Object.fromEntries(await Promise.all(access[member.role].read.map(async m=>[m,(await list(member,m)).map(r=>publicRecord(r,member))])));
   return{member:safe(member),data}
  }
  const match=path.match(/^\/api\/records\/([A-Za-z]+)(?:\/([0-9a-f-]+))?(?:\/(convert))?$/);
  if(!match||!Object.hasOwn(schemas,match[1]))fail(404,'Not found');
  const [,module,id,command]=match;
  if(method==='GET'){if(id)return publicRecord(await getRecord(id,member,module),member);return{rows:(await list(member,module)).map(r=>publicRecord(r,member))}}
  if(!canWrite(member,module)||schemas[module].readonly)fail(403,'Write access denied');
  if(command==='convert'&&method==='POST'){
   const r=await getRecord(id,member,'inquiries');if(module!=='inquiries'||!canWrite(member,module,r)||member.role==='employee')fail(403,'Conversion denied');
   await body(req);return store.convertInquiry(r,member);
  }
  if(method==='POST'&&!id){
   if(member.role==='employee'&&module!=='support')fail(403,'Creation denied');
   const b=await body(req),payload=validatePayload(module,b.payload);
   if(module==='media'&&!payload.url)fail(422,'Enter an HTTPS media URL or upload an image');
   await checkLinks(module,payload,member);
   if(module==='payments'){
    if(payload.amount<=0)fail(422,'Payment must be positive');
    const invoice=await store.record(payload.invoiceId),currency=invoice?.payload.currency||'USD';
    if(payload.currency&&payload.currency!==currency)fail(422,'Payment currency must match invoice');payload.currency=currency;
   }
   if(['invoices','expenses','teamPayments','inquiries','projects'].includes(module)&&!payload.currency)payload.currency=(await store.workspaceSetting?.('Default currency'))||'USD';
   const assigned=await assign(member,b.assigned_user);
   return await store.insert(module,payload,member,assigned)
  }
  if((method==='PATCH'||method==='DELETE')&&id){
   const r=await getRecord(id,member,module);if(!canWrite(member,module,r))fail(403,'Write access denied');
   const b=await body(req);if(!Number.isSafeInteger(b.version)||b.version!==r.version)fail(409,'Record changed. Refresh and retry.');
   if(method==='DELETE'){
    if(member.role!=='owner'||['invoices','payments','expenses','teamPayments'].includes(module))fail(403,'Archive not available for this record');
    if(await store.hasLinks(id))fail(409,'Record has linked records; remove the links first.');
    return store.update(id,r.version,{archived:true,updated_by:s.userId})
   }
   if(member.role==='employee'||member.role==='partner'&&module==='notifications'){
    const keys=module==='tasks'?['status','checklist']:module==='notifications'?['status']:module==='support'?['message','status']:null;
    if(!keys||!b.payload||Object.keys(b.payload).some(k=>!keys.includes(k)))fail(403,'Only permitted fields may be updated');
    const payload=validatePayload(module,{...r.payload,...b.payload});return store.update(id,r.version,{payload,updated_by:s.userId})
   }
   let payload=validatePayload(module,b.payload);
   if(module==='settings'&&payload.name!==r.payload.name)fail(422,'Setting name cannot change');
   if(module==='media'&&r.payload.storageKey)payload={...payload,type:'Image',storageKey:r.payload.storageKey,mime:r.payload.mime};
   else if(module==='media'&&!payload.url)fail(422,'Enter an HTTPS media URL');
   await checkLinks(module,payload,member);
   if(module==='payments'){
    if(payload.amount<=0)fail(422,'Payment must be positive');
    const invoice=await store.record(payload.invoiceId),currency=invoice?.payload.currency||'USD';
    if(payload.currency&&payload.currency!==currency)fail(422,'Payment currency must match invoice');payload.currency=currency;
   }
   if(['invoices','expenses','teamPayments','inquiries','projects'].includes(module)&&!payload.currency)payload.currency=r.payload.currency||'USD';
   const assigned=Object.hasOwn(b,'assigned_user')?await assign(member,b.assigned_user):r.assigned_user;
   return store.update(id,r.version,{payload,assigned_user:assigned,updated_by:s.userId})
  }
  fail(405,'Method not allowed')
 }
 return async(req,res,path,send)=>{
  try{const v=await dispatch(req,res,path);if(Buffer.isBuffer(v?.binary)){res.setHeader('Content-Disposition','attachment; filename="'+(v.filename||'pratik-crm-image.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[v.mime]||'bin'))+'"');send(200,v.binary,v.mime);return}send(200,JSON.stringify(v??{ok:true}))}
  catch(e){if(!(e instanceof ApiError))console.error('CRM request failed',e.name||'Error');send(e.status||500,JSON.stringify({error:e instanceof ApiError?e.message:'Request unavailable'}))}
 }
}
