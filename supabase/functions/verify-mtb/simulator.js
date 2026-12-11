globalThis.mtbDownhillCore = (() => {
  const pinewood = {
    id:'pinewood',name:'Pinewood Valley',rating:'Moderate',area:'Forest',length:920,width:8.4,fall:.123,sway:15,twist:47,ramp:1.25,
    dynamics:2,terrain:[.76,14,.23,4.4],weather:'clear',
    rises:[89,164,242,351,424,539,619,683,781,858],gold:63,
    rocks:[[112,2.1],[149,-2.7],[214,1.6],[268,-2.4],[319,-1],[361,2.5],[463,-1.8],[474,.7],[524,2.6],
      [583,-2.2],[592,1.3],[648,2],[705,-2.4],[754,1],[811,-1.7],[868,2.4],[892,-2.7]],
    sectors:[
      {end:230,name:'Pine Switchbacks',surface:'Packed dirt',grip:1.04,tint:0xa46d45},
      {end:460,name:'Fern Gully',surface:'Loose gravel',grip:.77,tint:0x978876},
      {end:690,name:'Granite Traverse',surface:'Granite',grip:.89,tint:0x8f8272},
      {end:920,name:'Creek Run',surface:'Packed dirt',grip:1.04,tint:0xa46d45}
    ]
  };
  const environments = [pinewood,
    {id:'redstone',name:'Redstone Canyon',area:'Canyon',rating:'Technical',length:780,width:7.3,fall:.129,sway:20,twist:38,ramp:1.37,gold:53,
      dynamics:2,terrain:[1.6,24,.35,4.1],weather:'dust',rises:[70,150,282,347,483,552,657,735],
      rocks:[[96,-2.1],[118,1.9],[214,-1.7],[235,1.3],[306,2],[405,-1.5],[437,1.7],[537,-1.9],[625,1.1],[702,-1.7]],
      sectors:[
        {end:197,name:'Painted Mesa',surface:'Hardpack',grip:1.07,tint:0xc67b53},
        {end:390,name:'Dry Wash',surface:'Sand',grip:.68,tint:0xe0a673},
        {end:602,name:'Redstone Chute',surface:'Sandstone',grip:.96,tint:0xa45d3e},
        {end:780,name:'Sundown Flats',surface:'Sand',grip:.68,tint:0xe0a673}
      ]},
    {id:'adelaide',name:'Adelaide Hills',area:'Bush',rating:'Flow',length:840,width:8,fall:.09,sway:18,twist:46,ramp:1.07,gold:56,
      dynamics:2,terrain:[1.12,21,.17,4.8],weather:'clear',rises:[105,173,238,329,412,547,663,751],
      rocks:[[138,2.3],[246,-2.1],[301,1.5],[382,-1.9],[453,2.3],[535,-2.6],[593,2.5],[717,-1.7],[786,2.2]],
      sectors:[
        {end:202,name:'Stringybark Bend',surface:'Packed dirt',grip:1.04,tint:0xad7853},
        {end:402,name:'Ironstone Rise',surface:'Loose gravel',grip:.82,tint:0x97785b},
        {end:598,name:'Gum Creek',surface:'Damp clay',grip:.86,tint:0x876046},
        {end:840,name:'Ridge Paddock',surface:'Hardpack',grip:1.08,tint:0xbd9069}
      ]},
    {id:'frozen',name:'Frozen Summit',area:'Snow',rating:'Expert',length:980,width:7.7,fall:.145,sway:17,twist:40,ramp:1.31,gold:65,
      dynamics:2,terrain:[1.33,19,.32,5.3],weather:'snow',rises:[87,164,276,370,465,567,645,759,871,937],
      rocks:[[123,-2.4],[192,1.7],[241,-1.5],[313,2.3],[432,-2.4],[521,1.7],[612,-1.6],[704,2],[811,-1.8],[914,2.1]],
      sectors:[
        {end:243,name:'Summit Cornice',surface:'Packed snow',grip:.73,tint:0xc2d8df},
        {end:461,name:'Blue Ice Traverse',surface:'Ice',grip:.51,tint:0x8eb8cc},
        {end:720,name:'Moraine',surface:'Frozen dirt',grip:.84,tint:0x9eabad},
        {end:980,name:'Snowline Glades',surface:'Packed snow',grip:.73,tint:0xc2d8df}
      ]},
    {id:'gravity',name:'Gravity Park',area:'Park',rating:'Freestyle',length:676,width:9.8,fall:.109,sway:13,twist:43,ramp:1.58,gold:52,
      dynamics:2,terrain:[.82,25,.12,5.8],weather:'clear',rises:[42,82,123,165,213,266,302,352,407,459,503,553,613,643],
      rocks:[[159,3],[251,-3.4],[332,3.7],[442,-3.1],[584,3.5]],
      sectors:[
        {end:170,name:'Roll-In',surface:'Hardpack',grip:1.08,tint:0xb28457},
        {end:340,name:'Tabletop Alley',surface:'Packed dirt',grip:1.03,tint:0x997548},
        {end:513,name:'Slopestyle Line',surface:'Clay',grip:1.12,tint:0xa87849},
        {end:676,name:'Finish Plaza',surface:'Hardpack',grip:1.08,tint:0xb28457}
      ]},
    {id:'midnight',name:'Midnight Ridge',area:'Night',rating:'Technical',length:896,width:8,fall:.125,sway:21,twist:44,ramp:1.27,gold:59,
      dynamics:2,terrain:[1.14,18,.28,4.9],weather:'mist',rises:[72,157,229,337,443,526,610,721,815],
      rocks:[[104,-1.9],[148,1.7],[257,-2],[294,2.4],[389,-2.1],[492,1.5],[573,-1.6],[655,2.1],[783,-2],[842,1.7]],
      sectors:[
        {end:224,name:'Blue Hour',surface:'Packed dirt',grip:1.02,tint:0x7f655b},
        {end:456,name:'Moonlit Slab',surface:'Granite',grip:.96,tint:0x686780},
        {end:679,name:'Lantern Pines',surface:'Damp roots',grip:.78,tint:0x5f6270},
        {end:896,name:'Beacon Run',surface:'Packed dirt',grip:1.02,tint:0x7f655b}
      ]}
  ];
  // Separate course IDs keep the offline lines clear of all verified records.
  const mixer=[
    [pinewood,'Creekside Cut','Technical',7.2,3.4,-1],
    [environments[1],'Mesa Switchbacks','Expert',6.7,3.7,1],
    [environments[2],'Gum Creek Ridge','Moderate',7.6,2.6,-1],
    [environments[3],'Moraine Traverse','Expert',7,3.3,1],
    [environments[4],'Gravity Skills Loop','Freestyle',8.2,2.8,-1],
    [environments[5],'Lanterntop Line','Technical',7.1,3.1,1]
  ];
  const practiceRoutes=mixer.map(([track,name,rating,width,line,side])=>({
    ...track,id:track.id+'-alternate',name,rating,width,line,side,practice:true,gold:track.gold+7,
    rises:track.rises.filter((_,i)=>i%3!==1).map((s,i)=>s+(i%2?-8:7)),
    rocks:track.rocks.map(([s,x],i)=>[s+(i%2?4:-4),-x*.78]),
    drops:[.19,.43,.71,.88].map(portion=>Math.round(track.length*portion)),
    sectors:track.sectors.map((sector,i)=>({...sector,name:i%2===0?['Upper Cut','','Lower Traverse'][i]:sector.name,
      grip:sector.grip*(i%2?.91:1.03)}))
  }));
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
  const version = 1, modernVersion = 2, segments = 4;
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const alternateWave=(t,s)=>t.line*t.side*(1-Math.cos(s*.045))*(.68+.32*Math.sin(s*.023));
  const centre = (t,s) => t.sway*(Math.sin(s/t.twist)+.28*Math.sin(s/(t.twist*.44)))+(t.practice?alternateWave(t,s):0);
  function lowerBound(items, value, get) {
    let first=0, last=items.length;
    while(first<last) {
      const mid=(first+last)>>>1;
      if(get(items[mid])<value) first=mid+1;
      else last=mid;
    }
    return first;
  }
  const number=value=>value;
  const metres=obstacle=>obstacle[0];
  function ground(t,s) {
    const [hill,hillLength,bump,bumpLength]=t.terrain ?? [.76,14,.23,4.4];
    let height=-s*t.fall+hill*Math.sin(s/hillLength)+bump*Math.sin(s/bumpLength);
    for(let i=lowerBound(t.rises,s-3.7,number);i<t.rises.length && t.rises[i]<=s+3.7;i++) {
      const delta=(s-t.rises[i])/3.7;
      if (Math.abs(delta)<1) height += t.ramp*(1-delta*delta)**2;
    }
    if(t.practice) {
      for(let i=lowerBound(t.drops,s-10,number);i<t.drops.length && t.drops[i]<=s+10;i++) {
        const position=(s-t.drops[i])/10;
        height-=.86*Math.sin(position*Math.PI)*(1-Math.abs(position))**2;
      }
    }
    return height;
  }
  const slope = (t,s) => (ground(t,s+.25)-ground(t,s-.25))*2;
  function heading(t,s) {
    if(!t.dynamics || t.practice) return Math.atan2(centre(t,s+.4)-centre(t,s-.4),.8);
    const frequency=1/t.twist;
    const harmonic=frequency/.44;
    return Math.atan(t.sway*(frequency*Math.cos(s*frequency)+.28*harmonic*Math.cos(s*harmonic)));
  }
  const bend = (t,s) => (heading(t,s+1.5)-heading(t,s-1.5))/3;
  const sector = (t,s) => t.sectors && (t.sectors.find(item=>s<item.end) ?? t.sectors.at(-1));
  const checkpointAt=(t,gate)=>gate<=0?0:t.sectors?.[gate-1]?.end ?? gate*t.length/segments;
  function bank(t,s) { return t.sectors ? clamp(-bend(t,s)*(t.practice?17:12),-.29,.29) : 0; }
  function surfaceGrip(t,s) {
    const index=t.sectors.findIndex(surface=>s<surface.end);
    if(index<0) return t.sectors.at(-1).grip;
    const current=t.sectors[index], next=t.sectors[index+1];
    if(!next || s<current.end-8) return current.grip;
    const fraction=(s-current.end+8)/8;
    return current.grip+(next.grip-current.grip)*fraction*fraction*(3-2*fraction);
  }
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
      suspension:0, rearTravel:0, wheel:0, trickAxis:0, combo:0, lastTrick:'', trickTime:-Infinity,
      yaw:0,lean:0,pitch:0,slip:0,crashTime:0,landing:0,drive:0,crank:0,load:0,suspensionSpeed:0,rearSpeed:0};
  }

  function resetAtGate(run,t) {
    run.s = checkpointAt(t,run.checkpoint);
    run.offset=run.speed=run.lateral=run.hop=run.vy=run.flip=run.rotation=run.steer=0;
    run.ramp=run.rock=-1;
    run.combo=run.trickAxis=run.compression=run.suspension=0;
    run.rearTravel=run.yaw=run.lean=run.pitch=run.slip=run.crashTime=run.landing=run.drive=0;
    run.load=run.suspensionSpeed=run.rearSpeed=0;
    run.time+=2.5;
    run.penalty++;
  }

  function step(run,input,t,bike,dt,handling) {
    if (run.done) return;
    if (t.dynamics===modernVersion) { ride(run,input,t,bike,dt,handling==='simulation');return; }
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

  const approach=(value,target,rate,dt)=>value+(target-value)*Math.min(1,rate*dt);
  function crash(run) {
    run.crashTime=1.1;
    run.combo=run.flip=run.trickAxis=run.rotation=0;
    run.collisions++;
  }

  function ride(run,input,t,bike,dt,simulation) {
    run.time+=dt;
    if(run.crashTime>0) {
      run.crashTime-=dt;
      run.speed=Math.max(0,run.speed-26*dt);
      run.lean=approach(run.lean,Math.sign(run.lean || run.steer || 1)*1.14,10,dt);
      run.hop=Math.max(0,run.hop-6*dt);
      if(run.crashTime<=0) resetAtGate(run,t);
      return;
    }

    const grounded=run.hop===0;
    const surface=sector(t,run.s);
    const offTrail=Math.max(0,Math.abs(run.offset)-t.width*.5+.28);
    const grip=simulation?surfaceGrip(t,run.s):surface.grip;
    const traction=grip*bike.grip*(1-Math.min(.55,offTrail*(simulation?.36:.26)));
    const oldGround=height(t,run.s,run.offset);
    const grade=(height(t,run.s+.4,run.offset)-height(t,run.s-.4,run.offset))/.8;
    const drag=.014*run.speed*run.speed+run.speed*(.11+Math.min(.31,offTrail*.2));
    const brake=grounded?input.brake:0;
    const pedal=grounded?input.drive*(1-.65*brake):0;
    const effort=simulation?pedal*(.81+.25*(1-Math.min(1,run.speed/(bike.top*.8)))):pedal;
    const demand=simulation?Math.min(.84,Math.abs(run.lateral)*.095+Math.abs(run.yaw)*run.speed*.094):0;
    if(simulation) {
      const load=grounded?clamp(brake*.78+grade*.60-pedal*.25,-.57,.8):-.24;
      run.load=approach(run.load,load,grounded?9:3,dt);
    }
    const brakeLimit=simulation?12*traction*Math.sqrt(1-demand*demand)*(1+run.load*.17):12*traction;
    const stopping=Math.min(brakeLimit,14*brake);
    if(brake>.9 && input.drive<.1 && run.speed<.25) run.speed=0;
    else run.speed=clamp(run.speed+(effort*bike.power-9.81*grade-drag-stopping)*dt,0,bike.top);
    run.drive=approach(run.drive,pedal,6,dt);

    const curve=bend(t,run.s);
    const slip=grounded?clamp(brake*.9+Math.abs(input.steer)*run.speed*.023+demand*.32-traction*.5,0,1):run.slip*.95;
    run.slip=approach(run.slip,slip,9,dt);
    run.steer=approach(run.steer,input.steer,simulation?(grounded?5+traction*2:3.4):8,dt);
    const aim=run.steer*(.19+.19/(1+run.speed*.16))-curve*run.speed*.21;
    run.yaw=approach(run.yaw,aim,grounded?5*traction*(simulation?1-run.slip*.42:1):simulation?1.05:1.9,dt);
    const lateral=run.speed*Math.sin(run.yaw)-Math.atan(bank(t,run.s))*2.3;
    run.lateral=approach(run.lateral,lateral,grounded?Math.max(1.5,6*traction-3*run.slip):1.3,dt);
    const offset=run.offset+run.lateral*dt;
    const next=Math.min(t.length,run.s+run.speed*Math.cos(run.yaw)*dt);
    const newGround=height(t,next,offset);
    const targetLean=Math.atan(bank(t,run.s))-clamp(run.lateral*.12+run.steer*.48,-.77,.77);
    run.lean=approach(run.lean,targetLean,grounded?7.5:2.6,dt);
    const pitch=Math.atan(grade)+(grounded?-.13*(simulation?run.load:brake):.12*Math.sign(run.vy));
    run.pitch=approach(run.pitch,pitch,grounded?10:3,dt);
    run.landing=Math.max(0,run.landing-7*dt);
    run.compression*=Math.exp(-8*dt);

    const ramp=lowerBound(t.rises,run.s+Number.EPSILON*Math.max(1,run.s),number);
    const takeoff=ramp<t.rises.length && t.rises[ramp]>run.s && t.rises[ramp]<=next;
    if(grounded && ((input.hop && !run.hopHeld && run.speed>2.3) || (takeoff && run.speed>9))) {
      run.hop=.028;
      run.vy=simulation?(takeoff?3.1+t.ramp*.75+run.speed*.12:4.5)*(1-run.load*.19):
        takeoff?3.7+t.ramp*.62+run.speed*.1:4.9;
    }
    if(run.hop>0) {
      if(input.trick && !run.trickHeld && run.rotation===0 && run.vy>1) {
        run.trickAxis=Math.abs(input.steer)>.48?Math.sign(input.steer):0;
        run.flip=run.trickAxis?.57:.50;
      }
      if(run.flip>0) {
        run.flip=Math.max(0,run.flip-dt);
        run.rotation=(1-run.flip/(run.trickAxis?.57:.50))*Math.PI*2;
      }
      run.vy-=(simulation?10.15:12.1)*dt;
      run.hop+=run.vy*dt+oldGround-newGround;
      if(run.hop<=0) {
        const impact=Math.max(0,-run.vy+(newGround-oldGround)/dt);
        run.hop=run.vy=0;
        run.compression=clamp(impact*.054,.045,.32);
        run.landing=clamp(impact*.115,.2,1);
        if(run.flip>.035 || impact>17) {
          crash(run);
        } else if(run.rotation>0) {
          run.combo=run.time-run.trickTime<6 ? Math.min(4,run.combo+1) : 1;
          run.trickTime=run.time;
          run.lastTrick=run.trickAxis?'360':'Front flip';
          run.tricks+=Math.round((100+Math.round(run.speed)*2+(run.trickAxis?25:0))*(1+(run.combo-1)*.25));
          run.landed++;
        }
        if(impact>10 && !run.crashTime) run.speed*=Math.max(.74,1-(impact-10)*.035);
        run.rotation=run.flip=run.trickAxis=0;
      }
    }
    run.hopHeld=input.hop;
    run.trickHeld=input.trick;
    for(let i=lowerBound(t.rocks,run.s-.92,metres);i<t.rocks.length && t.rocks[i][0]<=next+.92;i++) {
      if(i===run.rock || Math.abs(t.rocks[i][1]-offset)>.77 || run.hop>.57) continue;
      run.rock=i;
      run.combo=0;
      run.landing=.85;
      run.compression=.23;
      if(run.speed>16) { crash(run);break; }
      run.speed*=.46;
      run.lateral+=Math.sign(offset-t.rocks[i][1] || 1)*1.6;
      run.collisions++;
    }
    const travel=bike.travel ?? 1;
    const chatter=grounded?(1-surface.grip)*Math.sin(next*8)*.09*Math.min(1,run.speed/8):0;
    const front=clamp((run.compression+brake*.072+chatter+(simulation?run.load*.05:0))*travel,0,.27);
    const rear=clamp((run.compression*.88+pedal*.031-chatter-(simulation?run.load*.036:0))*Math.max(0,travel-.52),0,.21);
    if(simulation) {
      run.suspensionSpeed+=(front-run.suspension)*195*dt;
      run.suspensionSpeed*=Math.exp(-13*dt);
      run.suspension=clamp(run.suspension+run.suspensionSpeed*dt,0,.29);
      run.rearSpeed+=(rear-run.rearTravel)*160*dt;
      run.rearSpeed*=Math.exp(-12*dt);
      run.rearTravel=clamp(run.rearTravel+run.rearSpeed*dt,0,.23);
    } else {
      run.suspension=approach(run.suspension,front,21,dt);
      run.rearTravel=approach(run.rearTravel,rear,16,dt);
    }
    run.wheel=(run.wheel+run.speed*dt/.4)%(Math.PI*2);
    run.crank=(run.crank+(2.4+run.speed*.19)*run.drive*dt)%(Math.PI*2);
    run.s=next;
    run.offset=offset;
    if(!run.crashTime && Math.abs(offset)>t.width/2+2) crash(run);
    if(run.crashTime) return;
    if(run.checkpoint<segments && next>=checkpointAt(t,run.checkpoint+1)) run.checkpoint++;
    run.done=next===t.length;
  }

  function interpolate(previous,run,amount,pose) {
    Object.assign(pose,run);
    if (previous.penalty!==run.penalty) return pose;
    for (const key of ['s','offset','hop','compression','suspension','rearTravel','steer','lean','yaw','pitch','landing','drive']) {
      pose[key]=previous[key]+(run[key]-previous[key])*amount;
    }
    for(const key of ['wheel','crank']) {
      const delta=(run[key]-previous[key]+Math.PI*3)%(Math.PI*2)-Math.PI;
      pose[key]=previous[key]+delta*amount;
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
    if (![version,modernVersion].includes(record?.version) || !record.frames?.length || time>=record.time) return null;
    const frames=record.frames;
    let low=0, high=frames.length-1;
    while (high-low>1) {
      const mid=Math.floor((high+low)/2);
      if (frames[mid][0]<=time) low=mid; else high=mid;
    }
    const [a,...from]=frames[low], [b,...to]=frames[high];
    const mix=b-a>.8 || a===b ? 0 : clamp((time-a)/(b-a),0,1);
    const [s,offset,hop,lean,yaw]=from.map((n,index)=>n+(to[index]-n)*mix);
    return {s,offset,hop,lean,yaw,speed:0,rotation:0,compression:0,steer:0};
  }

  const tickRate=120, maxTicks=180*tickRate, maxPackets=7200;
  const frameOf=run=>[run.time,run.s,run.offset,run.hop,run.lean,run.yaw].map(value=>Math.round(value*1000)/1000);
  const unpack=packet=>({steer:packet[1]/31,drive:packet[2]/31,brake:packet[3]/31,
    hop:!!(packet[4]&1),trick:!!(packet[4]&2)});
  function recordInput(recording,input) {
    const packet=[1,Math.round(clamp(input.steer,-1,1)*31),Math.round(clamp(input.drive,0,1)*31),
      Math.round(clamp(input.brake,0,1)*31),Number(input.hop)+2*Number(input.trick)];
    if(recording.length===maxPackets+1) return unpack(packet);
    const last=recording.at(-1);
    if(last && packet.slice(1).every((value,index)=>value===last[index+1])) last[0]++;
    else recording.push(packet);
    return unpack(packet);
  }

  function replayVerified(trackId,bikeId,recording) {
    const track=environments.find(item=>item.id===trackId);
    if(!track || !Object.hasOwn(bikes,bikeId) || !Array.isArray(recording) ||
      recording.length<1 || recording.length>maxPackets) throw Error('Unsupported race recording.');
    const run=create(), frames=[frameOf(run)], bike=bikes[bikeId];
    let ticks=0, lastSample=0;
    for(const packet of recording) {
      if(!Array.isArray(packet) || packet.length!==5 || !packet.every(Number.isSafeInteger)
        || packet[0]<1 || packet[0]+ticks>maxTicks || Math.abs(packet[1])>31 ||
        packet[2]<0 || packet[2]>31 || packet[3]<0 || packet[3]>31 || packet[4]<0 || packet[4]>3)
        throw Error('Invalid race controls.');
      const input=unpack(packet);
      for(let frame=0;frame<packet[0];frame++) {
        if(run.done) throw Error('Recording extends past the finish.');
        step(run,input,track,bike,1/tickRate);
        ticks++;
        if(ticks-lastSample>=12 || run.done) { frames.push(frameOf(run));lastSample=ticks; }
      }
    }
    if(!run.done || run.checkpoint!==segments) throw Error('This rider did not finish the course.');
    return {version:modernVersion,time:Math.round(run.time*1000)/1000,frames,score:Math.round(run.time*1000)};
  }

  return {trails,environments,practiceRoutes,pinewood,bikes,create,step,resetAtGate,centre,ground,slope,heading,bank,height,sector,checkpointAt,
    timeText,ghostAt,interpolate,rewindBuffer,frameOf,recordInput,replayVerified,tickRate,maxTicks,version,modernVersion,segments};
})();
