import {fail} from './validate.mjs';
import {schemas,labelOf} from '../public/model.js';
const allowedExports=['inquiries','clients','projects','tasks','events'];
const columns={
 inquiries:['company','service','source','status','followUp'],
 clients:['company','country','status'],
 projects:['name','service','status','due','progress'],
 tasks:['name','priority','status','due'],
 events:['name','date','time','type']
};
export class GoogleConnector{
 constructor({clientId,clientSecret,refreshToken,calendarId},request=fetch){this.clientId=clientId;this.clientSecret=clientSecret;this.refreshToken=refreshToken;this.calendarId=calendarId;this.request=request}
 static fromEnv(env=process.env){
  const c={clientId:env.GOOGLE_OAUTH_CLIENT_ID,clientSecret:env.GOOGLE_OAUTH_CLIENT_SECRET,refreshToken:env.GOOGLE_OAUTH_REFRESH_TOKEN,calendarId:env.GOOGLE_CALENDAR_ID};
  return c.clientId&&c.clientSecret&&c.refreshToken?new GoogleConnector(c):null
 }
 async token(){
  let r;try{r=await this.request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:this.clientId,client_secret:this.clientSecret,refresh_token:this.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(12000),redirect:'error'})}catch{fail(503,'Google authorization unavailable')}
  if(!r.ok)fail(503,'Google authorization requires re-connection');
  const v=await r.json();if(typeof v.access_token!=='string')fail(503,'Google authorization unavailable');return v.access_token
 }
 async req(token,url,method='GET',body,allowConflict=false){
  let r;try{r=await this.request(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'})}catch{fail(503,'Google service unavailable')}
  if(allowConflict&&r.status===409)return {conflict:true};
  if(!r.ok)fail(503,'Google request rejected; check authorization and quotas');
  return r.json()
 }
 async snapshot(module,records){
  if(!allowedExports.includes(module))fail(422,'This module is not enabled for spreadsheet export');
  const cols=columns[module],values=[['CRM ID',...cols.map(k=>schemas[module].fields[k].label)],...records.slice(0,5000).map(r=>[r.id,...cols.map(k=>r.payload[k]??'')])];
  if(records.length>5000)fail(422,'Export exceeds snapshot limit');
  const t=await this.token(),created=await this.req(t,'https://sheets.googleapis.com/v4/spreadsheets','POST',{properties:{title:'Pratik CRM – '+schemas[module].label+' snapshot '+new Date().toISOString().slice(0,10)},sheets:[{properties:{title:'CRM Snapshot',gridProperties:{rowCount:Math.max(100,values.length),columnCount:cols.length+1}}}]});
  if(typeof created.spreadsheetId!=='string'||!/^[A-Za-z0-9_-]{10,200}$/.test(created.spreadsheetId))fail(503,'Google did not return a spreadsheet ID');
  await this.req(t,'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(created.spreadsheetId)+'/values/'+encodeURIComponent("'CRM Snapshot'!A1")+'?valueInputOption=RAW','PUT',{range:"'CRM Snapshot'!A1",majorDimension:'ROWS',values});
  return{spreadsheetId:created.spreadsheetId,url:'https://docs.google.com/spreadsheets/d/'+created.spreadsheetId+'/edit',rows:records.length}
 }
 async syncEvent(record){
  if(!this.calendarId)fail(503,'Dedicated calendar is not configured');
  const token=await this.token(),p=record.payload;
  if(!p.date)fail(422,'Missing event date');
  const day=new Date(p.date+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1);
  const id=record.id.replaceAll('-','').toLowerCase();
  // Dates are exclusive at the end. Timed events require a selected IANA zone.
  const event={id,summary:labelOf(record),start:{date:p.date},end:{date:day.toISOString().slice(0,10)},extendedProperties:{private:{crm_record_id:record.id}}};
  const timed=!!(p.time&&p.timezone);
  if(timed){
   const start=new Date(p.date+'T'+p.time+':00Z'),end=new Date(start.getTime()+(p.duration||30)*60000);
   event.start={dateTime:start.toISOString().slice(0,19),timeZone:p.timezone};
   event.end={dateTime:end.toISOString().slice(0,19),timeZone:p.timezone};
  }
  const base='https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(this.calendarId)+'/events';
  let result=await this.req(token,base+'?sendUpdates=none','POST',event,true);
  if(result.conflict){
   const exists=await this.req(token,base+'/'+id);if(exists.extendedProperties?.private?.crm_record_id!==record.id)fail(409,'Calendar event ID conflict');
   const {id:ignored,...changes}=event;
   result=await this.req(token,base+'/'+id+'?sendUpdates=none','PATCH',changes);
  }
  return{eventId:id,allDay:!timed}
 }
}
