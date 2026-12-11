const rocketArenaCore = (() => {
  const field = {halfLength:27,halfWidth:16,opening:5.3,goalHeight:2.7};
  const radius = .69;
  const clamp = (v,min,max)=>Math.max(min,Math.min(max,v));
  const car = side => ({x:side===0?-12:12,y:0,z:0,vx:0,vy:0,vz:0,angle:side===0?0:Math.PI,
    boost:100,boosting:false,boostEmpty:false,jumpHeld:false});
  const ball = () => ({x:0,y:0,z:radius,vx:0,vy:0,vz:0,rotation:0});
  const idle = {drive:0,turn:0,boost:false,jump:false};

  function create({opponent='rookie',seconds=120,limit=3,drill} = {}) {
    const state={opponent,seconds,limit,cars:[car(0),...(opponent==='practice'?[]:[car(1)])],
      ball:ball(),scores:[0,0],phase:'kickoff',delay:2.25,remaining:seconds,elapsed:0,kickoffAge:0,overtime:false,lastGoal:null};
    if(opponent==='practice' && drill==='wall-pass') {
      state.drill=drill;
      placeDrillBall(state);
    }
    return state;
  }

  function placeDrillBall(state) {
    const side=state.scores[0]%2===0?1:-1;
    Object.assign(state.ball,{x:3,y:side*12,z:1.8,vx:1.7,vy:-side*7.1,vz:1.3});
    Object.assign(state.cars[0],{x:-8,y:side*4,angle:0});
  }

  function kickoff(state) {
    state.ball=ball();
    state.cars=state.cars.map((_,i)=>car(i));
    if(state.drill==='wall-pass') placeDrillBall(state);
    state.phase='kickoff';
    state.delay=1.8;
    state.kickoffAge=0;
  }

  function actor(player,input,dt) {
    const c=Math.cos(player.angle), s=Math.sin(player.angle);
    const forward=player.vx*c+player.vy*s;
    const turning=1.75+Math.min(1,Math.abs(forward)/9)*1.35;
    player.angle=(player.angle+input.turn*turning*(forward<-.8?-1:1)*dt)%(Math.PI*2);
    const x=Math.cos(player.angle), y=Math.sin(player.angle);
    const slope=player.z>.05?.64:1;
    const power=input.drive>0?input.drive*20:input.drive*(forward>1?40:12);
    if (!input.boost) player.boostEmpty=false;
    player.boosting=input.boost && !player.boostEmpty && player.boost>0;
    player.boost=clamp(player.boost+(player.boosting?-42:13)*dt,0,100);
    if (player.boost===0) player.boostEmpty=true;
    let longitudinal=(player.vx*x+player.vy*y+(power+(player.boosting?28:0))*slope*dt)*Math.exp(-1.18*dt);
    if (input.drive<0 && longitudinal<0) longitudinal=Math.max(-6.5,longitudinal);
    longitudinal=clamp(longitudinal,-7,player.boosting?24:16.5);
    const lateral=(player.vy*x-player.vx*y)*Math.exp(-(player.z>.05?2.2:6.9)*dt);
    player.vx=x*longitudinal-y*lateral;
    player.vy=y*longitudinal+x*lateral;
    player.x+=player.vx*dt;
    player.y+=player.vy*dt;
    if (input.jump && !player.jumpHeld && player.z===0) player.vz=7.2;
    player.jumpHeld=input.jump;
    player.vz-=15*dt;
    player.z+=player.vz*dt;
    if (player.z<=0) { player.z=0; player.vz=0; }
    for (const [axis,velocity,limit] of [['x','vx',field.halfLength-1.12],['y','vy',field.halfWidth-1.02]]) {
      if (Math.abs(player[axis])>limit) {
        player[axis]=Math.sign(player[axis])*limit;
        player[velocity]*=-.35;
      }
    }
  }

  function applyHit(player,football) {
    const c=Math.cos(player.angle), s=Math.sin(player.angle);
    const dx=football.x-player.x, dy=football.y-player.y;
    const x=dx*c+dy*s,y=dy*c-dx*s,z=football.z-player.z;
    let normalX=x-clamp(x,-1.34,1.34),normalY=y-clamp(y,-.82,.82),normalZ=z-clamp(z,.12,1.03);
    const distance=Math.hypot(normalX,normalY,normalZ);
    if(distance>=radius) return;
    let penetration=radius-distance;
    if(distance>.0001) {
      normalX/=distance;normalY/=distance;normalZ/=distance;
    } else {
      const longitudinal=1.34-Math.abs(x), lateral=.82-Math.abs(y), roof=1.03-z, floor=z-.12;
      const min=Math.min(longitudinal,lateral,roof,floor);
      normalX=min===longitudinal?Math.sign(x || 1):0;
      normalY=min!==longitudinal && min===lateral?Math.sign(y || 1):0;
      normalZ=normalX||normalY?0:min===roof?1:-1;
      penetration+=min;
    }
    const nx=normalX*c-normalY*s, ny=normalX*s+normalY*c, nz=normalZ;
    football.x+=nx*(penetration+.004);football.y+=ny*(penetration+.004);
    football.z+=nz*(penetration+.004);
    const speed=(player.vx-football.vx)*nx+(player.vy-football.vy)*ny+(player.vz-football.vz)*nz;
    if (speed<=0) return;
    const impulse=Math.min(30,speed*1.26);
    football.vx+=nx*impulse;
    football.vy+=ny*impulse;
    football.vz+=nz*impulse;
    if(nz>=0 && Math.abs(normalX)>.65) football.vz=Math.max(football.vz,.48+impulse*.23);
    player.vx*=.89;
    player.vy*=.89;
  }

  function separate(a,b) {
    if (!b || Math.abs(a.z-b.z)>1.05) return;
    const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
    if (distance>1.95) return;
    const nx=distance>.001?dx/distance:1,ny=distance>.001?dy/distance:0;
    const shift=(1.95-distance)*.5;
    a.x-=nx*shift; a.y-=ny*shift; b.x+=nx*shift; b.y+=ny*shift;
    const shove=Math.max(0,((a.vx-b.vx)*nx+(a.vy-b.vy)*ny)*.61);
    a.vx-=nx*shove; a.vy-=ny*shove; b.vx+=nx*shove; b.vy+=ny*shove;
  }

  function flight(football,dt) {
    const speed=Math.hypot(football.vx,football.vy);
    if (speed>35) { football.vx*=35/speed; football.vy*=35/speed; }
    const drag=Math.exp(-(football.z>radius+.025?.09:.50)*dt);
    football.vx*=drag; football.vy*=drag;
    football.x+=football.vx*dt; football.y+=football.vy*dt;
    football.rotation+=speed*dt/radius;
    football.vz-=13*dt;
    football.z+=football.vz*dt;
    if (football.z<=radius) {
      football.z=radius;
      football.vz=Math.abs(football.vz)<1.55?0:-football.vz*.61;
    }
    const wall=field.halfWidth-radius;
    if (Math.abs(football.y)>wall) {
      football.y=clamp(football.y,-wall,wall); football.vy*=-.79;
    }
    const crossing=Math.abs(football.x);
    if (Math.abs(football.y)<=field.opening-radius && football.z<=field.goalHeight-radius) {
      if (crossing>=field.halfLength+radius) return football.x>0?0:1;
    } else if (crossing>field.halfLength-radius) {
      football.x=Math.sign(football.x)*(field.halfLength-radius);
      football.vx*=-.77;
    }
    return null;
  }

  function ai(state) {
    const bot=state.cars[1], target=state.ball;
    if (!bot || (state.opponent==='rookie' && state.kickoffAge<1.25)) return idle;
    const behind=target.x+1.2<bot.x;
    const flank=bot.y>=target.y?1:-1;
    const aimX=behind?target.x:Math.min(field.halfLength-1,target.x+3.6);
    const aimY=clamp(target.y+(behind?0:flank*4.1),-field.halfWidth+1.2,field.halfWidth-1.2);
    const aim=Math.atan2(aimY-bot.y,aimX-bot.x);
    const angle=Math.atan2(Math.sin(aim-bot.angle),Math.cos(aim-bot.angle));
    const close=Math.hypot(target.x-bot.x,target.y-bot.y);
    return {
      drive:Math.abs(angle)>1.35?(state.opponent==='club'?.32:.26):state.opponent==='club'?.91:.69,
      turn:clamp(angle*(state.opponent==='club'?2.5:1.7),-1,1),
      boost:state.opponent==='club' && behind && target.x<-4 && Math.abs(angle)<.20 && close>7 && close<22,
      jump:state.opponent==='club' && close<3.25 && target.z>1.2
    };
  }

  function step(state,input,dt,opponentInput=idle) {
    if (state.phase==='final') return;
    if (state.phase==='kickoff' || state.phase==='goal') {
      state.delay-=dt;
      if (state.delay>0) return;
      if (state.phase==='kickoff') state.phase='play';
      else if (state.ending || state.overtime || (state.limit && Math.max(...state.scores)>=state.limit)) state.phase='final';
      else kickoff(state);
      return;
    }
    const bot=state.opponent==='human'?opponentInput:ai(state);
    state.elapsed+=dt;
    state.kickoffAge+=dt;
    actor(state.cars[0],input,dt);
    if (state.cars[1]) actor(state.cars[1],bot,dt);
    separate(...state.cars);
    for (const player of state.cars) applyHit(player,state.ball);
    const scorer=flight(state.ball,dt);
    if (scorer!==null) {
      state.scores[scorer]++;
      state.lastGoal=scorer;
      state.phase='goal';
      state.delay=1.35;
    }
    if (state.seconds && !state.overtime) {
      state.remaining=Math.max(0,state.remaining-dt);
      if (state.remaining===0) {
        if (state.scores[0]===state.scores[1]) {
          state.overtime=true;
          kickoff(state);
        } else if (state.phase!=='goal') state.phase='final';
        else state.ending=true;
      }
    }
  }
  function controls(input) {
    const axis=value=>Number.isFinite(value)?clamp(value,-1,1):0;
    return {turn:axis(input?.turn),drive:axis(input?.drive),jump:input?.jump===true,boost:input?.boost===true};
  }

  function readSnapshot(payload) {
    const state=payload?.state;
    if(payload?.game!=='rocket-arena' || payload.version!==1 || state?.opponent!=='human' ||
      !['kickoff','play','goal','final'].includes(state.phase) ||
      state.seconds!==120 || state.limit!==3 || !Number.isFinite(state.remaining) ||
      !Number.isFinite(state.elapsed) || !Number.isFinite(state.delay) || !Number.isFinite(state.kickoffAge) ||
      !Array.isArray(state.scores) || state.scores.length!==2 || state.scores.some(s=>!Number.isInteger(s)||s<0||s>3) ||
      !Array.isArray(state.cars) || state.cars.length!==2) return null;
    const parameters=['x','y','z','vx','vy','vz'];
    const valid=(object,keys)=>keys.every(key=>Number.isFinite(object?.[key]) && Math.abs(object[key])<=200);
    if((!valid(state.ball,parameters) || !Number.isFinite(state.ball.rotation)) || state.cars.some(car=>!valid(car,[...parameters,'angle','boost'])))return null;
    return state;
  }

  return {field,radius,create,step,idle,controls,readSnapshot};
})();
