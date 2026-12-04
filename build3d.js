/* Pocket Arcade Build Battle 3D — original software-rendered arcade arena. */
(()=>{
'use strict';
const E=window.ArcadeLiveEngine;if(!E)return;
const old={init:E.init,step:E.step,draw:E.draw}, W=720,H=440,S=4,N=14,L=3,MAX=80,TAU=Math.PI*2;
const TURN=720, DEFAULT_PITCH=.26, MIN_PITCH=-.08, MAX_PITCH=.68;
const blend=(rate,dt)=>1-Math.exp(-rate*dt);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), finite=(n,d=0)=>Number.isFinite(n)?n:d, cell=x=>Math.floor(x/S), center=i=>(i+.5)*S, dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y), dirs=[[0,1],[1,0],[0,-1],[-1,0]], col=['#29c5ef','#ffae55'];
const theta=x=>finite(x,0)*TAU/TURN, angle=a=>((a%TAU)+TAU)%TAU, facing=a=>Math.round(angle(a)/(Math.PI/2))%4;
const player=(x,y,a)=>({x,y,h:0,v:0,vx:0,vy:0,a,score:0,mat:100,kind:1,rot:0,level:0,cool:0,ground:true,note:'',nt:0});
const nodes=()=>[[2,2],[11,2],[2,11],[11,11],[6,6],[8,8]].map(([x,y])=>({x:center(x),y:center(y),n:5}));
function init(){return {g:'build',version:5,time:0,done:false,winner:-1,p:[player(14,14,0),player(42,42,Math.PI)],last:[null,null],tiles:[],nodes:nodes(),paint:[],stars:[{x:26,y:26,h:1},{x:38,y:18,h:4},{x:18,y:38,h:7},{x:42,y:30,h:1}],serial:0};}
function note(p,t){p.note=t;p.nt=2;}
function ramp(t,x,y){let [dx,dy]=dirs[t.r];let f=clamp(.5+((x-center(t.x))*dx+(y-center(t.y))*dy)/S,0,1);return t.l*L+L*f;}
function surfaces(s,x,y){let a=[0];for(const t of s.tiles){if(t.x!==cell(x)||t.y!==cell(y))continue;if(t.k===2)a.push(t.l*L);if(t.k===3)a.push(ramp(t,x,y));}return a;}
function floorAt(s,x,y,top){return Math.max(...surfaces(s,x,y).filter(v=>v<=top+.001));}
function wallHit(s,x,y,X,Y,h){for(const t of s.tiles){if(t.k!==1||h+.4>=t.l*L+L||h+1.45<t.l*L)continue;let [dx,dy]=dirs[t.r],cx=center(t.x)+dx*S/2,cy=center(t.y)+dy*S/2;let a=(x-cx)*dx+(y-cy)*dy,b=(X-cx)*dx+(Y-cy)*dy;let cross=a*b<=0||Math.abs(b)<.42&&Math.abs(b)<Math.abs(a);if(cross&&Math.abs((X-cx)*dy-(Y-cy)*dx)<S/2+.35)return true;}return false;}
function target(s,p){let f=facing(p.a),[dx,dy]=dirs[f],x=clamp(cell(p.x)+dx,0,N-1),y=clamp(cell(p.y)+dy,0,N-1),l=clamp(Math.floor((p.h+.60)/L)+p.level,0,5),r=(f+p.rot)%4;return {x,y,l,r,k:p.kind};}
function supported(s,t){if(t.l===0)return true;return s.tiles.some(o=>{let d=Math.abs(o.x-t.x)+Math.abs(o.y-t.y);return d<=1&&(o.l===t.l-1&&o.k===3||o.l===t.l&&o.k===2||o.l===t.l-1&&o.k===1||o.l===t.l&&o.k===3);});}
function valid(s,t){return s.tiles.length<MAX&&supported(s,t)&&!s.tiles.some(o=>o.x===t.x&&o.y===t.y&&o.l===t.l&&(o.k===t.k&&(t.k!==1||o.r===t.r)||o.k!==1&&t.k!==1))&&!(t.k===1&&s.p.some(p=>{let [dx,dy]=dirs[t.r],x=center(t.x)+dx*S/2,y=center(t.y)+dy*S/2;return Math.abs(p.h-t.l*L)<1.5&&Math.abs((p.x-x)*dx+(p.y-y)*dy)<.6&&Math.abs((p.x-x)*dy-(p.y-y)*dx)<2.4;}));}
function place(s,p,i,permitsPlacement){let t=target(s,p);if(p.mat<10)return note(p,'Need 10 materials');if(!valid(s,t)||permitsPlacement&&!permitsPlacement(s,t))return note(p,'Placement blocked / needs support');s.tiles.push({...t,owner:i});p.mat-=10;note(p,['','Wall placed','Floor placed','Ramp placed'][t.k]);}
function harvest(s,p){let n=s.nodes.find(n=>n.n>0&&dist(p,n)<4.8&&p.h<2);if(n){n.n--;p.mat=Math.min(200,p.mat+20);note(p,'+20 materials');return;}let t=target(s,p),j=s.tiles.findIndex(o=>o.x===t.x&&o.y===t.y&&o.l===t.l&&o.owner===s.p.indexOf(p));if(j>=0){s.tiles.splice(j,1);p.mat=Math.min(200,p.mat+5);note(p,'Piece reclaimed · +5');}else note(p,'Move near a crystal tree to harvest');}
function finish(s,i){s.done=true;s.winner=i;}

function movePlayer(s,p,has,dt){
 const right=+has('d')-+has('a'), forward=+has('w')-+has('s');
 const moving=right!==0||forward!==0;
 const speed=(has('shift')?8.3:5.7)/(Math.hypot(right,forward)||1);
 const sin=Math.sin(p.a), cos=Math.cos(p.a);
 const wantX=(sin*forward+cos*right)*speed;
 const wantY=(cos*forward-sin*right)*speed;
 const response=blend(p.ground?(moving?19:30):6,dt);
 p.vx=finite(p.vx)+(wantX-finite(p.vx))*response;
 p.vy=finite(p.vy)+(wantY-finite(p.vy))*response;
 if(!moving&&Math.hypot(p.vx,p.vy)<.025)p.vx=p.vy=0;
 const x=clamp(p.x+p.vx*dt,.45,N*S-.45);
 const y=clamp(p.y+p.vy*dt,.45,N*S-.45);
 if(!wallHit(s,p.x,p.y,x,y,p.h)){
  p.x=x;
  p.y=y;
 }else{
  // Resolve each axis so pressing diagonally against a wall still permits strafing.
  if(!wallHit(s,p.x,p.y,x,p.y,p.h))p.x=x;
  else p.vx=0;
  if(!wallHit(s,p.x,p.y,p.x,y,p.h))p.y=y;
  else p.vy=0;
 }
 if(p.x===.45||p.x===N*S-.45)p.vx=0;
 if(p.y===.45||p.y===N*S-.45)p.vy=0;

 const ground=floorAt(s,p.x,p.y,p.h+.7);
 if(p.ground&&ground>=p.h-.65&&p.v<=0){
  p.h=ground;
  p.v=0;
  return;
 }
 p.ground=false;
 const height=p.h+p.v*dt-8*dt*dt;
 p.v-=16*dt;
 p.h=height;
 if(p.h<=ground&&p.v<=0){
  p.h=ground;
  p.v=0;
  p.ground=true;
 }
}

function step(s,inputs,dt,physics){
 const movement=physics?.move||movePlayer;
 if(s.done||s.version!==5)return;
 dt=clamp(finite(dt),0,.05);
 s.time+=dt;
 for(let i=0;i<2;i++){
  const p=s.p[i],u=inputs[i]||{};
  const keys=typeof u.keys==='string'?u.keys.split(','):[];
  const fresh=typeof u.seq==='string'&&u.seq!==s.last[i];
  const acts=fresh&&Array.isArray(u.acts)?u.acts.slice(0,12):[];
  if(fresh)s.last[i]=u.seq;
  p.nt=Math.max(0,p.nt-dt);
  p.cool=Math.max(0,p.cool-dt);
  if(Number.isFinite(u.x))p.a=theta(u.x);
  movement(s,p,key=>keys.includes(key),dt);
 for(const a of acts){if(!a||a.type!=='key')continue;let key=a.key;if(['1','2','3'].includes(key)){p.kind=+key;p.level=0;}if(key==='r')p.rot=(p.rot+1)%4;if(key==='t')p.level=(p.level+1)%3;if(key==='g')p.level=0;if(key==='e')place(s,p,i,physics?.permitsPlacement);if(key==='q')harvest(s,p);if(key===' '&&p.ground){p.ground=false;p.v=7;}if(key==='f'&&p.cool<=0){p.cool=.85;s.paint.push({x:p.x,y:p.y,h:p.h+1.05,dx:Math.sin(p.a),dy:Math.cos(p.a),i,t:0});}}
 for(let j=s.stars.length-1;j>=0;j--){let a=s.stars[j];if(dist(p,a)<1.45&&Math.abs(p.h+1-a.h)<1.5){p.score++;s.stars.splice(j,1);let n=s.serial++;s.stars.push({x:center(3+(n*5)%8),y:center(3+(n*3)%8),h:1+3*(n%3)});note(p,'Crystal collected!');}}
 if(!physics&&p.score>=10)finish(s,i);
 }
 s.paint=s.paint.filter(o=>{let X=o.x+o.dx*dt*13,Y=o.y+o.dy*dt*13;o.t+=dt;if((physics?physics.blocksShot(s,o,X,Y):wallHit(s,o.x,o.y,X,Y,o.h))||X<0||Y<0||X>N*S||Y>N*S)return false;o.x=X;o.y=Y;let p=s.p[1-o.i];if(dist(o,p)<.85&&Math.abs(o.h-p.h-1)<1.1){s.p[o.i].score++;note(s.p[o.i],'Paint tag +1');if(!physics&&s.p[o.i].score>=10)finish(s,o.i);return false;}return o.t<1.2;});if(!physics&&s.time>=300&&!s.done)finish(s,s.p[0].score===s.p[1].score?-1:s.p[0].score>s.p[1].score?0:1);
}
// Presentation is local to each canvas. Room snapshots remain authoritative.
function avatars(s,view,seat,localAngle){
 const previous=view.avatars;
 const dt=view.dt||0;
 view.avatars=s.p.map((p,i)=>{
  const from=previous?.[i];
  const follow=view.guest&&from?blend(12,dt):1;
  const yaw=i===seat?finite(localAngle,p.a):p.a;
  const x=from?from.x+(p.x-from.x)*follow:p.x;
  const y=from?from.y+(p.y-from.y)*follow:p.y;
  const h=from?from.h+(p.h-from.h)*follow:p.h;
  const distance=from?Math.hypot(x-from.x,y-from.y):0;
  const pace=from&&dt>0?Math.min(distance/dt,8.3):0;
  const stride=from?from.stride+(pace-from.stride)*blend(13,dt):0;
  const turn=from?Math.atan2(Math.sin(yaw-from.a),Math.cos(yaw-from.a)):0;
  return {x,y,h,a:from&&i!==seat?from.a+turn*follow:yaw,ground:p.ground,
   stride,phase:((from?.phase||0)+distance*2.8)%TAU};
 });
 return view.avatars;
}

function cameraBlocked(tiles,x,y,z){
 const padding=.22;
 for(const t of tiles){
  const bottom=t.l*L;
  if(t.k===1){
   const [dx,dz]=dirs[t.r];
   const offX=x-center(t.x)-dx*S/2, offZ=z-center(t.y)-dz*S/2;
   if(y>=bottom-padding&&y<=bottom+L+padding&&
      Math.abs(offX*dx+offZ*dz)<padding&&Math.abs(offX*dz-offZ*dx)<S/2+padding)return true;
  }else if(x>=t.x*S-padding&&x<=(t.x+1)*S+padding&&
           z>=t.y*S-padding&&z<=(t.y+1)*S+padding){
   const top=t.k===3?ramp(t,x,z):bottom;
   if(Math.abs(y-top)<padding)return true;
  }
 }
 return false;
}

function camera(s,avatar,view){
 const dt=view.dt||0;
 const previous=view.camera;
 const yaw=avatar.a;
 const pitchGoal=clamp(finite(view.pitch,DEFAULT_PITCH),MIN_PITCH,MAX_PITCH);
 const pitch=previous?previous.pitch+(pitchGoal-previous.pitch)*blend(14,dt):pitchGoal;
 const height=avatar.h+1.27;
 const focusY=previous?previous.focusY+(height-previous.focusY)*blend(12,dt):height;
 const focus=[avatar.x,focusY,avatar.y];
 const sprint=clamp((avatar.stride-5.7)/2.6,0,1);
 const reach=6.9+.55*sprint;
 const fx=Math.sin(yaw),fz=Math.cos(yaw),rx=fz,rz=-fx;
 const cp=Math.cos(pitch),sp=Math.sin(pitch);
 const offset=[-fx*reach*cp+rx*1.06,reach*sp,-fz*reach*cp+rz*1.06];
 // Shorten the boom immediately at a surface and extend it gradually after clearing it.
 let limit=1;
 const samples=Math.ceil(reach/.16);
 for(let i=1;i<=samples;i++){
  const fraction=i/samples;
  const [x,y,z]=focus.map((n,j)=>n+offset[j]*fraction);
  if(y<.25||cameraBlocked(s.tiles,x,y,z)){
   limit=(i-1)/samples;
   break;
  }
 }
 const length=previous?Math.min(limit,previous.length+(1-previous.length)*blend(6,dt)):limit;
 view.camera={pitch,focusY,length};
 return {eye:focus.map((n,i)=>n+offset[i]*length),fx,fz,rx,rz,cp,sp,length};
}

function paintSky(c,yaw,pitch){
 const horizon=H*.48-Math.tan(pitch)*410;
 const sky=c.createLinearGradient(0,0,0,Math.max(horizon,80));
 sky.addColorStop(0,'#254965');
 sky.addColorStop(.55,'#6598aa');
 sky.addColorStop(1,'#ffdab4');
 c.fillStyle=sky;
 c.fillRect(0,0,W,H);

 const sunBearing=.47-yaw;
 const sunTurn=Math.atan2(Math.sin(sunBearing),Math.cos(sunBearing));
 if(Math.abs(sunTurn)<.95){
  const sunX=W/2+Math.tan(sunTurn)*410;
  const sunY=H*.48-Math.tan(pitch+.12)*410;
  const glow=c.createRadialGradient(sunX,sunY,9,sunX,sunY,76);
  glow.addColorStop(0,'#ffe7b8cf');
  glow.addColorStop(1,'#ffe7b800');
  c.fillStyle=glow;
  c.fillRect(sunX-76,sunY-76,152,152);
  c.beginPath();
  c.arc(sunX,sunY,17,0,TAU);
  c.fillStyle='#fff0cf';
  c.fill();
 }

 // Distant ridgelines are drawn behind the playable arena.
 for(let layer=0;layer<3;layer++){
  const base=horizon-3+layer*15;
  c.beginPath();
  c.moveTo(0,H);
  for(let x=0;x<=W;x+=12){
   const bearing=yaw+Math.atan((x-W/2)/410), seed=layer*1.9;
   const ridge=Math.abs(Math.sin(5*bearing+seed)*.63+
    Math.sin(13*bearing+2.9*seed)*.23+Math.sin(23*bearing+4.1*seed)*.14);
   c.lineTo(x,base-ridge*(86-layer*15));
  }
  c.lineTo(W,H);
  c.closePath();
  c.fillStyle=['#8ca5ae','#718d99','#567783'][layer];
  c.fill();
 }
}

function renderer(c,s,seat,localAngle,view={}){
 const p=s.p[seat],a=finite(localAngle,p.a);
 const characters=avatars(s,view,seat,a);
 const {eye,fx,fz,rx,rz,cp,sp,length}=camera(s,characters[seat],view);
 const faces=[], near=.19, focal=410;

 function toView([X,Y,Z]){
  const x=X-eye[0],y=Y-eye[1],z=Z-eye[2];
  const forward=x*fx+z*fz;
  return [x*rx+z*rz,y*cp+forward*sp,forward*cp-y*sp];
 }

 function poly(vertices,color,stroke=null,ghost=false,opacity=1){
  const points=vertices.map(toView), clipped=[];
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length];
   const front=a[2]>=near;
   if(front)clipped.push(a);
   if(front!==(b[2]>=near)){
    const t=(near-a[2])/(b[2]-a[2]);
    clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near]);
   }
  }
  if(clipped.length<3)return;
  const pts=clipped.map(([x,y,z])=>[W/2+x*focal/z,H*.48-y*focal/z]);
  if(pts.every(v=>v[0]<0)||pts.every(v=>v[0]>W)||pts.every(v=>v[1]<0)||pts.every(v=>v[1]>H))return;
  const z=clipped.reduce((sum,v)=>sum+v[2],0)/clipped.length;
  faces.push({pts,color,stroke,ghost,opacity,z});
 }

 function box(x,y,z,w,h,d,colors,transform,opacity=1){
  const X=x+w,Y=y+h,Z=z+d;
  const points=[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]];
  const v=transform?points.map(transform):points;
  const sides=[[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7],[0,3,2,1]];
  sides.forEach((side,i)=>{
   const [a,b,e,f]=side.map(j=>v[j]);
   const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
   const vx=f[0]-a[0],vy=f[1]-a[1],vz=f[2]-a[2];
   const normal=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
   if(normal.reduce((dot,n,j)=>dot+n*(eye[j]-a[j]),0)<0){
    poly([a,b,e,f],colors[i%colors.length],null,false,opacity);
   }
  });
 }
 function tile(t,ghost=false){
  const x=t.x*S,y=t.l*L,z=t.y*S;
  const [dx,dz]=dirs[t.r];
  const cx=center(t.x),cz=center(t.y);
  const allowed=ghost&&valid(s,t)&&p.mat>=10;
  const edge=ghost?(allowed?'#a0fff0':'#ff8f87'):'#203f4d66';
  const fill=ghost?(allowed?'#65eee36b':'#ff6b596d')
   :t.owner===0?['#468a99','#4c95a4','#599eaa']:['#a76b4e','#b77d57','#c18a60'];
  const color=(row,col)=>ghost?fill:fill[(row+col*2)%3];

  if(t.k===1){
   const point=(u,v)=>[cx+dx*S/2+dz*(u-S/2),y+v,cz+dz*S/2-dx*(u-S/2)];
   if(ghost){
    poly([point(0,0),point(S,0),point(S,L),point(0,L)],fill,edge,true);
    return;
   }
   for(let col=0;col<4;col++){
    for(let row=0;row<3;row++){
     const u=col*S/4,v=row*L/3;
     poly([point(u,v),point(u+S/4,v),point(u+S/4,v+L/3),point(u,v+L/3)],color(row,col),edge);
    }
   }
   return;
  }

  const point=(u,v)=>{
   const top=t.k===3?ramp(t,x+u,z+v):y;
   return [x+u,top+.045,z+v];
  };
  if(ghost){
   poly([point(0,0),point(S,0),point(S,S),point(0,S)],fill,edge,true);
   return;
  }
  for(let col=0;col<4;col++){
   for(let row=0;row<2;row++){
    const u=col*S/4,v=row*S/2;
    poly([point(u,v),point(u+S/4,v),point(u+S/4,v+S/2),point(u,v+S/2)],color(row,col),edge);
   }
  }
 }

 function crystal(x,y,z,r,h,turn,colors){
  const ring=Array.from({length:4},(_,i)=>{
   const a=turn+i*TAU/4;
   return [x+Math.cos(a)*r,y,z+Math.sin(a)*r];
  });
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length];
   poly([[x,y+h,z],a,b],colors[i]);
   poly([[x,y-h,z],a,b],colors[(i+2)%ring.length]);
  }
 }

 function avatar(q,i){
  const {x,y,h,a,phase}=q;
  const sin=Math.sin(a),cos=Math.cos(a);
  const opacity=i===seat?clamp((length-.06)/.32,.08,1):1;
  const world=([u,v,d])=>[x+cos*u+sin*d,h+v,y-sin*u+cos*d];
  const stride=clamp(q.stride/7.2,0,1);
  const swing=q.ground?Math.sin(phase)*.6*stride:.34;
  const bounce=q.ground?Math.abs(Math.sin(phase))*.06*stride:0;
  const dark=i?'#95553c':'#1d6681',light=i?'#f4ae72':'#5cd0ec';
  const suit=[dark,light,light,dark,light,dark];
  const fabric=['#25374a','#31475b','#496070'];
  const visor=['#152736','#143447','#367188'];
  const shadowY=floorAt(s,x,y,h+.1)+.075;
  const shadow=Array.from({length:10},(_,j)=>{
   const turn=j*TAU/10, X=x+Math.cos(turn)*.53,Z=y+Math.sin(turn)*.39;
   return [X,Math.min(shadowY,floorAt(s,X,Z,h+.1)+.075),Z];
  });
  poly(shadow,'#142c3f44');
  for(const side of [-1,1]){
   const hip=side*.19;
   const swingAngle=swing*side;
   const cs=Math.cos(swingAngle),ss=Math.sin(swingAngle);
   const limb=([u,v,d])=>world([u,.59+v*cs-d*ss+bounce,v*ss+d*cs]);
   box(hip-.125,-.56,-.125,.25,.56,.25,fabric,limb,opacity);
   box(hip-.145,-.59,-.15,.29,.16,.37,visor,limb,opacity);
   const armAngle=-swingAngle*.86;
   const ca=Math.cos(armAngle),sa=Math.sin(armAngle);
   const arm=([u,v,d])=>world([u,1.20+v*ca-d*sa+bounce,v*sa+d*ca]);
   box(side*.42-.105,-.49,-.106,.21,.49,.22,suit,arm,opacity);
   box(side*.42-.096,-.56,-.096,.192,.15,.19,fabric,arm,opacity);
  }
  box(-.31,.57+bounce,-.23,.62,.68,.46,suit,world,opacity);
  box(-.25,.64+bounce,-.32,.5,.49,.15,fabric,world,opacity);
  box(-.14,.89+bounce,-.336,.28,.075,.028,[light],world,opacity);
  box(-.235,1.24+bounce,-.221,.47,.43,.44,suit,world,opacity);
  box(-.20,1.38+bounce,.195,.4,.166,.062,visor,world,opacity);
 }

 paintSky(c,a,view.camera.pitch);

 for(let x=0;x<N;x++){
  for(let z=0;z<N;z++){
   const X=x*S,Z=z*S;
   const inset=x===0||x===N-1||z===0||z===N-1;
   const pattern=(x*13+z*7+x*z)%4;
   const soil=inset?'#59827c':['#698e77','#70947b','#749980','#6b927d'][pattern];
   poly([[X,-.045,Z],[X+S,-.045,Z],[X+S,-.045,Z+S],[X,-.045,Z+S]],soil,'#345f642d');
   if(pattern===1&&!inset){
    poly([[X+.44,-.031,Z+.7],[X+1.19,-.031,Z+.82],[X+.88,-.031,Z+1.32]],'#8baa8866');
   }
  }
 }

 // Railings mark the edge of the playable arena.
 const rail=['#3f6670','#345967','#517782','#416976','#8ea7a3'];
 for(let j=0;j<N;j++){
  const edge=j*S;
  for(const border of [0,N*S]){
   box(edge,.31,border-.08,S,.12,.16,rail);
   box(border-.08,.31,edge,.16,.12,S,rail);
   if(j%2===0){
    box(edge-.12,0,border-.12,.24,.65,.24,rail);
    box(border-.12,0,edge-.12,.24,.65,.24,rail);
   }
  }
 }
 for(const n of s.nodes){
  box(n.x-.72,0,n.y-.72,1.44,.27,1.44,['#4a6370','#536d76','#647e83']);
  if(!n.n)continue;
  box(n.x-.33,.18,n.y-.33,.66,.72,.66,['#565862','#626a70','#787780']);
  crystal(n.x,1.38,n.y,.49,.88,.45,['#a5f0de','#55c2b5','#3d918f','#66dbce']);
  if(n.n>2)crystal(n.x+.48,.68,n.y-.27,.26,.42,.3,['#ade9e4','#339794','#59bcac','#6dd9c4']);
  if(n.n>4)crystal(n.x-.42,.60,n.y+.41,.23,.38,.2,['#80decc','#5aa69f','#42a4a4','#b4f3e6']);
 }
 for(const t of s.tiles)tile(t);
 for(const o of s.stars){
  const h=o.h+.14*Math.sin(s.time*3+o.x);
  crystal(o.x,h,o.y,.44,.57,s.time*1.55+o.y,['#fff1ac','#ffe287','#c5854e','#f5b45c']);
 }
 characters.forEach(avatar);
 for(const o of s.paint){
  const tail=[o.x-o.dx*.34,o.h,o.y-o.dy*.34];
  poly([[o.x,o.h-.11,o.y],tail,[o.x,o.h+.11,o.y]],col[o.i]+'99');
  crystal(o.x,o.h,o.y,.14,.16,s.time*4,[col[o.i],'#f5fbff',col[o.i],'#29435b']);
 }
 tile(target(s,{...p,a}),true);

 faces.sort((a,b)=>b.z-a.z);
 for(const f of faces){
  c.beginPath();
  f.pts.forEach((v,i)=>i?c.lineTo(...v):c.moveTo(...v));
  c.closePath();
  c.globalAlpha=f.opacity;
  c.fillStyle=f.color;
  c.fill();
  const mist=clamp((f.z-16)/62,0,.65);
  if(mist>0&&!f.ghost){
   c.globalAlpha=mist*f.opacity;
   c.fillStyle='#a3b6b7';
   c.fill();
  }
  c.globalAlpha=1;
  if(f.stroke){
   c.strokeStyle=f.stroke;
   c.lineWidth=f.ghost?2:1;
   if(f.ghost)c.setLineDash([6,4]);
   c.stroke();
   if(f.ghost)c.setLineDash([]);
  }
 }
 function txt(v,x,y,sz=14,co='#fff',align='left'){c.font=`700 ${sz}px system-ui`;c.textAlign=align;c.fillStyle=co;c.fillText(v,x,y);}function rect(x,y,w,h,co){c.fillStyle=co;c.fillRect(x,y,w,h);}
 rect(12,12,252,59,'#142537dd');txt('BUILD BATTLE 3D',23,33,17);txt(`MATERIALS ${p.mat}  ·  HEIGHT ${p.h.toFixed(1)}`,23,55,13,'#abece2');rect(280,12,160,36,'#142537dd');txt(`${s.p[0].score}  —  ${s.p[1].score}`,360,36,21,'#fff','center');rect(12,389,696,39,'#142537e8');for(let i=1;i<=3;i++){let x=22+(i-1)*105;rect(x,396,98,25,p.kind===i?'#277f98':'#33485a');txt(`${i} ${['','WALL','FLOOR','RAMP'][i]}`,x+8,413,12);}txt(`E PLACE   R ROTATE   Q HARVEST`,345,413,12);txt(`LEVEL +${p.level}`,694,374,12,'#fff','right');if(p.nt>0){rect(190,78,340,28,'#142537d9');txt(p.note,360,97,14,'#fff','center');}if(s.done){rect(0,0,W,H,'#101c2bdc');txt(s.winner<0?'DRAW':`PLAYER ${s.winner+1} WINS`,360,210,35,'#fff','center');txt('Return to lobby for another round',360,241,14,'#fff','center');}
}
function bot(s,clock){let p=s.p[1],q=s.p[0],star=s.stars.filter(n=>n.h<2).sort((a,b)=>dist(a,p)-dist(b,p))[0],goal=star||q,dx=goal.x-p.x,dy=goal.y-p.y,a=angle(Math.atan2(dx,dy)),acts=[];if(dist(p,q)<5&&Math.abs(p.h-q.h)<1.2&&Math.floor(clock*2)!==Math.floor((clock-.04)*2)){a=angle(Math.atan2(q.x-p.x,q.y-p.y));acts.push({type:'key',key:'f'});}if(Math.floor(clock*1.5)!==Math.floor((clock-.04)*1.5)){acts.push({type:'key',key:' '});}return {keys:'w',x:a/TAU*720,y:220,seq:null,acts};}
E.init=g=>g==='build'?init():old.init(g);
E.step=(s,u,dt)=>s.g==='build'&&s.version===5?step(s,u,dt):old.step(s,u,dt);
E.draw=(c,s,i,held=0,a,view)=>s.g==='build'&&s.version===5?renderer(c,s,i,a,view):old.draw(c,s,i,held);
E.tiltBuild=(view,delta)=>{view.pitch=clamp(finite(view.pitch,DEFAULT_PITCH)+delta,MIN_PITCH,MAX_PITCH);};
E.buildBot=bot;
E.names.build='Build Battle 3D';
E.hints.build='WASD move · Drag or use arrow keys to look · Space jump · Shift sprint · 1 wall / 2 floor / 3 ramp · E place · R rotate · T raise / G reset · Q harvest · F paint tag';
E.stepWebGLBuild=(s,u,dt,physics)=>step(s,u,dt,physics);
E.buildPreview=target;
E.buildValid=valid;
})();
