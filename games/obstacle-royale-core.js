const obstacleRoyaleCore = (() => {
  const courses = [
    {id:'boardwalk',name:'Boardwalk Bounce',length:80,checkpoints:[22,48,67],gaps:[[13,16],[37,40],[58,61]],
      sweeps:[[20,3.3,.4],[31,4,1],[52,3.6,3],[72,3.4,1.5]],pontoons:[[27,29,1.7,.65]],sky:'#bceaff',island:'#2e8798',trim:'#ffd783',water:'#147aae'},
    {id:'mango',name:'Mango Foundry',length:92,checkpoints:[24,47,72],gaps:[[12,15.5],[35,38.8],[64,67.9],[78,81.5]],
      sweeps:[[20,4.4,0],[31,3.9,2],[51,4.3,1],[60,4.3,3],[86,4,2]],pontoons:[[42,44,1.55,.78],[69,71,1.8,.8]],sky:'#ffe0b6',island:'#a45570',trim:'#ffd068',water:'#ac5d8f'},
    {id:'aurora',name:'Aurora Ascent',length:106,checkpoints:[27,54,82],gaps:[[14,18],[33,37],[48,51.8],[68,72.3],[89,93.3]],
      sweeps:[[9,4.4,0],[24,4.3,1.6],[43,4.1,1],[58,4.2,4],[77,4.3,5],[99,4.4,1]],
      pontoons:[[28.6,30.7,1.4,.85],[61.6,64,1.55,.8],[84,86.2,1.5,.95]],sky:'#bfbaf2',island:'#5969b1',trim:'#8af1d1',water:'#44458e'}
  ];
  const bots = [
    ['Pip','#fdbd68',9.3,.7],['Dot','#fa8da2',8.9,1.1],['Sprout','#a9e77c',8.2,1.3],['Zip','#c7a7ff',9.7,.87],
    ['Pebble','#9ed9ea',7.7,1.62],['Dash','#d49ce9',9.15,.79],['Mochi','#ff93cd',8.6,1.33]
  ].map(([name,colour,pace,skill],i)=>({id:i+1,name,colour,pace,skill,bot:true}));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const sweepAngle=(sweep,time)=>sweep[2]+time*.95;
  const platformX=(bridge,time)=>Math.sin(time*bridge[3]+bridge[0])*(4.6-bridge[2]);
  function floor(course,x,s,time) {
    if (Math.abs(x)>4.7 || s< -3) return false;
    if (course.gaps.some(([a,b])=>s>a && s<b)) return false;
    const bridge=course.pontoons.find(([a,b])=>s>a && s<b);
    return !bridge || Math.abs(x-platformX(bridge,time))<bridge[2];
  }
  function runners(entries) {
    return entries.map((player,index)=>({...player,x:(index-(entries.length-1)/2)*.92,s:0,h:0,vertical:0,
      momentum:0,checkpoint:-2,penalty:0,falls:0,jumpHeld:false,finish:null,stun:0}));
  }
  function respawn(runner) {
    runner.s=runner.checkpoint;runner.x=0;runner.h=runner.vertical=runner.momentum=0;
    runner.penalty=.72;runner.falls++;runner.stun=0;
  }
  function step(course,runner,input,clock,dt) {
    if(runner.finish!==null)return;
    if(runner.penalty>0){runner.penalty=Math.max(0,runner.penalty-dt);return;}
    if(runner.stun>0)runner.stun=Math.max(0,runner.stun-dt);
    const pace=runner.pace || 9.8;
    runner.momentum+=(input.drive*pace-runner.momentum)*Math.min(1,dt*(runner.stun?2:8));
    const prevS=runner.s, prevX=runner.x;
    runner.s+=runner.momentum*dt*(runner.stun?.37:1);
    runner.x=clamp(runner.x+input.side*dt*(runner.stun?2:5.8),-7.5,7.5);
    const platform=course.pontoons.find(([a,b])=>prevS>a && prevS<b);
    if(platform && runner.h===0 && floor(course,prevX,prevS,clock-dt)) {
      runner.x+=platformX(platform,clock)-platformX(platform,clock-dt);
    }
    if(input.jump && !runner.jumpHeld && runner.h===0 && floor(course,prevX,prevS,clock-dt))runner.vertical=8.25;
    runner.jumpHeld=input.jump;
    if(runner.vertical!==0 || runner.h!==0 || !floor(course,runner.x,runner.s,clock)) {
      runner.vertical-=15.5*dt;runner.h+=runner.vertical*dt;
      if(runner.h<=0 && runner.vertical<0 && floor(course,runner.x,runner.s,clock))runner.h=runner.vertical=0;
      else if(runner.h< -3.2) {respawn(runner);return;}
    }
    if(runner.stun===0 && runner.h<.64 && runner.h>=-.22) {
      for(const sweep of course.sweeps) {
        const [s,r]=sweep,angle=sweepAngle(sweep,clock),x=runner.x,d=runner.s-s;
        if(Math.abs(x*Math.sin(angle)-d*Math.cos(angle))<.37 && Math.abs(x*Math.cos(angle)+d*Math.sin(angle))<r) {
          runner.stun=.46;runner.x+=Math.sign(x||Math.sin(angle))*.77;runner.momentum*=.46;break;
        }
      }
    }
    if(runner.h>=-.1 && Math.abs(runner.x)<4.7) {
      for(const gate of course.checkpoints) if(runner.s>=gate && runner.checkpoint<gate)runner.checkpoint=gate;
      if(runner.s>=course.length) runner.finish=clock;
    }
  }
  function botInput(course,runner,time) {
    const nextBridge=course.pontoons.find(([a,b])=>runner.s>a-4.5 && runner.s<b+.25);
    const wanted=nextBridge ? platformX(nextBridge,time+.25) : Math.sin(runner.s*.12+runner.id)*.9;
    const target=[...course.gaps,...course.pontoons].find(([a])=>a-runner.s>.1 && a-runner.s<runner.skill+runner.momentum*.08);
    const obstacle=course.sweeps.some(([s])=>s-runner.s>1.7 && s-runner.s<2.4);
    return {side:clamp((wanted-runner.x)*1.15,-1,1),drive:1,jump:!!target || obstacle};
  }
  function rank(entrants) {
    return [...entrants].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity) || b.s-a.s || a.id-b.id);
  }
  function qualifiers(entrants,count) {return rank(entrants).filter(r=>r.finish!==null).slice(0,count);}
  function duel() {
    const participants=[{id:0,name:'Mint',colour:'#75e8d9'},{id:1,name:'Berry',colour:'#f8a5cd'}];
    return {runners:runners(participants),round:0,wins:[0,0],clock:-3,breakTime:0,done:false,jumpId:'0'};
  }

  function duelStep(match,local,remote,dt) {
    if(match.done)return;
    if(match.breakTime>0){
      match.breakTime=Math.max(0,match.breakTime-dt);
      if(match.breakTime===0) {
        if(match.round===2){match.done=true;return;}
        match.round++;
        match.runners=duel().runners;
        match.clock=-3;
      }
      return;
    }
    match.clock+=dt;
    if(match.clock<0){match.jumpId=remote.jump_id;return;}
    const course=courses[match.round];
    const jump=remote.jump_id!==match.jumpId;
    match.jumpId=remote.jump_id;
    step(course,match.runners[0],local,match.clock,dt);
    step(course,match.runners[1],{...remote,jump},match.clock,dt);
    const [first,second]=rank(match.runners);
    if(second.finish!==null || match.clock>=65 || first.finish!==null && match.clock>=first.finish+8){
      if(first.finish!==null && first.finish!==second.finish)match.wins[first.id]++;
      match.breakTime=3;
    }
  }

  function remoteInput(raw) {
    const value=(number,min,max)=>Number.isFinite(number)?clamp(number,min,max):0;
    return {drive:value(raw?.drive,0,1),side:value(raw?.side,-1,1),jump_id:typeof raw?.jump_id==='string'?raw.jump_id:'0'};
  }

  function readDuel(packet) {
    const m=packet?.state;
    const runner=r=>Number.isInteger(r?.id) && ['x','s','h','vertical','momentum','checkpoint','penalty','falls','stun']
      .every(key=>Number.isFinite(r[key]) && Math.abs(r[key])<=200) &&
      (r.finish===null || Number.isFinite(r.finish) && r.finish>=0 && r.finish<=66);
    if(packet?.game!=='obstacle-royale' || packet.version!==1 || !m || !Number.isInteger(m.round) || m.round<0 || m.round>2 ||
      !Number.isFinite(m.clock) || m.clock< -3 || m.clock>66 || !Number.isFinite(m.breakTime) ||
      typeof m.done!=='boolean' || !Array.isArray(m.wins) || m.wins.length!==2 || !m.wins.every(w=>Number.isInteger(w)&&w>=0&&w<=3) ||
      !Array.isArray(m.runners) || m.runners.length!==2 || !m.runners.every((r,index)=>runner(r)&&r.id===index))return null;
    return m;
  }

  return {courses,bots,clamp,sweepAngle,platformX,floor,runners,step,botInput,rank,qualifiers,respawn,duel,duelStep,remoteInput,readDuel};
})();
