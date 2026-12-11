const parkingPhysics = (() => {
  const halfLength=21, halfWidth=10;
  const bounded=(value,min,max)=>Math.min(max,Math.max(min,value));
  const body=(car)=>({x:car.x,y:car.y,c:Math.cos(car.angle),s:Math.sin(car.angle)});
  function extents(pose) {
    const c=Math.abs(pose.c), s=Math.abs(pose.s);
    return [c*halfLength+s*halfWidth,s*halfLength+c*halfWidth];
  }
  function overlaps(pose,[left,top,width,height],xExtent,yExtent) {
    const dx=left+width/2-pose.x, dy=top+height/2-pose.y;
    const c=Math.abs(pose.c), s=Math.abs(pose.s);
    return Math.abs(dx)<xExtent+width/2 && Math.abs(dy)<yExtent+height/2
      && Math.abs(dx*pose.c+dy*pose.s)<halfLength+c*width/2+s*height/2
      && Math.abs(-dx*pose.s+dy*pose.c)<halfWidth+s*width/2+c*height/2;
  }
  function collision(car,obstacles) {
    const pose=body(car), [width,height]=extents(pose);
    return pose.x-width<10 || pose.x+width>350 || pose.y-height<10 || pose.y+height>420 ||
      obstacles.some(box=>overlaps(pose,box,width,height));
  }
  function withinBay(car,bay) {
    const [width,height]=extents(body(car));
    return Math.abs(car.x-bay.x)+width<19 && Math.abs(car.y-bay.y)+height<32
      && Math.abs(Math.cos(car.angle))<.27;
  }
  const reset=()=>({x:180,y:385,angle:-Math.PI/2,speed:0,steering:0});
  function advance(car,input,obstacles,dt) {
    const limited=(1-Math.min(.61,Math.abs(car.speed)/150));
    car.steering+=(input.turn*.61*limited-car.steering)*Math.min(1,dt*7.8);
    const brake=bounded(Number(input.brake)||0,0,1);
    const acceleration=(input.drive>0?112:100)*input.drive*(1-brake);
    car.speed=bounded(car.speed+acceleration*dt,-65,110);
    car.speed*=Math.exp(-(15*brake+(input.drive?0:2.5*(1-brake)))*dt);
    const rotation=Math.tan(car.steering)*car.speed*dt/24;
    const travel=car.speed*dt;
    const poseAt=fraction=>{
      const middle=car.angle+rotation*fraction*.5;
      return {x:car.x+Math.cos(middle)*travel*fraction,
        y:car.y+Math.sin(middle)*travel*fraction,angle:car.angle+rotation*fraction};
    };
    const candidate=poseAt(1);
    if(collision(candidate,obstacles)) {
      const impact=Math.abs(car.speed);
      let clear=0, blocked=1;
      for(let i=0;i<6;i++) {
        const probe=(clear+blocked)*.5;
        if(collision(poseAt(probe),obstacles)) blocked=probe;
        else clear=probe;
      }
      Object.assign(car,poseAt(clear));
      car.speed=0;
      return impact;
    }
    Object.assign(car,candidate);
    return 0;
  }
  return {collision,withinBay,reset,advance};
})();
