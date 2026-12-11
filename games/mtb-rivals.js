const mtbRivals=(()=>{
  const profiles=[
    {name:'Ridge',bike:'enduro',drive:.90,speed:17.6,lane:-.72,phase:.5},
    {name:'Aspen',bike:'trail',drive:1,speed:19.4,lane:.72,phase:2}
  ];
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const create=()=>profiles.map(profile=>({...profile,state:mtbDownhillCore.create()}));
  function step(rivals,track,dt,handling,player) {
    const rules=mtbDownhillCore;
    for(const {state,name,bike,drive,speed,lane,phase} of rivals) {
      if(state.done) continue;
      let line=lane+Math.sin(state.s*.053+phase)*.29;
      const near=player && player.s>state.s-1.5 && player.s<state.s+12 && Math.abs(player.offset-line)<.9;
      if(near) line+=lane<0?-1.25:1.25;
      const ahead=3+state.speed*.31;
      let hop=false;
      for(const [distance,offset] of track.rocks) {
        const gap=distance-state.s;
        if(gap<.7) continue;
        if(gap>ahead) break;
        if(gap>2 && gap<4.8 && Math.abs(state.offset-offset)<1.15) hop=true;
        if(Math.abs(line-offset)<1.28) line=offset+(offset>0?-1:1)*1.45;
      }
      const grip=rules.sector(track,state.s).grip;
      const bend=Math.abs(rules.heading(track,state.s+12)-rules.heading(track,state.s));
      const target=speed*Math.min(1,.73+grip*.32)*Math.max(.72,1-bend*.48);
      line=clamp(line,-track.width*.39,track.width*.39);
      const steer=clamp((line-state.offset)*.82-state.lateral*.20,-1,1);
      rules.step(state,{
        steer,drive:state.speed<target?drive:.12,
        brake:clamp((state.speed-target-1.2)*.14,0,.34),
        hop:state.hop===0 && hop,
        trick:name==='Aspen' && state.hop>.34 && state.vy>3 && Math.abs(steer)<.2
      },track,rules.bikes[bike],dt,handling);
    }
  }
  return {create,step};
})();
