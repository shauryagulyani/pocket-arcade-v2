import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import * as THREE from '../build-webgl/vendor/three/three.module.js';
import '../supabase/functions/verify-mtb/simulator.js';

const rules=globalThis.mtbDownhillCore;
const source=readFileSync(new URL('../games/mtb-downhill-render.js',import.meta.url),'utf8');
const {build}=runInNewContext(source+'\nmtbDownhillRender',{mtbDownhillCore:rules});
const appearance={bike:'trail',colour:0x44bb88,decal:'plain',wheels:0xffffff,grips:0xaaaaaa,jersey:0x000044};

test('each modern terrain has matching LOD seams and a clear camera at its gates',()=>{
  for(const track of rules.environments) {
    let scene,camera;
    const renderer={shadowMap:{},render(world,view){scene=world;camera=view;view.updateMatrixWorld();}};
    const graphics=build(THREE,renderer,track,appearance,{preset:'high',distance:0,shadow:'dynamic'});
    try {
      graphics.resize(800,450);
      const run=rules.create();
      for(let gate=0;gate<=rules.segments;gate++) {
        run.s=rules.checkpointAt(track,gate);
        run.offset=gate%2?track.width/2+.5:-track.width/2-.5;
        for(const view of ['chase','chest','first','cinematic']) {
          graphics.render(run,null,{view,fov:82,reduced:true,delta:1/60,snap:true});
          assert.equal(camera.fov,82);
          assert.ok(camera.position.toArray().every(Number.isFinite),track.name);
          const distance=-camera.position.z;
          const offset=camera.position.x-rules.centre(track,distance);
          assert.ok(camera.position.y>rules.height(track,distance,offset)+.4,track.name);
        }
      }
      const ribbons=scene.children.filter(mesh=>mesh.isMesh && mesh.material.vertexColors);
      assert.ok(ribbons.length>30);
      for(let i=0;i<ribbons.length;i+=2) {
        const near=ribbons[i].geometry.getAttribute('position').array;
        const far=ribbons[i+1].geometry.getAttribute('position').array;
        const width=45;
        assert.deepEqual(near.slice(0,width),far.slice(0,width),track.name);
        assert.deepEqual(near.slice(-width),far.slice(-width),track.name);
        if(i+2<ribbons.length) {
          const next=ribbons[i+2].geometry.getAttribute('position').array;
          assert.deepEqual(near.slice(-width),next.slice(0,width),track.name);
        }
      }
      const lamp=scene.children.find(object=>object.isSpotLight);
      if(track.area==='Night') {
        assert.ok(lamp);
        assert.ok(lamp.position.distanceTo(lamp.getWorldPosition(new THREE.Vector3()))<.001);
        assert.ok(lamp.target.position.z < -track.length);
      }
    } finally { graphics.dispose(); }
  }
});
