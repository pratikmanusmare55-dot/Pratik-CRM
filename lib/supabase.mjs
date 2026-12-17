import {ApiError,fail,uuid} from './validate.mjs';
const timeout=()=>AbortSignal.timeout(12000);
export function configFromEnv(env=process.env){
 if(env.CRM_ENABLE_LIVE!=='1')return null;
 const required=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY','APP_ORIGIN','CRM_WORKSPACE_ID'];
 for(const k of required)if(!env[k])throw Error('Missing '+k);
 if(!uuid(env.CRM_WORKSPACE_ID))throw Error('CRM_WORKSPACE_ID must be a UUID');
 const url=new URL(env.SUPABASE_URL),origin=new URL(env.APP_ORIGIN);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||url.pathname!=='/'||url.search||url.hash)throw Error('SUPABASE_URL must be an HTTPS Supabase project origin');
 if(origin.protocol!=='https:'||origin.origin!==env.APP_ORIGIN)throw Error('APP_ORIGIN must be the exact HTTPS app origin');
 return {url:url.origin,publicKey:env.SUPABASE_PUBLISHABLE_KEY,serviceKey:env.SUPABASE_SERVICE_ROLE_KEY,origin:origin.origin,workspace:env.CRM_WORKSPACE_ID,recoveryEnabled:env.CRM_RECOVERY_ENABLED==='1',invitesEnabled:env.CRM_INVITES_ENABLED==='1',devicePublicKey:env.CRM_DEVICE_GATEWAY_PUBLIC_KEY,deviceIssuer:env.CRM_DEVICE_GATEWAY_ISSUER,webhookSecret:env.CRM_INQUIRY_WEBHOOK_SECRET};
}
export class Supabase {
 constructor(config,request=fetch){this.c=config;this.request=request}
 async req(path,{method='GET',body,token,admin=false,prefer}={}){
  const key=admin?this.c.serviceKey:this.c.publicKey;
  const headers={apikey:key,Accept:'application/json','Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;else if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
  if(prefer)headers.Prefer=prefer;
  let r;try{r=await this.request(this.c.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:timeout(),redirect:'error'})}catch{throw new ApiError(503,'Backend temporarily unavailable')}
  if(!r.ok){if(r.status===429)throw new ApiError(429,'Too many attempts. Try again later.');if(r.status>=500)throw new ApiError(503,'Backend temporarily unavailable');throw new ApiError(admin?409:401,admin?'Database operation rejected':'Authentication request rejected')}
  if(r.status===204)return null;
  return await r.json().catch(()=>null)
 }
 signIn(email,password){return this.req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}})}
 user(token){return this.req('/auth/v1/user',{token})}
 enroll(token){return this.req('/auth/v1/factors',{method:'POST',token,body:{factor_type:'totp',friendly_name:'Pratik CRM'}})}
 challenge(token,id){return this.req('/auth/v1/factors/'+encodeURIComponent(id)+'/challenge',{method:'POST',token,body:{}})}
 verify(token,id,challenge_id,code){return this.req('/auth/v1/factors/'+encodeURIComponent(id)+'/verify',{method:'POST',token,body:{challenge_id,code}})}
 logout(token){return this.req('/auth/v1/logout?scope=local',{method:'POST',token})}
 recover(email){return this.req('/auth/v1/recover',{method:'POST',body:{email}})}
 invite(email,name){return this.req('/auth/v1/invite',{method:'POST',admin:true,body:{email,data:{display_name:name}}})}
 verifyInvite(token_hash){return this.req('/auth/v1/verify',{method:'POST',body:{type:'invite',token_hash}})}
 verifyRecovery(token_hash){return this.req('/auth/v1/verify',{method:'POST',body:{type:'recovery',token_hash}})}
 updatePassword(token,password){return this.req('/auth/v1/user',{method:'PUT',token,body:{password}})}
 get(table,filters={}){const q=new URLSearchParams(filters);return this.req('/rest/v1/'+table+'?'+q,{admin:true})}
 insert(table,body){return this.req('/rest/v1/'+table,{method:'POST',admin:true,body,prefer:'return=representation'})}
 patch(table,filters,body){return this.req('/rest/v1/'+table+'?'+new URLSearchParams(filters),{method:'PATCH',admin:true,body,prefer:'return=representation'})}
 async storage(path,{method='GET',bytes,mime,body}={}){
  const headers={apikey:this.c.serviceKey};if(this.c.serviceKey.startsWith('eyJ'))headers.Authorization='Bearer '+this.c.serviceKey;
  if(mime)headers['Content-Type']=mime;
  let r;try{r=await this.request(this.c.url+'/storage/v1/'+path,{method,headers,body:bytes||body,signal:timeout(),redirect:'error'})}catch{fail(503,'Private storage unavailable')}
  if(!r.ok)fail(503,'Private storage unavailable');
  if(method==='GET'){const length=Number(r.headers.get('content-length')||0);if(length>2*1024*1024)fail(503,'Stored image exceeds limit');const buf=Buffer.from(await r.arrayBuffer());if(buf.length>2*1024*1024)fail(503,'Stored image exceeds limit');return buf}
  return true
 }
 rpc(name,body){return this.req('/rest/v1/rpc/'+name,{method:'POST',admin:true,body})}
}
export class Store {
 constructor(sb,workspace){this.sb=sb;this.workspace=workspace}
 async member(id){return (await this.sb.get('crm_members',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+id,active:'eq.true',limit:'1'}))[0]||null}
 related(parent){return this.sb.get('crm_record_items',{workspace_id:'eq.'+this.workspace,parent_id:'eq.'+parent.id,parent_module:'eq.'+parent.module,archived:'eq.false',order:'created_at.asc',limit:'500'})}
 activity(parent){return this.sb.get('crm_audit',{workspace_id:'eq.'+this.workspace,target:'eq.'+parent.id,select:'actor_id,action,created_at,detail',order:'created_at.desc',limit:'100'})}
 async insertItem(parent,kind,payload,m){return (await this.sb.insert('crm_record_items',{workspace_id:this.workspace,parent_id:parent.id,parent_module:parent.module,kind,payload,actor_id:m.user_id,updated_by:m.user_id}))[0]}
 async updateItem(parent,id,version,fields){
  const result=await this.sb.patch('crm_record_items',{workspace_id:'eq.'+this.workspace,parent_id:'eq.'+parent.id,id:'eq.'+id,version:'eq.'+version,archived:'eq.false'},{...fields,version:version+1,updated_at:new Date().toISOString()});
  if(!result?.length)fail(409,'Item changed. Refresh and retry.');return result[0]
 }
 attachmentPath(key){if(!/^[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/.test(key))fail(422,'Invalid attachment key');return this.workspace+'/'+key}
 uploadAttachment(key,bytes,mime){return this.sb.storage('object/pratik-crm-attachments/'+this.attachmentPath(key),{method:'POST',bytes,mime})}
 downloadAttachment(key){return this.sb.storage('object/authenticated/pratik-crm-attachments/'+this.attachmentPath(key))}
 removeAttachment(key){return this.sb.storage('object/pratik-crm-attachments',{method:'DELETE',mime:'application/json',body:JSON.stringify({prefixes:[this.attachmentPath(key)]})})}
 async updateProfile(id,name,prefs={}){const rows=await this.sb.patch('crm_members',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+id,active:'eq.true'},{display_name:name,...prefs});return rows[0]}
 members(){return this.sb.get('crm_members',{workspace_id:'eq.'+this.workspace,select:'user_id,display_name,role,active',limit:'500'})}
 async device(user,hash){return (await this.sb.get('crm_devices',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+user,token_hash:'eq.'+hash,revoked_at:'is.null',expires_at:'gt.'+new Date().toISOString(),limit:'1'}))[0]||null}
 devices(user){return this.sb.get('crm_devices',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+user,select:'id,label,created_at,expires_at,revoked_at',order:'created_at.desc',limit:'100'})}
 async revokeDevice(user,id){return (await this.sb.patch('crm_devices',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+user,id:'eq.'+id,revoked_at:'is.null'},{revoked_at:new Date().toISOString()}))[0]||null}
 createCode(user,hash){return this.sb.insert('crm_device_codes',{workspace_id:this.workspace,user_id:user,code_hash:hash,expires_at:new Date(Date.now()+600000).toISOString()})}
 redeemCode(user,hash,deviceHash,label){return this.sb.rpc('crm_redeem_device',{p_workspace:this.workspace,p_user:user,p_code_hash:hash,p_device_hash:deviceHash,p_label:label})}
 async records(module,member){
  const q={workspace_id:'eq.'+this.workspace,module:'eq.'+module,archived:'eq.false',order:'created_at.desc,id.desc',limit:'500'};
  if(member.role!=='owner')q.assigned_user='eq.'+member.user_id;
  const out=[];for(let offset=0;offset<=5000;offset+=500){const page=await this.sb.get('crm_records',{...q,offset:String(offset)});out.push(...page);if(page.length<500)return out;if(out.length>=5500)fail(503,'Workspace exceeds current list limit; configure server pagination')}
 }
 async record(id){return (await this.sb.get('crm_records',{workspace_id:'eq.'+this.workspace,id:'eq.'+id,archived:'eq.false',limit:'1'}))[0]||null}
 async insert(module,payload,member,assigned){return (await this.sb.insert('crm_records',{workspace_id:this.workspace,module,payload,created_by:member.user_id,updated_by:member.user_id,assigned_user:assigned}))[0]}
 async update(id,version,fields){const rows=await this.sb.patch('crm_records',{workspace_id:'eq.'+this.workspace,id:'eq.'+id,version:'eq.'+version,archived:'eq.false'},{...fields,version:version+1,updated_at:new Date().toISOString()});if(!rows?.length)fail(409,'Record changed. Refresh and retry.');return rows[0]}
 audit(actor,action,target,detail={}){return this.sb.insert('crm_audit',{workspace_id:this.workspace,actor_id:actor,action,target,detail})}
 mediaPath(key){if(!/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(key))fail(422,'Invalid media key');return this.workspace+'/'+key}
 uploadMedia(key,bytes,mime){return this.sb.storage('object/pratik-crm-private/'+this.mediaPath(key),{method:'POST',bytes,mime})}
 downloadMedia(key){return this.sb.storage('object/authenticated/pratik-crm-private/'+this.mediaPath(key))}
 removeMedia(key){return this.sb.storage('object/pratik-crm-private',{method:'DELETE',mime:'application/json',body:JSON.stringify({prefixes:[this.mediaPath(key)]})})}
 async workspaceSetting(name){const r=await this.sb.get('crm_records',{workspace_id:'eq.'+this.workspace,module:'eq.settings',archived:'eq.false','payload->>name':'eq.'+name,limit:'1'});return r[0]?.payload.value}
 runDue(date){return this.sb.rpc('crm_run_due_workflows',{p_workspace:this.workspace,p_date:date})}
 retryRun(run,m){return this.sb.rpc('crm_retry_workflow',{p_workspace:this.workspace,p_run:run.id,p_actor:m.user_id})}
 ingestInquiry(payload,externalId){return this.sb.rpc('crm_ingest_inquiry',{p_workspace:this.workspace,p_payload:payload,p_external_id:externalId})}
 async upsertMember(id,name,role,active){
  const rows=await this.sb.get('crm_members',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+id,limit:'1'});
  if(rows.length){if(rows[0].role==='owner')fail(403,'Owner membership cannot be changed here');return (await this.sb.patch('crm_members',{workspace_id:'eq.'+this.workspace,user_id:'eq.'+id,role:'neq.owner'},{display_name:name,role,active}))[0]}
  return (await this.sb.insert('crm_members',{workspace_id:this.workspace,user_id:id,display_name:name,role,active}))[0]
 }
 hasLinks(id){return this.sb.rpc('crm_has_links',{p_workspace:this.workspace,p_id:id})}
 convertInquiry(r,m){return this.sb.rpc('crm_convert_inquiry',{p_workspace:this.workspace,p_inquiry:r.id,p_actor:m.user_id,p_version:r.version})}
 audits(){return this.sb.get('crm_audit',{workspace_id:'eq.'+this.workspace,order:'created_at.desc',limit:'500'})}
}
