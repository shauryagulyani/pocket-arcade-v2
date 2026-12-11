(() => {
  function game(root) {
    const id='parkingmaster', W=360,H=430,dt=1/120;
    const rules=parkingPhysics;
    const bindings=arcadeGameBindings.resolve(id);
    const saved=store.d.saves[id] || {unlocked:0,stars:{}};
    saved.stars ||= {};saved.rankedStars ||= {...saved.stars};
    const levels=Array.from({length:12},(_,i)=>{
      const target={x:i%2?285:75,y:65+(i%3)*105};
      const obstacles=[];
      for(const x of [75,285]) for(const y of [65,170,275]) {
        if(x!==target.x || y!==target.y) obstacles.push([x-15,y-27,30,54]);
      }
      if(i>=3) obstacles.push([150,90,60,12]);
      if(i>=6) obstacles.push([150,260,60,12]);
      if(i>=9) obstacles.push([115,180,35,12]);
      return {target,obstacles};
    });
    const abort=new AbortController(), events={signal:abort.signal};
    let level=0, car, hits, elapsed, hold, done, frame, last=0, accumulator=0, confirmHeld=false;
    const keys=new Set(), pointers=new Map();
    root.innerHTML=`<div class="hud"><span id="status"></span><button class="btn" id="r">Restart</button></div>
      <label>Level <select id="level"></select></label>
      <canvas width="360" height="430" style="display:block;margin:8px auto;max-width:100%" aria-label="Car Parking lot"></canvas>
      <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap">
        ${[['left','◀ Left'],['forward','▲ Gas'],['reverse','▼ Reverse'],['right','Right ▶'],['brake','Brake']]
          .map(([action,label])=>`<button class="btn" data-key="${action}" style="touch-action:none">${label}</button>`).join('')}
        <button class="btn" id="next" hidden>Next level</button>
      </div><p class="hint">WASD / arrows · Space brakes or advances · controller RT/LT and left stick.
        Centre the car in the green bay, straighten the wheels, and stop. Remap controls in Arcade Settings.</p>`;
    const $=s=>root.querySelector(s), ctx=$('canvas').getContext('2d');
    const status=$('#status'), next=$('#next'), picker=$('#level');
    function choices() {
      picker.innerHTML=levels.map((_,i)=>`<option value="${i}" ${i>saved.unlocked?'disabled':''}>${i+1}
        ${'★'.repeat(Math.max(0,Math.min(3,Number(saved.stars[i])||0)))}</option>`).join('');
      picker.value=level;
    }
    function clear() { keys.clear();pointers.clear(); }
    function reset() {
      car=rules.reset();hits=hold=elapsed=accumulator=0;done=false;last=0;
      next.hidden=true;clear();
    }
    function finish() {
      done=true;
      const stars=hits===0&&elapsed<45?3:hits<4?2:1;
      const ranked=saved.rankedStars[level] || 0;
      saved.stars[level]=Math.max(saved.stars[level] || 0,stars);
      saved.rankedStars[level]=Math.max(ranked,stars);
      saved.unlocked=Math.min(levels.length-1,Math.max(saved.unlocked,level+1));
      store.d.saves[id]=saved;store.save();
      if(!ranked) arcadeWallet.complete(id);
      submit(id,Object.values(saved.rankedStars).reduce((a,b)=>a+b,0));
      sfx.win();choices();
      next.hidden=level===levels.length-1;
      status.textContent='Parked! '+'★'.repeat(stars);
    }
    function draw({target,obstacles},braking) {
      ctx.fillStyle='#282e39';ctx.fillRect(0,0,W,H);
      ctx.strokeStyle='#e1d9b5';ctx.lineWidth=2;ctx.strokeRect(8,8,344,414);
      for(const x of [75,285]) for(const y of [65,170,275]) ctx.strokeRect(x-22,y-34,44,68);
      ctx.fillStyle=hold>0?'#35966a':'#277e55';ctx.fillRect(target.x-19,target.y-32,38,64);
      ctx.strokeStyle='#7fffa0';ctx.strokeRect(target.x-19,target.y-32,38,64);
      if(hold>0) { ctx.fillStyle='#c5ffe0';ctx.fillRect(target.x-16,target.y+27,32*Math.min(1,hold),2); }
      for(const [x,y,w,h] of obstacles) {
        ctx.fillStyle='#63738c';ctx.fillRect(x,y,w,h);
        if(h>20) { ctx.fillStyle='#b5d7eb';ctx.fillRect(x+3,y+8,w-6,10); }
      }
      ctx.save();
      ctx.translate(car.x,car.y);ctx.rotate(car.angle);
      for(const side of [-1,1]) {
        ctx.fillStyle='#101720';ctx.fillRect(-15,side*10-2,8,4);
        ctx.save();ctx.translate(12,side*10);ctx.rotate(car.steering);ctx.fillRect(-4,-2,8,4);ctx.restore();
      }
      ctx.fillStyle='#ffad47';ctx.fillRect(-21,-9,42,18);
      ctx.fillStyle='#223747';ctx.fillRect(5,-8,8,16);ctx.fillRect(-13,-8,6,16);
      ctx.fillStyle='#fff4cc';ctx.fillRect(18,-8,3,5);ctx.fillRect(18,3,3,5);
      ctx.fillStyle=braking?'#ff705f':'#862e34';ctx.fillRect(-21,-8,3,5);ctx.fillRect(-21,3,3,5);
      ctx.restore();
      if(done) overlay(ctx,W,H,'Perfectly parked!','Space or A to continue');
    }
    function advanceLevel() {
      if(level<levels.length-1) level=Math.min(saved.unlocked,level+1);
      choices();reset();
    }
    function tick(now) {
      const elapsedFrame=last?Math.min(.15,(now-last)/1000):0;
      last=now;
      const pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
      const touches=[...pointers.values()];
      const amount=name=>{
        const action=bindings[name];
        return action.codes.some(code=>keys.has(code)) || touches.includes(name)?1:pad?.buttons[action.button]?.value || 0;
      };
      const confirm=amount('continue')>.55;
      if(done && confirm && !confirmHeld) advanceLevel();
      confirmHeld=confirm;
      const brake=amount('brake')>.45;
      const stage=levels[level];
      if(!done) {
        const digital=Number(amount('right')>.55)-Number(amount('left')>.55);
        const forward=amount('forward'), reverse=amount('reverse');
        const input={drive:forward-reverse,brake:brake || (forward>.3 && reverse>.3),
          turn:digital || arcadeControllerNav.axis(pad,0)};
        accumulator+=elapsedFrame;
        while(accumulator>=dt && !done) {
          accumulator-=dt;elapsed+=dt;
          if(rules.advance(car,input,stage.obstacles,dt)>8) { hits++;sfx.hit(); }
          hold=rules.withinBay(car,stage.target) && Math.abs(car.speed)<3.5 ? hold+dt : 0;
          if(hold>=1) finish();
        }
        if(!done) status.textContent=hold>0?'Hold position…':'Level '+(level+1)+' · Hits '+hits+' · '+Math.floor(elapsed)+'s';
      }
      draw(stage,brake);
      frame=requestAnimationFrame(tick);
    }
    document.addEventListener('keydown',event=>{
      if(event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,select,textarea,button')) return;
      if(Object.values(bindings).some(action=>action.codes.includes(event.code))) {
        event.preventDefault();keys.add(event.code);
      }
    },events);
    document.addEventListener('keyup',event=>keys.delete(event.code),events);
    window.addEventListener('blur',clear,events);
    root.addEventListener('pointerdown',event=>{
      const button=event.target.closest('[data-key]');
      if(!button) return;
      event.preventDefault();button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId,button.dataset.key);
    },events);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])
      root.addEventListener(type,event=>pointers.delete(event.pointerId),events);
    picker.onchange=()=>{level=Number(picker.value);reset();};
    next.onclick=advanceLevel;
    $('#r').onclick=reset;
    choices();reset();frame=requestAnimationFrame(tick);
    return ()=>{abort.abort();cancelAnimationFrame(frame);};
  }
  registerGame({id:'parkingmaster',name:'Parking Master',icon:'🅿️',desc:'12 parking challenges',order:24,fmt:v=>v+' stars',fn:game});
})();
