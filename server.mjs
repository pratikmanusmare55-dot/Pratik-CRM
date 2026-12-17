import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromEnv,Supabase,Store } from './lib/supabase.mjs';
import { createAPI } from './lib/api.mjs';
import { dayInZone } from './lib/workflows.mjs';
import { GoogleConnector } from './lib/google.mjs';
import { managedDesktopVerifier } from './lib/device-gateway.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
export function createServer({ demo=false,live=null,preview=false }={}) {
  if(demo&&live||preview&&!live)throw Error('Invalid runtime mode');
  const api=live?createAPI({...live,preview}):null;
  return http.createServer({requestTimeout:30000,headersTimeout:10000,maxHeaderSize:16384},async(req,res)=>{
    const headers={
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()','Cache-Control':'no-store',
      'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',...(live&&!preview?{'Strict-Transport-Security':'max-age=31536000'}:{})
    };
    const send=(code,body,type='application/json; charset=utf-8')=>{
      res.writeHead(code,{...headers,'Content-Type':type});
      res.end(req.method==='HEAD'?undefined:body);
    };
    try {
      const raw=(req.url||'/').split('?')[0];
      if(preview&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||req.headers.host!==new URL(live.origin).host))return send(403,'{"error":"Local preview only"}');
      if(!live&&!['GET','HEAD'].includes(req.method)) return send(405,JSON.stringify({error:'Writes and real authentication are unavailable in this build'}));
      if(raw==='/health') return send(200,JSON.stringify({status:'ok',mode:demo?'fictional-demo':preview?'fictional-persistent-preview':live?'configured':'locked',liveAuthentication:!!live&&!preview}));
      if(!demo&&!live) return send(503,JSON.stringify({error:'Production deployment is locked until identity, database, device policy and security review are configured.'}));
      if(raw==='/api/config') return send(200,JSON.stringify({demo,preview,liveAuthentication:!!live&&!preview}));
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
  const demo=process.argv.includes('--demo'),preview=process.argv.includes('--preview');
  const host=process.env.HOST||'127.0.0.1';
  if(preview&&host!=='127.0.0.1')throw Error('Persistent preview must bind to 127.0.0.1');
  if(demo && host!=='127.0.0.1' && host!=='localhost' && host!=='::1') throw new Error('Demo must bind to loopback only.');
  const cfg=configFromEnv();
  if((demo||preview)&&cfg)throw Error('Disable CRM_ENABLE_LIVE before running demo');
  const sb=cfg?new Supabase(cfg):null;
  let live=cfg?{auth:sb,store:new Store(sb,cfg.workspace),origin:cfg.origin,recoveryEnabled:cfg.recoveryEnabled,invitesEnabled:cfg.invitesEnabled,webhookSecret:cfg.webhookSecret,google:GoogleConnector.fromEnv(),verifyManagedDesktop:managedDesktopVerifier({publicKey:cfg.devicePublicKey,issuer:cfg.deviceIssuer,audience:cfg.origin})}:null;
  if(preview){
    const {PreviewStore,PreviewAuth}=await import('./lib/preview-store.mjs');
    const store=new PreviewStore(resolve(dirname(fileURLToPath(import.meta.url)),'.sandbox','preview.sqlite'));
    live={store,auth:new PreviewAuth(store),origin:'http://127.0.0.1:'+Number(process.env.PORT||4173)};
  }
  if(cfg&&process.env.CRM_ENABLE_SCHEDULER==='1'){
   let running=false;const tick=async()=>{if(running)return;running=true;try{await live.store.runDue(dayInZone(new Date(),await live.store.workspaceSetting('Time zone')||'Asia/Kolkata'))}catch{console.error('Scheduled workflow run unavailable')}finally{running=false}};
   setInterval(tick,5*60000).unref();
  }
  createServer({demo,live,preview}).listen(Number(process.env.PORT||4173),host,()=>console.log('Pratik CRM '+(demo?'fictional demo':preview?'fictional persistent preview':live?'configured live':'locked')+' on http://'+host+':'+(process.env.PORT||4173)));
}
