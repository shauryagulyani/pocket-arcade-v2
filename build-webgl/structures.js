import * as THREE from './vendor/three/three.module.js';
import { FINISHES } from './settings.js';
import { LEVEL_HEIGHT, TILE_SIZE, removed, sections, thickness, topAt } from './building.js?v=8.3';

function texture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function wood(ctx) {
  const rng = random(411);
  const planks = ['#b7854c', '#c6965b', '#af7940', '#d0a163'];
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(i * 256 / 6);
    const width = Math.ceil(256 / 6);
    ctx.fillStyle = planks[i % planks.length];
    ctx.fillRect(x, 0, width, 256);
    for (let j = 0; j < 66; j++) {
      const line = x + rng() * (width - 2);
      ctx.strokeStyle = j % 2 ? '#56341828' : '#ffe3ac38';
      ctx.lineWidth = .35 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(line, 0);
      ctx.bezierCurveTo(line + rng() * 6, 70, line - rng() * 4, 185, line, 256);
      ctx.stroke();
    }
    ctx.fillStyle = '#593a24';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = '#f1c98f80';
    ctx.fillRect(x + 2, 0, 2, 256);
    ctx.strokeStyle = '#71472380';
    ctx.beginPath();
    const knotY = 38 + rng() * 165;
    ctx.ellipse(x + 18,knotY,3,11,-.12,0,Math.PI*2);
    ctx.stroke();
    for(const radius of [5,7]) {
      ctx.beginPath();ctx.ellipse(x+18,knotY,radius,radius*2.2,-.12,0,Math.PI*2);ctx.stroke();
    }
    ctx.fillStyle='#533721';
    ctx.fillRect(x+9,15,2,2);ctx.fillRect(x+width-9,241,2,2);
  }
}

function brick(ctx) {
  ctx.fillStyle = '#a8947b';
  ctx.fillRect(0, 0, 256, 256);
  const rng = random(79);
  const clay = ['#bc6b51', '#a65342', '#cf7b58', '#b96048', '#b97554'];
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 4; col++) {
      const x = col * 64 + (row % 2) * 32 + 2, y = row * 32 + 2;
      const material = clay[Math.floor(rng() * clay.length)];
      ctx.fillStyle = '#714638';
      ctx.fillRect(x, y, 60, 28);
      ctx.fillStyle = material;
      ctx.fillRect(x + 1, y + 1, 58, 24);
      ctx.fillStyle = '#ffe4bb54';
      ctx.fillRect(x + 2,y + 1,55,2);
      ctx.fillStyle='#753d302e';
      ctx.fillRect(x+3,y+19,54,3);
    }
  }
  for (let i = 0; i < 5700; i++) {
    ctx.fillStyle = i % 2 ? '#482a2924' : '#ffe7bd29';
    ctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1);
  }
}

function metal(ctx) {
  const rng = random(218);
  for (let i = 0; i < 4; i++) {
    const x = i * 64;
    const sheen = ctx.createLinearGradient(x, 0, x + 64, 0);
    sheen.addColorStop(0, '#334f59');
    sheen.addColorStop(.19, '#91a9ac');
    sheen.addColorStop(.67, '#6e9199');
    sheen.addColorStop(1, '#4c6b75');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, 0, 64, 256);
    ctx.fillStyle = '#233d48';
    ctx.fillRect(x, 0, 3, 256);
    for (let y = 16; y < 256; y += 32) {
      ctx.fillStyle = '#283f49';
      ctx.fillRect(x + 8, y, 5, 5);
      ctx.fillStyle = '#d2e1d9';
      ctx.fillRect(x+8,y,3,2);
      ctx.fillStyle='#deebe767';
      ctx.fillRect(x+21,y+18,20,1);ctx.fillRect(x+31,y+21,13,1);
    }
  }
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = i % 2 ? '#233d4922' : '#d3e6df22';
    ctx.fillRect(rng() * 256, rng() * 256, 1, 2 + rng() * 12);
  }
}

function buildGeometry(tile, parts, padding = 0) {
  const cx = (tile.x + .5) * TILE_SIZE, cy = (tile.y + .5) * TILE_SIZE, base = tile.l * LEVEL_HEIGHT;
  const positions = [], uv = [];
  function triangle(a, b, c, side) {
    for (const [x, y, h] of [a, b, c]) {
      positions.push(x - cx, h - base, cy - y);
      const u = side === 2 ? y : x;
      const v = side ? h : y;
      uv.push(u / 3, v / 2.25);
    }
  }
  const quad = (a, b, c, d, side) => {
    triangle(a, b, c, side);
    triangle(a, c, d, side);
  };
  for (const box of parts) {
    const dx = box.halfX + (tile.k === 1 && box.dx ? padding : 0);
    const dy = box.halfY + (tile.k === 1 && box.dy ? padding : 0);
    const x = box.x, y = box.y;
    const corners = [[x - dx, y - dy], [x + dx, y - dy], [x + dx, y + dy], [x - dx, y + dy]];
    const top = corners.map(([X, Y]) => [X, Y, topAt(box, X, Y) + (tile.k === 1 ? 0 : padding)]);
    const bottom = top.map(([X, Y, h]) => [X, Y, h - thickness(box) - (tile.k === 1 ? 0 : 2 * padding)]);
    // Each cone quadrant bends along the diagonal from the apex to its outer corner.
    const gap = tile.k === 4 && (box.index === 1 || box.index === 2) ? 1 : 0;
    const [a, b, c, d] = corners.map((_, i) => (i + gap) % 4);
    quad(top[a], top[b], top[c], top[d], 0);
    quad(bottom[d], bottom[c], bottom[b], bottom[a], 0);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(bottom[i], bottom[j], top[j], top[i], i % 2 ? 2 : 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function createConstructionModels(own) {
  const materials = [wood, brick, metal].map((draw, i) => own(new THREE.MeshStandardMaterial({
    map: own(texture(draw)), roughness: [.84, .93, .46][i], metalness: i === 2 ? .25 : 0
  })));
  const finishes = FINISHES.map(([,color]) => materials.map(material => {
    const paint = own(material.clone());
    paint.color.set(color);
    return paint;
  }));
  const hints = ['#55d6ff', '#ff645b','#e5fffa','#ffc632'].map(color => ({
    face: own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .31, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
    edge: own(new THREE.LineBasicMaterial({ color, transparent: true, opacity: .9 }))
  }));
  const editFace = ['#64e2ff', '#ff665c', '#fcf1b2', '#ffac81'].map(color => own(new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: .40, depthWrite: false, side: THREE.DoubleSide
  })));
  const editWire = own(new THREE.LineBasicMaterial({ color: '#cefbff', transparent: true, opacity: .87 }));
  const map = own(texture(ctx => {
    ctx.fillStyle = '#17698e';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#78d8f08c';
    ctx.lineWidth = 1;
    for (let i = 16; i < 250; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 10); ctx.lineTo(i, 246);
      ctx.moveTo(10, i); ctx.lineTo(246, i);
      ctx.stroke();
    }
    ctx.strokeStyle = '#dbfbff';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.strokeRect(39, 63, 162, 136);
    ctx.strokeRect(94, 113, 54, 86);
    ctx.beginPath();
    ctx.moveTo(35, 63); ctx.lineTo(125, 31); ctx.lineTo(205, 63);
    ctx.stroke();
  }));
  const planMaterial = own(new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  const planGeometry = own(new THREE.PlaneGeometry(.65, .39, 1, 1).rotateX(-Math.PI / 2));

  function anchor(tile, object) {
    object.position.set((tile.x + .5) * TILE_SIZE, tile.l * LEVEL_HEIGHT, -(tile.y + .5) * TILE_SIZE);
    return object;
  }

  function structure(tile, valid, finish = 0, contrast = false) {
    const preview = typeof valid === 'boolean';
    const colors = hints[(contrast?2:0)+(valid?0:1)];
    const object = new THREE.Mesh(buildGeometry(tile, sections(tile), preview ? .019 : 0),
      preview ? colors.face : finishes[finish][tile.material ?? tile.owner ?? 0]);
    object.castShadow = object.receiveShadow = !preview;
    if (preview) {
      object.add(new THREE.LineSegments(new THREE.EdgesGeometry(object.geometry), colors.edge));
      object.renderOrder = 2;
    }
    return anchor(tile, object);
  }

  function editGrid(tile) {
    const group = anchor(tile, new THREE.Group());
    for (const box of sections(tile, true, true)) {
      const geometry = buildGeometry(tile, [box], .026);
      const cell = new THREE.Mesh(geometry, editFace[0]);
      cell.userData.index = box.index;
      cell.renderOrder = 3;
      cell.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), editWire));
      group.add(cell);
    }
    return group;
  }

  function highlight(grid, mask, hovered) {
    for (const cell of grid.children) {
      const index = cell.userData.index;
      const cut = removed({ mask }, index);
      cell.material = editFace[index === hovered ? (cut ? 3 : 2) : (cut ? 1 : 0)];
    }
  }

  function blueprint(socket) {
    const plan = new THREE.Mesh(planGeometry, planMaterial);
    plan.position.set(.24, .16, .23);
    plan.rotation.set(.43, .10, -.14);
    plan.visible = false;
    socket.add(plan);
    return plan;
  }

  return { structure, editGrid, highlight, blueprint };
}
