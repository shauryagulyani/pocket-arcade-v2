import assert from 'node:assert/strict';
import test from 'node:test';
import {mtbVerificationHandler} from '../supabase/functions/verify-mtb/handler.mjs';

const core=globalThis.mtbDownhillCore;
const track=core.pinewood;
const rider='b8200000-0000-4000-8000-000000000001';
const ticket='b8200000-0000-4000-8000-000000000002';
const lease='b8200000-0000-4000-8000-000000000003';
const run=core.create(), controls=[];
for(let i=0;i<10000 && !run.done;i++) {
  const steer=Math.max(-1,Math.min(1,-run.offset*.85-run.lateral*.15));
  const hop=track.rocks.some(([s,x])=>s>run.s+1.9 && s<run.s+4.5 && Math.abs(run.offset-x)<1.3);
  const input=core.recordInput(controls,{drive:1,brake:0,steer,hop,trick:run.hop>0});
  core.step(run,input,track,core.bikes.downhill,1/core.tickRate);
}

test('server reconstructs the local quantized ride, score and final ghost frame',()=>{
  assert.equal(run.done,true);
  const result=core.replayVerified(track.id,'downhill',controls);
  assert.equal(result.score,59975);
  assert.equal(result.score,Math.round(run.time*1000));
  assert.deepEqual(result.frames.at(-1),core.frameOf(run));
  assert.ok(result.frames.length>300);
});

test('incomplete, overlong and out-of-range input cannot produce a verified score',()=>{
  assert.throws(()=>core.replayVerified(track.id,'downhill',controls.slice(0,-1)),/did not finish/);
  assert.throws(()=>core.replayVerified(track.id,'downhill',[...controls,[1,0,0,0,0]]),/past the finish/);
  assert.throws(()=>core.replayVerified(track.id,'downhill',[[core.maxTicks+1,0,0,0,0]]),/Invalid race controls/);
  assert.throws(()=>core.replayVerified(track.id,'downhill',[[1,32,31,0,0]]),/Invalid race controls/);
});

test('the HTTP verifier binds the authenticated rider and a lease to its server-computed result',async()=>{
  let finalised=0;
  const verify=mtbVerificationHandler({
    identify:async auth=>auth==='Bearer session'?rider:null,
    claim:async(id,record)=>{assert.equal(id,rider);assert.equal(record,ticket);return {track:track.id,bike:'downhill',lease};},
    finish:async(id,record,token,score,ghost)=>{
      assert.equal(id,rider);assert.equal(record,ticket);assert.equal(token,lease);
      assert.equal(score,Math.round(run.time*1000));
      assert.deepEqual(ghost.frames.at(-1),core.frameOf(run));
      finalised++;
      return {score};
    }
  });
  const send=(body,authorization='Bearer session')=>verify(new Request('https://fixture.invalid/verify-mtb',{
    method:'POST',headers:{Authorization:authorization},body:JSON.stringify(body)
  }));
  assert.equal((await send({ticket,controls},'Bearer expired')).status,401);
  assert.equal((await send({ticket,controls,score:26})).status,400);
  assert.equal((await send({ticket,controls:[[1,0,0,0,0]]})).status,422);
  assert.equal(finalised,0);
  assert.equal((await send({ticket,controls})).status,200);
  assert.equal(finalised,1);
});

test('live results use server replay duration separately from scored penalties',async()=>{
  const verify=mtbVerificationHandler({
    identify:async()=>rider,
    claim:async(_rider,_ticket,live)=>{
      assert.equal(live,true);
      return {track:track.id,bike:'downhill',lease};
    },
    finish:async(_rider,_ticket,_lease,score,_replay,live,duration)=>{
      assert.equal(live,true);
      assert.equal(duration,Math.round(controls.reduce((ticks,packet)=>ticks+packet[0],0)*1000/core.tickRate));
      assert.equal(score,Math.round(run.time*1000));
      return {score};
    }
  });
  const response=await verify(new Request('https://fixture.invalid/verify-mtb',{
    method:'POST',headers:{Authorization:'Bearer session'},body:JSON.stringify({ticket,controls,mode:'live'})
  }));
  assert.equal(response.status,200);
  assert.equal((await response.json()).score,Math.round(run.time*1000));
});
