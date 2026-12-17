import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromEnv,Supabase,Store } from './lib/supabase.mjs';
import { createAPI } from './lib/api.mjs';
import { managedDesktopVerifier } from './lib/device-gateway.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
export function createServer({ demo=false,live=null }={}) {
  if(demo&&live)throw Error('Demo and live modes cannot coexist');
  const api=live?createAPI(live):null;
  return http.createServer(async(req,res)=>{
    const headers={
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()','Cache-Control':'no-store',
      'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',...(live?{'Strict-Transport-Security':'max-age=31536000'}:{})
    };
    const send=(code,body,type='application/json; charset=utf-8')=>{
      res.writeHead(code,{...headers,'Content-Type':type});
      res.end(req.method==='HEAD'?undefined:body);
    };
    try {
      const raw=(req.url||'/').split('?')[0];
      if(!live&&!['GET','HEAD'].includes(req.method)) return send(405,JSON.stringify({error:'Writes and real authentication are unavailable in this build'}));
      if(raw==='/health') return send(200,JSON.stringify({status:'ok',mode:demo?'fictional-demo':live?'configured':'locked',liveAuthentication:!!live}));
      if(!demo&&!live) return send(503,JSON.stringify({error:'Production deployment is locked until identity, database, device policy and security review are configured.'}));
      if(raw==='/api/config') return send(200,JSON.stringify({demo,liveAuthentication:!!live}));
      if(raw.startsWith('/api/')&&live)return await api(req,res,raw,send);
      if(raw.startsWith('/api/')) return send(404,JSON.stringify({error:'Not found'}));
      if(!['GET','HEAD'].includes(req.method))return send(405,'{"error":"Method not allowed"}');
      const path=decodeURIComponent(raw);
      if(live&&path.startsWith('/screens/')&&!/^\/screens\/DASH-0[123]-sidebar\.html$/.test(path))return send(404,'{"error":"Not found"}');
      if(path.includes('..')||path.includes('\\')||path.includes('\0')) return send(400,'{"error":"Invalid path"}');
      const file=resolve(ROOT,'.'+(path==='/'?'/index.html':path));
      const type=TYPES[extname(file)];
      if(!file.startsWith(ROOT+sep)||!type) return send(404,'{"error":"Not found"}');
      if(!(await stat(file)).isFile()) return send(404,'{"error":"Not found"}');
      return send(200,await readFile(file),type);
    } catch(err) {
      return send(err.code==='ENOENT'?404:400,'{"error":"Request unavailable"}');
    }
  });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const demo=process.argv.includes('--demo');
  const host=process.env.HOST||'127.0.0.1';
  if(demo && host!=='127.0.0.1' && host!=='localhost' && host!=='::1') throw new Error('Demo must bind to loopback only.');
  const cfg=configFromEnv();
  if(demo&&cfg)throw Error('Disable CRM_ENABLE_LIVE before running demo');
  const sb=cfg?new Supabase(cfg):null;
  const live=cfg?{auth:sb,store:new Store(sb,cfg.workspace),origin:cfg.origin,recoveryEnabled:cfg.recoveryEnabled,webhookSecret:cfg.webhookSecret,verifyManagedDesktop:managedDesktopVerifier({publicKey:cfg.devicePublicKey,issuer:cfg.deviceIssuer,audience:cfg.origin})}:null;
  createServer({demo,live}).listen(Number(process.env.PORT||4173),host,()=>console.log('Pratik CRM '+(demo?'fictional demo':live?'configured live':'locked')+' on http://'+host+':'+(process.env.PORT||4173)));
}
