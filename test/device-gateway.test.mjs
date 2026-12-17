import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {managedDesktopVerifier} from '../lib/device-gateway.mjs';
test('managed device assertion must be signed, recent, request/user-bound, and non-replayed',async()=>{
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const now=Date.now(),seconds=Math.floor(now/1000),member={user_id:randomUUID()};
 const verifier=managedDesktopVerifier({publicKey:publicKey.export({type:'spki',format:'pem'}),issuer:'test-device-gateway',audience:'https://crm.test',now:()=>now});
 const issue=(changes={})=>{const h=Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify({iss:'test-device-gateway',aud:'https://crm.test',sub:member.user_id,device_class:'desktop',managed:true,method:'GET',path:'/api/session',iat:seconds,exp:seconds+30,jti:randomUUID(),...changes})).toString('base64url');return h+'.'+p+'.'+sign('RSA-SHA256',Buffer.from(h+'.'+p),privateKey).toString('base64url')};
 const req=assertion=>({headers:{'x-pratik-device-assertion':assertion},method:'GET',url:'/api/session'});
 const valid=issue();
 assert.equal(await verifier(req(valid),{},member),true);
 assert.equal(await verifier(req(valid),{},member),false);
 for(const invalid of [issue({device_class:'mobile'}),issue({sub:randomUUID()}),issue({path:'/api/audit'}),issue({exp:seconds-1}),issue().slice(0,-10)+'aaaaaaaaaa','spoof'])assert.equal(await verifier(req(invalid),{},member),false);
 assert.equal(await managedDesktopVerifier()(req(valid),{},member),false);
})
