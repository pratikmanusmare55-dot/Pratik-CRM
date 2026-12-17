const app=document.querySelector('#app'), toast=document.querySelector('#toast'), dialog=document.querySelector('#dialog'), dc=document.querySelector('#dialog-content');
const {demo}=await fetch('/api/config').then(r=>r.json());
if(!demo) throw new Error('Demo disabled');
const manifest=await fetch('/manifest.json').then(r=>r.json());
const screens=new Map(manifest.map(screen=>[screen.id,screen]));
const cache=new Map(), records=new Map(), edits=new Map();
const roles={owner:'DASH-01',partner:'DASH-02',employee:'DASH-03'};
const groupLabels={INQ:'Inquiries',CLT:'Clients',PRJ:'Projects',TSK:'Tasks',CAL:'Calendar',FIN:'Finance',TEAM:'Team',CMS:'Website CMS',AUTO:'Automation',REP:'Reports',INT:'Integrations',ACC:'My Profile',SET:'Settings',SEC:'Security',NOT:'Notifications',HLP:'Help & Support',MOB:'Mobile'};
const menuRoutes={'Overview':'DASH-01','Inquiries':'INQ-01','Clients':'CLT-01','Projects':'PRJ-01','Tasks':'TSK-01','Calendar':'CAL-01','Finance':'FIN-01','Team':'TEAM-01','Website CMS':'CMS-01','Automation':'AUTO-01','Reports':'REP-01','Integrations':'INT-01','My Profile':'ACC-01','Settings':'SET-01','Security':'SEC-01','Help & Support':'HLP-01','New Inquiry':'INQ-03','New Client':'CLT-03','New Project':'PRJ-03'};
const roleGroups={owner:Object.keys(groupLabels),partner:['INQ','CLT','PRJ','TSK','CAL','TEAM','REP','ACC','NOT','HLP'],employee:['CLT','PRJ','TSK','CAL','ACC','NOT','HLP']};
const lists={INQ:'INQ-01',CLT:'CLT-01',PRJ:'PRJ-01',TSK:'TSK-01',TEAM:'TEAM-01'};
const formRoutes={INQ:'INQ-03',CLT:'CLT-03',PRJ:'PRJ-03'};
const mobileMap={'Overview':'MOB-01','Inquiries':'MOB-02','Clients':'MOB-03','Projects':'MOB-04','Notifications':'MOB-05'};
const narrow=()=>window.matchMedia('(max-width: 760px)').matches;
let role=null, selected='AUTH-01', pending=null, revision=0, timer;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const button=(label,action,cls='btn')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',action);return b};
function notice(msg){toast.textContent=msg;toast.classList.add('visible');clearTimeout(timer);timer=setTimeout(()=>toast.classList.remove('visible'),4200)}
function route(id){if(screens.has(id)){if(location.hash.slice(1)===id)render();else location.hash=id}}
function group(id){return id.split('-')[0]}
function allowed(id){
  const g=group(id);
  if(g==='AUTH')return true;
  if(!role)return false;
  if(g==='DASH')return id===roles[role];
  if(role!=='owner'&&narrow())return false;
  if(role==='employee'&&['CLT-03','PRJ-03'].includes(id))return false;
  if(role==='partner'&&['TEAM-03','TEAM-04'].includes(id))return false;
  return roleGroups[role].includes(g);
}
async function fragment(id){
  if(!cache.has(id)){const r=await fetch('/screens/'+id+'.html');if(!r.ok)throw Error('Page unavailable');cache.set(id,await r.text())}
  const t=document.createElement('template');t.innerHTML=cache.get(id);return t.content.cloneNode(true);
}
function makeLink(id,text,cls){const a=el('a',cls,text);a.href='#'+id;return a}
function renderNote(title,message){dc.replaceChildren(el('h2','',title),el('p','sub',message));if(!dialog.open)dialog.showModal()}
function demoBar(mobile=false){
  const bar=el('div','demo-bar');bar.append(el('span','','Fictional demo • No live data · '+role+' preview'));
  const actions=el('div','row');
  if(role==='owner')actions.append(makeLink(mobile?'DASH-01':'MOB-01',mobile?'Desktop layout':'Mobile layout','btn demo-action'));
  actions.append(button('Exit demo',()=>{role=null;pending=null;records.clear();edits.clear();route('AUTH-01')},'btn demo-action'));
  bar.append(actions);return bar;
}
async function render(){
 const rev=++revision;
 let id=location.hash.slice(1)||'AUTH-01';
 if(!screens.has(id))id=role?roles[role]:'AUTH-01';
 if(!allowed(id))id=role?'AUTH-05':'AUTH-01';
 if(group(id)==='DASH'&&role==='owner'&&narrow())id='MOB-01';
 if(rev!==revision)return;
 selected=id;document.title='Pratik CRM · '+screens.get(id).title;
 try{
  const f=await fragment(id); if(rev!==revision)return;
  if(group(id)==='AUTH'){app.replaceChildren(f);authControls(id);return}
  if(group(id)==='MOB'){app.replaceChildren(f);mobileControls(id);return}
  const sidebar=await fragment(roles[role]+'-sidebar');if(rev!==revision)return;
  const page=el('section','page');page.dataset.label=id;
  const workspace=el('div','workspace');
  const header=el('header','header');
  const menu=button('☰',()=>page.querySelector('.sidebar').classList.toggle('open'),'btn app-menu');menu.setAttribute('aria-label','Toggle navigation');
  const crumb=el('div','crumb', (groupLabels[group(id)]||'Overview')+'  /  '+screens.get(id).title);
  const right=el('div','right');right.append(el('span','muted','Main workspace'),makeLink('NOT-01','Notifications','btn'),makeLink('ACC-01',role[0].toUpperCase()+role.slice(1),'btn'));
  header.append(menu,crumb,right);
  const subnav=el('nav','subnav');
  const siblings=manifest.filter(x=>group(x.id)===group(id)&&x.id!==id&&allowed(x.id)&&!x.id.startsWith('DASH'));
  const pageNames={'INQ-02':'Inquiry detail','CLT-02':'Client detail','PRJ-02':'Project detail','TSK-02':'Task detail','TEAM-02':'Member profile'};
  subnav.append(makeLink(id,pageNames[id]||screens.get(id).title,'active'));
  for(const x of siblings)subnav.append(makeLink(x.id,pageNames[x.id]||x.title));
  const main=f.querySelector('main');workspace.append(header,demoBar());if(siblings.length)workspace.append(subnav);workspace.append(main);page.append(sidebar,workspace);app.replaceChildren(page);
  sidebarControls(page);await pageControls(main,id);
 }catch(e){if(rev===revision){app.replaceChildren(el('main','loading','Unable to load the workspace. Please refresh.'));console.error(e)}}
}
function sidebarControls(page){
 const sidebar=page.querySelector('.sidebar');
 sidebar.querySelectorAll('.nav').forEach(n=>{
  const label=n.textContent.replace(/\d+$/,'').replace('＋','').trim().replace(/\s+/g,' ');
  if(label==='Appearance'){const b=button('Appearance',()=>renderNote('Appearance','The approved CRM uses the light monochrome theme.'),'nav');n.replaceWith(b);return}
  let id=menuRoutes[label];if(label==='Overview')id=roles[role];if(!id||!allowed(id)){n.remove();return}
  const a=makeLink(id,undefined,'nav');a.append(...n.childNodes);
  if(group(id)===group(selected))a.classList.add('active');n.replaceWith(a);
 });
}
function authControls(id){
 const box=app.querySelector('.authbox');if(!box)return;
 box.querySelectorAll('.field .input').forEach(n=>{const label=n.parentElement.querySelector('b')?.textContent||'Verification code';const input=el('input','input');input.type=/password/i.test(label)?'password':/email/i.test(label)?'email':'text';input.placeholder=/password/i.test(label)?'••••••••••••':n.textContent.trim();input.disabled=true;input.setAttribute('aria-label',label);n.replaceWith(input)});
 const primary=box.querySelector('.btn.primary');
 if(primary){const b=button(primary.textContent,()=>id==='AUTH-05'?route('AUTH-01'):notice('Live authentication is not connected.'),'btn primary');if(id!=='AUTH-05')b.disabled=true;primary.replaceWith(b)}
 for(const u of box.querySelectorAll('u')){if(/forgot/i.test(u.textContent))u.replaceWith(makeLink('AUTH-02','Forgot password?'))}
 const demoEntry=el('div','demoentry');demoEntry.append(el('p','','Development preview. Real sign-in is disabled until secure authentication is connected. Do not enter credentials.'));
 if(id==='AUTH-01'||id==='AUTH-05'){
  const select=el('select');select.setAttribute('aria-label','Preview role');
  for(const x of Object.keys(roles)){const o=el('option','',x[0].toUpperCase()+x.slice(1));o.value=x;select.append(o)}
  demoEntry.append(select,button('Explore fictional demo',()=>{role=select.value;route(role==='owner'&&narrow()?'MOB-01':roles[role])}));
 }
 const links=el('div','row');for(const [x,t] of [['AUTH-01','Sign in'],['AUTH-02','Forgot password'],['AUTH-03','Reset'],['AUTH-04','2FA'],['AUTH-05','Restricted device']])if(x!==id)links.append(makeLink(x,t,'mini'));
 demoEntry.append(links);box.append(demoEntry);
}
function mobileControls(id){
 const p=app.querySelector('.mobilepage');p.insertBefore(demoBar(true),p.querySelector('.mbody'));
 for(const n of p.querySelectorAll('.mbottom>span')){const name=n.textContent.trim(), dest=mobileMap[name]||(/home/i.test(name)?'MOB-01':null);if(dest){const a=makeLink(dest,undefined);a.style.color=n.style.color;a.append(...n.childNodes);n.replaceWith(a)}}
 const b=p.querySelector('.btn');if(b&&b.textContent.includes('New'))b.replaceWith(button('+ New',()=>{const dest={'MOB-02':'INQ-03','MOB-03':'CLT-03','MOB-04':'PRJ-03'}[id];if(dest)route(dest)}));
 if(id==='MOB-05')for(const n of p.querySelectorAll('.btn'))if(/mark/i.test(n.textContent))n.replaceWith(button('Mark read',()=>notice('Demo notifications marked as read.')));
 transformSearch(p);
}
const readTable=table=>{const headers=[...table.querySelectorAll('thead th')].map(x=>x.textContent.trim());const rows=[...table.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(x=>x.textContent.trim()));return{headers,rows}};
async function loadRecords(g){
 if(!records.has(g)){const f=await fragment(lists[g]);const table=f.querySelector('table');records.set(g,readTable(table));}
 return records.get(g);
}
function setRows(table,data,id){
 const tbody=table.querySelector('tbody');tbody.replaceChildren();
 for(const row of data.rows){const tr=el('tr');for(const value of row)tr.append(el('td','',value));tbody.append(tr);connectRow(tr,data.headers,row,id)}
}
function connectRow(tr,headers,row,id){
 tr.dataset.record='true';tr.tabIndex=0;const open=()=>openRecord(id,headers,row);tr.addEventListener('click',open);tr.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
}
function openRecord(id,headers,row){
 const g=group(id);dc.replaceChildren(el('h2','',row[1]||row[0]),el('p','sub','Fictional record · '+(row[0]||'')));
 const dl=el('dl','record-details');headers.forEach((h,i)=>{const d=el('div');d.append(el('dt','',h),el('dd','',row[i]||'—'));dl.append(d)});dc.append(dl);
 if(formRoutes[g]&&allowed(formRoutes[g]))dc.append(button('Edit demo record',()=>{pending={group:g,headers,row};dialog.close();route(formRoutes[g])},'btn primary'));
 if(!dialog.open)dialog.showModal();
}
function transformSearch(root){
 for(const n of root.querySelectorAll('.search')){const i=el('input','search');i.type='search';i.placeholder='Search records…';i.setAttribute('aria-label','Search records');n.replaceWith(i);i.addEventListener('input',()=>{const q=i.value.toLowerCase();const rows=root.querySelectorAll('tbody tr,.ticket,.mbody .listrow');rows.forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q))})}
}
const opts={Status:['New','Contacted','Qualified','Proposal Sent','Converted','Lost','Active','Inactive','Planning','In Progress','Under Review','Completed','On Hold','Cancelled','Pending'],Source:['Website','Fiverr','LinkedIn','Referral','Email'],Service:['Airtable CRM','Automation','Dashboard','Data Organization','AI Integration','Website'],Role:['Owner','Partner','Employee'],Priority:['Normal','High','Low'],Country:['India','United States','United Kingdom','Canada','Other'],Timezone:['Asia/Kolkata','UTC','America/New_York','Europe/London']};
const statusOptions={INQ:['New','Contacted','Qualified','Proposal Sent','Converted','Lost'],CLT:['Active','Inactive'],PRJ:['Planning','In Progress','Under Review','Completed','On Hold','Cancelled']};
const fieldMap={INQ:{Company:'Company','Service':'Service','Source':'Source','Estimated budget':'Est. budget','Assigned member':'Assigned to','Follow-up date':'Follow-up','Status':'Status'},CLT:{'Company name':'Company','Contact person':'Contact','Country':'Country','Status':'Status','Linked inquiry':'Linked inquiry'},PRJ:{'Project name':'Project','Client':'Client','Project value':'Value','Manager':'Assignee','Due date':'Due date','Status':'Status'}};
async function formControls(main,id){
 const g=group(id), editable=!!formRoutes[g]&&id===formRoutes[g];
 if(!editable)return;
 const data=await loadRecords(g), fields=main.querySelectorAll('.fieldgrid .field'), form=el('form');form.id='record-form';
 const grid=main.querySelector('.fieldgrid');grid.before(form);form.append(grid);
 const row=grid.parentElement.parentElement.querySelector('.row');if(row)form.append(row);
 const existing=pending?.group===g?pending:null;pending=null;
 for(const n of fields){
  const label=n.querySelector('b'), old=n.querySelector('.input');if(!label||!old)continue;
  const name=label.textContent.trim();let choices=name==='Status'?statusOptions[g]:opts[name];
  if(name==='Client')choices=(await loadRecords('CLT')).rows.map(r=>r[1]);
  if(name==='Linked inquiry')choices=(await loadRecords('INQ')).rows.map(r=>r[0]);
  if(/member|manager/i.test(name))choices=['Pratik M.','Sarah K.','Alex T.'];
  const input=el(choices?'select':n.classList.contains('wide')?'textarea':'input','input');input.name=name;input.id='field-'+[...fields].indexOf(n);
  if(choices){const opt=el('option','','Select…');opt.value='';input.append(opt);for(const c of choices){const o=el('option','',c);o.value=c;input.append(o)}}
  else {if(input.tagName==='INPUT')input.type=/email/i.test(name)?'email':/date/i.test(name)?'date':'text';input.placeholder=old.textContent.trim().replace('▾','');input.maxLength=500;}
  if(name===Object.keys(fieldMap[g])[0]||name==='Status'||(g==='PRJ'&&name==='Client'))input.required=true;
  if(existing){const column=fieldMap[g][name], i=existing.headers.indexOf(column);if(i>=0&&!(/date/i.test(name)&&input.type==='date'))input.value=existing.row[i]||''}
  const lab=el('label','',name);lab.htmlFor=input.id;label.replaceWith(lab);old.replaceWith(input);
 }
 const submit=form.querySelector('.btn.primary');if(submit){const b=el('button','btn primary',submit.textContent);b.type='submit';submit.replaceWith(b)}
 form.addEventListener('submit',e=>{e.preventDefault();const v=Object.fromEntries(new FormData(form));const nextId=existing?existing.row[0]:g+'-'+String(Math.max(0,...data.rows.map(r=>parseInt(r[0].split('-').at(-1))||0))+1).padStart(6,'0');const row=data.headers.map((header,i)=>{if(i===0)return nextId;const key=Object.keys(fieldMap[g]).find(k=>fieldMap[g][k]===header);return (key&&v[key])||(existing?.row[i])||'—'});if(existing)data.rows.splice(data.rows.findIndex(r=>r[0]===nextId),1,row);else data.rows.unshift(row);notice('Demo record saved for this session only.');route(lists[g])});
}
function downloadTable(root){
 const table=root.querySelector('table');if(!table){notice('No table to export on this screen.');return}
 const escape=v=>{let t=v.trim();if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'};
 const csv=[...table.rows].filter(r=>!r.hidden).map(r=>[...r.cells].map(c=>escape(c.textContent)).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='pratik-crm-demo-'+selected+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function actionFor(label,id,main){
 const g=group(id);const lower=label.toLowerCase();
 if(/export/.test(lower))return()=>downloadTable(main);
 if(/back to list|cancel/.test(lower))return()=>route(lists[g]||g+'-01');
 if(/view projects/.test(lower))return()=>route('PRJ-01');
 if(/my tasks/.test(lower))return()=>route('TSK-01');
 if(/edit (inquiry|client|project)|new (inquiry|client|project)/.test(lower)&&formRoutes[g])return()=>{pending=null;route(formRoutes[g])};
 if(/invite member/i.test(label))return()=>route('TEAM-04');
 if(/view failed runs/i.test(label))return()=>route('AUTO-02');
 if(/new invoice/i.test(label))return()=>route('FIN-02');
 if(/mark all as read/i.test(label))return()=>{main.querySelectorAll('.pill').forEach(n=>{if(/unread/i.test(n.textContent)){n.textContent='Read';n.className='pill'}});notice('Demo notifications marked as read.')};
 if(/^[＋+]?\s*new$/i.test(label))return()=>{dc.replaceChildren(el('h2','','Create demo record'));for(const [name,dest] of Object.entries(menuRoutes).filter(([k])=>k.startsWith('New')))if(allowed(dest))dc.append(makeLink(dest,name,'btn'));if(!dialog.open)dialog.showModal()};
 if(label.includes('▾')){
  const filter=label.replace('▾','').trim();return()=>{
   const table=main.querySelector('table');if(!table){renderNote(filter,'This filter will be connected to live data later.');return}
   const all=readTable(table);let index=all.headers.findIndex(h=>h.toLowerCase().includes(filter.toLowerCase()));
   if(index<0&&filter==='Assigned')index=all.headers.findIndex(h=>/assignee|assigned/.test(h.toLowerCase()));
   if(index<0){renderNote(filter,'This filter is not available for the current demo table.');return}
   dc.replaceChildren(el('h2','',filter));const values=['All',...new Set(all.rows.map(r=>r[index]))];for(const value of values)dc.append(button(value,()=>{[...table.tBodies[0].rows].forEach(r=>r.hidden=value!=='All'&&r.cells[index].textContent.trim()!==value);dialog.close()},'btn'));if(!dialog.open)dialog.showModal();
  }
 }
 return()=>renderNote(label.replace(/[＋↓⋯]/g,'').trim()||'More actions','This screen is ready for integration. This action is not connected to live services.');
}
async function pageControls(main,id){
 const g=group(id);
 for(const table of main.querySelectorAll('table')){const wrap=el('div','table-scroll');table.before(wrap);wrap.append(table)}
 const mainTable=main.querySelector('.table');
 if(mainTable&&lists[g]===id){const data=await loadRecords(g);if(edits.has(g)||data.rows.length!==mainTable.tBodies[0]?.rows.length)setRows(mainTable,data,id);else [...mainTable.querySelectorAll('tbody tr')].forEach((tr,i)=>{if(tr.textContent.trim()!==data.rows[i].join('')){}connectRow(tr,data.headers,data.rows[i],id)});edits.set(g,true)}
 else for(const table of main.querySelectorAll('.table')){const data=readTable(table);[...table.querySelectorAll('tbody tr')].forEach((tr,i)=>connectRow(tr,data.headers,data.rows[i],id))}
 for(const cal of main.querySelectorAll('.calendar')){const wrap=el('div','calendar-wrap');cal.before(wrap);wrap.append(cal)}
 await formControls(main,id);
 for(const n of main.querySelectorAll('span.btn,div.btn')){const label=n.textContent.trim();n.replaceWith(button(label,actionFor(label,id,main),n.className))}
 for(const t of main.querySelectorAll('.tab')){const text=t.textContent.trim();t.replaceWith(button(text,()=>{if(text==='Overview')return;renderNote(text,'Related record details will load after the secure database is connected.')},t.className))}
 transformSearch(main);
}
window.addEventListener('hashchange',render);
window.matchMedia('(max-width: 760px)').addEventListener('change',()=>{if(role&&role!=='owner'&&narrow())route('AUTH-05');else if(role==='owner'&&selected==='DASH-01'&&narrow())route('MOB-01')});
await render();
