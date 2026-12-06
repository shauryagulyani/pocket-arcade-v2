const speedTrialsCore = (() => {
  const tracks = [
    {id:'harbour', name:'Harbour Loop', rating:'Beginner', laps:1, width:15, pace:47,
     sky:0x85c9e4, fog:0x90cdde, land:0x376d64, edge:0x70e0d6, props:0x295752,
     points:[[0,0,0],[64,0,0],[113,1,29],[105,2,79],[53,1,101],[-5,0,80],[-24,0,36]]},
    {id:'orchard', name:'Citrus Switchbacks', rating:'Easy', laps:1, width:13, pace:50,
     sky:0xefdcb1, fog:0xe2c99d, land:0x6c9147, edge:0xf8ca65, props:0x446237,
     points:[[0,0,0],[58,0,0],[109,4,22],[102,7,56],[48,10,59],[53,5,105],[1,2,125],[-43,0,89],[-36,0,31]]},
    {id:'mesa', name:'Copper Mesa', rating:'Intermediate', laps:1, width:11, pace:53,
     sky:0xffcc9c, fog:0xe6ab8d, land:0xa66b48, edge:0xffa051, props:0x7d4c45,
     points:[[0,0,0],[80,3,0],[133,9,24],[122,13,77],[74,16,65],[49,11,117],[-22,8,137],[-50,4,75],[-37,1,27]]},
    {id:'ridge', name:'Glacier Ridge', rating:'Advanced', laps:2, width:10, pace:54,
     sky:0xaabbe9, fog:0xb9c8e6, land:0x7085a8, edge:0x9ff3ff, props:0x485a83,
     points:[[0,0,0],[60,2,-5],[112,8,17],[114,14,46],[70,19,62],[94,16,98],[48,11,132],[-13,8,115],[-39,5,70],[-45,1,24]]},
    {id:'night', name:'Midnight Circuit', rating:'Expert', laps:2, width:9, pace:57,
     sky:0x202a57, fog:0x24274a, land:0x282044, edge:0xd186ff, props:0x3e3e76,
     points:[[0,0,0],[74,1,-7],[136,5,15],[130,9,51],[80,8,49],[62,6,93],[120,7,107],[89,12,143],
       [24,13,151],[-31,8,119],[-19,6,67],[-53,1,51],[-44,0,18]]}
  ];
  const version = 1;
  const checkpointsPerLap = 5;
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const trackDistance = track => track.length*track.laps;
  const timeText = seconds => {
    const ms = Math.max(0,Math.round(seconds*1000));
    return Math.floor(ms/60000)+':'+String(Math.floor((ms%60000)/1000)).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
  };

  function create() {
    return {distance:0,time:0,speed:0,offset:0,sideSpeed:0,checkpoint:0,splits:[],penalty:0,done:false};
  }

  function respawn(race,track) {
    if (race.done) return;
    race.distance = race.checkpoint*track.length/checkpointsPerLap;
    race.offset = 0;
    race.sideSpeed = 0;
    race.speed = 0;
    race.time += 3;
    race.penalty += 3;
  }

  function step(race,input,track,dt) {
    if (race.done) return;
    const offRoad = Math.abs(race.offset)>track.width/2;
    const drag = offRoad ? .84 : .19;
    const boost = Math.max(0,input.throttle) * 22 * (1-race.speed/(track.pace*1.75));
    race.speed = clamp(race.speed+(boost-drag*race.speed-input.brake*24)*dt,0,track.pace);
    const bend = track.bend(race.distance);
    const drift = clamp(bend*race.speed*race.speed*.17,-13,13);
    const lateral = input.steer*Math.min(16,race.speed*.40) - drift - race.offset*.14;
    race.sideSpeed += (lateral-race.sideSpeed)*Math.min(1,dt*5);
    race.offset += race.sideSpeed*dt;
    race.time += dt;
    race.distance = Math.min(trackDistance(track),race.distance+race.speed*dt*Math.max(.66,1-Math.abs(race.offset)*.024));
    if (Math.abs(race.offset)>track.width/2+5) { respawn(race,track); return; }
    const next = Math.floor((race.distance+1e-6)/track.length*checkpointsPerLap);
    if (next>race.checkpoint) {
      race.checkpoint = next;
      race.splits.push(race.time);
      race.done = race.distance>=trackDistance(track)-1e-6;
    }
  }

  function medals(track) {
    const minimum = trackDistance(track)/track.pace;
    return [['Gold',minimum*1.39+2],['Silver',minimum*1.72+4],['Bronze',minimum*2.35+7]];
  }

  function ghostAt(record,time) {
    if (record?.version!==version || !Array.isArray(record.frames) || !record.frames.length) return null;
    const frames = record.frames;
    if (time<=frames[0][0]) return {distance:frames[0][1],offset:frames[0][2]};
    if (time>=frames.at(-1)[0]) return null;
    let low = 0, high = frames.length-1;
    while (high-low>1) {
      const middle = Math.floor((high+low)/2);
      if (frames[middle][0]<=time) low=middle;
      else high=middle;
    }
    const [start,d1,x1] = frames[low], [end,d2,x2] = frames[high];
    const t = end-start>.8 ? 0 : clamp((time-start)/(end-start),0,1);
    return {distance:d1+(d2-d1)*t,offset:x1+(x2-x1)*t};
  }

  function replayAt(record,time) {
    if (record?.version!==version || !Array.isArray(record.frames) || record.frames.length<2) return null;
    const [end,distance,offset] = record.frames.at(-1);
    return time>=end ? {distance,offset} : ghostAt(record,time);
  }

  return {tracks,version,step,medals,ghostAt,replayAt,create,respawn,timeText,checkpointsPerLap};
})();
