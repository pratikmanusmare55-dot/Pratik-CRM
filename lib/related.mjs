import {fail,text} from './validate.mjs';
import {MEDIA_MAX} from './media.mjs';
const kinds={inquiries:['note','attachment'],clients:['note','attachment'],projects:['note','milestone','attachment'],tasks:['comment','checklist','attachment']};
export function allowedKind(module,kind){return !!kinds[module]?.includes(kind)}
export function checkRelated(module,kind,payload){
 if(!allowedKind(module,kind)||!payload||typeof payload!=='object'||Array.isArray(payload))fail(422,'Unsupported record item');
 const fields=kind==='milestone'?['name','due','status']:kind==='checklist'?['name','done']:kind==='attachment'?['name','alt']:['body'];
 if(Object.keys(payload).some(k=>!fields.includes(k)))fail(422,'Unexpected item field');
 if(kind==='note'||kind==='comment'){const body=text(payload.body,10000);if(!body)fail(422,'Enter text');return{body}}
 if(kind==='milestone'){const name=text(payload.name,200),due=payload.due||'',status=payload.status||'Planned';if(!name||!['Planned','In Progress','Completed','Cancelled'].includes(status))fail(422,'Invalid milestone');if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))fail(422,'Invalid due date');return{name,due,status}}
 if(kind==='checklist'){const name=text(payload.name,300);if(!name||typeof payload.done!=='boolean')fail(422,'Invalid checklist item');return{name,done:payload.done}}
 const name=text(payload.name,180);if(!name)fail(422,'File name required');return{name,alt:text(payload.alt||'',500)}
}
export function attachmentBytes(input){
 if(!input||typeof input.base64!=='string'||input.base64.length>Math.ceil(MEDIA_MAX*4/3)+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))fail(422,'Invalid or oversized file');
 const bytes=Buffer.from(input.base64,'base64');if(bytes.length<16||bytes.length>MEDIA_MAX||bytes.toString('base64')!==input.base64)fail(422,'Invalid or oversized file');
 let mime,ext;
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){mime='image/png';ext='png'}
 else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg'}
 else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'){mime='image/webp';ext='webp'}
 else if(bytes.subarray(0,5).toString()==='%PDF-'){mime='application/pdf';ext='pdf'}
 else fail(422,'Only PDF, PNG, JPEG and WebP files are allowed');
 if(mime!==input.mime)fail(422,'File type does not match content');return{bytes,mime,ext};
}
