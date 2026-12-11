function miniGolfContact(ball, box, wallSpeed=0) {
  const [left,top,width,height]=box;
  const edgeX=Math.max(left,Math.min(left+width,ball.x));
  const edgeY=Math.max(top,Math.min(top+height,ball.y));
  let dx=ball.x-edgeX, dy=ball.y-edgeY;
  const distance=Math.hypot(dx,dy);
  if(distance>=6) return false;
  let penetration=6-distance;
  if(distance>0.0001) {
    dx/=distance;dy/=distance;
  } else {
    const contacts=[[1,0,left+width-ball.x],[-1,0,ball.x-left],[0,1,top+height-ball.y],[0,-1,ball.y-top]];
    const closest=contacts.reduce((best,contact)=>contact[2]<best[2]?contact:best);
    [dx,dy]=closest;
    penetration+=closest[2];
  }
  ball.x+=dx*(penetration+.01);ball.y+=dy*(penetration+.01);
  const normal=(ball.vx-wallSpeed)*dx+ball.vy*dy;
  if(normal<0) {
    ball.vx-=1.78*normal*dx;ball.vy-=1.78*normal*dy;
  }
  return true;
}
function miniGolfPutt(x,y,power,aim) {
  const dx=x-aim.x,dy=y-aim.y,distance=Math.hypot(dx,dy);
  const speed=distance<5?0:Math.min(1050,distance*8*power/100);
  return {x,y,vx:distance?dx/distance*speed:0,vy:distance?dy/distance*speed:0,speed};
}
function miniGolfMove(ball,dt,walls,gates=[],gateSpeed=0) {
  ball.x+=ball.vx*dt;
  ball.y+=ball.vy*dt;
  if(ball.x<19 || ball.x>341) { ball.x=Math.max(19,Math.min(341,ball.x));ball.vx*=-.8; }
  if(ball.y<19 || ball.y>371) { ball.y=Math.max(19,Math.min(371,ball.y));ball.vy*=-.8; }
  for(const wall of walls) miniGolfContact(ball,wall);
  for(const gate of gates) miniGolfContact(ball,gate,gateSpeed);
}
function miniGolfGuide(shot,walls,gates,gateSpeed) {
  const ball={...shot},points=[];
  const dt=1/240;
  for(let i=0;i<60;i++) {
    miniGolfMove(ball,dt,walls,gates((i+1)*dt),gateSpeed((i+1)*dt));
    const drag=Math.exp(-1.35*dt);
    ball.vx*=drag;ball.vy*=drag;
    if(i%5===4) points.push([ball.x,ball.y]);
  }
  return points;
}

(()=>{function game(el){const courses=[[],[[130,150,100,18]],[[12,180,225,18]],[[125,95,18,180],[235,170,18,180]],[[12,110,245,18],[105,240,243,18]],[[90,80,18,240],[245,80,18,240],[145,190,70,18]]];el.innerHTML=`<div class="hud"><span>Hole <b id="n">1</b>/6</span><span>Strokes <b id="s">0</b></span><span id="par">Par 2</span><button class="btn" id="r">Restart</button></div><canvas width="360" height="390" style="touch-action:none"></canvas><label class="line">Shot power scale <input type="range" min="50" max="175" value="100" id="golf-strength" aria-label="Shot power scale"></label><p class="hint">Drag backwards from the ball and release to putt. The dashed guide previews the first part of the putt, including rebounds.</p>`;const cv=el.querySelector('canvas'),c=cv.getContext('2d');const strength=el.querySelector('#golf-strength');let hole,total,x,y,vx,vy,aim,done,raf,last,clock=0,strokeStart=0;const pars=[2,3,3,4,4,5];const moving=(at=clock)=>hole===3?[[150+70*Math.sin(at*1.6),205,48,12]]:hole===5?[[135+50*Math.sin(at*1.4),135,45,12]]:[];const gateSpeed=(at=clock)=>hole===3?112*Math.cos(at*1.6):hole===5?70*Math.cos(at*1.4):0;const walls=()=>[...courses[Math.min(hole,5)],...moving()];const target={x:180,y:48};function setup(){x=180;y=345;vx=vy=0;aim=null;strokeStart=total;clock=0;target.x=[180,180,285,180,65,180][hole]||180;target.y=48}function reset(){hole=0;total=0;done=false;setup()}function point(e){let r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*360/r.width,y:(e.clientY-r.top)*390/r.height}}function down(e){if(aim)return;if(done){reset();return}let p=point(e);if(Math.hypot(vx,vy)<1&&Math.hypot(p.x-x,p.y-y)<30){aim={...p,pointer:e.pointerId};cv.setPointerCapture(e.pointerId)}}function move(e){if(aim?.pointer===e.pointerId)Object.assign(aim,point(e))}function up(e) {
  if(!aim || aim.pointer!==e.pointerId) return;
  const shot=miniGolfPutt(x,y,Number(strength.value),point(e));
  aim=null;
  if(!shot.speed) return;
  vx=shot.vx;vy=shot.vy;total++;sfx.pop();
}
function frame(t){let dt=Math.min(.035,(t-last)/1000||0);last=t;if(!done){for(let k=0;k<8;k++){clock+=dt/8;
  const ball={x,y,vx,vy};
  miniGolfMove(ball,dt/8,courses[hole],moving(),gateSpeed());
  ({x,y,vx,vy}=ball);
  if(Math.hypot(x-target.x,y-target.y)<12&&Math.hypot(vx,vy)<190){sfx.match();arcadeWallet.complete('minigolf');hole++;if(hole===courses.length){done=true;submit('minigolf',total,true);sfx.win()}else setup();break}}vx*=Math.exp(-1.35*dt);vy*=Math.exp(-1.35*dt);if(Math.hypot(vx,vy)<7)vx=vy=0}el.querySelector('#n').textContent=Math.min(hole+1,6);el.querySelector('#s').textContent=total;el.querySelector('#par').textContent='Par '+pars[Math.min(hole,5)]+' · '+(total-strokeStart)+' strokes';c.fillStyle='#164b35';c.fillRect(0,0,360,390);for(let i=0;i<10;i++){c.fillStyle=i%2?'#39875a':'#408f60';c.fillRect(12,12+i*36.6,336,36.6)}c.strokeStyle='#b6a178';c.lineWidth=8;c.strokeRect(8,8,344,374);for(const [a,b,w,h] of walls()){c.fillStyle='#b6a178';c.fillRect(a,b,w,h);c.strokeStyle='#79694c';c.lineWidth=2;c.strokeRect(a,b,w,h)}c.fillStyle='#10251b';c.beginPath();c.arc(target.x,target.y,11,0,7);c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.moveTo(target.x,target.y);c.lineTo(target.x,target.y-25);c.stroke();c.fillStyle='#ff647c';c.fillRect(target.x,target.y-25,18,10);c.fillStyle='#fff';c.beginPath();c.arc(x,y,6,0,7);c.fill();if(aim) {
  const shot=miniGolfPutt(x,y,Number(strength.value),aim);
  const points=miniGolfGuide(shot,courses[hole],(dt)=>moving(clock+dt),(dt)=>gateSpeed(clock+dt));
  c.strokeStyle='#fff';c.setLineDash([5,5]);c.beginPath();c.moveTo(x,y);
  for(const [px,py] of points) c.lineTo(px,py);
  c.stroke();c.setLineDash([]);
  c.fillStyle='#ffd166';c.fillRect(20,378,320*shot.speed/1050,5);
}
if(done)overlay(c,360,390,'Course complete!',total+' strokes · Best '+best('minigolf')+' · Space or click to retry');raf=requestAnimationFrame(frame)}reset();last=performance.now();wireRestart(el,reset);cv.addEventListener('pointerdown',down);cv.addEventListener('pointermove',move);cv.addEventListener('pointerup',up);cv.addEventListener('lostpointercapture',event=>{if(aim?.pointer===event.pointerId)aim=null;});raf=requestAnimationFrame(frame);const offSpace=spaceAction(()=>done,reset);return()=>{offSpace();cancelAnimationFrame(raf);}}registerGame({id:'minigolf',name:'Mini Golf',icon:'⛳',desc:'6-hole course',order:4,fmt:v=>v+' strokes',fn:game})})();
