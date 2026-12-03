
import * as THREE from './vendor/three/three.module.js';
import { ITEMS } from './items.js';
import { TOOLS } from './settings.js';

const resourceColors = ['#e0a35d', '#f18168', '#82d8e4'];

export function createArcadeProps(own) {
  const ball = own(new THREE.IcosahedronGeometry(1, 1));
  const cube = own(new THREE.BoxGeometry(1, 1, 1));
  const tube = own(new THREE.CylinderGeometry(1, 1, 1, 10));
  const ring = own(new THREE.TorusGeometry(1, .15, 6, 16));
  const glow = color => own(new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: .55, roughness: .55
  }));
  const colors = ITEMS.map(item => glow(item.color));
  const tools = TOOLS.map(([,color]) => glow(color));
  const deposits = resourceColors.map(glow);
  const dark = own(new THREE.MeshStandardMaterial({ color: '#253a48', roughness: .73 }));
  const shell = own(new THREE.MeshStandardMaterial({ color: '#ededda', roughness: .55 }));
  const base = own(new THREE.MeshStandardMaterial({ color: '#526873', roughness: .95 }));
  const alloy = own(new THREE.MeshStandardMaterial({color:'#647f89',metalness:.48,roughness:.42}));
  const prism = own(new THREE.CylinderGeometry(.86,1,1,6));
  const fin = own(new THREE.OctahedronGeometry(1));
  const pixelColors = ITEMS.map(item => new THREE.Color(item.color));
  const harvestColors = resourceColors.map(color => new THREE.Color(color));

  function part(group, shape, material, position, scale) {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    group.add(mesh);
    return mesh;
  }

  function resource(material) {
    const group = new THREE.Group();
    part(group, ball, base, [0, .11, 0], [.62, .18, .52]);
    const tint = deposits[material];
    if (material === 0) {
      for (const [x, y, z] of [[-.21, .28, 0], [.2, .27, .02], [0, .59, -.04]]) {
        part(group, tube, tint, [x, y, z], [.21, .77, .21]).rotation.x = Math.PI / 2;
        part(group, ball, shell, [x, y, z + .38], [.164, .16, .035]);
      }
    } else if (material === 1) {
      for (const [x, y, z, angle] of [[-.23, .27, 0, .12], [.23, .26, 0, -.18], [0, .51, -.10, .25], [-.03, .75, -.12, -.14]]) {
        part(group, cube, tint, [x, y, z], [.50, .21, .34]).rotation.y = angle;
      }
    } else {
      part(group, ball, tint, [-.18, .46, .04], [.29, .52, .28]).rotation.z = -.38;
      part(group, ball, tint, [.19, .65, -.06], [.23, .65, .26]).rotation.z = .28;
      part(group, ring, shell, [.17, .44, .19], [.20, .20, .25]).rotation.x = .11;
    }
    group.children.forEach(mesh => { mesh.castShadow = true; });
    return group;
  }

  function item(slot, appearance = 0) {
    const group = new THREE.Group();
    const tint = slot === 1 ? tools[appearance] : colors[slot - 1];
    if (slot === 1) {
      part(group, tube, dark, [0, .06, .19], [.036, .50, .036]).rotation.x = -.47;
      part(group, appearance === 1 ? cube : ball, tint, [0, .28, .065], [.11, .077, appearance === 2 ? .19 : .145]).rotation.x = appearance === 2 ? -.3 : 0;
      part(group, ring, shell, [0, .30, .08], [.116, .11, .18]).rotation.y = Math.PI / 2;
      part(group, tube, tint, [0, -.16, .30], [.043, .10, .043]).rotation.x = -.47;
    } else {
      part(group,cube,dark,[0,-.09,.085],[.084,.20,.12]).rotation.x=-.25;
      part(group,cube,alloy,[0,.013,.18],[.19,.15,.29]);
      part(group,cube,dark,[0,-.035,.245],[.185,.042,.26]);
      part(group,cube,shell,[0,.099,.12],[.149,.039,.20]);
      switch(slot){
        case 2:
          part(group,prism,alloy,[0,.034,.325],[.104,.24,.104]).rotation.x=Math.PI/2;
          part(group,fin,tint,[0,.042,.456],[.074,.068,.087]).rotation.z=.33;
          part(group,cube,tint,[0,.113,.18],[.053,.025,.14]);
          break;
        case 3:
          part(group,ball,tint,[0,.105,.29],[.155,.149,.157]);
          for (const x of [-.12,.12]) part(group,ring,shell,[x,.089,.29],[.115,.115,.085]).rotation.y=Math.PI/2;
          part(group,ring,alloy,[0,.038,.40],[.098,.098,.105]);
          break;
        case 4:
          for(const x of [-.108,0,.108]){
            part(group,prism,alloy,[x,.044,.33],[.061,.22,.061]).rotation.x=Math.PI/2;
            part(group,ring,tint,[x,.044,.43],[.047,.047,.06]);
          }
          part(group,cube,shell,[0,.124,.24],[.28,.039,.084]);
          break;
        case 5:
          part(group,cube,alloy,[0,.046,.34],[.112,.113,.40]);
          for(const x of [-.073,.073]) part(group,cube,tint,[x,.075,.331],[.028,.025,.35]);
          part(group,fin,shell,[0,.044,.55],[.105,.093,.086]);
          break;
        default:
          part(group,prism,dark,[0,.064,.26],[.143,.26,.143]).rotation.x=Math.PI/2;
          for(const x of [-.142,.142]) part(group,fin,alloy,[x,.045,.29],[.09,.096,.21]);
          part(group,ring,tint,[0,.066,.40],[.118,.118,.085]);
          part(group,ball,tint,[0,.063,.43],[.071,.071,.086]);
      }
    }
    return group;
  }

  function projectile() {
    return new THREE.Mesh(ball, colors[1]);
  }

  function poseProjectile(mesh, shot, time) {
    mesh.material = colors[shot.slot - 1];
    mesh.position.set(shot.x, shot.h, -shot.y);
    mesh.scale.setScalar(shot.size);
    mesh.rotation.set(time * 5, time * 7, 0);
  }

  function particles() {
    const limit = 28 * 10;
    const position = new Float32Array(limit * 3);
    const color = new Float32Array(limit * 3);
    const geometry = own(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    const material = own(new THREE.PointsMaterial({ size: .12, vertexColors: true, transparent: true, opacity: .92, depthWrite: false }));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;

    let previousTime, previousCount = 0;
    function update(events, time) {
      if (!events.length && !previousCount || time === previousTime && events.length === previousCount) return;
      previousTime = time;
      previousCount = events.length;
      let n = 0;
      for (const fx of events) {
        const elapsed = time - fx.at;
        const tint = fx.kind === 'harvest' ? harvestColors[fx.material] : pixelColors[fx.material - 1];
        const fade = Math.max(.15, 1 - elapsed / .56);
        const splash = fx.kind === 'tag' ? 2.5 : 1.45;
        for (let i = 0; i < 10; i++, n += 3) {
          const angle = i * 2.399 + fx.x;
          const spread = elapsed * splash * (.62 + (i % 3) * .23);
          position[n] = fx.x + Math.sin(angle) * spread;
          position[n + 1] = fx.h + elapsed * (1.25 + (i % 4) * .54 - elapsed * 3.2);
          position[n + 2] = -fx.y + Math.cos(angle) * spread;
          color[n] = tint.r * fade;
          color[n + 1] = tint.g * fade;
          color[n + 2] = tint.b * fade;
        }
      }
      geometry.setDrawRange(0, n / 3);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
    }
    return { points, update };
  }

  return { resource, item, projectile, poseProjectile, particles };
}
