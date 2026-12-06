const golfPhysics = (() => {
  const radius = .15;
  const within = (x,y,[left,top,w,h]) => x>=left && x<=left+w && y>=top && y<=top+h;
  const bridgeAt = ([x,y,w,h,dx,dy,period],time) => {
    const shift = Math.sin(time * Math.PI * 2 / period);
    return [x+dx*shift,y+dy*shift,w,h];
  };
  const speed = ball => Math.hypot(ball.vx,ball.vy);

  function boxBounce(ball,box) {
    const [x,y,w,h] = box;
    const nearestX = Math.max(x,Math.min(ball.x,x+w));
    const nearestY = Math.max(y,Math.min(ball.y,y+h));
    let dx = ball.x-nearestX, dy = ball.y-nearestY;
    let distance = Math.hypot(dx,dy);
    if (distance >= radius) return;
    if (distance < .00001) {
      const sides = [[ball.x-x,-1,0],[x+w-ball.x,1,0],[ball.y-y,0,-1],[y+h-ball.y,0,1]];
      const [depth,nx,ny] = sides.reduce((nearest,side)=>side[0]<nearest[0] ? side : nearest);
      dx = nx; dy = ny; distance = 1;
      ball.x += nx*(depth+radius);
      ball.y += ny*(depth+radius);
    } else {
      ball.x += dx/distance*(radius-distance);
      ball.y += dy/distance*(radius-distance);
    }
    reflect(ball,dx/distance,dy/distance,.69);
  }

  function reflect(ball,nx,ny,bounce) {
    const component = ball.vx*nx + ball.vy*ny;
    if (component < 0) {
      ball.vx -= (1+bounce)*component*nx;
      ball.vy -= (1+bounce)*component*ny;
    }
  }

  function spinnerBounce(ball,[x,y,length,rotation],time) {
    const angle = time*rotation;
    const ax = Math.cos(angle), ay = Math.sin(angle);
    const point = Math.max(-length,Math.min(length,(ball.x-x)*ax+(ball.y-y)*ay));
    const dx = ball.x-x-ax*point, dy = ball.y-y-ay*point;
    const gap = Math.hypot(dx,dy);
    if (gap >= radius+.11) return;
    const nx = gap > .00001 ? dx/gap : -ay, ny = gap > .00001 ? dy/gap : ax;
    ball.x += nx*(radius+.11-gap); ball.y += ny*(radius+.11-gap);
    reflect(ball,nx,ny,.8);
    const push = Math.min(3,Math.abs(rotation*point));
    ball.vx += nx*push; ball.vy += ny*push;
  }

  function step(ball,hole,dt,time) {
    ball.x += ball.vx*dt;
    ball.y += ball.vy*dt;
    if (ball.x < 1+radius || ball.x > 17-radius) {
      ball.x = Math.max(1+radius,Math.min(17-radius,ball.x));
      ball.vx *= -.72;
    }
    if (ball.y < 1+radius || ball.y > 11-radius) {
      ball.y = Math.max(1+radius,Math.min(11-radius,ball.y));
      ball.vy *= -.72;
    }
    for (const wall of hole.walls) boxBounce(ball,wall);
    for (const spinner of hole.spinners || []) spinnerBounce(ball,spinner,time);
    const water = hole.water?.some(area=>within(ball.x,ball.y,area));
    if (water && !hole.bridges?.some(bridge=>within(ball.x,ball.y,bridgeAt(bridge,time)))) return 'water';

    const sand = hole.sand?.some(area=>within(ball.x,ball.y,area));
    const drag = Math.exp(-(sand ? 2.6 : 1.12)*dt);
    ball.vx *= drag; ball.vy *= drag;
    for (const [x,y,w,h,dx,dy] of hole.ramps || []) {
      if (within(ball.x,ball.y,[x,y,w,h]) && speed(ball) > .18) {
        ball.vx += dx*1.35*dt; ball.vy += dy*1.35*dt;
      }
    }
    const velocity = speed(ball);
    const distance = Math.hypot(ball.x-hole.cup[0],ball.y-hole.cup[1]);
    if ((distance < .27 && velocity < 3) || (distance < .16 && velocity < (hole.captureSpeed || 3))) return 'hole';
    if (velocity < .1) {
      ball.vx = 0; ball.vy = 0;
      return 'stop';
    }
    return 'moving';
  }

  function launch(x,y,angle,power) {
    const pace = Math.max(1.2, Math.min(100,power)*.23);
    return {x,y,vx:Math.cos(angle)*pace,vy:Math.sin(angle)*pace};
  }

  return {radius, bridgeAt, step, launch};
})();
