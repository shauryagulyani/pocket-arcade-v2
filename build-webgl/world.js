import * as THREE from './vendor/three/three.module.js';

export const ARENA_SIZE = 56;

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function sky(scene, own) {
  const dome = new THREE.Mesh(own(new THREE.SphereGeometry(225, 32, 16)), own(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: new THREE.Vector3(-0.55, 0.47, -0.72).normalize() } },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sun;
      varying vec3 direction;
      void main() {
        vec3 ray = normalize(direction);
        vec3 skyColor = mix(vec3(.48, .75, .94), vec3(.025, .26, .62),
          smoothstep(-.13, .53, ray.y));
        float light = max(dot(ray, sun), 0.0);
        skyColor += vec3(.46, .28, .13) * pow(light, 18.0);
        skyColor = mix(skyColor, vec3(2.5, 2.1, 1.5), smoothstep(.9991, .9996, light));
        gl_FragColor = vec4(skyColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })));
  dome.position.set(28, 0, -28);
  dome.renderOrder = -2;
  scene.add(dome);

  const cloudMap = own(texture(128, (ctx, size) => {
    const rng = random(70);
    for (let i = 0; i < 25; i++) {
      const x = 18 + rng() * 94, y = 47 + rng() * 34, radius = 10 + rng() * 13;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(255,255,255,.72)');
      gradient.addColorStop(.6, 'rgba(255,255,255,.27)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
  }));
  const cloud = own(new THREE.SpriteMaterial({ map: cloudMap, fog: false, depthWrite: false, opacity: .85 }));
  const rng = random(109), clouds = [];
  for (let i = 0; i < 16; i++) {
    const azimuth = i * Math.PI / 8;
    const distance = 62 + rng() * 76;
    const sprite = new THREE.Sprite(cloud);
    sprite.position.set(28 + Math.cos(azimuth) * distance, 18 + rng() * 21, -28 + Math.sin(azimuth) * distance);
    sprite.scale.set(16 + rng() * 28, 8 + rng() * 8, 1);
    clouds.push({ sprite, x: sprite.position.x, z: sprite.position.z });
    scene.add(sprite);
  }
  return { dome, clouds };
}

const peaks = [
  [-41, -86, 32, 38], [-10, -112, 31, 39], [15, -110, 36, 39],
  [42, -113, 31, 37], [64, -92, 25, 33], [92, -79, 31, 32],
  [106, -43, 24, 39], [-64, -34, 27, 38], [86, 12, 23, 28], [12, 42, 26, 36]
];

function terrainHeight(x, z) {
  const edge = Math.max(-x, x - ARENA_SIZE, z, -z - ARENA_SIZE);
  if (edge <= 0) return 0;
  const slope = Math.min(1, edge / 12);
  const hills = .85 * Math.sin(x * .21 + z * .12) + .53 * Math.sin(z * .31 - x * .16);
  let ridge = 0;
  for (const [px, pz, height, radius] of peaks) {
    const d = Math.hypot(x - px, (z - pz) * 1.12);
    ridge = Math.max(ridge, height * Math.pow(Math.max(0, 1 - d / radius), 1.35));
  }
  return slope * (hills - 1.6 + ridge * (.88 + .18 * Math.sin(x * .49 + z * .18)));
}

function terrain(scene, own) {
  const geometry = own(new THREE.PlaneGeometry(236, 236, 118, 118).rotateX(-Math.PI / 2));
  geometry.translate(28, 0, -28);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = [];
  const green = new THREE.Color('#648245'), lime = new THREE.Color('#87974d');
  const slate = new THREE.Color('#52747a'), high = new THREE.Color('#c7d5ce');
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const y = terrainHeight(x, z);
    position.setY(i, y);
    uv.setXY(i, x / 4, z / 4);
    const shade = .48 + .19 * Math.sin(x * .39 + z * .35) + .16 * Math.sin(z * .57);
    color.copy(green).lerp(lime, shade);
    if (y > 2) color.lerp(slate, THREE.MathUtils.smoothstep(y, 2, 12));
    if (y > 17) color.lerp(high, THREE.MathUtils.smoothstep(y, 17, 34));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const turf = own(texture(128, (ctx, size) => {
    const rng = random(9);
    ctx.fillStyle = '#ededdf';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 6800; i++) {
      const shade = 189 + Math.floor(rng() * 64);
      ctx.fillStyle = `rgb(${shade},${shade},${shade - 11})`;
      ctx.fillRect(rng() * size, rng() * size, .6 + rng() * 2, .8 + rng() * 3);
    }
  }));
  turf.wrapS = turf.wrapT = THREE.RepeatWrapping;
  turf.anisotropy = 4;
  const ground = new THREE.Mesh(geometry, own(new THREE.MeshLambertMaterial({ map: turf, vertexColors: true })));
  ground.receiveShadow = true;
  scene.add(ground);

  const lake = new THREE.Mesh(own(new THREE.CircleGeometry(33, 64).rotateX(-Math.PI / 2)),
    own(new THREE.MeshPhongMaterial({ color: '#398b92', specular: '#b7e3da', shininess: 25 })));
  lake.scale.x = .75;
  lake.position.set(-27, -.55, -36);
  scene.add(lake);
}

function plantDetails(scene, own) {
  const rng = random(8045);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const foliage = own(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const trunk = own(new THREE.MeshLambertMaterial({ color: '#765844' }));
  const needles = new THREE.InstancedMesh(own(new THREE.ConeGeometry(1, 1, 7)), foliage, 216);
  const stems = new THREE.InstancedMesh(own(new THREE.CylinderGeometry(.062, .13, 1, 6)), trunk, 72);
  const trees = [];
  for (let i = 0; i < 72; i++) {
    const side = i % 4, along = -10 + rng() * 79, offset = 2 + rng() * 18;
    const x = side < 2 ? along : side === 2 ? -offset : 56 + offset;
    const z = side >= 2 ? -along : side === 0 ? -56 - offset : offset;
    if (x < -6 && z < -5 && z > -65 && terrainHeight(x, z) < -.55) continue;
    trees.push([x, z, 2.3 + rng() * 4.6]);
  }
  trees.forEach(([x, z, height], i) => {
    const y = terrainHeight(x, z);
    transform.rotation.set(0, rng() * 6.28, 0);
    transform.position.set(x, y + height * .32, z);
    transform.scale.set(height * .37, height * .64, height * .37);
    transform.updateMatrix();
    stems.setMatrixAt(i, transform.matrix);
    for (let tier = 0; tier < 3; tier++) {
      const wide = height * (.30 - tier * .056);
      transform.position.set(x, y + height * (.47 + tier * .17), z);
      transform.scale.set(wide, height * (.66 - tier * .12), wide);
      transform.updateMatrix();
      needles.setMatrixAt(3 * i + tier, transform.matrix);
      color.setHSL(.365 + rng() * .035, .22 + rng() * .14, .24 + tier * .07 + rng() * .06);
      needles.setColorAt(3 * i + tier, color);
    }
  });
  stems.count = trees.length;
  needles.count = trees.length * 3;
  needles.castShadow = stems.castShadow = true;
  scene.add(stems, needles);

  const rocks = new THREE.InstancedMesh(own(new THREE.IcosahedronGeometry(1, 0)), foliage, 72);
  for (let i = 0; i < rocks.count; i++) {
    const [tx, tz] = trees[(i * 7) % trees.length];
    const x = tx + (rng() - .5) * 6, z = tz + (rng() - .5) * 6;
    const size = .2 + rng() * 1.12;
    transform.position.set(x, terrainHeight(x, z) + size * .20, z);
    transform.rotation.set(rng(), rng() * 6, rng());
    transform.scale.set(size, size * .56, size * .84);
    transform.updateMatrix();
    rocks.setMatrixAt(i, transform.matrix);
    color.setHSL(.12 + rng() * .28, .07 + rng() * .09, .30 + rng() * .23);
    rocks.setColorAt(i, color);
  }
  scene.add(rocks);

  const blade = own(new THREE.ConeGeometry(1, 1, 3));
  const grassMat = own(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  const clock = { value: 0 };
  grassMat.onBeforeCompile = shader => {
    shader.uniforms.grassClock = clock;
    shader.vertexShader = 'uniform float grassClock;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      transformed.x += .22 * (sin(grassClock * 1.7 + dot(instanceMatrix[3].xz,vec2(.46,.26))) -
        sin(dot(instanceMatrix[3].xz,vec2(.46,.26)))) * max(0.,position.y+.5);
      #endif`);
  };
  const grass = new THREE.InstancedMesh(blade, grassMat, 2850);
  for (let i = 0; i < grass.count; i++) {
    const x = rng() * 60 - 2, z = 2 - rng() * 60;
    const size = .052 + rng() * .14;
    transform.position.set(x, terrainHeight(x, z) + size * .38, z);
    transform.rotation.set((rng() - .5) * .85, rng() * 6.28, (rng() - .5) * .65);
    transform.scale.set(size * .30, size, size * .12);
    transform.updateMatrix();
    grass.setMatrixAt(i, transform.matrix);
    color.setHSL(.24 + rng() * .070, .29, .26 + rng() * .18);
    grass.setColorAt(i, color);
  }
  scene.add(grass);
  return clock;
}

export function createWorld(scene, own) {
  scene.fog = new THREE.FogExp2('#a8d0e1', .0115);
  const { dome, clouds } = sky(scene, own);
  const alpine = new THREE.Group(), island = new THREE.Group(), course = new THREE.Group();
  scene.add(alpine,island,course);
  terrain(alpine, own);
  const grassClock = plantDetails(alpine, own);
  const mesh = (group, geometry, color, x, y, z) => {
    const object = new THREE.Mesh(own(geometry),own(new THREE.MeshLambertMaterial({ color })));
    object.position.set(x,y,z);
    object.receiveShadow = true;
    group.add(object);
    return object;
  };
  const sea = mesh(island,new THREE.PlaneGeometry(450,450).rotateX(-Math.PI/2),'#3c9fad',28,-.58,-28);
  const sand = mesh(island,new THREE.BoxGeometry(63,.38,63),'#e3c48d',28,-.22,-28);
  mesh(island,new THREE.PlaneGeometry(56.08,56.08).rotateX(-Math.PI/2),'#769c65',28,0,-28);
  const lines = new THREE.GridHelper(56,14,'#84beab','#8cab7d');
  lines.position.set(28,.009,-28);
  own(lines.geometry); own(lines.material);
  island.add(lines);
  const rock = own(new THREE.DodecahedronGeometry(1,0));
  const coastMat = own(new THREE.MeshLambertMaterial({ color:'#88999c' }));
  const palms = own(new THREE.CylinderGeometry(.13,.24,3.3,7));
  const leaves = own(new THREE.SphereGeometry(1,8,5));
  const bark = own(new THREE.MeshLambertMaterial({color:'#ad8261'}));
  const palmGreen = own(new THREE.MeshLambertMaterial({color:'#5d9869'}));
  for (let i=0;i<14;i++) {
    const side=i%4, offset=3+(i*17)%48;
    const x=side<2 ? (side ? 57.4 : -1.4) : offset;
    const z=side>=2 ? (side===3 ? -57.4 : 1.4) : -offset;
    const cliff=new THREE.Mesh(rock,coastMat);
    cliff.position.set(x,-.04,z);
    cliff.scale.set(1+(i%3)*.33,.58,1.23);
    cliff.rotation.y=i*2.38;
    island.add(cliff);
    if (i%2) continue;
    const stem=new THREE.Mesh(palms,bark);
    stem.position.set(x,1.48,z);
    stem.rotation.z=.12*Math.sin(i);
    stem.castShadow=true;
    island.add(stem);
    for(let j=0;j<5;j++){
      const leaf=new THREE.Mesh(leaves,palmGreen), a=j*Math.PI*.4+i;
      leaf.position.set(x+.57*Math.cos(a),3.05,z+.57*Math.sin(a));
      leaf.rotation.y=-a;
      leaf.rotation.z=-.22;
      leaf.scale.set(.92,.19,.33);
      island.add(leaf);
    }
  }
  for(let i=0;i<7;i++){
    const tile=mesh(course,new THREE.PlaneGeometry(3.6,3.65).rotateX(-Math.PI/2),i%2?'#638b82':'#56807b',14,.012,-18-i*4);
    tile.material.transparent=true;
    tile.material.opacity=.46;
    mesh(course,new THREE.PlaneGeometry(.10,3.55).rotateX(-Math.PI/2),'#eecf8e',12.32,.02,-18-i*4);
  }
  let layout;
  function environment(name) {
    layout=name;
    alpine.visible=name!=='island';
    island.visible=name==='island';
    course.visible=name==='practice';
  }
  environment('alpine');
  scene.add(new THREE.HemisphereLight('#d3ebff', '#7d8467', 2.05));
  const sun = new THREE.DirectionalLight('#ffe1ae', 2.7);
  sun.position.set(-12, 39, -65);
  sun.target.position.set(28, 0, -28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -41, right: 41, top: 41, bottom: -41, near: 1, far: 115 });
  sun.shadow.bias = -.00015;
  sun.shadow.normalBias = .045;
  scene.add(sun, sun.target);
  return { sun, environment, animate(camera, time) {
    if(layout==='island') sea.material.color.setHSL(.513,.495,.405+Math.sin(time*.37)*.013);
    grassClock.value = time;
    dome.position.copy(camera.position);
    dome.scale.setScalar(camera.far / 240);
    for (const [i,{ sprite,x,z }] of clouds.entries()) {
      sprite.position.x = x + 4 * Math.sin(time * .078 + i);
      sprite.position.z = z + 3 * Math.cos(time * .06 + i);
    }
  } };
}
