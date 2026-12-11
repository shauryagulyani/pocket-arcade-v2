import * as THREE from './vendor/three/three.module.js';

export const DEFAULT_PITCH = .20;
export const limitPitch = pitch => THREE.MathUtils.clamp(pitch, -.36, .83);

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, .065, 290);
  const focus = new THREE.Vector3();
  const viewTarget = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const side = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const preferredOffset = new THREE.Vector3();
  const oppositeOffset = new THREE.Vector3();
  const damp = THREE.MathUtils.damp;
  let height, stance = 0, sprint = 0, distance, shoulderSide = 1;

  function update(player, look, dt, physics, prefs = {}) {
    const { steadyCamera = false, cameraFov = 58, cameraDistance = 5.17, cameraSmoothing = true } = prefs;
    stance = damp(stance, Number(!!player.crouched), 12, dt);
    sprint = damp(sprint, Number(!!player.sprinting && !steadyCamera), 7, dt);
    const floorHeight = player.h + 1.52 - stance * .54;
    height = !cameraSmoothing || height === undefined ? floorHeight : damp(height, floorHeight, 14, dt);
    height = THREE.MathUtils.clamp(height, floorHeight - .22, floorHeight + .22);
    focus.set(player.x, height, -player.y);
    forward.set(Math.sin(look.yaw), 0, -Math.cos(look.yaw));
    side.set(Math.cos(look.yaw), 0, Math.sin(look.yaw));
    const length = cameraDistance + .94 * sprint - .55 * stance;
    const shoulder = 1.13 - .21 * stance;
    const back = -length * Math.cos(look.pitch);
    const rise = length * Math.sin(look.pitch);
    const preferredReach = Math.hypot(length, shoulder);
    preferredOffset.copy(forward).multiplyScalar(back).addScaledVector(side, shoulder);
    preferredOffset.y = rise;
    preferredOffset.divideScalar(preferredReach);
    const preferred = physics.cameraClearance(focus, preferredOffset, preferredReach);
    let other = null;
    if (preferred < preferredReach * .83) {
      oppositeOffset.copy(preferredOffset).addScaledVector(side, -2 * shoulder / preferredReach);
      other = physics.cameraClearance(focus, oppositeOffset, preferredReach);
    }
    const desired=other!==null && other>preferred+.6?-1:1;
    shoulderSide=cameraSmoothing?damp(shoulderSide,desired,10,dt):desired;
    if(Math.abs(shoulderSide-desired)<.001) shoulderSide=desired;
    const reach = Math.hypot(length, shoulder * shoulderSide);
    offset.copy(preferredOffset).multiplyScalar(preferredReach).addScaledVector(side, shoulder * (shoulderSide - 1)).divideScalar(reach);
    const clearance=shoulderSide===1 ? preferred : shoulderSide===-1 && other!==null
      ? other : physics.cameraClearance(focus,offset,reach);
    distance = !cameraSmoothing || distance === undefined ? clearance : Math.min(clearance, damp(distance, reach, 8, dt));
    camera.position.copy(focus).addScaledVector(offset, distance);
    viewTarget.copy(camera.position).addScaledVector(forward, 8);
    viewTarget.y -= Math.tan(look.pitch) * 8;
    camera.lookAt(viewTarget);
    const fov = cameraFov + 6 * sprint - 2 * stance;
    if (Math.abs(camera.fov - fov) > .025) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    return distance;
  }

  function reset() {
    height = distance = undefined;
    sprint = stance = 0;
    shoulderSide = 1;
  }

  return { camera, update, reset };
}
