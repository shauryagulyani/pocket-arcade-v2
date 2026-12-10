const mtbDownhillCore = (() => {
  const pinewood = {
    id:'pinewood',name:'Pinewood Valley',rating:'Moderate',area:'Forest',length:920,width:8.4,fall:.123,sway:15,twist:47,ramp:1.25,
    rises:[89,164,242,351,424,539,619,683,781,858],gold:53,
    rocks:[[112,2.1],[149,-2.7],[214,1.6],[268,-2.4],[319,-1],[361,2.5],[463,-1.8],[474,.7],[524,2.6],
      [583,-2.2],[592,1.3],[648,2],[705,-2.4],[754,1],[811,-1.7],[868,2.4],[892,-2.7]],
    sectors:[
      {end:230,name:'Pine Switchbacks',surface:'Packed dirt',grip:1.04,tint:0xa46d45},
      {end:460,name:'Fern Gully',surface:'Loose gravel',grip:.77,tint:0x978876},
      {end:690,name:'Granite Traverse',surface:'Granite',grip:.89,tint:0x8f8272},
      {end:920,name:'Creek Run',surface:'Packed dirt',grip:1.04,tint:0xa46d45}
    ]
  };
  const trails = [
    {id:'cedar',name:'Cedar Run',rating:'Easy',area:'Forest',length:430,width:7.4,fall:.102,sway:6,twist:50,ramp:1.05,
      rises:[81,166,251,352],rocks:[[108,-2.3],[192,2.1],[294,-2],[372,2.5]],gold:23},
    {id:'alpine',name:'Alpine Traverse',rating:'Moderate',area:'Mountain',length:485,width:6.4,fall:.132,sway:9,twist:40,ramp:1.22,
      rises:[63,147,211,309,399],rocks:[[121,-1.5],[172,1.7],[247,-1.8],[335,1.7],[446,-1.5]],gold:25},
    {id:'mesa',name:'Copper Mesa',rating:'Hard',area:'Desert',length:510,width:6,fall:.11,sway:11,twist:36,ramp:1.36,
      rises:[49,139,182,277,359,442],rocks:[[82,1.4],[131,-1.6],[230,1.4],[309,0],[396,1.7],[473,-1.1]],gold:26},
    {id:'summit',name:'Summit Switchback',rating:'Expert',area:'Mountain',length:560,width:5.4,fall:.147,sway:12,twist:32,ramp:1.42,
      rises:[61,139,208,269,367,427,497],rocks:[[95,1.2],[173,-1.2],[226,1.1],[340,-.2],[399,1.2],[479,-1.25],[528,.1]],gold:29}
  ];
  const bikes = {
    hardtail:{name:'Hardtail',power:7.9,top:22,grip:.94,travel:.52},
    trail:{name:'Trail',power:7.2,top:21,grip:1},
    sprint:{name:'Sprint',power:8.1,top:23.5,grip:.88},
    enduro:{name:'Enduro',power:6.5,top:19.5,grip:1.16,travel:1.16},
    downhill:{name:'Downhill',power:6.1,top:23,grip:1.22,travel:1.36}
  };
  const version = 1, segments = 4;
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const centre = (t,s) => t.sway*(Math.sin(s/t.twist)+.28*Math.sin(s/(t.twist*.44)));
  function ground(t,s) {
    let height = -s*t.fall + .76*Math.sin(s/14) + .23*Math.sin(s/4.4);
    for (const ramp of t.rises) {
      const delta = (s-ramp)/3.7;
      if (Math.abs(delta)<1) height += t.ramp*(1-delta*delta)**2;
    }
    return height;
  }
  const slope = (t,s) => (ground(t,s+.25)-ground(t,s-.25))*2;
  const heading = (t,s) => Math.atan2(centre(t,s+.4)-centre(t,s-.4),.8);
  const bend = (t,s) => (heading(t,s+1.5)-heading(t,s-1.5))/3;
  const sector = (t,s) => t.sectors?.[Math.min(t.sectors.length-1,Math.floor(Math.max(0,s)/t.length*t.sectors.length))];
  function bank(t,s) { return t.sectors ? clamp(-bend(t,s)*12,-.29,.29) : 0; }
  function height(t,s,offset) {
    return ground(t,s)+bank(t,s)*clamp(offset,-t.width/2,t.width/2);
  }
  function timeText(value) {
    const hundredths=Math.round(value*100);
    return Math.floor(hundredths/6000)+':'+(hundredths%6000/100).toFixed(2).padStart(5,'0');
  }

  function create() {
    return {s:0,offset:0,speed:0,lateral:0,time:0,hop:0,vy:0,flip:0,rotation:0,compression:0,steer:0,
      checkpoint:0,landed:0,tricks:0,penalty:0,collisions:0,done:false,hopHeld:false,trickHeld:false,ramp:-1,rock:-1,
      suspension:0, wheel:0, trickAxis:0, combo:0, lastTrick:'', trickTime:-Infinity};
  }

  function resetAtGate(run,t) {
    run.s = run.checkpoint*t.length/segments;
    run.offset=run.speed=run.lateral=run.hop=run.vy=run.flip=run.rotation=run.steer=0;
    run.ramp=run.rock=-1;
    run.combo=run.trickAxis=run.compression=run.suspension=0;
    run.time+=2.5;
    run.penalty++;
  }

  function step(run,input,t,bike,dt) {
    if (run.done) return;
    run.time+=dt;
    const riding = run.hop===0;
    const off = Math.abs(run.offset)>t.width/2-.34;
    const grip = bike.grip*(sector(t,run.s)?.grip ?? 1)*(t.sectors && off ? .64 : 1);
    const incline = t.sectors ? (height(t,run.s+.25,run.offset)-height(t,run.s-.25,run.offset))*2 : slope(t,run.s);
    const slopePush = clamp(-incline*(t.sectors?9.81:13),-4,6);
    const drag = (input.drive ? .28 : .49)+(off?.28:0)+(input.brake?.95:0);
    const pedal = t.sectors&&!riding ? 0 : input.drive;
    const brake = t.sectors ? input.brake*grip*(riding?1:0) : input.brake;
    run.speed=clamp((run.speed+(pedal*bike.power+slopePush-brake*7.5)*dt)*Math.exp(-drag*dt),0,bike.top);
    const steer = input.steer * grip;
    run.steer += (steer-run.steer)*Math.min(1,dt*9);
    const drift = clamp(-bend(t,run.s)*run.speed*run.speed*.067/grip-bank(t,run.s)*3,-2.2,2.2);
    run.lateral += ((run.steer*Math.min(5.8,run.speed*.55)+drift)*(riding?1:.6)-run.lateral)*Math.min(1,dt*(riding?8:3));
    run.offset+=run.lateral*dt;
    const next = Math.min(t.length,run.s+run.speed*dt);
    const ramp = t.rises.findIndex(s=>s>run.s && s<=next);
    if (riding && ((input.hop && !run.hopHeld && run.speed>2.4) || (ramp>=0 && ramp!==run.ramp && run.speed>8))) {
      run.ramp=ramp;
      run.hop=.02;
      run.vy=ramp>=0 ? 4.9+run.speed*.12 : 5.0;
    }
    if (run.hop>0) {
      if (input.trick && !run.trickHeld && !run.flip && run.rotation===0 && run.vy>1.25) {
        run.flip=.50;
        run.trickAxis=t.sectors&&Math.abs(input.steer)>.48 ? Math.sign(input.steer) : 0;
      }
      if (run.flip>0) {
        run.flip=Math.max(0,run.flip-dt);
        run.rotation=(1-run.flip/.50)*Math.PI*2;
      }
      run.vy-=(t.sectors?12.1:13)*dt;
      run.hop+=run.vy*dt;
      if (run.hop<=0) {
        run.hop=run.vy=0; run.compression=.21;
        if (run.rotation>0 && run.flip===0) {
          run.lastTrick=run.trickAxis ? '360' : 'Front flip';
          run.combo=t.sectors&&run.time-run.trickTime<6 ? Math.min(4,run.combo+1) : 1;
          run.trickTime=run.time;
          run.tricks+=Math.round((100+Math.round(run.speed)*2+(run.trickAxis?25:0))*(1+(run.combo-1)*.25));
          run.landed++;
        } else if (run.flip>0) { run.speed*=.44; run.collisions++; run.combo=0; }
        run.flip=run.rotation=run.trickAxis=0;
      }
    }
    run.compression*=Math.exp(-8*dt);
    run.hopHeld=input.hop;
    run.trickHeld=input.trick;
    for (const [index,[s,x]] of t.rocks.entries()) {
      if (index!==run.rock && Math.abs(s-next)<.92 && Math.abs(x-run.offset)<.76 && run.hop<.49) {
        run.rock=index; run.speed*=.39; run.lateral+=Math.sign(run.offset-x || 1)*2.3; run.collisions++; run.combo=0;
      }
    }
    if (Math.abs(run.offset)>t.width/2+2) { resetAtGate(run,t); return; }
    run.s=next;
    if (t.sectors) {
      run.suspension+=(run.compression*(bike.travel||1)-run.suspension)*Math.min(1,dt*24);
      run.wheel+=run.speed*dt/.4;
    }
    run.checkpoint=Math.min(segments,Math.floor((next+1e-6)/t.length*segments));
    run.done=next===t.length;
  }

  function interpolate(previous,run,amount,pose) {
    Object.assign(pose,run);
    if (previous.penalty!==run.penalty) return pose;
    for (const key of ['s','offset','hop','compression','suspension','steer','wheel']) {
      pose[key]=previous[key]+(run[key]-previous[key])*amount;
    }
    if (run.rotation>=previous.rotation) pose.rotation=previous.rotation+(run.rotation-previous.rotation)*amount;
    return pose;
  }

  function rewindBuffer() {
    const history = new Array(120);
    let cursor=0, count=0;
    return {
      save(run) { history[cursor]={...run}; cursor=(cursor+1)%history.length; count=Math.min(count+1,history.length); },
      back(run) {
        if (!count) return false;
        cursor=(cursor-1+history.length)%history.length;
        Object.assign(run,history[cursor]);
        count--;
        return true;
      },
      clear() { cursor=count=0; }
    };
  }

  function ghostAt(record,time) {
    if (record?.version!==version || !record.frames?.length || time>=record.time) return null;
    const frames=record.frames;
    let low=0, high=frames.length-1;
    while (high-low>1) {
      const mid=Math.floor((high+low)/2);
      if (frames[mid][0]<=time) low=mid; else high=mid;
    }
    const [a,...from]=frames[low], [b,...to]=frames[high];
    const mix=b-a>.8 || a===b ? 0 : clamp((time-a)/(b-a),0,1);
    const [s,offset,hop]=from.map((n,index)=>n+(to[index]-n)*mix);
    return {s,offset,hop,speed:0,rotation:0,compression:0,steer:0};
  }

  return {trails,pinewood,bikes,create,step,resetAtGate,centre,ground,slope,heading,bank,height,sector,
    timeText,ghostAt,interpolate,rewindBuffer,version,segments};
})();
