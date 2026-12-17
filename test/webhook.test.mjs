import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createServer} from '../server.mjs';
test('website webhook requires valid HMAC, freshness and validated payload; retries use stable submission ID',async()=>{
 const secret='test-only-'.repeat(5),seen=new Map();
 const s=createServer({live:{auth:{},store:{async ingestInquiry(payload,id){if(!seen.has(id))seen.set(id,payload);return{accepted:true,id}}},origin:'https://crm.test',webhookSecret:secret}});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+s.address().port+'/api/webhooks/inquiry';
 const payload={id:'test-submission-1',payload:{company:'Test',contact:'Test',service:'Automation'}};
 async function submit(data,stamp=String(Math.floor(Date.now()/1000)),key=secret){
  const body=JSON.stringify(data),signature='sha256='+createHmac('sha256',key).update(stamp+'.').update(body).digest('hex');
  return fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-pratik-timestamp':stamp,'x-pratik-signature':signature},body})
 }
 try{
  assert.equal((await submit(payload,undefined,'wrong')).status,401);
  assert.equal((await submit(payload,String(Math.floor(Date.now()/1000)-600))).status,401);
  assert.equal((await submit({id:'bad',payload:payload.payload})).status,422);
  assert.equal((await submit(payload)).status,200);
  assert.equal((await submit(payload)).status,200);
  assert.equal(seen.size,1);assert.equal(seen.get(payload.id).source,'Website');assert.equal(seen.get(payload.id).status,'New');
 }finally{await new Promise(r=>s.close(r))}
});
