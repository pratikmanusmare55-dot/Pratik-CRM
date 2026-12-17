// Small vector invoice/receipt generator: text remains selectable; no network or runtime dependencies.
// Built-in PDF fonts support Latin text. Unsupported Unicode is replaced explicitly, not silently corrupted.
const safe=s=>String(s??'').normalize('NFKD').replace(/[^\x20-\x7E\n]/g,'?').replace(/[\\()]/g,'\\$&').replace(/[\r\n]/g,' ');
const wrap=(s,n=86)=>{const a=String(s??'').split(/\s+/),out=[];let line='';for(const x of a){for(let i=0;i<x.length;i+=n){const w=x.slice(i,i+n);if(line&&line.length+w.length+1>n){out.push(line);line=''}line+=(line?' ':'')+w;}}if(line)out.push(line);return out};
const fit=(v,n)=>{const s=String(v??'');return s.length>n?s.slice(0,n-3)+'...':s};
const fmt=(cents,currency='USD')=>currency+' '+(Number(cents||0)/100).toFixed(2);
export function pdfDocument({title,number,customer,lines,description,footer='Pratik CRM | Workspace document'}){
 const content=[];const text=(v,x,y,size=11,font='F1',color='0.12 0.12 0.13')=>content.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${safe(v)}) Tj ET`);
 const rect=(x,y,w,h,c)=>content.push(`${c} rg ${x} ${y} ${w} ${h} re f`);
 rect(0,0,595,842,'1 1 1');rect(42,773,511,2,'0.12 0.12 0.13');text('Pratik CRM',42,794,15,'F2');text(title,42,728,30,'F2');text(number,42,702,12,'F1','0.35 0.35 0.37');text('BILL TO / CUSTOMER',42,665,10,'F2');text(fit(customer||'Not specified',48),42,640,16,'F2');
 let y=600;for(const [label,value] of lines.slice(0,11)){rect(42,y-15,511,30,'0.96 0.96 0.97');text(label,54,y,11,'F1');text(fit(value,35),280,y,11,'F2');y-=39}
 if(description){text('DESCRIPTION',42,y-8,10,'F2');y-=30;const desc=wrap(description,76),visible=Math.min(7,Math.max(0,Math.floor((y-92)/15)+1));for(const line of desc.slice(0,visible)){text(line,42,y,10);y-=15}if(desc.length>visible)text('Additional description available in the CRM record.',42,Math.max(75,y),9,'F1')}
 rect(42,53,511,1,'0.85 0.85 0.86');text(footer,42,35,9,'F1','0.38 0.38 0.4');
 const stream=content.join('\n'),objects=[
 '<< /Type /Catalog /Pages 2 0 R >>',
 '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
 '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'
 ];
 let out='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n'}const xref=Buffer.byteLength(out);out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');out+='trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(out)
}
const ref=(prefix,r)=>prefix+'-'+String(r.reference).padStart(6,'0');
export function invoicePdf(invoice,project,client,payments){
 const p=invoice.payload,currency=p.currency||'USD',paid=payments.reduce((a,x)=>a+x.payload.amount,0);
 return pdfDocument({title:'Invoice',number:ref('INV',invoice),customer:client?.payload?.company,lines:[['Project',project?.payload?.name||'—'],['Issue date',p.issued],['Due date',p.due],['Status',p.status],['Invoice total',fmt(p.amount,currency)],['Paid',fmt(paid,currency)],['Balance due',fmt(Math.max(0,p.amount-paid),currency)]],description:p.description,footer:'Pratik CRM | Operational invoice, verify tax and legal details before sending'})
}
export function paymentPdf(payment,invoice,client){
 const p=payment.payload;
 return pdfDocument({title:'Payment receipt',number:ref('PAY',payment),customer:client?.payload?.company,lines:[['Invoice',invoice?ref('INV',invoice):'—'],['Payment date',p.date],['Method',p.method],['Amount received',fmt(p.amount,invoice?.payload.currency||'USD')],['Reference',p.reference||'—']],description:p.notes,footer:'Pratik CRM | Recorded payment receipt'})
}
