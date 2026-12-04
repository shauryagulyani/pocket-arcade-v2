import { MathUtils } from './vendor/three/three.module.js';
import { CROUCH_SPEED, SPRINT_SPEED, WALK_SPEED } from './physics.js';

export function createAnimator(rig) {
  let initialized = false, phase = 0, gait = 0, crouch = 0, air = 0, drive = 0, blueprint = 0, grip = 0;
  const { root, body, head, hips, knees, ankles, shoulders, elbows } = rig;

  function update(player, dt, building = false, time = 0) {
    const damp = (from, to, rate = 15) => MathUtils.damp(from, to, rate, dt);
    const vx = player.vx || 0, vy = player.vy || 0;
    const speed = Math.hypot(vx, vy);
    const travel = Math.atan2(vx, vy);
    const age = player.action ? time - player.action.at : Infinity;
    const swing = !building && player.slot === 1 && player.action?.kind === 'harvest' && age < .42 ?
      Math.sin(age / .42 * Math.PI) : 0;
    const pop = !building && player.slot > 1 && player.action?.kind === 'paint' ?
      Math.max(0, 1 - age / .20) : 0;
    const aim = building || player.slot > 1 || swing > .02;
    const yaw = Math.PI - (speed > .24 && !aim ? travel : player.a);
    const turn = Math.atan2(Math.sin(yaw - root.rotation.y), Math.cos(yaw - root.rotation.y));
    root.rotation.y = initialized ? root.rotation.y + damp(0, turn, player.ground ? 16 : 8) : yaw;
    initialized = true;

    const boost = MathUtils.smoothstep(speed, WALK_SPEED, SPRINT_SPEED);
    const stride = MathUtils.smoothstep(speed, .12, player.crouched ? CROUCH_SPEED : WALK_SPEED);
    gait = damp(gait, stride);
    crouch = damp(crouch, Number(!!player.crouched), 14);
    air = damp(air, Number(!player.ground), 17);
    drive = damp(drive, boost, 10);
    blueprint = damp(blueprint, Number(building), 18);
    grip = damp(grip, building ? 0 : player.slot === 1 ? .44 : player.slot > 1 ? 1 : 0, 16);
    phase = (phase + dt * speed * MathUtils.lerp(2.55, 1.75, drive)) % (Math.PI * 2);
    const airborne = MathUtils.clamp((player.v || 0) / 8, -1, 1);
    const landing = Math.min(1, (player.landing || 0) * 7);
    const cycle = Math.sin(phase);
    const strideAngle = gait * (.62 + .31 * drive) * (1 - air) * (1 - .52 * crouch);
    const breathing = Math.sin(time * 2.75) * (1 - .74*gait) * (1-air);
    const tilt = gait * (.09 + .22 * drive) + crouch * .31;
    body.rotation.x = tilt + landing * .20 + swing * .15;
    body.rotation.z = .045 * cycle * gait * (1-air) + breathing * .014;
    head.rotation.x = -.58 * body.rotation.x;
    const lookDifference = Math.atan2(Math.sin(player.a - travel), Math.cos(player.a - travel));
    head.rotation.y = damp(head.rotation.y, speed > .24 && !aim ? MathUtils.clamp(-lookDifference, -.60, .60) : 0);
    body.position.y = .94 + breathing*.010 - .39 * crouch - .11 * landing - .055 * gait * Math.abs(cycle) * (1 - air);
    body.position.z = -.085 * crouch;
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? 1 : -1;
      const stride = cycle * sign;
      const trailing = Math.max(0, stride);
      hips[i].rotation.x = stride * strideAngle - crouch * .94 - landing * .33
        - air * (.28 + .32 * airborne + .20 * sign);
      knees[i].rotation.x = trailing * strideAngle * 1.35 + crouch * 1.49 + landing * .56
        + air * (.52 + .21 * airborne + .23 * sign);
      ankles[i].rotation.x = -.56 * hips[i].rotation.x - .62 * knees[i].rotation.x;
      const armSwing = -stride * strideAngle * .88 - crouch * .25 - air * (.48 + .18 * airborne);
      const holding = i === 1 ? grip : grip * .45;
      shoulders[i].rotation.x = MathUtils.lerp(MathUtils.lerp(armSwing, -.91, holding), -.69, blueprint)
        - (i === 1 ? 1.56 * swing - .17 * pop : .27 * swing);
      shoulders[i].rotation.z = sign * MathUtils.lerp(.085 + air * .19, -.24, blueprint) + (i === 1 ? .28 * swing : 0);
      const elbow = -.19 - .77 * drive * gait - .31 * crouch - air * .25;
      elbows[i].rotation.x = MathUtils.lerp(MathUtils.lerp(elbow, -.68, holding), -.72, blueprint)
        - (i === 1 ? .52 * swing + .35 * pop : 0);
    }
  }

  function reset() {
    initialized = false;
    phase = gait = crouch = air = drive = blueprint = grip = 0;
  }
  return { update, reset };
}
