import test from 'node:test';
import assert from 'node:assert/strict';
import {GoogleConnector} from '../lib/google.mjs';
const config={clientId:'test-client',clientSecret:'test-secret',refreshToken:'test-refresh',calendarId:'dedicated@example.test'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
test('Google Sheets snapshot uses a new spreadsheet and RAW values, not sensitive contact fields',async()=>{
 const calls=[],g=new GoogleConnector(config,async(url,opts)=>{calls.push({url,opts});if(url.includes('oauth2'))return json({access_token:'test-token'});if(opts.method==='POST')return json({spreadsheetId:'test-sheet-id-123'});return json({updatedCells:10})});
 const result=await g.snapshot('inquiries',[{id:'demo-id',payload:{company:'=FORMULA()',service:'Automation',source:'Website',status:'New',email:'private@example.test',phone:'1234',requirements:'secret notes'}}]);
 assert.equal(result.rows,1);assert.equal(calls.length,3);
 const write=calls[2];assert.match(write.url,/valueInputOption=RAW/);const values=JSON.parse(write.opts.body).values;
 assert.ok(values[1].includes('=FORMULA()'));assert.ok(!JSON.stringify(values).includes('private@example.test'));assert.ok(!JSON.stringify(values).includes('secret notes'));
 await assert.rejects(g.snapshot('payments',[]),/not enabled/);
});
test('calendar sync uses stable all-day event ID and verifies existing event ownership before patch',async()=>{
 const id='12345678-1234-4123-8123-123456789abc',calls=[];
 const g=new GoogleConnector(config,async(url,opts)=>{
  calls.push({url,opts});if(url.includes('oauth2'))return json({access_token:'test-token'});if(opts.method==='POST')return json({},409);
  if(opts.method==='GET')return json({extendedProperties:{private:{crm_record_id:id}}});return json({id:id.replaceAll('-','')})
 });
 const result=await g.syncEvent({id,payload:{name:'Sample meeting',date:'2026-12-31',time:'10:00'}});
 assert.equal(result.allDay,true);
 const sent=JSON.parse(calls[1].opts.body);assert.equal(sent.start.date,'2026-12-31');assert.equal(sent.end.date,'2027-01-01');
 assert.equal(calls[3].opts.method,'PATCH');assert.match(calls[3].url,/sendUpdates=none/);
});
test('timed event uses configured time zone, duration and exclusive next-date rollover',async()=>{
 const calls=[],g=new GoogleConnector(config,async(url,opts)=>{calls.push({url,opts});return url.includes('oauth2')?json({access_token:'test-token'}):json({id:'eventid'})});
 const result=await g.syncEvent({id:'12345678-1234-4123-8123-123456789abc',payload:{name:'Timed meeting',date:'2026-12-31',time:'23:45',timezone:'Asia/Kolkata',duration:45}});
 assert.equal(result.allDay,false);const p=JSON.parse(calls[1].opts.body);
 assert.deepEqual(p.start,{dateTime:'2026-12-31T23:45:00',timeZone:'Asia/Kolkata'});assert.deepEqual(p.end,{dateTime:'2027-01-01T00:30:00',timeZone:'Asia/Kolkata'});
});
