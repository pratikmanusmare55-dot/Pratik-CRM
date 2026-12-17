// Pure report logic shared by dashboard and tests. Amounts are integer minor units.
// Never combine currencies or infer exchange rates.
export const todayISO=(date=new Date())=>date.toISOString().slice(0,10);
export const rangeMatch=(date,range)=>!!date&&(!range.from||date.slice(0,10)>=range.from)&&(!range.to||date.slice(0,10)<=range.to);
export function periodRange(value,date=new Date()){
 const end=todayISO(date);
 if(value==='month')return{from:end.slice(0,7)+'-01',to:end};
 if(value==='year')return{from:end.slice(0,4)+'-01-01',to:end};
 if(value==='all')return{from:'',to:''};
 const d=new Date(date);d.setUTCDate(d.getUTCDate()-(Number(value)-1));return{from:todayISO(d),to:end}
}
export function projectProgress(project,tasks){const relevant=tasks.filter(r=>r.payload.projectId===project.id&&r.payload.status!=='Cancelled');return relevant.length?Math.round(relevant.filter(r=>r.payload.status==='Completed').length/relevant.length*100):Number(project.payload.progress||0)}
export function financeMetrics(data,range={from:'',to:''},date=todayISO()){
 const invoices=(data.invoices||[]).filter(i=>i.payload.status==='Issued'),payments=data.payments||[],expenses=data.expenses||[],payouts=(data.teamPayments||[]).filter(r=>r.payload.status==='Paid');
 const currencies=new Set(['USD',...invoices.map(i=>i.payload.currency||'USD'),...expenses.map(r=>r.payload.currency||'USD'),...payouts.map(r=>r.payload.currency||'USD')]);
 const byInvoice=new Map(invoices.map(i=>[i.id,i]));
 const currencyPayment=p=>byInvoice.get(p.payload.invoiceId)?.payload.currency||p.payload.currency||'USD';
 const result={};for(const c of currencies){
  const ins=invoices.filter(i=>(i.payload.currency||'USD')===c),pays=payments.filter(p=>currencyPayment(p)===c);
  const receive=pays.filter(p=>rangeMatch(p.payload.date,range)).reduce((a,r)=>a+r.payload.amount,0);
  const exp=expenses.filter(r=>(r.payload.currency||'USD')===c&&rangeMatch(r.payload.date,range)).reduce((a,r)=>a+r.payload.amount,0);
  const team=payouts.filter(r=>(r.payload.currency||'USD')===c&&rangeMatch(r.payload.date,range)).reduce((a,r)=>a+r.payload.amount,0);
  const outstanding=ins.map(i=>({i,balance:Math.max(0,i.payload.amount-pays.filter(p=>p.payload.invoiceId===i.id).reduce((a,p)=>a+p.payload.amount,0))}));
  const billed=ins.filter(i=>rangeMatch(i.payload.issued,range)).reduce((a,i)=>a+i.payload.amount,0);
  result[c]={revenue:receive,expenses:exp,teamPayouts:team,net:receive-exp-team,billed,outstanding:outstanding.reduce((a,r)=>a+r.balance,0),overdue:outstanding.filter(r=>r.i.payload.due<date).reduce((a,r)=>a+r.balance,0),paidInvoices:outstanding.filter(r=>r.balance===0).length,invoiceCount:ins.length};
 }
 return result
}
export function dashboardMetrics(data,role,range,date=todayISO()){
 const inquiries=(data.inquiries||[]).filter(r=>rangeMatch(r.created_at,range)),clients=(data.clients||[]).filter(r=>rangeMatch(r.created_at,range)),projects=data.projects||[],tasks=data.tasks||[],events=data.events||[];
 const active=projects.filter(p=>!['Completed','Cancelled'].includes(p.payload.status)),open=tasks.filter(t=>!['Completed','Cancelled'].includes(t.payload.status)),completed=tasks.filter(t=>t.payload.status==='Completed');
 const week=new Date(date+'T00:00:00Z');week.setUTCDate(week.getUTCDate()+7);const next=week.toISOString().slice(0,10);
 const dueToday=open.filter(t=>t.payload.due===date).length,overdue=open.filter(t=>t.payload.due&&t.payload.due<date).length,dueWeek=open.filter(t=>t.payload.due&&t.payload.due>=date&&t.payload.due<=next).length;
 return{inquiries:inquiries.length,clients:clients.length,converted:inquiries.filter(i=>i.payload.status==='Converted').length,conversion:inquiries.length?Math.round(inquiries.filter(i=>i.payload.status==='Converted').length/inquiries.length*1000)/10:0,activeProjects:active.length,openTasks:open.length,completedTasks:completed.length,dueToday,overdue,dueWeek,meetings:events.filter(e=>e.payload.type==='Meeting'&&e.payload.date>=date&&e.payload.date<=next).length,progress:projects.length?Math.round(projects.reduce((a,p)=>a+projectProgress(p,tasks),0)/projects.length):0,active,open}
}
export function monthlyRevenue(data,currency='USD',date=new Date()){
 const months=[];const inv=new Map((data.invoices||[]).map(i=>[i.id,i]));
 for(let i=5;i>=0;i--){const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()-i,1)),key=d.toISOString().slice(0,7);months.push({label:new Intl.DateTimeFormat('en',{month:'short',year:'numeric',timeZone:'UTC'}).format(d),value:(data.payments||[]).filter(p=>p.payload.date?.startsWith(key)&&(inv.get(p.payload.invoiceId)?.payload.currency||p.payload.currency||'USD')===currency).reduce((a,p)=>a+p.payload.amount,0)})}
 return months
}
