import {schemas,access} from '../public/model.js';
export class ApiError extends Error{constructor(status,message){super(message);this.status=status}}
export const fail=(status,message)=>{throw new ApiError(status,message)};
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const text=(v,max=1000)=>typeof v==='string'&&v.trim().length<=max?v.trim():fail(422,'Invalid text value');
export function validatePayload(module,input){
 const schema=schemas[module];if(!schema||!input||typeof input!=='object'||Array.isArray(input))fail(422,'Invalid record');
 if(Object.keys(input).some(k=>!Object.hasOwn(schema.fields,k)))fail(422,'Unknown field');
 const out={};
 for(const [k,s] of Object.entries(schema.fields)){
  const v=input[k];
  if(v===undefined||v===null||v===''){if(s.required)fail(422,s.label+' is required');continue}
  if(s.type==='money'||s.type==='percent'||s.type==='rating'){
   if(!Number.isSafeInteger(v)||v<0||v>(s.type==='percent'?100:s.type==='rating'?5:100000000000)||s.type==='rating'&&v<1)fail(422,'Invalid '+s.label);
   out[k]=v;continue
  }
  if(s.type.startsWith('ref:')){if(!uuid(v))fail(422,'Invalid '+s.label);out[k]=v;continue}
  const t=text(v,s.type==='textarea'?10000:500);
  if(s.required&&!t)fail(422,s.label+' is required');
  if(s.type==='select'&&!s.options.includes(t))fail(422,'Invalid '+s.label);
  if(s.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t))fail(422,'Invalid email address');
  if(s.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(t)||Number.isNaN(Date.parse(t))||new Date(t).toISOString().slice(0,10)!==t))fail(422,'Invalid date');
  if(s.type==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))fail(422,'Invalid time');
  if(s.type==='url'){try{const u=new URL(t);if(u.protocol!=='https:'||u.username||u.password)throw Error()}catch{fail(422,'Use an HTTPS URL without credentials')}}
  if(module==='pages'&&k==='slug'&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t))fail(422,'Use a lowercase URL slug');
  out[k]=t;
 }
 if(out.start&&out.due&&out.due<out.start||out.issued&&out.due&&out.due<out.issued)fail(422,'Due date must not precede start/issue date');
 return out;
}
export function canRead(member,module,record){return !!access[member.role]?.read.includes(module)&&(member.role==='owner'||record.assigned_user===member.user_id||record.created_by===member.user_id&&module==='support')}
export function canWrite(member,module,record){return !!access[member.role]?.write.includes(module)&&(!record||canRead(member,module,record))}
