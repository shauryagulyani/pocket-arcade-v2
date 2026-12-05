import test from 'node:test';
import assert from 'node:assert/strict';
import { createPad, readPad, PAD_OPTIONS, PAD_PRESETS } from '../build-webgl/controller.js';

test('each exposed button can activate its remapped gameplay action', () => {
  const entries = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem:key=>entries.get(key), setItem:(key,value)=>entries.set(key,value)
  }});
  Object.defineProperty(globalThis, 'document', { configurable:true, value:{hidden:false,hasFocus:()=>true} });
  const device={ index:0,id:'GameSir G7 Pro Xbox Wireless Controller',connected:true,mapping:'standard',
    axes:[0,0,0,0],buttons:Array.from({length:18},()=>({value:0,pressed:false})) };
  Object.defineProperty(globalThis, 'navigator', { configurable:true, value:{getGamepads:()=>[device]} });
  for(const [name,preset] of Object.entries(PAD_PRESETS)){
    const state={...PAD_OPTIONS,preset:name,binds:structuredClone(preset)};
    for(const mode of Object.values(state.binds))assert.equal(new Set(Object.values(mode)).size,Object.keys(mode).length);
    for(let index=0;index<device.buttons.length;index++){
      state.binds.gameplay={jump:index};
      const seen=[];
      const pad=createPad(state,{device:layout=>seen.push(layout),disconnect(){},look(){},down:id=>seen.push(id),up(){}});
      pad.poll(0,.016,'gameplay',null);
      device.buttons[index]={value:index===6||index===7?.41:1,pressed:index!==6&&index!==7};
      pad.poll(16,.016,'gameplay',null);
      assert.deepEqual(seen,['Xbox','jump'],name+' button '+index);
      device.buttons[index]={value:0,pressed:false};
    }
  }
  const old=structuredClone(PAD_PRESETS.Standard);
  old.gameplay={jump:6};
  delete old.menu;
  delete old.inventory;
  entries.set('pocket-arcade:build-webgl:controller',JSON.stringify({binds:old}));
  const restored=readPad();
  assert.equal(restored.preset,'Custom');
  assert.equal(restored.binds.gameplay.jump,6);
  assert.equal(restored.binds.inventory.select,0);
  assert.equal(restored.binds.menu.down,13);
});

test('capture owns button events, menu actions have their own maps, and the changed gameplay bind resumes', () => {
  const device={ index:0,id:'054c DualSense',connected:true,mapping:'standard',axes:[0,0,0,0],
    buttons:Array.from({length:17},()=>({value:0,pressed:false})) };
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[device]}});
  const state={...PAD_OPTIONS,binds:structuredClone(PAD_PRESETS['Builder Pro'])};
  state.binds.menu.select=7;
  state.binds.inventory.back=7;
  let capturing=true,now=0;
  const seen=[];
  const pad=createPad(state,{device:layout=>seen.push(layout),disconnect(){},look(){},capturing:()=>capturing,
    capture:buttons=>seen.push(buttons[7]),menu:id=>seen.push(id),down:id=>seen.push(id),up(){}});
  function poll(context,value){
    device.buttons[7]={value,pressed:false};
    pad.poll(now+=16,.016,'gameplay',context);
  }
  poll('menu',0);poll('menu',.5);
  assert.deepEqual(seen,[false,'PlayStation',true]);
  capturing=false;seen.length=0;poll('menu',0);poll('menu',.5);
  assert.deepEqual(seen,['PlayStation','select']);
  seen.length=0;poll('inventory',0);poll('inventory',.5);
  assert.deepEqual(seen,['PlayStation','back']);
  seen.length=0;poll(null,0);poll(null,.5);
  assert.deepEqual(seen,['PlayStation','primary']);
});
