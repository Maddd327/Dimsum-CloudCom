import {randomBytes,createHash,createHmac,timingSafeEqual,scryptSync} from 'node:crypto';
import {getDatabase} from './voucher-db.mjs';
import {createService} from './voucher-service.mjs';
import {requireValue,VoucherError} from './voucher-pricing.mjs';
const safeEqual=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const cookieName='busipit_browser',adminName='busipit_admin';
export function passwordHash(password,salt=randomBytes(16).toString('hex')){return salt+':'+scryptSync(password,salt,64).toString('hex');}
export function createApi({service,env=process.env}={}){
 let pendingService;
 const load=()=>service|| (pendingService ||=getDatabase().then(db=>createService(db)).catch(e=>{pendingService=null;throw e;}));
 function secret(){requireValue(typeof env.VOUCHER_SESSION_SECRET==='string'&&env.VOUCHER_SESSION_SECRET.length>=32,'SETUP','Sistem voucher belum dikonfigurasi.',503);return env.VOUCHER_SESSION_SECRET;}
 const sign=payload=>payload+'.'+createHmac('sha256',secret()).update(payload).digest('base64url');
 const read=(value)=>{if(!value)return null;const i=value.lastIndexOf('.');if(i<0||!safeEqual(sign(value.slice(0,i)),value))return null;return value.slice(0,i);};
 return async (request,trustedIp='local')=>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Type':'application/json; charset=utf-8'};
  try{
   secret();const url=new URL(request.url),cookies=Object.fromEntries((request.headers.get('cookie')||'').split(';').map(c=>c.trim().split('=')));
   const secure=url.protocol==='https:'?'; Secure':'';
   const setCookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
   let owner=read(cookies[cookieName]);if(!owner||!/^b_[a-f0-9]{64}$/.test(owner)){owner='b_'+randomBytes(32).toString('hex');headers['Set-Cookie']=setCookie(cookieName,sign(owner),31536000);}
   let data,action;
   if(request.method==='GET'){action=url.searchParams.get('action')||'bootstrap';data=Object.fromEntries(url.searchParams);}
   else {
    requireValue(request.method==='POST','METHOD','Metode tidak didukung.',405);
    const origin=request.headers.get('origin');
    const allowed=new Set([url.origin]);if(['localhost','127.0.0.1'].includes(url.hostname)&&!env.NETLIFY)allowed.add(url.protocol+'//'+url.hostname+':5500');
    requireValue(origin&&allowed.has(origin),'ORIGIN','Permintaan tidak diizinkan.',403);
    requireValue(request.headers.get('content-type')?.startsWith('application/json'),'CONTENT','Gunakan JSON.',415);
    const content=await request.text();requireValue(Buffer.byteLength(content)<=65536,'SIZE','Permintaan terlalu besar.',413);try{data=JSON.parse(content);}catch{throw new VoucherError('JSON','JSON tidak valid.');}requireValue(data&&typeof data==='object'&&!Array.isArray(data),'JSON','JSON tidak valid.');action=data.action;
   }
   requireValue(typeof action==='string','ACTION','Aksi tidak valid.');
   const labActions=['labOrders','labOrderChange','labProof','labCatalog','labProduct'];
   if(labActions.includes(action))requireValue(env.BUSIPIT_LAB_INSTANCE,'ACTION','Aksi tidak dikenal.',404);
   if(request.method==='GET')requireValue(['bootstrap','wallet','public','order','admin','session','labOrders','labProof','labCatalog'].includes(action),'METHOD','Aksi ini harus memakai POST.',405);
   const service=await load();
   const token=read(cookies[adminName]);
   const scope=env.BUSIPIT_LAB_INSTANCE&&['bootstrap','wallet','quote','createOrder','order','cancel','confirm'].includes(action)
    ? {owner,action,session:token?createHash('sha256').update(token).digest('hex'):null} : undefined;
   const result=await service.request(async svc=>{
   let result;
   const admin=token&&token.startsWith('a_')&&Number(token.split('_').at(-1))>Date.now()&&(await svc.session(token)).authenticated;
   if(action==='login'){
    const address=String(trustedIp);await svc.throttle('login:'+address,8,900000);
    const configured=env.VOUCHER_ADMIN_PASSWORD_HASH;requireValue(configured&&env.VOUCHER_ADMIN_EMAIL,'SETUP','Akun admin belum dikonfigurasi.',503);
    const [salt]=configured.split(':');const candidate=typeof data.password==='string'&&data.password.length<=200?passwordHash(data.password,salt):'';
    requireValue(safeEqual(String(data.email||'').toLowerCase(),env.VOUCHER_ADMIN_EMAIL.toLowerCase())&&safeEqual(candidate,configured),'LOGIN','Email atau kata sandi salah.',401);
    const until=Date.now()+8*3600000,sessionToken='a_'+randomBytes(24).toString('hex')+'_'+until;await svc.session(sessionToken,until,false,'login:'+address);headers['Set-Cookie']=setCookie(adminName,sign(sessionToken),28800);result={authenticated:true,admin:await svc.admin()};
   }else if(action==='logout'){if(token)await svc.session(token,null,true);headers['Set-Cookie']=setCookie(adminName,'',0);result={authenticated:false};}
   else if(action==='session'){result={authenticated:!!admin,lab:!!env.BUSIPIT_LAB_INSTANCE,...(admin&&data.includeAdmin==='true'?{admin:await svc.admin()}:{})};}
   else {
    const adminActions=['admin','preview','draft','deleteDraft','generate','generateCampaign','update','archive','campaign',...labActions];
    if(adminActions.includes(action))requireValue(admin,'AUTH','Silakan masuk sebagai admin.',401);
    if(request.method==='POST')await svc.throttle('api:'+owner,120,60000);
    switch(action){
     case 'bootstrap':result={...await svc.public(),...await svc.wallet(owner)};break;
     case 'public':result=await svc.public();break;
     case 'wallet':result=await svc.wallet(owner);break;
     case 'check':result=await svc.check(data.code);break;
     case 'claim':result={...await svc.claim(owner,data.id),...await svc.wallet(owner)};break;
     case 'quote':result=await svc.quote(owner,data);if(data.includeWallet===true)result={...result,...await svc.wallet(owner)};break;
     case 'createOrder':result=await svc.createOrder(owner,data,!!env.BUSIPIT_LAB_INSTANCE);break;
     case 'order':result=await svc.order(owner,data.id);break;
     case 'cancel':result=await svc.cancel(owner,data.id);break;
     case 'confirm':result=await svc.confirm(owner,data.id,data.proof,!!env.BUSIPIT_LAB_INSTANCE);break;
     case 'draw':result=await svc.draw(owner,data.id);break;
     case 'admin':result=await svc.admin();break;
     case 'labOrders':result=await svc.labOrders(data);break;
     case 'labOrderChange':result=await svc.labOrderChange(data);break;
     case 'labProof':result={authorized:true};break;
     case 'labCatalog':result=await svc.labCatalog();break;
     case 'labProduct':result=await svc.labProduct(data);break;
     case 'preview':result=await svc.preview(data.voucher);break;
     case 'draft':result=await svc.draft(data.voucher);break;
     case 'deleteDraft':result=await svc.removeDraft(data.id);break;
     case 'archive':result=await svc.archive(data.id);break;
     case 'generate':result=await svc.generate(data.ids,data.key);break;
     case 'generateCampaign':result=await svc.generateCampaign(data.voucher,data.campaign,data.key);break;
     case 'update':result=await svc.update(data.id,data.changes||{});break;
     case 'campaign':result=await svc.campaign(data.campaign);break;
     default:throw new VoucherError('ACTION','Aksi tidak dikenal.',404);
    }
   }
   return result;
   },scope);
   return new Response(JSON.stringify(result),{status:200,headers});
  }catch(error){const known=error instanceof VoucherError;return new Response(JSON.stringify({code:known?error.code:'SERVER',error:known?error.message:'Layanan voucher sedang tidak tersedia. Silakan coba lagi.'}),{status:known?error.status:503,headers});}
 };
}
export const voucherApi=createApi();
