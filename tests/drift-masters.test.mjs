import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/driftmasters.js',import.meta.url),'utf8');
const chain=runInNewContext(source+'\ndriftChainWindow',{registerGame(){}});

test('a brief straightening links two drifts without awarding points in the gap',()=>{
  const earned=chain({seconds:1.98,gap:0,tier:1},true,110,.28,.03);
  assert.equal(earned.tier,2);
  const transition=chain(earned,true,105,.08,.17);
  assert.equal(transition.points,0);
  assert.equal(transition.tier,2);
  assert.equal(chain(transition,true,100,.27,.03).tier,2);
  assert.equal(chain(transition,true,100,.08,.12).tier,0);
  assert.equal(chain(earned,false,110,.28,.01).tier,0);
});

const drift=runInNewContext(source+'\n({driftCircuits,driftSetups,driftOnRoad,driftStep})',{registerGame(){}});
test('all four circuit centre lines are drivable and have an off-road infield',()=>{
  for(const track of Object.values(drift.driftCircuits)) {
    assert.equal(drift.driftOnRoad(track,180,200),false);
    for(let i=0;i<72;i++) {
      const angle=i*Math.PI/36, radius=track.shape(angle);
      const point=[180+track.rx*radius*Math.cos(angle),200+track.ry*radius*Math.sin(angle)];
      assert.equal(drift.driftOnRoad(track,...point),true);
    }
  }
});

test('the handbrake produces more slip while service braking reduces speed',()=>{
  const {driftStep,driftCircuits,driftSetups}=drift;
  const track=driftCircuits.oval, setup=driftSetups.balanced;
  const initial={x:180,y:62,yaw:0,yawRate:0,vx:120,vy:0,speed:120,slip:0};
  const regular={...initial}, sliding={...initial}, stopping={...initial};
  for(let i=0;i<45;i++) {
    driftStep(sliding,track,setup,{drive:.7,steer:.6,brake:0,handbrake:true},1/120);
    driftStep(regular,track,setup,{drive:.7,steer:.6,brake:0,handbrake:false},1/120);
    driftStep(stopping,track,setup,{drive:0,steer:0,brake:1,handbrake:false},1/120);
  }
  assert.ok(sliding.slip>regular.slip);
  assert.ok(stopping.speed<35);
});

test('a tandem leader stays on the course and rewards trailing instead of passing',()=>{
  const {driftLead,driftTandem}=runInNewContext(source+'\n({driftLead,driftTandem})',{registerGame(){}});
  for(const track of Object.values(drift.driftCircuits)) {
    for(let time=0;time<45;time+=.25) {
      const leader=driftLead(track,time,{});
      const dx=Math.cos(leader.yaw)*40,dy=Math.sin(leader.yaw)*40;
      assert.equal(drift.driftOnRoad(track,leader.x,leader.y),true);
      assert.equal(driftTandem({x:leader.x-dx,y:leader.y-dy},leader),true);
      assert.equal(driftTandem({x:leader.x+dx,y:leader.y+dy},leader),false);
    }
  }
});
