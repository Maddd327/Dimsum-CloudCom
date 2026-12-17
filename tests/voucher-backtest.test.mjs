import {test,after} from 'node:test';
import nativeAssert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createDatabase} from '../backend/voucher-db.mjs';
import {createService} from '../backend/voucher-service.mjs';
import {ADMIN_HISTORY_RETENTION_MS} from '../backend/voucher-service.mjs';
import {cleanupVoucherHistory,config as cleanupConfig} from '../netlify/functions/cleanup-voucher-history.mjs';
import {calculate} from '../backend/voucher-pricing.mjs';
if(process.env.VOUCHER_TEST_DATABASE_URL&&!new URL(process.env.VOUCHER_TEST_DATABASE_URL).pathname.startsWith('/voucher_qa_'))throw Error('Use a dedicated voucher_qa_ database for destructive fixtures.');
const db=await createDatabase({connectionString:process.env.VOUCHER_TEST_DATABASE_URL});let clock=2000000000000;let fail=false;const svc=createService(db,{clock:()=>clock,draw:()=>0,failureHook:()=>{if(fail)throw Error('Injected transaction failure');}});
const reports=[];const base=()=>({name:'Voucher uji',description:'Pengujian terisolasi',type:'pack',scope:'selected',products:['rasa-ayam'],amount:4000,minPacks:1,maxPacks:2,minSpend:0,quota:5,durationMs:7200000,start:clock-1000,end:clock+86400000,codeMode:'auto',codeCount:1});
let observations=[];
// Record arguments observed by real assertions; do not replace business logic or outcomes.
const assert=new Proxy(nativeAssert,{get(target,key){const method=Reflect.get(target,key);if(['equal','notEqual','deepEqual','ok','match'].includes(key))return (...args)=>{observations.push({assertion:key,actual:args[0],expected:key==='ok'?true:args[1]});return Reflect.apply(method,target,args);};return method;}});
let serial=0;
async function issue(overrides={}){const {draft}=await svc.draft({...base(),...overrides});return (await svc.generate([draft.id],'batch-'+(++serial))).issuances[0];}
async function owned(owner='A',overrides={}){const v=await issue(overrides);await svc.claim(owner,v.id);return v;}
const cart=(qty=1,id='rasa-ayam')=>[{id,qty}];
const customer={customerName:'QA',customerPhone:'08000000000',pickup:'delivery',address:'Alamat uji',region:'Surabaya',note:'-'};
async function order(v,method='QRIS',qty=1,owner='A',extra={}){return (await svc.createOrder(owner,{key:'orderkey-'+(++serial),items:cart(qty),vouchers:v?[v.id]:[],method,customer,...extra})).order;}
const rejects=(fn,code)=>nativeAssert.rejects(async()=>{try{return await fn();}catch(error){observations.push({assertion:'rejects',actual:error.code,expected:code});throw error;}},e=>e.code===code);
const counts=state=>Object.fromEntries(['issuances','claims','orders','campaigns','drafts'].map(key=>[key,state[key].length]));
function run(n,title,fn){const id='BT-'+String(n).padStart(2,'0');test(`${id} — ${title}`,async()=>{
 observations=[];const initial={fixtureDefaults:base(),serverClock:clock,persistentCounts:counts(await svc.admin())},action=fn.toString();
 try{await fn();reports.push({id,title,initial,action,expected:{summary:title,assertions:observations.map(({assertion,expected})=>({assertion,value:expected}))},actual:{assertions:observations.map(({assertion,actual})=>({assertion,value:actual})),serverClock:clock,persistentCounts:counts(await svc.admin())},result:'PASS'});}
 catch(error){reports.push({id,title,initial,action,expected:title,actual:observations,result:'FAIL',error:error.message});throw error;}
 });}
run(1,'First claim stores ownership and consumes one quota',async()=>{const v=await issue();const r=await svc.claim('A',v.id);assert.equal(r.claim.expiresAt,clock+7200000);assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).claimed,1);});
run(2,'Same browser duplicate does not consume quota',async()=>{const v=await owned();await rejects(()=>svc.claim('A',v.id),'CLAIMED');assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).claimed,1);});
run(3,'Two browsers can own same issuance',async()=>{const v=await owned();await svc.claim('B',v.id);assert.equal((await svc.admin()).claims.filter(c=>c.issuanceId===v.id).length,2);});
run(4,'Simultaneous last quota gives exactly one winner',async()=>{const v=await issue({quota:1});const r=await Promise.allSettled(Array.from({length:12},(_,n)=>svc.claim('race-'+n,v.id)));assert.equal(r.filter(r=>r.status==='fulfilled').length,1);assert.equal((await svc.admin()).claims.filter(c=>c.issuanceId===v.id).length,1);});
run(5,'Exhausted quota unavailable',async()=>{const v=await owned('A',{quota:1});await rejects(()=>svc.claim('B',v.id),'UNAVAILABLE');});
run(6,'Stopping claims preserves owner but blocks others',async()=>{const v=await owned();await svc.update(v.id,{enabled:false});await rejects(()=>svc.claim('B',v.id),'UNAVAILABLE');assert.equal((await svc.quote('A',{items:cart(),vouchers:[v.id]})).pricing.total,33000);});
run(7,'Unknown code is invalid',async()=>{await rejects(()=>svc.check('NO-SUCH-CODE'),'INVALID');});
run(8,'Lost claim response retried once keeps one record',async()=>{const v=await owned();await rejects(()=>svc.claim('A',v.id),'CLAIMED');assert.equal((await svc.wallet('A')).claims.filter(c=>c.issuanceId===v.id).length,1);});
run(9,'Unused expiry does not return quota or allow reclaims',async()=>{const v=await owned('A',{durationMs:60000});clock+=60001;assert.equal((await svc.wallet('A')).claims.find(c=>c.issuanceId===v.id).status,'expired');await rejects(()=>svc.claim('A',v.id),'CLAIMED');assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).claimed,1);});
run(10,'Reissued same visible code is a new issuance',async()=>{const code='REISSUE'+(++serial),v=await owned('A',{code,codeMode:'manual'});await svc.update(v.id,{enabled:false});const newer=await owned('A',{code,codeMode:'manual'});assert.notEqual(v.id,newer.id);assert.equal((await svc.wallet('A')).claims.filter(c=>c.voucher.code===code).length,2);});
run(11,'Fixed amount eligible single pack',()=>{const p=calculate(cart(),[{...base(),id:'v',code:'TEST'}]);assert.equal(p.voucherDiscount,4000);assert.equal(p.total,33000);});
run(12,'Pack cap is global across eligible SKUs',()=>{const p=calculate([{id:'rasa-ayam',qty:2},{id:'siomay-keju',qty:2}],[{...base(),id:'v',scope:'siomay',maxPacks:2}]);assert.equal(p.voucherDiscount,8000);assert.equal(p.applied[0].packs,2);});
run(13,'Percentage uses original price integer rupiah',()=>{assert.equal(calculate(cart(),[{...base(),id:'v',type:'percent',amount:50}]).voucherDiscount,18500);});
run(14,'Monetary cap covers entire percentage voucher',()=>{assert.equal(calculate(cart(3),[{...base(),id:'v',type:'percent',amount:50,maxPacks:3,maxDiscount:20000}]).voucherDiscount,20000);});
run(15,'Order fixed discount counted once',()=>{assert.equal(calculate(cart(3),[{...base(),id:'v',type:'subtotal',amount:10000,maxPacks:3}]).voucherDiscount,10000);});
run(16,'Min cart pack restriction enforced',()=>{const p=calculate(cart(),[{...base(),id:'v',minPacks:2}]);assert.equal(p.voucherDiscount,0);assert.equal(p.rejected.length,1);});
run(17,'Max cart pack restriction enforced',()=>{assert.equal(calculate(cart(3),[{...base(),id:'v',maxOrderPacks:2}]).voucherDiscount,0);});
run(18,'Minimum eligible value enforced',()=>{assert.equal(calculate(cart(),[{...base(),id:'v',minSpend:50000}]).voucherDiscount,0);});
run(19,'Excluded SKU cannot get discount',()=>{assert.equal(calculate(cart(1,'siomay-keju'),[{...base(),id:'v'}]).voucherDiscount,0);});
run(20,'Excess discount clamped to eligible value',()=>{const p=calculate(cart(),[{...base(),id:'v',amount:999999}]);assert.equal(p.total,0);assert.equal(p.voucherDiscount,37000);});
const a={...base(),id:'a',scope:'siomay',amount:3000,maxPacks:1},b={...base(),id:'b',amount:4000,maxPacks:1};
run(21,'Two compatible product vouchers',()=>{assert.equal(calculate([{id:'rasa-ayam',qty:1},{id:'siomay-keju',qty:1}],[a,b]).voucherDiscount,7000);});
run(22,'Three product vouchers rejected',()=>{assert.throws(()=>calculate(cart(),[a,b,{...a,id:'c'}]),e=>e.code==='STACK');});
run(23,'Highest discount wins same SKU',()=>{const p=calculate(cart(3),[a,b]);assert.equal(p.voucherDiscount,4000);assert.equal(p.applied.length,1);});
run(24,'Losing broad voucher can apply different SKU',()=>{const p=calculate([{id:'rasa-ayam',qty:2},{id:'siomay-keju',qty:1}],[a,b]);assert.equal(p.applied.find(v=>v.id==='a').lines[0].id,'siomay-keju');assert.equal(p.applied.find(v=>v.id==='b').lines[0].id,'rasa-ayam');});
const ship={...base(),id:'s',type:'shipping',amount:0,regions:['Surabaya'],scope:'all'};
run(25,'Product and shipping voucher coexist without fictitious shipping subtraction',()=>{const p=calculate(cart(),[b,ship],customer);assert.equal(p.total,33000);assert.equal(p.shipping.coverage,'full');assert.equal(p.shipping.discount,null);});
run(26,'Two shipping vouchers rejected',()=>{assert.throws(()=>calculate(cart(),[ship,{...ship,id:'s2'}],customer),e=>e.code==='STACK');});
run(27,'Unapplied voucher remains owned unused',async()=>{const v=await owned('A',{amount:3000});const q=await svc.quote('A',{items:cart(5),vouchers:[v.id]});assert.equal(q.pricing.applied.length,0);const o=await order(null,'COD',5);await svc.confirm('A',o.id);assert.equal((await svc.wallet('A')).claims.find(c=>c.issuanceId===v.id).status,'active');});
run(28,'Cart changes recalculate eligibility',async()=>{const v=await owned('A',{minPacks:2});assert.equal((await svc.quote('A',{items:cart(2),vouchers:[v.id]})).pricing.voucherDiscount,8000);assert.equal((await svc.quote('A',{items:cart(),vouchers:[v.id]})).pricing.voucherDiscount,0);});
run(29,'Fewer than five packs has no reseller discount',()=>assert.equal(calculate(cart(4)).resellerDiscount,0));
run(30,'Exactly five packs enables reseller',()=>assert.equal(calculate(cart(5)).resellerDiscount,15000));
run(31,'Mixed products count five packs',()=>assert.equal(calculate([{id:'rasa-ayam',qty:3},{id:'udang-keju',qty:2}]).resellerDiscount,13000));
run(32,'Standard reseller 3000 per pack',()=>assert.equal(calculate(cart(6)).resellerDiscount,18000));
run(33,'Exception reseller 2000 per pack',()=>assert.equal(calculate(cart(5,'udang-keju')).resellerDiscount,10000));
run(34,'Better voucher replaces reseller on covered packs',()=>{const p=calculate(cart(5),[{...b,maxPacks:1}]);assert.equal(p.resellerDiscount,12000);assert.equal(p.voucherDiscount,4000);});
run(35,'Equal voucher gives way to reseller',()=>assert.equal(calculate(cart(5),[a]).voucherDiscount,0));
run(36,'Smaller voucher gives way to reseller',()=>assert.equal(calculate(cart(5),[{...b,amount:2000}]).voucherDiscount,0));
run(37,'Uncovered packs use reseller',()=>{const p=calculate(cart(5),[{...b,maxPacks:2}]);assert.equal(p.resellerDiscount,9000);assert.equal(p.voucherDiscount,8000);});
run(38,'Mandatory 185000 minus 8000 minus 9000 equals 168000',()=>{const p=calculate(cart(5),[{...b,maxPacks:2}]);assert.deepEqual([p.subtotal,p.voucherDiscount,p.resellerDiscount,p.total],[185000,8000,9000,168000]);});
run(39,'QRIS creates server reservation for five minutes',async()=>{const v=await owned();const o=await order(v);assert.equal(o.expiresAt,clock+300000);assert.equal((await svc.wallet('A')).claims.find(c=>c.issuanceId===v.id).reservation,o.id);});
run(40,'Reload never extends server reservation',async()=>{const v=await owned();const o=await order(v);clock+=10000;assert.equal((await svc.order('A',o.id)).order.expiresAt,o.expiresAt);});
run(41,'Two tabs retrieve same hold; conflicting order rejected',async()=>{const v=await owned();const o=await order(v);assert.equal((await svc.order('A',o.id)).order.id,o.id);await rejects(()=>order(v),'RESERVED');});
run(42,'After five minutes release still valid voucher',async()=>{const v=await owned();const o=await order(v);clock+=300001;assert.equal((await svc.order('A',o.id)).order.status,'expired');assert.equal((await svc.wallet('A')).claims.find(c=>c.issuanceId===v.id).status,'active');});
run(43,'Original expiry during hold does not invalidate accepted hold',async()=>{const v=await owned('A',{durationMs:60000});const o=await order(v);clock+=100000;assert.equal((await svc.confirm('A',o.id)).order.status,'confirmed');});
run(44,'Confirmation before hold expiry consumes voucher',async()=>{const v=await owned();const o=await order(v);await svc.confirm('A',o.id);assert.equal((await svc.wallet('A')).claims.find(c=>c.issuanceId===v.id).status,'used');});
run(45,'Confirmation after hold expiry rejected',async()=>{const v=await owned();const o=await order(v);clock+=300001;await rejects(()=>svc.confirm('A',o.id),'HOLD');});
run(46,'Concurrent confirmation creates one redemption',async()=>{const v=await owned();const o=await order(v);const r=await Promise.all(Array.from({length:8},()=>svc.confirm('A',o.id)));assert.equal(new Set(r.map(x=>x.order.confirmedAt)).size,1);assert.equal((await svc.admin()).audit.filter(a=>a.action==='Voucher terpakai'&&a.orderId===o.id).length,1);});
run(47,'Lost confirmation response retry returns same message',async()=>{const v=await owned();const o=await order(v);const a=(await svc.confirm('A',o.id)).order;const b=(await svc.confirm('A',o.id)).order;assert.equal(a.message,b.message);assert.equal(a.confirmedAt,b.confirmedAt);});
run(48,'COD final confirmation redeems exactly once',async()=>{const v=await owned();const o=await order(v,'COD');assert.equal((await svc.confirm('A',o.id)).order.status,'confirmed');});
run(49,'Reopen same WhatsApp has no mutation',async()=>{const o=await order(null,'COD');await svc.confirm('A',o.id);const first=await svc.order('A',o.id),second=await svc.order('A',o.id);assert.equal(first.order.message,second.order.message);assert.ok(first.order.message.includes(o.reference));});
run(50,'Already used voucher cannot enter different order',async()=>{const v=await owned();const o=await order(v,'COD');await svc.confirm('A',o.id);await rejects(()=>order(v,'COD'),'EXPIRED');});
async function campaign(overrides={}){const v=await issue({quota:100});const c=(await svc.campaign({name:'Hadiah',pool:[v.id],quota:1,periodMs:3600000,start:clock-1,end:clock+86400000,probability:1000000,...overrides})).campaign;return {v,c};}
run(51,'First server draw assigns an offer without starting a claim timer',async()=>{const {c}=await campaign();const r=await svc.draw('D',c.id);assert.ok(r.offer);assert.equal(r.attempt.claimId,null);assert.equal((await svc.wallet('D')).claims.length,0);assert.equal((await svc.wallet('D')).gifts.length,1);});
run(52,'Refresh does not repeat drawing',async()=>{const {c}=await campaign();const a=await svc.draw('D',c.id),b=await svc.draw('D',c.id);assert.equal(a.attempt.id,b.attempt.id);assert.equal(b.repeated,true);});
run(53,'Simultaneous draw requests are idempotent',async()=>{const {c}=await campaign();const r=await Promise.all(Array.from({length:8},()=>svc.draw('D',c.id)));assert.equal(new Set(r.map(r=>r.attempt.id)).size,1);});
run(54,'Reward quota exhaustion prevents more winners',async()=>{const {c}=await campaign();await svc.draw('D',c.id);const second=await svc.draw('E',c.id);assert.equal(second.attempt.claimId,null);assert.equal(second.offer,null);});
run(55,'New period creates one fresh opportunity but is not guaranteed to win',async()=>{const {c}=await campaign({probability:0});const a=await svc.draw('D',c.id);clock+=3600001;const b=await svc.draw('D',c.id);assert.notEqual(a.attempt.id,b.attempt.id);assert.equal(b.attempt.claimId,null);});
run(56,'Manual claim independent from random reward',async()=>{const {c}=await campaign();await svc.draw('D',c.id);const v=await issue();assert.ok((await svc.claim('D',v.id)).claim.id);});
// API authorization scenarios are executed against the real request handler in the companion security suite.
import {createApi,passwordHash} from '../backend/voucher-api.mjs';
const api=createApi({service:svc,env:{VOUCHER_SESSION_SECRET:'test-secret-longer-than-thirty-two-characters',VOUCHER_ADMIN_EMAIL:'qa@example.test',VOUCHER_ADMIN_PASSWORD_HASH:passwordHash('test-only-password')}});
const request=data=>new Request('http://test/api/vouchers',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://test'},body:JSON.stringify(data)});
run(57,'Unauthorized create rejected server-side',async()=>assert.equal((await api(request({action:'draft',voucher:base()}))).status,401));
run(58,'Unauthorized quota update rejected',async()=>assert.equal((await api(request({action:'update',id:'x',changes:{quota:999}}))).status,401));
run(59,'Client supplied discount ignored',async()=>{const v=await owned();const p=(await svc.quote('A',{items:[{id:'rasa-ayam',qty:1,price:1}],vouchers:[v.id],discount:99999})).pricing;assert.equal(p.total,33000);});
run(60,'Client supplied total ignored',async()=>{const o=await order(null,'COD',1,'A',{total:1});assert.equal(o.pricing.total,37000);});
run(61,'Ownership cannot be forged',async()=>{const v=await owned();await rejects(()=>svc.quote('attacker',{items:cart(),vouchers:[v.id]}),'OWNERSHIP');});
run(62,'Two COD orders cannot redeem same voucher',async()=>{const v=await owned();const a=await order(v,'COD'),b=await order(v,'COD');const r=await Promise.allSettled([svc.confirm('A',a.id),svc.confirm('A',b.id)]);assert.equal(r.filter(r=>r.status==='fulfilled').length,1);});
run(63,'Transaction failure rolls back claim and quota',async()=>{const v=await issue();fail=true;try{await assert.rejects(()=>svc.claim('failure',v.id),/Injected/);}finally{fail=false;}assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).claimed,0);assert.equal((await svc.admin()).claims.some(c=>c.issuanceId===v.id),false);});
run(64,'Replay confirmed order returns original record',async()=>{const key='replay-'+(++serial),input={key,items:cart(),vouchers:[],method:'COD',customer};const a=(await svc.createOrder('A',input)).order;await svc.confirm('A',a.id);const b=(await svc.createOrder('A',input)).order;assert.equal(b.id,a.id);assert.equal(b.status,'confirmed');await rejects(()=>svc.createOrder('A',{...input,items:cart(2)}),'REPLAY');});
run(65,'Availability explains maximum total packs without consuming a claim',async()=>{const owner='max-total-ui',v=await owned(owner,{maxOrderPacks:1,maxPacks:1});const q=await svc.quote(owner,{items:cart(2),vouchers:[],includeAvailability:true});assert.equal(q.availability.find(a=>a.id===v.id).eligible,false);assert.equal(q.availability.find(a=>a.id===v.id).reason,'Maksimal 1 pack pesanan.');assert.equal((await svc.wallet(owner)).claims[0].status,'active');assert.equal((await svc.quote(owner,{items:cart(),includeAvailability:true})).availability[0].eligible,true);});
run(66,'Availability respects a total cart limit across different products',async()=>{const owner='mixed-max-ui',v=await owned(owner,{maxOrderPacks:1,maxPacks:1});const q=await svc.quote(owner,{items:[...cart(),{id:'siomay-keju',qty:1}],includeAvailability:true});assert.equal(q.availability[0].eligible,false);assert.match(q.availability[0].reason,/Maksimal 1/);});
run(67,'Availability reports incremental saving over reseller, not double discount',async()=>{const owner='reseller-hint-ui',v=await owned(owner);const q=await svc.quote(owner,{items:cart(5),includeAvailability:true});assert.equal(q.pricing.total,170000);assert.equal(q.availability[0].extraDiscount,2000);assert.equal(q.availability[0].discount,8000);});
run(68,'Availability cannot reveal another browser or offer equal reseller discounts',async()=>{const v=await owned('availability-owner',{amount:3000});assert.deepEqual((await svc.quote('unrelated-browser',{items:cart(5),includeAvailability:true})).availability,[]);const ownQuote=await svc.quote('availability-owner',{items:cart(5),includeAvailability:true});assert.equal(ownQuote.availability[0].eligible,false);assert.match(ownQuote.availability[0].reason,/reseller/);});
run(69,'Archive preserves claimed rights and a QRIS hold while freeing code for reissue',async()=>{const owner='archive-owner',code='ARCHIVE'+(++serial),v=await owned(owner,{code,codeMode:'manual'});const o=await order(v,'QRIS',1,owner);await svc.archive(v.id);await rejects(()=>svc.claim('archive-other',v.id),'UNAVAILABLE');const newer=await issue({code,codeMode:'manual'});assert.notEqual(v.id,newer.id);assert.equal((await svc.check(code)).voucher.id,newer.id);const result=await svc.confirm(owner,o.id);assert.equal(result.order.pricing.total,33000);assert.equal((await svc.wallet(owner)).claims[0].voucher.id,v.id);await rejects(()=>svc.update(v.id,{enabled:true}),'ARCHIVED');});
run(70,'Archive is idempotent and leaves audit/order history consistent',async()=>{const owner='archive-history',v=await owned(owner);await svc.archive(v.id);const first=(await svc.admin()).audit.filter(a=>a.action==='Voucher diarsipkan'&&a.issuanceId===v.id);await svc.archive(v.id);assert.equal(first.length,1);assert.equal((await svc.admin()).audit.filter(a=>a.action==='Voucher diarsipkan'&&a.issuanceId===v.id).length,1);assert.equal((await svc.wallet(owner)).claims[0].status,'active');assert.equal((await svc.quote(owner,{items:cart(),vouchers:[v.id]})).pricing.total,33000);});
run(71,'Archive API requires admin authentication and same-origin POST',async()=>{assert.equal((await api(request({action:'archive',id:'unknown'}))).status,401);assert.equal((await api(new Request('http://test/api/vouchers?action=archive&id=unknown'))).status,405);});
run(72,'Availability never suggests a reserved or expired voucher',async()=>{const owner='availability-reserved',v=await owned(owner,{durationMs:60000});await order(v,'QRIS',1,owner);const q=await svc.quote(owner,{items:cart(),includeAvailability:true});assert.equal(q.availability[0].eligible,false);assert.match(q.availability[0].reason,/pembayaran lain/);clock+=60001;assert.deepEqual((await svc.quote(owner,{items:cart(),includeAvailability:true})).availability,[]);});
run(73,'Archive rejects malformed and inherited record identifiers',async()=>{for(const id of ['__proto__','constructor',{},null])await rejects(()=>svc.archive(id),'INVALID');assert.equal(Object.hasOwn(Object.prototype,'archivedAt'),false);});
after(async()=>{await mkdir('.data/audit/vouchers',{recursive:true});await writeFile('.data/audit/vouchers/'+(process.env.VOUCHER_TEST_DATABASE_URL?'backtests-postgresql.json':'backtests.json'),JSON.stringify({storage:process.env.VOUCHER_TEST_DATABASE_URL?'PostgreSQL, dedicated QA database':'PGlite PostgreSQL, isolated memory database',passed:reports.filter(r=>r.result==='PASS').length,failed:reports.filter(r=>r.result==='FAIL').length,scenarios:reports},null,2));await db.close();});
run(74,'One API request uses one database transaction and persists failed-code rate limits',async()=>{let transactions=0;const counted=createService({transaction:fn=>{transactions++;return db.transaction(fn);}}),endpoint=createApi({service:counted,env:{VOUCHER_SESSION_SECRET:'request-batch-test-secret-at-least-32-characters'}});const response=await endpoint(request({action:'check',code:'QA-MISSING-REQUEST-BATCH'}));assert.equal(response.status,404);assert.equal(transactions,1);const cookie=response.headers.get('set-cookie').split(';')[0],owner=cookie.split('=')[1].split('.')[0];const again=new Request('http://test/api/vouchers',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://test',Cookie:cookie},body:JSON.stringify({action:'check',code:'QA-MISSING-REQUEST-BATCH'})});assert.equal((await endpoint(again)).status,404);assert.equal(transactions,2);assert.equal(await db.transaction(s=>s.limits['api:'+owner].count),2);});
run(75,'Batched service operations roll back partial generation and preserve completed throttle',async()=>{const d=(await svc.draft(base())).draft;await rejects(()=>svc.request(async scoped=>{await scoped.throttle('batch-rollback-counter');await scoped.generate([d.id,'missing-draft'],'rollback-batch');}),'DRAFT');const state=await db.transaction(s=>({count:s.limits['batch-rollback-counter'].count,draft:s.drafts[d.id],issued:Object.values(s.issuances).filter(v=>v.sourceDraftId===d.id)}));assert.equal(state.count,1);assert.ok(state.draft);assert.equal(state.issued.length,0);});
run(76,'Claim response includes only this browser wallet and keeps quota atomic',async()=>{const endpoint=createApi({service:svc,env:{VOUCHER_SESSION_SECRET:'bundled-wallet-test-secret-at-least-32-characters'}});const bootstrap=await endpoint(new Request('http://test/api/vouchers?action=bootstrap'));const cookie=bootstrap.headers.get('set-cookie').split(';')[0],v=await issue({quota:1});const requestForClaim=()=>new Request('http://test/api/vouchers',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://test',Cookie:cookie},body:JSON.stringify({action:'claim',id:v.id})});const outcomes=await Promise.all([endpoint(requestForClaim()),endpoint(requestForClaim())]);assert.equal(outcomes.filter(r=>r.status===200).length,1);const body=await outcomes.find(r=>r.status===200).json();assert.equal(body.claims.length,1);assert.equal(body.claims[0].issuanceId,v.id);assert.equal(body.claims[0].owner,undefined);assert.deepEqual(body.orders,[]);});
run(77,'Bundled admin startup data is returned only after valid authentication',async()=>{const endpoint=createApi({service:createService(db),env:{VOUCHER_SESSION_SECRET:'bundled-admin-test-secret-at-least-32-characters',VOUCHER_ADMIN_EMAIL:'qa@example.test',VOUCHER_ADMIN_PASSWORD_HASH:passwordHash('test-only-password')}});const anonymous=await endpoint(new Request('http://test/api/vouchers?action=session&includeAdmin=true'));assert.equal((await anonymous.json()).admin,undefined);const login=await endpoint(request({action:'login',email:'qa@example.test',password:'test-only-password'}));assert.equal(login.status,200);assert.ok((await login.json()).admin.issuances);const cookie=login.headers.get('set-cookie').split(';')[0],session=await endpoint(new Request('http://test/api/vouchers?action=session&includeAdmin=true',{headers:{Cookie:cookie}}));const data=await session.json();assert.equal(data.authenticated,true);assert.ok(data.admin.issuances);const forged=await endpoint(new Request('http://test/api/vouchers?action=session&includeAdmin=true',{headers:{Cookie:'busipit_admin=a_forged_9999999999999.invalid'}}));assert.equal((await forged.json()).admin,undefined);});
run(78,'History cleanup honors the exact 14-day boundary and preserves long-lived claim rights',async()=>{
 const owner='retained-owner',v=await owned(owner,{end:clock+40*86400000,durationMs:30*86400000});
 const start=clock;await db.transaction(s=>{s.audit['cutoff-old']={id:'cutoff-old',at:start-ADMIN_HISTORY_RETENTION_MS,action:'QA cutoff'};s.audit['cutoff-recent']={id:'cutoff-recent',at:start-ADMIN_HISTORY_RETENTION_MS+1,action:'QA retained'};});
 const cleaned=await cleanupVoucherHistory(svc);assert.ok(cleaned.deletedAudit>=1);assert.equal(cleaned.retentionDays,14);assert.equal(cleanupConfig.schedule,'@daily');
 assert.equal(await db.transaction(s=>Boolean(s.audit['cutoff-old'])),false);assert.equal(await db.transaction(s=>Boolean(s.audit['cutoff-recent'])),true);
 clock+=15*86400000;await cleanupVoucherHistory(svc);
 assert.equal((await svc.wallet(owner)).claims[0].status,'active');assert.equal((await svc.quote(owner,{items:cart(),vouchers:[v.id]})).pricing.total,33000);await rejects(()=>svc.claim(owner,v.id),'CLAIMED');
 assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).closedAt,v.end);
});
run(79,'Stopped history age does not restart on quota edits or archive',async()=>{
 const v=await issue({end:clock+40*86400000});const stopped=clock;await svc.update(v.id,{enabled:false});clock+=86400000;await svc.update(v.id,{quota:7});await svc.archive(v.id);
 const result=(await svc.admin()).issuances.find(x=>x.id===v.id);assert.equal(result.stoppedAt,stopped);assert.equal(result.closedAt,stopped);
});
run(80,'Reopening and stopping starts a new closed period without resetting ownership',async()=>{
 const owner='reopened-owner',v=await owned(owner,{durationMs:30*86400000,end:clock+40*86400000});await svc.update(v.id,{enabled:false});clock+=86400000;await svc.update(v.id,{enabled:true});
 const reopened=(await svc.admin()).issuances.find(x=>x.id===v.id);assert.equal(reopened.stoppedAt,undefined);assert.equal(reopened.closedAt,v.end);await rejects(()=>svc.claim(owner,v.id),'CLAIMED');
 const stoppedAgain=clock;await svc.update(v.id,{enabled:false});assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).closedAt,stoppedAgain);
});
run(81,'Legacy stop dates are retained before old activity is pruned',async()=>{
 const v=await issue({end:clock+40*86400000}),stopped=clock-15*86400000;await db.transaction(s=>{s.issuances[v.id].enabled=false;delete s.issuances[v.id].stoppedAt;s.audit['legacy-stop']={id:'legacy-stop',at:stopped,action:'Distribusi diubah',issuanceId:v.id};});
 const state=await svc.admin();assert.equal(state.issuances.find(x=>x.id===v.id).closedAt,stopped);assert.equal(await db.transaction(s=>Boolean(s.audit['legacy-stop'])),false);
});
run(82,'Cleanup preserves confirmed orders, QRIS reservations, used claims and generation retries',async()=>{
 const owner='retention-payment',v=await owned(owner,{quota:3,durationMs:30*86400000,end:clock+40*86400000});await svc.claim('retention-hold',v.id);const paid=await order(v,'COD',1,owner);await svc.confirm(owner,paid.id);await svc.update(v.id,{enabled:false});
 clock+=15*86400000;const pending=await order(v,'QRIS',1,'retention-hold');await cleanupVoucherHistory(svc);
 assert.equal((await svc.order(owner,paid.id)).order.status,'confirmed');assert.equal((await svc.order('retention-hold',pending.id)).order.expiresAt,pending.expiresAt);assert.equal((await svc.wallet(owner)).claims[0].status,'used');
 assert.equal((await svc.confirm('retention-hold',pending.id)).order.pricing.total,33000);assert.equal((await svc.generate([],Object.values(await db.transaction(s=>s.batches)).find(b=>b.ids.includes(v.id)).key)).issuances[0].id,v.id);
});
run(83,'Claim deadline closes distribution while a claimed voucher remains usable',async()=>{
 const owner='claim-deadline-owner',v=await owned(owner,{end:clock+3600000,durationMs:7200000});clock=v.end;
 const state=await svc.admin();assert.equal(state.issuances.find(x=>x.id===v.id).closedAt,v.end);await rejects(()=>svc.check(v.code),'INVALID');await rejects(()=>svc.claim('deadline-other',v.id),'UNAVAILABLE');assert.equal((await svc.quote(owner,{items:cart(),vouchers:[v.id]})).pricing.total,33000);
});
run(84,'A private random offer waits until the claim deadline and starts its timer only on claim',async()=>{
 const owner='pending-gift-owner',v=await issue({quota:1,durationMs:86400000,end:clock+7*86400000});
 const c=(await svc.campaign({name:'Kejutan mingguan',description:'Siomay untuk pesanan di bawah 5 pack',pool:[v.id],quota:1,periodMs:7*86400000,start:clock-1,end:v.end,probability:1000000})).campaign;
 const selected=await svc.draw(owner,c.id);assert.equal(selected.offer.expiresAt,v.end);assert.equal(selected.attempt.claimId,null);
 assert.equal((await svc.wallet(owner)).claims.length,0);assert.equal((await svc.wallet('unselected-owner')).gifts.length,0);
 const before=(await svc.admin()).issuances.find(x=>x.id===v.id);assert.equal(before.claimed,0);assert.equal(before.waitingClaims,1);
 await rejects(()=>svc.quote(owner,{items:cart(),vouchers:[v.id]}),'OWNERSHIP');
 clock+=6*86400000;const repeated=await svc.draw(owner,c.id);assert.equal(repeated.offer.id,selected.offer.id);assert.equal(repeated.offer.expiresAt,v.end);
 const claimed=await svc.claim(owner,v.id);assert.equal(claimed.claim.claimedAt,clock);assert.equal(claimed.claim.expiresAt,clock+86400000);
 assert.equal((await svc.wallet(owner)).gifts.length,0);assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).waitingClaims,0);
});
run(85,'Concurrent prize offers reserve the last slots and cannot be stolen by another browser',async()=>{
 const v=await issue({quota:2});const c=(await svc.campaign({name:'Reserved quota',pool:[v.id],quota:10,periodMs:7*86400000,start:clock-1,end:v.end,probability:1000000})).campaign;
 const results=await Promise.all(Array.from({length:12},(_,i)=>svc.draw('gift-race-'+i,c.id)));const winners=results.filter(x=>x.offer);
 assert.equal(winners.length,2);assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).claimed,0);
 await rejects(()=>svc.claim('non-recipient',v.id),'UNAVAILABLE');await rejects(()=>svc.update(v.id,{quota:1}),'CONFIG');
 const recipients=await db.transaction(s=>Object.values(s.attempts).filter(a=>a.campaignId===c.id&&a.issuanceId).map(a=>a.owner));
 for(const owner of recipients)await svc.claim(owner,v.id);
 const after=(await svc.admin()).issuances.find(x=>x.id===v.id);assert.equal(after.claimed,2);assert.equal(after.waitingClaims,0);
});
run(86,'Unclaimed gifts expire at the voucher deadline and never revive when the code is reissued',async()=>{
 const owner='gift-expiry',v=await issue({quota:1,end:clock+3600000});const c=(await svc.campaign({name:'Expires',pool:[v.id],quota:1,periodMs:7*86400000,start:clock-1,end:clock+86400000,probability:1000000})).campaign;
 await svc.draw(owner,c.id);clock=v.end;assert.equal((await svc.wallet(owner)).gifts.length,0);await rejects(()=>svc.claim(owner,v.id),'UNAVAILABLE');
 const fresh=await issue({codeMode:'manual',code:v.code,quota:1});assert.notEqual(fresh.id,v.id);assert.equal((await svc.wallet(owner)).gifts.length,0);
});
run(87,'Stopping distribution blocks pending gifts but preserves gifts already claimed',async()=>{
 const owner='stopped-gift',v=await issue({quota:1});const c=(await svc.campaign({name:'Stop',pool:[v.id],quota:1,periodMs:7*86400000,start:clock-1,end:v.end,probability:1000000})).campaign;
 await svc.draw(owner,c.id);await svc.update(v.id,{enabled:false});assert.equal((await svc.wallet(owner)).gifts.length,0);await rejects(()=>svc.claim(owner,v.id),'UNAVAILABLE');
 await svc.update(v.id,{enabled:true});assert.equal((await svc.wallet(owner)).gifts.length,1);await svc.claim(owner,v.id);await svc.update(v.id,{enabled:false});
 assert.equal((await svc.wallet(owner)).claims.find(x=>x.issuanceId===v.id).status,'active');
});
run(88,'Caption is bounded plain text and legacy awarded claims remain owned',async()=>{
 const owner='legacy-award',v=await issue({quota:1});const caption='<img src=x onerror=alert(1)> promo';
 const input={name:'Caption',description:caption,pool:[v.id],quota:1,periodMs:7*86400000,start:clock-1,end:v.end,probability:1000000};
 const c=(await svc.campaign(input)).campaign;assert.equal((await svc.public()).campaigns.find(x=>x.id===c.id).description,caption);
 await rejects(()=>svc.campaign({...input,description:'x'.repeat(301)}),'CAMPAIGN');await rejects(()=>svc.campaign({...input,description:{bad:true}}),'CAMPAIGN');
 await svc.draw(owner,c.id);const claimId=(await svc.claim(owner,v.id)).claim.id;
 await db.transaction(s=>{const a=Object.values(s.attempts).find(a=>a.campaignId===c.id);delete a.issuanceId;delete a.offerExpiresAt;});
 const repeated=await svc.draw(owner,c.id);assert.equal(repeated.attempt.claimId,claimId);assert.equal(repeated.offer,null);assert.equal((await svc.wallet(owner)).claims[0].status,'active');
});
run(89,'A failed prize assignment transaction leaves no pending quota or attempt behind',async()=>{
 const v=await issue({quota:1}),c=(await svc.campaign({name:'Rollback gift',pool:[v.id],quota:1,periodMs:7*86400000,start:clock-1,end:v.end,probability:1000000})).campaign;
 fail=true;try{await assert.rejects(()=>svc.draw('gift-rollback',c.id),/Injected/);}finally{fail=false;}
 assert.equal((await svc.admin()).issuances.find(x=>x.id===v.id).waitingClaims,0);assert.equal(await db.transaction(s=>Object.values(s.attempts).filter(a=>a.campaignId===c.id).length),0);
 assert.ok((await svc.draw('gift-rollback',c.id)).offer);
});
run(90,'Random voucher creation publishes custom codes and campaign in one operation',async()=>{
 const voucher={...base(),type:'percent',amount:50,maxOrderPacks:4,maxPacks:1,durationMs:86400000,codeCount:3,public:true};
 const campaign={name:'Custom surprise',description:'Ayam 50%, satu pack',quota:3,periodMs:7*86400000,start:clock-1,end:voucher.end,probability:1000000};
 const result=await svc.generateCampaign(voucher,campaign,'random-batch-90');
 assert.equal(result.issuances.length,3);assert.deepEqual(result.campaign.pool,result.issuances.map(v=>v.id));
 assert.ok(result.issuances.every(v=>!v.public&&v.type==='percent'&&v.amount===50&&v.maxOrderPacks===4&&v.maxPacks===1));
 const offer=(await svc.draw('new-builder-owner',result.campaign.id)).offer;assert.ok(offer);assert.equal((await svc.wallet('new-builder-owner')).claims.length,0);
 assert.equal((await svc.claim('new-builder-owner',offer.issuanceId)).claim.expiresAt,clock+86400000);
});
run(91,'Concurrent random generation retries produce one batch and reject changed payloads',async()=>{
 const voucher=base(),campaign={name:'Idempotent surprise',quota:5,periodMs:7*86400000,start:clock-1,end:voucher.end};
 const results=await Promise.all(Array.from({length:10},()=>svc.generateCampaign(voucher,campaign,'random-batch-91')));
 assert.equal(new Set(results.map(r=>r.campaign.id)).size,1);assert.equal(new Set(results.map(r=>r.issuances[0].id)).size,1);
 await rejects(()=>svc.generateCampaign({...voucher,amount:5000},campaign,'random-batch-91'),'BATCH');
});
run(92,'Invalid campaigns and conflicting codes leave no new voucher or draft behind',async()=>{
 const voucher={...base(),codeMode:'manual',code:'BUILDER-ROLLBACK'},campaign={name:'Rollback surprise',quota:1,periodMs:7*86400000,start:clock-1,end:voucher.end};
 const before=counts(await svc.admin());await rejects(()=>svc.generateCampaign(voucher,{...campaign,probability:1000001},'random-bad-campaign'),'CONFIG');
 assert.deepEqual(counts(await svc.admin()),before);
 await svc.generateCampaign(voucher,campaign,'random-good-campaign');const after=counts(await svc.admin());
 await rejects(()=>svc.generateCampaign(voucher,campaign,'random-conflict'),'CODE_CONFLICT');assert.deepEqual(counts(await svc.admin()),after);
 fail=true;try{await assert.rejects(()=>svc.generateCampaign(base(),campaign,'random-failed-commit'),/Injected/);}finally{fail=false;}
 assert.deepEqual(counts(await svc.admin()),after);
});
