import {createPublicKey,verify} from 'node:crypto';
// Optional managed-desktop gateway contract. Only a separately configured attestation
// gateway can issue these assertions. Never accept client-supplied posture flags.
export function managedDesktopVerifier({publicKey,issuer,audience,now=()=>Date.now()}={}){
 if(!publicKey||!issuer||!audience)return async()=>false;
 const key=createPublicKey(publicKey);if(key.asymmetricKeyType!=='rsa')throw Error('Device gateway key must be RSA');
 const seen=new Map();
 return async(req,session,member)=>{
  try{
   const value=req.headers['x-pratik-device-assertion'];
   if(typeof value!=='string'||value.length>8192)return false;
   const parts=value.split('.');if(parts.length!==3)return false;
   const [h,p,sig]=parts,header=JSON.parse(Buffer.from(h,'base64url')),claims=JSON.parse(Buffer.from(p,'base64url'));
   if(header.alg!=='RS256'||header.typ!=='JWT'||!verify('RSA-SHA256',Buffer.from(h+'.'+p),key,Buffer.from(sig,'base64url')))return false;
   const seconds=Math.floor(now()/1000);
   if(claims.iss!==issuer||claims.aud!==audience||claims.sub!==member.user_id||claims.device_class!=='desktop'||claims.managed!==true||claims.method!==req.method||claims.path!==req.url.split('?')[0]||!Number.isInteger(claims.iat)||!Number.isInteger(claims.exp)||claims.iat>seconds+5||claims.iat<seconds-60||claims.exp<=seconds||claims.exp>claims.iat+60||typeof claims.jti!=='string'||claims.jti.length<16||claims.jti.length>128)return false;
   for(const [id,exp] of seen)if(exp<=seconds)seen.delete(id);
   if(seen.has(claims.jti)||seen.size>10000)return false;
   seen.set(claims.jti,claims.exp);return true;
  }catch{return false}
 }
}
