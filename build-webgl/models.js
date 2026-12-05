import * as THREE from './vendor/three/three.module.js';

const TWO_PI = Math.PI * 2;

function mesh(parent, geometry, material, x, y, z, scale) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  if (scale) part.scale.set(...scale);
  parent.add(part);
  return part;
}

export function createModels(own) {
  const sphere = own(new THREE.SphereGeometry(1, 14, 10));
  const cube = own(new THREE.BoxGeometry(1, 1, 1));
  const gem = own(new THREE.OctahedronGeometry(1));
  const ring = own(new THREE.TorusGeometry(.34, .023, 6, 28).rotateX(-Math.PI / 2));
  const makeMat = (color, roughness = .85, extra = {}) => own(new THREE.MeshStandardMaterial({
    color, roughness, ...extra
  }));

  const base = makeMat('#23404c');
  const fabric = makeMat('#4b5f62');
  const boot = makeMat('#182935');
  const plating = makeMat('#a3b5a6', .65);
  const visor = makeMat('#163d55', .23, { metalness: .29 });
  const gold = makeMat('#f9d47e', .39, { emissive: '#9e5a17', emissiveIntensity: .45 });
  const teamColors = ['#ed9c53', '#5cd4d6'];
  const armor = teamColors.map(color => makeMat(color, .48));
  const energy = teamColors.map(color => makeMat(color, .42, { emissive: color, emissiveIntensity: .46 }));

  function character(team) {
    const avatar = new THREE.Group();
    const suit = own(armor[team].clone());
    const joint = (parent, name, x, y, z) => {
      const group = new THREE.Group();
      group.name = name;
      group.position.set(x, y, z);
      parent.add(group);
      return group;
    };
    const dome = (parent, mat, x, y, z, sx, sy, sz) => mesh(parent, sphere, mat, x, y, z, [sx, sy, sz]);
    const detail = (parent, mat, x, y, z, sx, sy, sz) => mesh(parent, cube, mat, x, y, z, [sx, sy, sz]);
    const body = joint(avatar, 'body', 0, .94, 0);
    const head = joint(body, 'head', 0, .65, 0);
    const hips = [], knees = [], ankles = [], shoulders = [], elbows = [];

    dome(body, base, 0, -.02, 0, .264, .162, .177);
    dome(body, fabric, 0, .285, 0, .288, .327, .195);
    dome(body, suit, 0, .384, .085, .288, .182, .154);
    dome(body, base, 0, .578, 0, .109, .114, .112);
    dome(head, suit, 0, .104, .002, .203, .224, .197);
    dome(head, visor, 0, .126, .108, .187, .091, .116);
    dome(head, plating, 0, .007, .115, .147, .067, .107);
    dome(head, fabric, 0, -.058, -.009, .169, .061, .145);
    detail(body, fabric, -.064, .282, .173, .045, .34, .032).rotation.z = -.43;
    detail(body, fabric, .064, .282, .173, .045, .34, .032).rotation.z = -.43;
    detail(head, energy[team], 0, .181, .206, .16, .014, .025);
    detail(body, suit, .095, .450, .234, .13, .05, .022).rotation.z = -.22;
    detail(body, plating, 0, .135, .166, .29, .069, .06);

    for (const side of [-1, 1]) {
      const suffix = side < 0 ? 'left' : 'right';
      const hip = joint(body, 'hip-' + suffix, side * .155, -.035, 0);
      const knee = joint(hip, 'knee-' + suffix, 0, -.39, 0);
      const ankle = joint(knee, 'ankle-' + suffix, 0, -.405, -.025);
      const shoulder = joint(body, 'shoulder-' + suffix, side * .31, .435, 0);
      const elbow = joint(shoulder, 'elbow-' + suffix, side * .057, -.246, 0);
      hips.push(hip);
      knees.push(knee);
      ankles.push(ankle);
      shoulders.push(shoulder);
      elbows.push(elbow);
      dome(hip, fabric, 0, -.177, 0, .132, .245, .143);
      detail(hip, plating, side*.102, -.19, .016, .074, .115, .13).rotation.z=side*.13;
      detail(knee, fabric, 0, -.25, .076, .13, .078, .062);
      dome(knee, plating, 0, .012, .087, .101, .095, .061);
      dome(knee, base, 0, -.193, -.022, .098, .217, .105);
      dome(ankle, boot, 0, -.052, .065, .113, .078, .176);
      dome(shoulder, suit, 0, -.02, 0, .141, .132, .141);
      dome(shoulder, fabric, side * .04, -.143, 0, .083, .145, .088);
      dome(elbow, base, 0, -.095, 0, .082, .138, .087);
      dome(elbow, plating, side * .027, -.106, .061, .074, .100, .044);
      dome(elbow, boot, 0, -.225, .005, .068, .074, .065);
      joint(elbow, 'hand-' + suffix + '-socket', 0, -.23, .065);
      dome(head, base, side * .193, .099, -.008, .034, .075, .078);
      detail(ankle, fabric, 0, -.112, .065, .211, .032, .27);
      detail(ankle, plating, 0, -.046, .19, .13, .035, .056);
      detail(body, plating, side * .166, .327, -.178, .041, .348, .063).rotation.z = side * -.1;
    }

    dome(body, boot, 0, .295, -.202, .221, .255, .109);
    dome(body, plating, 0, .322, -.272, .168, .187, .063);
    detail(body, base, 0, .31, -.334, .19, .126, .016);
    for (let i = -1; i <= 1; i++) {
      detail(body, energy[team], i * .041, .31, -.348, .023, .059, .012).rotation.z = -.38;
    }
    detail(body, energy[team], 0, .411, .228, .092, .034, .012);
    avatar.scale.set(.72, .92, .85);
    avatar.traverse(part => { if (part.isMesh) part.castShadow = true; });
    return { root: avatar, body, head, hips, knees, ankles, shoulders, elbows, skin: color => suit.color.set(color) };
  }

  function crystal() {
    const group = new THREE.Group();
    mesh(group, gem, gold, 0, 0, 0, [.26, .53, .26]);
    mesh(group, ring, gold, 0, 0, 0);
    return group;
  }

  return { character, crystal,
    bob: (time, phase) => .12 * Math.sin(time * TWO_PI / 2 + phase) };
}
