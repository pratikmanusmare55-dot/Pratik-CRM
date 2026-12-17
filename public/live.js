import {todayISO,periodRange,rangeMatch,projectProgress,financeMetrics,dashboardMetrics,monthlyRevenue} from './analytics.js';
import {schemas,access,routeModules,listRoutes,allowedScreen,labelOf,money} from './model.js';
const app=document.querySelector('#app'),toast=document.querySelector('#toast'),dialog=document.querySelector('#dialog'),dc=document.querySelector('#dialog-content');
const appMode=await fetch('/api/config').then(r=>r.json());
const preview=appMode.preview===true;
const manifest=await fetch('/manifest.json').then(r=>r.json());
const pages=new Map(manifest.map(x=>[x.id,x.title]));
const names={'DASH-01':'Overview','DASH-02':'Overview','DASH-03':'Overview','INQ-02':'Inquiry details','CLT-02':'Client details','PRJ-02':'Project details','TSK-02':'Task details','TEAM-02':'Member profile','AUTH-01':'Sign in','AUTH-02':'Forgot password','AUTH-03':'Reset password','AUTH-04':'Verify identity','AUTH-05':'Device approval'};
const sidebarMap={Overview:'DASH-01',Inquiries:'INQ-01',Clients:'CLT-01',Projects:'PRJ-01',Tasks:'TSK-01',Calendar:'CAL-01',Finance:'FIN-01',Team:'TEAM-01','Website CMS':'CMS-01',Automation:'AUTO-01',Reports:'REP-01',Integrations:'INT-01','My Profile':'ACC-01',Settings:'SET-01',Security:'SEC-01','Help & Support':'HLP-01','New Inquiry':'INQ-03','New Client':'CLT-03','New Project':'PRJ-03'};
const details={inquiries:'INQ-02',clients:'CLT-02',projects:'PRJ-02',tasks:'TSK-02'};
const mobileNav={'MOB-01':'Overview','MOB-02':'Inquiries','MOB-03':'Clients','MOB-04':'Projects','MOB-05':'Notifications'};
const roleDash={owner:'DASH-01',partner:'DASH-02',employee:'DASH-03'};
let state={step:'login'},data={},members=[],revision=0,toastTimer,current='',currentRecord='',month=new Date();
const n=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);return e};
const append=(p,...children)=>{p.append(...children.filter(Boolean));return p};
const btn=(label,fn,primary=false)=>{const b=n('button','btn'+(primary?' primary':''),label);b.type='button';b.addEventListener('click',async()=>{try{await fn()}catch(e){notify(e.message)}});return b};
const a=(id,label,cls='btn',record='')=>{const e=n('a',cls,label);e.href='#'+id+(record?'/'+record:'');return e};
const row=(...children)=>append(n('div','row'),...children);
const card=(title,...children)=>append(n('section','card'),title?n('h2','h2',title):null,...children);
const grid=(cls,...children)=>append(n('div','grid '+cls),...children);
function notify(msg){toast.textContent=msg;toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),6000)}
async function api(path,method='GET',body){
 const response=await fetch('/api'+path,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},body:body!==undefined?JSON.stringify(body):undefined,cache:'no-store'});
 const json=await response.json().catch(()=>({error:'Request unavailable'}));
 if(!response.ok){if(response.status===401&&state.step==='ready'){state={step:'login'};data={};go('AUTH-01')}throw Error(json.error||'Request unavailable')}
 return json
}
function go(id,record=''){const hash='#'+id+(record?'/'+record:'');if(location.hash===hash)render();else location.hash=hash}
const title=id=>names[id]||pages.get(id)||id;
const dashboard=()=>state.member?.role==='owner'&&matchMedia('(max-width:760px)').matches?'MOB-01':roleDash[state.member?.role]||'DASH-01';
const profile=()=>state.member;
const own=()=>profile()?.role==='owner';
const canWrite=m=>access[profile()?.role]?.write.includes(m);
const rows=m=>data[m]||[];
const find=(m,id)=>rows(m).find(r=>r.id===id);
const ref=r=>schemas[r.module]?.prefix+'-'+String(r.reference??0).padStart(6,'0');
const display=(module,key,v,currency='USD')=>{
 if(v===undefined||v===null||v==='')return '—';
 const f=schemas[module].fields[key];if(f?.type==='money')return money(v,currency);if(f?.type==='percent')return v+'%';
 if(f?.type.startsWith('ref:')){const linked=find(f.type.slice(4),v);return linked?labelOf(linked):'Linked record'}
 return String(v)
};
function status(v){const color=['Completed','Active','Paid','Read','Enabled','Verified','Success','Converted','Resolved'].includes(v)?'g':['Cancelled','Lost','Inactive','Disabled','Failed'].includes(v)?'r':['Pending','Draft','Unread','Configuration required','On Hold'].includes(v)?'y':'t';return n('span','pill '+color,v)}
function modal(title,content){dc.replaceChildren(n('h2','',title),content);if(!dialog.open)dialog.showModal()}
function formField(name,s,value='',options=[]){
 const wrap=n('div','field '+(s.type==='textarea'?'wide':'')),label=n('label','',s.label);let input;
 if(s.type==='select'||s.type.startsWith('ref:')){input=n('select','input');const empty=n('option','','Select…');empty.value='';input.append(empty);for(const opt of options){const o=n('option','',typeof opt==='string'?opt:opt.label);o.value=typeof opt==='string'?opt:opt.value;input.append(o)}}
 else{input=n(s.type==='textarea'?'textarea':'input','input');if(input.tagName==='INPUT')input.type=s.type==='money'||s.type==='percent'||s.type==='rating'||s.type==='duration'?'number':['date','time','email','url','password'].includes(s.type)?s.type:'text';if(s.type==='money'){input.step='0.01';input.min='0'}if(s.type==='percent'){input.min=0;input.max=100}if(s.type==='rating'){input.min=1;input.max=5}if(s.type==='duration'){input.min=1;input.max=1440}input.maxLength=s.type==='textarea'?10000:500;}
 input.name=name;input.id='field-'+name+'-'+Math.random().toString(36).slice(2);label.htmlFor=input.id;input.required=!!s.required;input.value=s.type==='money'&&value!==''?value/100:value??'';wrap.append(label,input);return wrap
}
function fieldsForm(spec,values,submitLabel,handler){
 const form=n('form','live-form'),fields=n('div','fieldgrid'),error=n('p','error-note');error.setAttribute('role','alert');
 for(const [key,s] of Object.entries(spec)){let opts=s.options||[];if(s.type.startsWith('ref:'))opts=rows(s.type.slice(4)).map(r=>({value:r.id,label:labelOf(r)+' · '+ref(r)}));if(s.choices)opts=s.choices;fields.append(formField(key,s,values[key],opts))}
 const submit=n('button','btn primary',submitLabel);submit.type='submit';form.append(fields,error,submit);
 form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;error.textContent='';try{const values=Object.fromEntries(new FormData(form));for(const [k,f] of Object.entries(spec)){if(values[k]===''){delete values[k];continue}if(f.type==='money')values[k]=Math.round(Number(values[k])*100);if(f.type==='rating'||f.type==='percent'||f.type==='duration')values[k]=Number(values[k])}await handler(values)}catch(e){error.textContent=e.message}finally{submit.disabled=false}});
 return form
}
function openRecord(r){
 if(details[r.module])go(details[r.module],r.id);else if(r.module==='pages')go('CMS-03',r.id);else modal(labelOf(r),recordDetails(r))
}
function recordForm(module,record=null){
 const s=schemas[module],existing=record?.payload||{},spec={...s.fields};
 if(!record&&own()&&module!=='payments'&&spec.currency)existing.currency=rows('settings').find(r=>r.payload.name==='Default currency')?.payload.value||'USD';
 if(!record&&module==='events')existing.timezone=profile().timezone||'Asia/Kolkata';
 if(profile().role==='employee'){
  if(module==='tasks')for(const k of Object.keys(spec))if(!['status','checklist'].includes(k))delete spec[k];
  if(module==='notifications')for(const k of Object.keys(spec))if(k!=='status')delete spec[k];
  if(module==='support'&&record)for(const k of Object.keys(spec))if(!['message','status'].includes(k))delete spec[k];
 }
 if(own()&&!['settings','integrations','workflows'].includes(module))spec.assigned_user={label:'Assigned member',type:'select',choices:members.filter(m=>m.active).map(m=>({value:m.user_id,label:m.display_name+' · '+m.role}))};
 return fieldsForm(spec,{...existing,assigned_user:record?.assigned_user||''},record?'Save changes':'Create record',async values=>{
  const assigned=values.assigned_user;delete values.assigned_user;
  const body={payload:values,...(own()&&Object.hasOwn(spec,'assigned_user')?{assigned_user:assigned||null}:{}),...(record?{version:record.version}:{})};
  if(record)await api('/records/'+module+'/'+record.id,'PATCH',body);else await api('/records/'+module,'POST',body);
  if(dialog.open)dialog.close();notify('Record saved');if(current.endsWith('-03')&&['inquiries','clients','projects','pages'].includes(module))go(listRoutes[module]);else render()
 })
}
function createRecord(module,record=null){modal((record?'Edit ':'Create ')+schemas[module].label,recordForm(module,record))}
function uploadImage(){
 const form=n('form','live-form'),field=n('input','input');field.type='file';field.accept='image/png,image/jpeg,image/webp';field.required=true;field.setAttribute('aria-label','Image file');
 const label=n('input','input');label.placeholder='Alt text (optional)';label.maxLength=500;
 const submit=n('button','btn primary','Upload private image');submit.type='submit';
 form.append(n('p','sub','PNG, JPEG or WebP up to 2 MB. Access is owner-only.'),field,label,submit);
 form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{
  const file=field.files[0];if(!file||file.size>2*1024*1024)throw Error('Choose an image under 2 MB');
  const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  await api('/media/upload','POST',{name:file.name,mime:file.type,alt:label.value,base64:btoa(str)});dialog.close();notify('Image uploaded');render()
 }catch(e){notify(e.message)}finally{submit.disabled=false}});
 modal('Upload image',form)
}
function recordDetails(r){
 const list=n('dl','record-details'),payload=r.payload;
 for(const [key,s] of Object.entries(schemas[r.module].fields)){const d=n('div');d.append(n('dt','',s.label),n('dd','',display(r.module,key,payload[key],payload.currency)));list.append(d)}
 const actions=row();
 if(r.module==='media'&&r.payload.storageKey){const download=n('a','btn','Download private image');download.href='/api/media/'+r.id+'/download';download.download=r.payload.name;actions.append(download)}
 if(own()&&['invoices','payments'].includes(r.module)){const doc=n('a','btn',r.module==='invoices'?'Download invoice PDF':'Download receipt PDF');doc.href='/api/documents/'+(r.module==='invoices'?'invoice':'receipt')+'/'+r.id;doc.download='pratik-crm-document.pdf';actions.append(doc)}
 if(r.module==='events'&&own()&&!preview)actions.append(btn('Sync to Google Calendar',()=>modal('Sync calendar event',append(n('div'),n('p','sub','Copy event name, date and configured time zone to the dedicated authorized calendar.'),btn('Confirm sync',async()=>{await api('/integrations/google-calendar/sync','POST',{id:r.id,confirmed:true});dialog.close();notify('Calendar event synced')},true)))));
 if(canWrite(r.module))actions.append(btn('Edit record',()=>createRecord(r.module,r),true));
 if(r.module==='inquiries'&&canWrite('inquiries')&&!['Lost','Converted'].includes(payload.status))actions.append(btn('Convert to client',()=>modal('Convert inquiry',append(n('div'),n('p','sub','Create a linked client and mark this inquiry Converted.'),btn('Confirm conversion',async()=>{await api('/records/inquiries/'+r.id+'/convert','POST',{});dialog.close();notify('Inquiry converted');go('CLT-01')},true)))));
 if(own()&&r.module==='runs'&&payload.status==='Failed')actions.append(btn('Retry failed run',async()=>{const run=await api('/automation/retry','POST',{id:r.id});dialog.close();notify('Workflow result: '+run.payload.status);render()},true));
 if(own()&&!['invoices','payments','expenses','teamPayments','runs'].includes(r.module))actions.append(btn('Archive',()=>modal('Archive record',append(n('div'),n('p','sub','This record will be hidden from active lists.'),btn('Confirm archive',async()=>{await api('/records/'+r.module+'/'+r.id,'DELETE',{version:r.version});dialog.close();go(listRoutes[r.module]);notify('Archived')},true)))));
 return append(n('div'),n('p','mini',ref(r)),list,actions)
}
function relatedSpec(kind){
 if(kind==='note'||kind==='comment')return{body:{label:kind==='note'?'Note':'Comment',type:'textarea',required:true}};
 if(kind==='milestone')return{name:{label:'Milestone',type:'text',required:true},due:{label:'Due date',type:'date'},status:{label:'Status',type:'select',required:true,options:['Planned','In Progress','Completed','Cancelled']}};
 if(kind==='checklist')return{name:{label:'Checklist item',type:'text',required:true},done:{label:'Status',type:'select',required:true,options:['Pending','Completed']}};
 return{name:{label:'Document name',type:'text',required:true},alt:{label:'Description',type:'textarea'}};
}
const relatedPath=r=>'/related/'+r.module+'/'+r.id;
function editRelated(r,kind,item=null,refresh=render){
 const spec=relatedSpec(kind),value={...item?.payload,...(kind==='checklist'?{done:item?.payload?.done?'Completed':'Pending'}:{}),...(kind==='milestone'&&!item?{status:'Planned'}:{})};
 modal((item?'Edit ':'Add ')+kind,fieldsForm(spec,value,'Save',async v=>{if(kind==='checklist')v.done=v.done==='Completed';await api(relatedPath(r)+(item?'/'+item.id:''),item?'PATCH':'POST',item?{version:item.version,payload:v}:{kind,payload:v});dialog.close();await refresh()}))
}
function attachRelated(r,refresh){
 const form=n('form','live-form'),field=n('input','input');field.type='file';field.accept='application/pdf,image/png,image/jpeg,image/webp';field.required=true;field.setAttribute('aria-label','Choose private attachment');
 const submit=n('button','btn primary','Upload attachment');submit.type='submit';form.append(n('p','sub','PDF, PNG, JPEG or WebP · up to 2 MB. Downloads are restricted to authorized record users.'),field,submit);
 form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{const f=field.files[0];if(!f||f.size>2*1024*1024)throw Error('Select a file within 2 MB');const bytes=new Uint8Array(await f.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));await api(relatedPath(r),'POST',{kind:'attachment',payload:{name:f.name},file:{base64:btoa(str),mime:f.type}});dialog.close();await refresh()}catch(e){notify(e.message)}finally{submit.disabled=false}});
 modal('Attach private document',form)
}
async function detailedRecord(r){
 const host=n('div','detail-tabs'),tabs=n('div','tabs'),view=n('div');host.append(tabs,view);
 const config={inquiries:['Overview','Activity','Notes','Documents'],clients:['Overview','Projects','Invoices','Payments','Documents','Activity'],projects:['Overview','Milestones','Tasks','Files','Payments','Activity'],tasks:['Overview','Checklist','Comments','Attachments']};
 const available=config[r.module].filter(t=>own()||!['Invoices','Payments'].includes(t));
 let active='Overview';let related=await api(relatedPath(r));const canEdit=canWrite(r.module);
 const refresh=async()=>{related=await api(relatedPath(r));draw()};
 const draw=()=>{
  tabs.replaceChildren(...available.map(label=>{const b=btn(label,()=>{active=label;draw()});b.className='tab '+(active===label?'active':'');return b}));view.replaceChildren();
  if(active==='Overview'){view.append(card('Record information',recordDetails(r)));if(r.module==='projects')view.append(card('Delivery progress',kpi('Task completion',projectProgress(r,rows('tasks'))+'%','Calculated from linked active tasks')));return}
  if(active==='Activity'){view.append(card('Activity timeline',table(['Time','Action','Actor'],related.activity.map(x=>[new Date(x.created_at).toLocaleString(),String(x.action).replaceAll('_',' '),members.find(m=>m.user_id===x.actor_id)?.display_name||(x.actor_id===profile().id?profile().name:'Workspace member')]))));return}
  if(['Projects','Invoices','Payments','Tasks'].includes(active)){
   const projectIds=r.module==='clients'?rows('projects').filter(x=>x.payload.clientId===r.id).map(x=>x.id):[r.id];
   const invoices=rows('invoices').filter(x=>projectIds.includes(x.payload.projectId));
   const linked=active==='Projects'?rows('projects').filter(x=>x.payload.clientId===r.id):active==='Tasks'?rows('tasks').filter(x=>x.payload.projectId===r.id):active==='Invoices'?invoices:rows('payments').filter(x=>invoices.some(i=>i.id===x.payload.invoiceId));
   view.append(card(active,table(['Reference','Name / description','Status','Action'],linked.map(x=>[ref(x),labelOf(x),x.payload.status||'Recorded',btn('View',()=>openRecord(x))]))));return
  }
  const kind=active==='Milestones'?'milestone':active==='Checklist'?'checklist':active==='Comments'?'comment':active==='Notes'?'note':'attachment';
  const items=related.items.filter(x=>x.kind===kind),panel=card(active);
  if(canEdit)panel.append(btn(kind==='attachment'?'＋ Upload file':'＋ Add '+kind,()=>kind==='attachment'?attachRelated(r,refresh):editRelated(r,kind,null,refresh),true));
  if(!items.length)panel.append(n('p','sub','No '+active.toLowerCase()+' yet.'));
  for(const item of items){const p=item.payload,content=append(n('div','related-item'),n('b','',p.name||p.body),n('span','mini',p.status||p.due||new Date(item.created_at).toLocaleDateString()));
   const mine=own()||item.actor_id===profile().id;
   if(kind==='checklist'){const check=n('input');check.type='checkbox';check.checked=p.done;check.disabled=!canEdit;check.setAttribute('aria-label','Mark '+p.name+' complete');check.addEventListener('change',async()=>{try{await api(relatedPath(r)+'/'+item.id,'PATCH',{version:item.version,payload:{name:p.name,done:check.checked}});await refresh()}catch(e){check.checked=!check.checked;notify(e.message)}});content.prepend(check)}
   if(kind==='attachment'){const download=n('a','btn','Download');download.href='/api'+relatedPath(r)+'/'+item.id+'/download';download.download=p.name;content.append(download)}
   if(canEdit&&mine)content.append(btn('Edit',()=>editRelated(r,kind,item,refresh)),btn('Archive',()=>modal('Archive item',append(n('div'),n('p','sub','This item will no longer be visible in the active record.'),btn('Confirm',async()=>{await api(relatedPath(r)+'/'+item.id,'DELETE',{version:item.version});dialog.close();await refresh()},true)))));
   panel.append(content)
  }
  view.append(panel)
 };
 draw();return host
}
const csvSafe=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
function exportCSV(title,headers,values){const csv=[headers,...values].map(r=>r.map(csvSafe).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),link=n('a');link.href=url;link.download='pratik-crm-'+title+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function table(headers,values){
 const t=n('table','table'),thead=n('thead'),h=n('tr'),body=n('tbody');
 for(const col of headers)h.append(n('th','',col));thead.append(h);t.append(thead,body);
 for(const cells of values){const tr=n('tr');for(const c of cells)tr.append(append(n('td'),c instanceof Node?c:n('span','',c??'—')));body.append(tr)}
 if(!values.length){const tr=n('tr'),td=n('td','empty-state','No records yet.');td.colSpan=headers.length;tr.append(td);body.append(tr)}
 return append(n('div','table-scroll'),t)
}
function listScreen(module,container,override=rows(module)){
 const s=schemas[module],keys=Object.keys(s.fields).filter(k=>s.fields[k].type!=='textarea').slice(0,7);
 const filter=n('input','search');filter.type='search';filter.placeholder='Search records…';filter.setAttribute('aria-label','Search records');
 const select=n('select','btn');select.setAttribute('aria-label','Filter by status');
 const all=n('option','','All statuses');all.value='';select.append(all);for(const v of new Set(override.map(r=>r.payload.status).filter(Boolean))){const o=n('option','',v);o.value=v;select.append(o)}
 const view=n('div','card tablecard'),foot=n('div','footerline');
 const headers=['Reference',...keys.map(k=>s.fields[k].label),'Action'];
 let filtered=[],page=0;const perPage=25;
 const redraw=()=>{filtered=override.filter(r=>(!select.value||r.payload.status===select.value)&&[ref(r),...Object.values(r.payload)].join(' ').toLowerCase().includes(filter.value.toLowerCase()));
 page=Math.min(page,Math.max(0,Math.ceil(filtered.length/perPage)-1));view.replaceChildren(append(n('div','cardhead'),n('h2','h2',s.label)),table(headers,filtered.slice(page*perPage,(page+1)*perPage).map(r=>[ref(r),...keys.map(k=>k==='status'?status(display(module,k,r.payload[k],r.payload.currency)):display(module,k,r.payload[k],r.payload.currency)),btn('View',()=>openRecord(r))])),foot);foot.replaceChildren(n('span','',filtered.length+' record(s) · Page '+(page+1)+' of '+Math.max(1,Math.ceil(filtered.length/perPage))),row(btn('Previous',()=>{page=Math.max(0,page-1);redraw()}),btn('Next',()=>{page=Math.min(Math.max(0,Math.ceil(filtered.length/perPage)-1),page+1);redraw()})))};
 filter.addEventListener('input',()=>{page=0;redraw()});select.addEventListener('change',()=>{page=0;redraw()});redraw();
 const action=row(filter,select,btn('Export CSV',()=>exportCSV(module,headers.slice(0,-1),filtered.map(r=>[ref(r),...keys.map(k=>display(module,k,r.payload[k],r.payload.currency))]))));
 if(canWrite(module)&&!(profile().role==='employee'&&module!=='support'))action.append(btn('＋ New record',()=>module==='pages'?go('CMS-03'):createRecord(module),true));
 if(module==='notifications')action.append(btn('Mark all read',async()=>{for(const r of filtered.filter(r=>r.payload.status==='Unread'))await api('/records/notifications/'+r.id,'PATCH',{version:r.version,payload:own()?{...r.payload,status:'Read'}:{status:'Read'}});render()}));
 container.append(action,view);
}
function kpi(label,value,sub=''){return append(n('div','card kpi'),n('div','label',label),n('strong','',value),sub?n('span','mini',sub):null)}
let reportPeriod='month',customRange=null;
const currentRange=()=>customRange||periodRange(reportPeriod);
function periodControl(refresh){
 const select=n('select','btn');for(const [key,label] of [['month','This month'],['30','Last 30 days'],['90','Last 90 days'],['year','This year'],['all','All time'],['custom','Custom range']]){const o=n('option','',label);o.value=key;select.append(o)}
 select.value=customRange?'custom':reportPeriod;
 select.addEventListener('change',()=>{if(select.value==='custom'){modal('Custom date range',fieldsForm({from:{label:'Start date',type:'date',required:true},to:{label:'End date',type:'date',required:true}},currentRange(),'Apply',async v=>{if(v.from>v.to)throw Error('Start date must precede end date');customRange=v;dialog.close();refresh()}));return}reportPeriod=select.value;customRange=null;refresh()});
 return select
}
function barChart(series,formatter=v=>v){
 const high=Math.max(1,...series.map(s=>s.value)),body=n('div','live-bars');
 for(const s of series){const track=n('div','live-track'),bar=n('div','live-bar');bar.style.width=Math.min(100,Math.max(0,s.value/high*100))+'%';track.append(bar);body.append(row(n('span','mini',s.label),n('b','',formatter(s.value))),track)}
 return body
}
function projectChart(projects){return barChart(schemas.projects.fields.status.options.map(s=>({label:s,value:projects.filter(p=>p.payload.status===s).length})))}
function overview(container,isMobile=false,reports=false){
 const role=profile().role,range=currentRange(),m=dashboardMetrics(data,role,range),projects=rows('projects'),tasks=rows('tasks'),f=financeMetrics(data,range),currency=Object.keys(f).find(c=>c==='INR'&&(f[c].invoiceCount||f[c].revenue||f[c].expenses))||'USD';
 let metrics;
 if(role==='owner')metrics=[kpi('Total inquiries',m.inquiries,'Selected period'),kpi('Total clients',m.clients,'Selected period'),kpi('Active projects',m.activeProjects),kpi('Pending payments',money(f[currency].outstanding,currency),'Current balance'),kpi('Revenue received',money(f[currency].revenue,currency),'Selected period'),kpi('Conversion rate',m.conversion+'%')];
 else if(role==='partner')metrics=[kpi('Assigned inquiries',m.inquiries),kpi('Clients',m.clients),kpi('Active projects',m.activeProjects),kpi('Open tasks',m.openTasks),kpi('Overdue',m.overdue),kpi('Due this week',m.dueWeek)];
 else metrics=[kpi('My projects',m.activeProjects),kpi('Open tasks',m.openTasks),kpi('Completed tasks',m.completedTasks),kpi('Due today',m.dueToday),kpi('Upcoming meetings',m.meetings),kpi('Project progress',m.progress+'%')];
 container.append(row(periodControl(render),a(role==='employee'?'TSK-01':'INQ-01',role==='employee'?'My tasks':'View inquiries')),grid('kpis',...metrics));
 const priorities=tasks.filter(t=>t.payload.due&&t.payload.status!=='Completed'&&t.payload.status!=='Cancelled').sort((a,b)=>a.payload.due.localeCompare(b.payload.due)).slice(0,5);
 if(own())container.append(grid('split',card('Revenue performance · '+currency,barChart(monthlyRevenue(data,currency),v=>money(v,currency))),card('Project status',projectChart(projects))));
 else container.append(grid('split',card('My project activity',projectChart(projects)),card('Upcoming priorities',table(['Task','Due date'],priorities.map(t=>[a('TSK-02',labelOf(t),'',t.id),t.payload.due])))));
 container.append(grid('split',card('Recent projects',table(['Project','Status','Progress','Due date'],projects.slice(0,5).map(r=>[a('PRJ-02',labelOf(r),'',r.id),status(r.payload.status),projectProgress(r,tasks)+'%',r.payload.due||'—']))),card('Business insights',...(profile().notificationPreference==='Quiet'?[]:rows('notifications').slice(0,5)).map(r=>append(n('div','listrow'),n('div','meta',r.payload.name),status(r.payload.status))),profile().notificationPreference==='Quiet'?n('p','sub','Quiet mode is on. All notifications remain available in Notifications.'):rows('notifications').length?null:n('p','sub','No activity yet.'))));
 if(reports){container.append(grid('split',card('Inquiry conversion',barChart([{label:'Converted',value:m.converted},{label:'Other inquiries',value:m.inquiries-m.converted}])),card('Team delivery',barChart([{label:'Completed tasks',value:m.completedTasks},{label:'Open tasks',value:m.openTasks},{label:'Overdue',value:m.overdue}]))),btn('Export analytics',()=>exportCSV('analytics',['Metric','Value'],[['Inquiries',m.inquiries],['Clients',m.clients],['Conversion %',m.conversion],['Open tasks',m.openTasks],['Completed tasks',m.completedTasks]])))}
}
function board(module,container){const statuses=schemas[module].fields.status.options,kanban=n('div','kanban');for(const stage of statuses){const entries=rows(module).filter(r=>r.payload.status===stage),lane=n('section','lane');lane.append(n('h3','',stage+' · '+entries.length));for(const r of entries){const ticket=n('div','ticket');ticket.append(n('h4','',labelOf(r)),n('p','mini',ref(r)),btn('View',()=>openRecord(r)));if(canWrite(module)){const sel=n('select','input');for(const s of statuses){const o=n('option','',s);o.value=s;sel.append(o)}sel.value=stage;sel.addEventListener('change',async()=>{try{await api('/records/'+module+'/'+r.id,'PATCH',{version:r.version,payload:{...r.payload,status:sel.value}});render()}catch(e){notify(e.message);sel.value=stage}});ticket.append(sel)}lane.append(ticket)}kanban.append(lane)}container.append(kanban)}
function calendar(container){
 const d=new Date(month.getFullYear(),month.getMonth(),1),count=new Date(d.getFullYear(),d.getMonth()+1,0).getDate(),cal=n('div','calendar'),offset=(d.getDay()+6)%7;
 for(const day of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])cal.append(n('div','day head',day));
 for(let i=0;i<offset;i++)cal.append(n('div','day'));
 const events=[...rows('events').map(r=>({r,date:r.payload.date})),...rows('projects').map(r=>({r,date:r.payload.due})),...rows('tasks').map(r=>({r,date:r.payload.due})),...rows('inquiries').map(r=>({r,date:r.payload.followUp}))];
 for(let i=1;i<=count;i++){const cell=n('div','day');cell.append(n('b','',i));const iso=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(i).padStart(2,'0');for(const {r} of events.filter(e=>e.date===iso))cell.append(btn(labelOf(r),()=>openRecord(r)));cal.append(cell)}
 container.append(row(btn('‹ Previous',()=>{month=new Date(d.getFullYear(),d.getMonth()-1,1);render()}),n('h2','h2',d.toLocaleDateString('en',{month:'long',year:'numeric'})),btn('Next ›',()=>{month=new Date(d.getFullYear(),d.getMonth()+1,1);render()}),canWrite('events')?btn('＋ New event',()=>createRecord('events'),true):null),append(n('div','calendar-wrap'),cal),card('Events',table(['Name','Date','Time','Action'],rows('events').map(r=>[labelOf(r),r.payload.date,r.payload.time||'—',btn('View',()=>openRecord(r))]))))
}
function financeView(container){
 const f=financeMetrics(data,currentRange());
 container.append(row(periodControl(render),btn('Export finance report',()=>exportCSV('finance',['Currency','Measure','Amount'],Object.entries(f).flatMap(([c,v])=>Object.entries(v).map(([k,x])=>[c,k,k==='paidInvoices'||k==='invoiceCount'?x:(x/100).toFixed(2)]))))));
 for(const [c,m] of Object.entries(f)){container.append(card('Financial overview · '+c,grid('kpis',kpi('Revenue received',money(m.revenue,c)),kpi('Expenses',money(m.expenses+m.teamPayouts,c)),kpi('Net cash movement',money(m.net,c)),kpi('Outstanding',money(m.outstanding,c)),kpi('Overdue',money(m.overdue,c)),kpi('Paid invoices',m.paidInvoices)),grid('split',card('Revenue trend',barChart(monthlyRevenue(data,c),v=>money(v,c))),card('Operational income summary',table(['Measure','Amount'],[['Issued invoices in period',money(m.billed,c)],['Payments received',money(m.revenue,c)],['Expenses',money(m.expenses,c)],['Team payouts',money(m.teamPayouts,c)],['Net cash movement',money(m.net,c)]])))))}
 container.append(n('p','mini','Cash-flow and billed-income summaries, not certified accrual or tax statements. Currencies are never combined.'))
}
function automationView(container,id,active){
 const rules=rows('workflows'),runs=rows('runs'),failed=runs.filter(r=>r.payload.status==='Failed').length;
 container.append(grid('kpis',kpi('Enabled workflows',rules.filter(r=>r.payload.status==='Enabled').length),kpi('Logged runs',runs.length),kpi('Successful runs',runs.filter(r=>r.payload.status==='Success').length),kpi('Failed runs',failed)));
 if(id==='AUTO-01')container.append(card('Scheduled reminders',n('p','sub','Run due-date checks on demand. Each configured rule runs at most once for a source record per day.'),btn('Run due checks',async()=>{const r=await api('/automation/run-due','POST',{});notify(r.runs+' new runs · '+r.failed+' failed');render()},true),a('AUTO-02','Workflow activity')));
 if(active)container.append(card('Workflow details',recordDetails(active)));else listScreen(id==='AUTO-01'?'workflows':'runs',container);
}
function settingsView(container,websiteOnly=false){
 const spec={
  'Workspace name':{label:'Workspace name',type:'text',required:true},
  'Default currency':{label:'Default currency',type:'select',options:['USD','INR'],required:true},
  'Time zone':{label:'Workspace time zone',type:'select',options:['Asia/Kolkata','UTC','America/New_York','Europe/London'],required:true},
  'Business email':{label:'Business email',type:'email',required:true},
  'Website URL':{label:'Portfolio website URL',type:'url',required:true}
 };
 const preferred={'Workspace name':'Pratik CRM','Default currency':'USD','Time zone':'Asia/Kolkata'};
 for(const [name,field] of Object.entries(spec)){
  if(websiteOnly&&!['Business email','Website URL'].includes(name))continue;
  const item=rows('settings').find(r=>r.payload.name===name);
  container.append(card(name,fieldsForm({value:field},{value:item?.payload.value||preferred[name]||''},'Save',async v=>{
   const payload={name,value:v.value};if(item)await api('/records/settings/'+item.id,'PATCH',{version:item.version,payload});else await api('/records/settings','POST',{payload});
   notify('Setting saved');render()
  })));
 }
 container.append(card('Connection status',n('p','sub','Only non-secret preferences are stored here. External publishing and account connections must be authorized separately.'),a('INT-01','Manage integrations')));
}
function cmsEditor(record){
 const form=recordForm('pages',record),previewBox=n('div','card'),heading=n('h2','h2'),body=n('p','cms-preview-text'),path=n('p','mini');
 previewBox.append(n('h3','mini','Content preview · draft only'),path,heading,body);
 const update=()=>{const f=new FormData(form);path.textContent='/'+(f.get('slug')||'draft');heading.textContent=f.get('heading')||f.get('name')||'Page title';body.textContent=f.get('content')||'Page content'};
 form.addEventListener('input',update);update();return grid('split',card('Page content',form),previewBox)
}
function exportDrafts(){
 const drafts=Object.fromEntries(['pages','portfolio','reviews'].map(k=>[k,rows(k).filter(r=>r.payload.status==='Ready for review').map(r=>r.payload)]));
 const url=URL.createObjectURL(new Blob([JSON.stringify(drafts,null,2)],{type:'application/json'})),link=n('a');link.href=url;link.download='pratik-crm-review-ready-content.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function teamView(container,id){
 if(id==='TEAM-03'){container.append(card('Role permissions',table(['Module','Owner','Partner','Employee'],Object.entries(schemas).map(([k,s])=>[s.label,...['owner','partner','employee'].map(r=>access[r].write.includes(k)?'Read / permitted write':access[r].read.includes(k)?'Read only':'Denied')])),n('p','mini','Partner and employee require externally verified managed desktops. The policy is enforced by the backend.')));return}
 if(id==='TEAM-04'){const invite=await api('/team/invite-status');if(invite.enabled)container.append(card('Invite team member',n('p','sub','An invitation is sent by the configured email provider. Access remains disabled until the owner activates the membership and managed desktop verification is configured.'),fieldsForm({name:{label:'Full name',type:'text',required:true},email:{label:'Email address',type:'email',required:true},role:{label:'Role',type:'select',options:['partner','employee'],required:true}},{},'Review invitation',async v=>{modal('Send invitation to '+v.email,append(n('div'),n('p','sub','The recipient will receive an invitation. The membership will remain inactive.'),btn('Confirm send',async()=>{await api('/team/invite','POST',{...v,confirmed:true});dialog.close();notify('Invitation requested');go('TEAM-01')},true)))})));else container.append(card('Email invitations',status('Configuration required'),n('p','sub','Invite email is disabled until the owner configures and tests delivery.')));container.append(card('Add existing identity',n('p','sub','Create the invite-only identity in Supabase first. Add its user ID here; no email invitation is sent by this screen.'),fieldsForm({id:{label:'Identity user UUID',type:'text',required:true},name:{label:'Full name',type:'text',required:true},role:{label:'Role',type:'select',options:['partner','employee'],required:true},active:{label:'Status',type:'select',options:['Active','Inactive'],required:true}},{active:'Inactive'},'Save member',async v=>{await api('/team','POST',{id:v.id,name:v.name,role:v.role,active:v.active==='Active'});go('TEAM-01');notify('Membership saved')})));return}
 if(id==='TEAM-02'&&currentRecord){const m=members.find(x=>x.user_id===currentRecord);if(m){container.append(card(m.display_name,n('p','sub',m.role+' · '+(m.active?'Active':'Inactive')),n('p','mini',m.user_id),own()&&m.role!=='owner'?fieldsForm({name:{label:'Name',type:'text',required:true},role:{label:'Role',type:'select',options:['partner','employee'],required:true},active:{label:'Status',type:'select',options:['Active','Inactive'],required:true}},{name:m.display_name,role:m.role,active:m.active?'Active':'Inactive'},'Update membership',async v=>{await api('/team','POST',{id:m.user_id,name:v.name,role:v.role,active:v.active==='Active'});notify('Updated');render()}):null));return}}
 container.append(card('Team directory',own()?a('TEAM-04','＋ Add member'):null,table(['Name','Role','Status','Action'],members.map(m=>[m.display_name,m.role,m.active?'Active':'Inactive',a('TEAM-02','View','btn',m.user_id)]))))
}
async function securityView(container,id){
 if(id==='SEC-02'){const {rows:r}=await api('/audit');container.append(card('Audit logs',table(['Time','Actor','Action','Target'],r.map(v=>[new Date(v.created_at).toLocaleString(),members.find(m=>m.user_id===v.actor_id)?.display_name||v.actor_id||'System',v.action,v.target||'—'])),btn('Export CSV',()=>exportCSV('audit',['Time','Actor','Action','Target'],r.map(v=>[v.created_at,v.actor_id,v.action,v.target])))));return}
 const sessions=(await api('/sessions')).rows;container.append(card('Active sessions',n('p','sub','Sessions on this server instance. Revocation signs the selected session out.'),table(['Member','Last active','Expires','Action'],sessions.map(v=>[members.find(m=>m.user_id===v.userId)?.display_name||'Member',new Date(v.last).toLocaleString(),new Date(v.expires).toLocaleString(),v.current?'Current session':btn('Revoke',async()=>{await api('/sessions/revoke','POST',{id:v.id});notify('Session revoked');render()})]))));
 if(preview){container.append(card('Fictional security preview',n('p','sub','Actual MFA and trusted-device verification are not active in this offline preview.')));return}
 const {rows:r,current}=await api('/devices');container.append(grid('split',card('Account security',row(n('b','','Two-factor authentication'),status('Enabled')),n('p','sub','Only the owner can approve new browser devices. Partner and employee device attestation is required.'),btn('Generate one-time device approval code',async()=>{const v=await api('/device/code','POST',{});modal('Approve a new device',append(n('div'),n('p','sub','After MFA on the new device, enter this code. Expires in 10 minutes.'),n('code','approval-code',v.code)))},true)),card('Approved devices',table(['Device','Approved','Status','Action'],r.map(d=>[d.label,new Date(d.created_at).toLocaleString(),d.revoked_at?'Revoked':d.id===current?'Current':'Approved',d.id===current||d.revoked_at?'—':btn('Revoke',async()=>{await api('/devices/revoke','POST',{id:d.id});render()})])))))
}
function authView(id){
 const box=n('div','authbox'),brand=append(n('div','authbrand'),Object.assign(n('img'),{src:'/logo.svg',alt:'Pratik CRM',width:76,height:76}),n('h2','','Pratik CRM'));
 const section=append(n('section','page auth'),box,n('footer','authfooter','Private workspace · Pratik CRM'));box.append(brand);
 const heading=(h,t)=>box.append(n('h1','',h),n('p','authsub',t));
 const field=(label,type='text',required=true)=>({label,type,required});
 if(preview){
  heading('Explore Pratik CRM','Local fictional workspace. Do not enter real client information.');
  for(const role of ['owner','partner','employee'])box.append(btn('Preview '+role,async()=>{state=await api('/preview/start','POST',{role});go(dashboard())},role==='owner'));
  return section
 }
 if(id==='AUTH-02'){heading('Forgot password?','Request secure recovery instructions.');box.append(fieldsForm({email:field('Email address','email')},{},'Send reset instructions',async v=>{await api('/recovery/request','POST',v);notify('If the account exists, recovery instructions will be sent.');go('AUTH-03')}),a('AUTH-01','Back to sign in','mini'));return section}
 if(id==='AUTH-03'&&new URLSearchParams(location.search).get('mode')==='invite'){heading('Accept your invitation','Enter the invitation token and choose a password of at least 12 characters.');box.append(fieldsForm({token:field('Invitation token'),password:field('New password','password'),confirm:field('Confirm password','password')},{},'Accept invitation',async v=>{if(v.password!==v.confirm)throw Error('Passwords do not match');const result=await api('/invite/accept','POST',{token:v.token,password:v.password});history.replaceState(null,'','/#AUTH-01');state={step:'login'};render();notify(result.active?'Invitation accepted':'Invitation accepted. Owner activation is required.')}),a('AUTH-01','Back to sign in','mini'));return section}
 if(id==='AUTH-03'){heading('Reset your password','Enter the recovery token from your email and a new password.');box.append(fieldsForm({token:field('Recovery token'),password:field('New password','password'),confirm:field('Confirm password','password')},{},'Update password',async v=>{if(v.password!==v.confirm)throw Error('Passwords do not match');await api('/recovery/reset','POST',{token:v.token,password:v.password});state={step:'login'};go('AUTH-01');notify('Password updated')}),a('AUTH-01','Back to sign in','mini'));return section}
 if(state.step==='mfa'){heading('Verify your identity','Use your authenticator app to continue.');
  if(!state.hasFactor)box.append(btn('Set up authenticator',async()=>{const v=await api('/mfa/enroll','POST',{});state.hasFactor=true;const secret=n('code','approval-code',v.secret);box.append(n('p','mini','Add this setup key manually in your authenticator app, then verify the six-digit code.'),secret,verifyForm());},true));else box.append(verifyForm());
  box.append(btn('Cancel',logout));return section}
 if(state.step==='device'){heading('Device access restricted',own()?'Approve this browser using a one-time code generated on a trusted device.':'A verified managed desktop is required. Contact the workspace owner.');if(own())box.append(fieldsForm({label:field('Device name'),code:field('Approval code')},{},'Approve device',async v=>{state=await api('/device/redeem','POST',v);go(dashboard())}));box.append(btn('Back to sign in',logout));return section}
 heading('Welcome back.','Sign in to your workspace.');
 box.append(fieldsForm({email:field('Email address','email'),password:field('Password','password')},{},'Sign in',async v=>{state=await api('/login','POST',v);go(state.step==='ready'?dashboard():state.step==='mfa'?'AUTH-04':'AUTH-05')}),row(a('AUTH-02','Forgot password?','mini')),n('p','mini','Private workspace access · Multi-factor verification required'));return section
}
function verifyForm(){return fieldsForm({code:{label:'Six-digit authentication code',type:'text',required:true}},{},'Verify access',async v=>{state=await api('/mfa/verify','POST',v);go(state.step==='ready'?dashboard():'AUTH-05')})}
async function logout(){try{await api('/logout','POST',{})}finally{state={step:'login'};data={};members=[];go('AUTH-01')}}
async function shell(id,content){
 const mobile=id.startsWith('MOB');
 if(mobile){const p=n('section','mobilepage'),top=append(n('div','mtop'),Object.assign(n('img'),{src:'/logo.svg',alt:'Pratik CRM',width:32,height:32}),n('b','','Pratik CRM'),btn('Sign out',logout)),body=n('div','mbody'),bottom=n('nav','mbottom');for(const [key,label] of Object.entries(mobileNav))bottom.append(a(key,label,key===id?'active':''));body.append(content);return append(p,top,body,bottom)}
 const role=profile().role,template=n('template'),r=await fetch('/screens/'+roleDash[role]+'-sidebar.html');template.innerHTML=await r.text();const side=template.content.querySelector('aside');
 for(const badge of side.querySelectorAll('.nav small'))badge.remove();
 for(const nav of side.querySelectorAll('.nav')){
  const label=nav.textContent.replace(/\d+$/,'').replace('＋','').trim().replace(/\s+/g,' ');let dest=label==='Overview'?roleDash[role]:sidebarMap[label];
  if(!dest||!allowedScreen(role,dest)){nav.remove();continue}const link=a(dest,undefined,'nav');link.append(...nav.childNodes);if(dest.split('-')[0]===id.split('-')[0])link.classList.add('active');nav.replaceWith(link)
 }
 const sidefoot=side.querySelector('.sidefoot');if(sidefoot)sidefoot.textContent='Private workspace';
 const header=append(n('header','header'),btn('☰',()=>side.classList.toggle('open')),n('b','crumb',title(id)),append(n('div','right'),a('NOT-01','Notifications'),a('ACC-01',profile().name),own()?a('MOB-01','Mobile view'):null,btn('Sign out',logout)));
 const subnav=n('nav','subnav');for(const [key,txt] of pages)if(key.startsWith(id.split('-')[0]+'-')&&allowedScreen(role,key)&&!key.startsWith('DASH'))subnav.append(a(key,title(key),key===id?'active':''));
 const workspace=append(n('div','workspace'),header,subnav.children.length>1?subnav:null,content);
 return append(n('section','page'),side,workspace)
}
async function render(){
 const token=++revision;let [id,record]=location.hash.slice(1).split('/');id=id||'AUTH-01';current=id;currentRecord=record||'';
 try{
  if(state.step!=='ready'){const authId=state.step==='mfa'?'AUTH-04':state.step==='device'?'AUTH-05':['AUTH-02','AUTH-03'].includes(id)?id:'AUTH-01';app.replaceChildren(authView(authId));return}
  if(!pages.has(id)||!allowedScreen(profile().role,id)||id.startsWith('AUTH')){go(dashboard());return}
  const summary=await api('/summary');if(token!==revision)return;data=summary.data;state.member=summary.member;members=profile().role==='employee'?[]:(await api('/team')).rows;if(token!==revision)return;
  const main=n('main','main live-main');const mod=routeModules[id];const active=record&&mod?find(mod,record):null;
  const heading=id.startsWith('DASH')||id==='MOB-01'?'Welcome, '+profile().name:active?labelOf(active):title(id);
  if(preview)main.append(n('div','demo-bar','FICTIONAL LOCAL PREVIEW · data persists locally · no live authentication or device assurance'));
  main.append(append(n('div','top'),append(n('div'),n('h1','',heading),n('p','sub',(rows('settings').find(r=>r.payload.name==='Workspace name')?.payload.value||'Private workspace')+' · '+profile().role[0].toUpperCase()+profile().role.slice(1)))));
  if(id.startsWith('DASH')||id==='MOB-01')overview(main,id==='MOB-01');
  else if(id==='MOB-02'||id==='MOB-03'||id==='MOB-04'||id==='MOB-05')listScreen({'MOB-02':'inquiries','MOB-03':'clients','MOB-04':'projects','MOB-05':'notifications'}[id],main);
  else if(id==='INQ-04'||id==='PRJ-04')board(mod,main);
  else if(id==='CAL-01')calendar(main);
  else if(id==='FIN-01'||id==='FIN-06')financeView(main);
  else if(id.startsWith('TEAM'))await teamView(main,id);
  else if(id.startsWith('SEC'))await securityView(main,id);
  else if(id==='ACC-01')main.append(card('My profile',n('p','mini',profile().role),n('p','mini',profile().id),n('p','sub','Preferences are saved to your profile. Quiet mode does not discard notification records.'),fieldsForm({name:{label:'Display name',type:'text',required:true},timezone:{label:'Time zone',type:'select',options:['Asia/Kolkata','UTC','America/New_York','Europe/London'],required:true},notificationPreference:{label:'Notification preference',type:'select',options:['In-app','Quiet'],required:true}},{name:profile().name,timezone:profile().timezone,notificationPreference:profile().notificationPreference},'Save changes',async v=>{state.member=await api('/profile','PATCH',v);notify('Profile saved');render()}),btn('Sign out',logout)));
  else if(id==='CMS-01')main.append(grid('kpis',kpi('Pages',rows('pages').length),kpi('Portfolio items',rows('portfolio').length),kpi('Reviews',rows('reviews').length)),card('Website management',n('p','sub','Prepare and review content within the CRM. Publishing to the portfolio requires a separately authorized connection.'),row(a('CMS-02','Pages'),a('CMS-04','Portfolio & services'),a('CMS-05','Reviews'),a('CMS-06','Media')),btn('Export review-ready content',()=>exportDrafts())));
  else if(id==='CMS-07')settingsView(main,true);
  else if(id==='SET-01')settingsView(main);
  else if(id==='CMS-03')main.append(cmsEditor(active));
  else if(id==='AUTO-01'||id==='AUTO-02')automationView(main,id,active);
  else if(id==='HLP-01'){main.append(card('Help centre',n('p','sub','Use this private workspace to submit an internal request. Contact your owner for account access, permissions, or external connections.'),n('p','mini','Never include passwords, tokens, payment card details or recovery codes in a support request.')));listScreen('support',main)}

  else if(id==='REP-01'){overview(main,false,true);if(own())financeView(main)}
  else if(mod&&['INQ-03','CLT-03','PRJ-03'].includes(id))main.append(card('Record information',recordForm(mod,active)));
  else if(mod&&active)main.append(['inquiries','clients','projects','tasks'].includes(mod)?await detailedRecord(active):card('Record details',recordDetails(active)));
  else if(mod){if(mod==='integrations'){
 const connections=await api('/integrations/status');const controls=card('Google Workspace',n('p','sub',connections.googleSheets?'Google credentials configured. Export only after authorization.':'Google OAuth is not connected.'),row(status(connections.googleSheets?'Connected configuration':'Configuration required'),status(connections.googleCalendar?'Calendar configured':'Configuration required')));
 if(connections.googleSheets&&!preview)controls.append(fieldsForm({module:{label:'Snapshot source',type:'select',required:true,options:['inquiries','clients','projects','tasks','events']}},{},'Create new private snapshot',async v=>{modal('Confirm Google Sheets export',append(n('div'),n('p','sub','Creates a new spreadsheet containing selected record fields. Contact details, notes and finance figures are excluded.'),btn('Confirm export',async()=>{const result=await api('/integrations/google-sheets/export','POST',{module:v.module,confirmed:true});const link=n('a','btn','Open Google spreadsheet');link.href=result.url;link.target='_blank';link.rel='noopener noreferrer';modal('Snapshot created',link)},true)))}));
 main.append(controls,n('p','note','Other integration credentials and connections require separate activation.'));
 }if(mod==='media')main.append(row(n('p','note','Private images or HTTPS media references.'),own()?btn('＋ Upload image',uploadImage,true):null));listScreen(mod,main)}
  else main.append(n('p','sub','No records available.'));
  const page=await shell(id,main);if(token===revision)app.replaceChildren(page);
 }catch(e){if(token===revision){app.replaceChildren(append(n('main','loading'),n('p','error-note',e.message),btn('Try again',render),btn('Sign out',logout)))}}
}
window.addEventListener('hashchange',render);
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
try{state=await api('/session')}catch{state={step:'login'}}
if(state.step==='ready'&&(!location.hash||location.hash.startsWith('#AUTH')))go(dashboard());else await render();
