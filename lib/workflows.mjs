export const scheduledTriggers=['Inquiry follow-up due','Task overdue','Project deadline due','Invoice overdue'];
export function workflowMatches(workflow,record){
 const p=workflow.payload,source=record.payload;
 if(p.conditionStatus&&p.conditionStatus!==(source.status||''))return false;
 if(p.conditionText&&!JSON.stringify(source).toLowerCase().includes(p.conditionText.toLowerCase()))return false;
 return true
}
export function dueTrigger(record,date,paid=0){
 const p=record.payload;
 if(record.module==='inquiries'&&p.followUp&&p.followUp<=date&&!['Converted','Lost'].includes(p.status))return 'Inquiry follow-up due';
 if(record.module==='tasks'&&p.due&&p.due<date&&!['Completed','Cancelled'].includes(p.status))return 'Task overdue';
 if(record.module==='projects'&&p.due&&p.due<=date&&!['Completed','Cancelled'].includes(p.status))return 'Project deadline due';
 if(record.module==='invoices'&&p.status==='Issued'&&p.due&&p.due<date&&p.amount>paid)return 'Invoice overdue';
 return null
}
export const actionProject=record=>record.module==='projects'?record.id:record.module==='tasks'?record.payload.projectId:null;

export function dayInZone(date=new Date(),zone='Asia/Kolkata'){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const get=type=>parts.find(p=>p.type===type).value;return get('year')+'-'+get('month')+'-'+get('day')
}
