(()=>{
function game(el){
 const W=360,H=390,PY=360,R=5;
 const kinds={wide:['WIDE','#43e3a0','+'],small:['SHRINK','#ff6b86','−'],slow:['SLOW','#67baff','↓'],fast:['FAST','#ff9b55','↑'],multi:['MULTIBALL','#be9bff','×2'],life:['EXTRA LIFE','#f9d66c','♥'],shield:['SHIELD','#78e8e8','S']};
 el.innerHTML=`<div class="hud"><span>Score <b id="s">0</b></span><span>Lives <b id="l">3</b></span><span>Level <b id="n">1</b></span><button class="btn" id="r">Restart</button></div><canvas width="360" height="390" style="touch-action:none;max-width:100%;height:auto" aria-label="Brick Breaker playfield"></canvas><p class="hint" id="fx" aria-live="polite">Catch falling power-ups with your paddle!</p><p class="hint">← → / A D or mouse / touch · Space / tap to launch</p><details><summary>Power-up guide</summary><p class="hint">🟢 Wide · 🔴 Shrink · 🔵 Slow · 🟠 Fast · 🟣 Multiball · 🟡 Extra life · Shield</p></details>`;
 const cv=el.querySelector('canvas'),c=cv.getContext('2d'),C=colors(),keys=new Set(),hud=['s','l','n','fx'].map(id=>el.querySelector('#'+id));
 let p,pw,balls,score,lives,level,bricks,drops,particles,ready,dead,raf,last,sizeTime,speedTime,speedFactor,shield,notice,noticeTime;
 const clampN=(v,a,b)=>Math.max(a,Math.min(b,v));
 function speed(){return Math.min(330,225+level*14)*speedFactor;}
 function dock(){balls=[{x:p+pw/2,y:PY-R-1,vx:0,vy:0}];ready=true;}
 function board(){bricks=[];drops=[];particles=[];for(let r=0;r<Math.min(8,3+level);r++)for(let j=0;j<7;j++)bricks.push({x:8+j*50,y:24+r*23,w:44,h:17,r,hp:level>=3&&r===0?2:1});dock();}
 function resize(w){p=clampN(p+(pw-w)/2,0,W-w);pw=w;}
 function reset(){pw=68;p=(W-pw)/2;score=0;lives=3;level=1;dead=false;sizeTime=0;speedTime=0;speedFactor=1;shield=false;notice='';noticeTime=0;board();}
 function launch(){if(dead){reset();return;}if(ready){ready=false;balls[0].vx=speed()*.38;balls[0].vy=-speed()*.925;sfx.pop();}}
 function setSpeed(f){speedFactor=f;for(const b of balls){const v=Math.hypot(b.vx,b.vy);if(v){const target=clampN(speed(),160,430);b.vx*=target/v;b.vy*=target/v;}}}
 function collect(type){notice=kinds[type][0];noticeTime=1.8;sfx.match();if(type==='wide'||type==='small'){resize(type==='wide'?104:44);sizeTime=10;}else if(type==='slow'||type==='fast'){setSpeed(type==='slow'?.72:1.35);speedTime=10;}else if(type==='life'){lives=Math.min(5,lives+1);}else if(type==='shield'){shield=true;}else if(type==='multi'&&!ready){const b=balls[0];if(b){for(const a of [-.5,.5]){if(balls.length>=5)break;balls.push({x:b.x,y:b.y,vx:b.vx*Math.cos(a)-b.vy*Math.sin(a),vy:b.vx*Math.sin(a)+b.vy*Math.cos(a)});}}}}
 function drop(b){if(Math.random()>=.22)return;const weights=[['wide',25],['small',15],['slow',15],['fast',12],['multi',17],['life',7],['shield',9]];let n=Math.random()*100;for(const [type,w] of weights){n-=w;if(n<0){drops.push({x:b.x+b.w/2,y:b.y+b.h/2,type});return;}}}
 function kd(e){if(e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|BUTTON|SELECT/.test(e.target?.tagName||''))return;const k=e.key.toLowerCase();if(['arrowleft','arrowright','a','d',' '].includes(k)){e.preventDefault();keys.add(k);if(k===' '&&!e.repeat)launch();}}
 function ku(e){keys.delete(e.key.toLowerCase());}function blur(){keys.clear();}function move(e){const r=cv.getBoundingClientRect();p=clampN((e.clientX-r.left)*W/r.width-pw/2,0,W-pw);}function tap(e){move(e);launch();}
 function tick(dt){if(dead)return;p=clampN(p+((keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0))*300*dt,0,W-pw);
 if(sizeTime>0&&(sizeTime-=dt)<=0)resize(68);if(speedTime>0&&(speedTime-=dt)<=0)setSpeed(1);noticeTime=Math.max(0,noticeTime-dt);
 for(const d of drops){d.y+=105*dt;if(d.y+8>=PY&&d.y-8<=PY+10&&d.x+9>=p&&d.x-9<=p+pw){d.used=true;collect(d.type);}}drops=drops.filter(d=>!d.used&&d.y<H+15);
 if(ready){balls[0].x=p+pw/2;return;}
 for(let step=0;step<5;step++){for(const b of balls){const ox=b.x,oy=b.y;b.x+=b.vx*dt/5;b.y+=b.vy*dt/5;if(b.x<R||b.x>W-R){b.x=clampN(b.x,R,W-R);b.vx=b.x===R?Math.abs(b.vx):-Math.abs(b.vx);}if(b.y<R){b.y=R;b.vy=Math.abs(b.vy);}
 if(b.vy>0&&oy+R<=PY&&b.y+R>=PY&&b.x>=p-R&&b.x<=p+pw+R){b.y=PY-R;const a=clampN((b.x-p-pw/2)/(pw/2),-1,1)*1.12;const v=Math.min(430,Math.hypot(b.vx,b.vy)+3);b.vx=Math.sin(a)*v;b.vy=-Math.cos(a)*v;sfx.paddle();}
 const i=bricks.findIndex(q=>b.x+R>q.x&&b.x-R<q.x+q.w&&b.y+R>q.y&&b.y-R<q.y+q.h);if(i>=0){const q=bricks[i];if(oy+R<=q.y||oy-R>=q.y+q.h){b.y=oy;b.vy=-b.vy;}else{b.x=ox;b.vx=-b.vx;}q.hp--;sfx.pop();if(!q.hp){bricks.splice(i,1);score+=10;submit('brickbreaker',score);drop(q);for(let j=0;j<7;j++)particles.push({x:q.x+q.w/2,y:q.y+q.h/2,vx:(Math.random()-.5)*130,vy:(Math.random()-.5)*110,t:.45});}}
 if(b.y>H&&shield){shield=false;b.y=H-R-2;b.vy=-Math.abs(b.vy);notice='SHIELD SAVE';noticeTime=1.8;}}
 balls=balls.filter(b=>b.y<H+R+5);if(!bricks.length){if(typeof arcadeWallet!=='undefined')arcadeWallet.complete('brickbreaker');level++;board();sfx.win();break;}if(!balls.length){lives--;if(lives<=0){dead=true;sfx.over();}else{dock();sfx.hit();}break;}}
 }
 function draw(dt){c.fillStyle=C.bg;c.fillRect(0,0,W,H);c.fillStyle='#ffffff09';for(let y=10;y<H;y+=20)c.fillRect(0,y,W,1);for(const b of bricks){c.fillStyle=['#ff647c','#ffad59','#f8d66d','#53d9a2','#56b9ff','#a78bfa','#f58ac8','#80ded9'][b.r];c.fillRect(b.x,b.y,b.w,b.h);c.fillStyle='#ffffff45';c.fillRect(b.x+2,b.y+2,b.w-4,3);if(b.hp>1){c.fillStyle='#252737';c.fillRect(b.x+4,b.y+7,b.w-8,6);}}for(const q of particles){q.t-=dt;q.x+=q.vx*dt;q.y+=q.vy*dt;c.globalAlpha=clampN(q.t/.45,0,1);c.fillStyle='#fff';c.fillRect(q.x,q.y,3,3);}c.globalAlpha=1;particles=particles.filter(q=>q.t>0);
 for(const d of drops){c.fillStyle=kinds[d.type][1];c.beginPath();c.roundRect(d.x-12,d.y-9,24,18,5);c.fill();c.fillStyle='#111827';c.textAlign='center';c.font='bold 13px system-ui';c.fillText(kinds[d.type][2],d.x,d.y+5);}
 if(shield){c.fillStyle='#78e8e8';c.fillRect(0,H-4,W,3);}c.fillStyle=C.accent;c.beginPath();c.roundRect(p,PY,pw,10,5);c.fill();for(const b of balls){c.fillStyle=C.text;c.beginPath();c.arc(b.x,b.y,R,0,Math.PI*2);c.fill();}if(dead)overlay(c,W,H,'Game over','Best: '+best('brickbreaker')+' · Space to retry');else if(ready){c.fillStyle=C.text;c.textAlign='center';c.font='14px system-ui';c.fillText('Space or tap to launch',W/2,310);}
 hud[0].textContent=score;hud[1].textContent=lives;hud[2].textContent=level;const active=[sizeTime>0?(pw>68?'Wide ':'Shrink ')+Math.ceil(sizeTime)+'s':'',speedTime>0?(speedFactor>1?'Fast ':'Slow ')+Math.ceil(speedTime)+'s':'',shield?'Shield ready':''].filter(Boolean).join(' · ');const status=[noticeTime>0?notice:'',active].filter(Boolean).join(' | ')||'Catch falling power-ups with your paddle!';if(hud[3].textContent!==status)hud[3].textContent=status;
 }
 function frame(t){const dt=clampN((t-last)/1000,0,.035);last=t;tick(dt);draw(dt);raf=requestAnimationFrame(frame);}
 reset();last=performance.now();wireRestart(el,reset);cv.addEventListener('pointermove',move);cv.addEventListener('pointerdown',tap);document.addEventListener('keydown',kd);document.addEventListener('keyup',ku);window.addEventListener('blur',blur);raf=requestAnimationFrame(frame);return()=>{cancelAnimationFrame(raf);document.removeEventListener('keydown',kd);document.removeEventListener('keyup',ku);window.removeEventListener('blur',blur);cv.removeEventListener('pointermove',move);cv.removeEventListener('pointerdown',tap);};
}
registerGame({id:'brickbreaker',name:'Brick Breaker',icon:'🧱',desc:'Smash bricks, catch power-ups',order:6,fmt:v=>v+' pts',fn:game});})();
