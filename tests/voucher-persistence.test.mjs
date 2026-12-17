import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDatabase} from '../backend/voucher-db.mjs';
import {createService} from '../backend/voucher-service.mjs';
test('restart retains ownership, order amount, hold deadline and redeemed history',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'busipit-voucher-persistence-'));let db;
 try{
  db=await createDatabase({localPath:directory});let service=createService(db);const now=Date.now(),draft=(await service.draft({name:'Persistent QA',type:'pack',scope:'selected',products:['rasa-ayam'],amount:4000,maxPacks:2,quota:5,durationMs:7200000,start:now-1000,end:now+86400000,codeCount:1})).draft;
  const v=(await service.generate([draft.id],'persistent-batch')).issuances[0];await service.claim('persistent-browser',v.id);
  const order=(await service.createOrder('persistent-browser',{key:'persistent-order',method:'QRIS',items:[{id:'rasa-ayam',qty:5}],vouchers:[v.id],customer:{customerName:'Isolated QA',customerPhone:'08000000000',pickup:'pickup',note:'-'}})).order;
  assert.equal(order.pricing.total,168000);await db.close();db=null;
  db=await createDatabase({localPath:directory});service=createService(db);const restored=(await service.order('persistent-browser',order.id)).order;assert.equal(restored.expiresAt,order.expiresAt);assert.equal((await service.wallet('persistent-browser')).claims[0].status,'reserved');const confirmed=(await service.confirm('persistent-browser',order.id)).order;await db.close();db=null;
  db=await createDatabase({localPath:directory});service=createService(db);assert.equal((await service.confirm('persistent-browser',order.id)).order.message,confirmed.message);assert.equal((await service.wallet('persistent-browser')).claims[0].status,'used');assert.equal((await service.admin()).issuances[0].claimed,1);
 }finally{if(db)await db.close();await rm(directory,{recursive:true,force:true});}
});
test('restart keeps an unclaimed gift offer and starts its duration only after an explicit claim',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'busipit-gift-persistence-'));let db;
 try{
  db=await createDatabase({localPath:directory});let service=createService(db);const now=Date.now();
  const d=(await service.draft({name:'Pending gift QA',type:'pack',scope:'all',amount:3000,maxPacks:2,quota:1,durationMs:86400000,start:now-1000,end:now+7*86400000,codeCount:1})).draft;
  const v=(await service.generate([d.id],'persist-gift')).issuances[0];const campaign=(await service.campaign({name:'Persistent caption',description:'Only claim starts the timer',pool:[v.id],quota:1,probability:1000000,periodMs:7*86400000,start:now-1000,end:v.end})).campaign;
  const first=await service.draw('gift-browser',campaign.id);await db.close();db=null;
  db=await createDatabase({localPath:directory});service=createService(db);
  const restored=await service.wallet('gift-browser');assert.equal(restored.gifts[0].id,first.offer.id);assert.equal(restored.gifts[0].expiresAt,v.end);assert.equal(restored.gifts[0].description,'Only claim starts the timer');assert.equal(restored.claims.length,0);
  assert.equal((await service.admin()).issuances[0].claimed,0);await assert.rejects(()=>service.claim('other-browser',v.id),e=>e.code==='UNAVAILABLE');
  const claim=(await service.claim('gift-browser',v.id)).claim;assert.equal(claim.expiresAt-claim.claimedAt,86400000);assert.equal((await service.wallet('gift-browser')).gifts.length,0);
 }finally{if(db)await db.close();await rm(directory,{recursive:true,force:true});}
});
