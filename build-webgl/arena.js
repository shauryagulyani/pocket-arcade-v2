import * as THREE from './vendor/three/three.module.js';
import { createWorld } from './world.js';
import { createModels } from './models.js?v=8.3';
import { createCamera } from './camera.js?v=8.3';
import { createAnimator } from './animation.js';
import { createArcadeProps } from './arcade-props.js';
import { ITEMS } from './items.js';
import { createBuildBatches } from './build-batches.js';
import { createDisplay } from './display.js';
import { createShowcase } from './showcase.js';
import { SKINS, TOOLS } from './settings.js';

import { createConstructionModels } from './structures.js?v=8.3';
import { LEVEL_HEIGHT, pieceSlot } from './building.js?v=8.3';

function disposeMesh(object) {
  object.removeFromParent();
  object.traverse(part => part.geometry?.dispose());
}

export function createArena(canvas, initialState, physics, prefs) {
  const context = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const resources = new Set();
  const own = resource => {
    resources.add(resource);
    return resource;
  };
  const scene = new THREE.Scene();
  const cameraRig = createCamera();
  const world = createWorld(scene, own);
  const { sun } = world;
  const models = createModels(own);
  const props = createArcadeProps(own);
  const effects = props.particles();
  const structures = createConstructionModels(own);
  const players = [models.character(0), models.character(1)].map(rig => ({
    model: rig.root, skin: rig.skin, animator: createAnimator(rig)
  }));
  players.forEach(player => { player.blueprint = structures.blueprint(player.model.getObjectByName('hand-right-socket')); });
  for (const player of players) {
    player.itemSocket = player.model.getObjectByName('hand-right-socket');
    player.items = ITEMS.map((_, i) => props.item(i + 1));
    player.tools = TOOLS.map((_, i) => props.item(1,i));
  }
  const markers = initialState.nodes.map(node => {
    const marker = props.resource(node.material);
    marker.position.set(node.x, 0, -node.y);
    return marker;
  });
  const crystals = initialState.stars.map(() => models.crystal());
  const paint = new THREE.Group();
  const highlights = new THREE.InstancedMesh(own(new THREE.RingGeometry(.93,1,18).rotateX(-Math.PI/2)),
    own(new THREE.MeshBasicMaterial({color:'#9beede',transparent:true,opacity:.58,depthWrite:false,side:THREE.DoubleSide})),18);
  const highlightPose = new THREE.Object3D();
  highlights.frustumCulled = false;
  highlights.count = 0;
  const builds = new Map();
  const batches = createBuildBatches(scene);
  const ray = new THREE.Raycaster();
  const center = new THREE.Vector2();
  const eye = new THREE.Vector3(), worldPoint = new THREE.Vector3();
  const direction = new THREE.Vector3(), end = new THREE.Vector3();
  let previewMesh, previewKey, previousTiles, editGrid, editTile;
  let frame = 0, shadowTime;
  let finish = prefs.finish;
  const display = createDisplay(renderer, canvas, scene, cameraRig.camera, sun, resources);
  const showcase = createShowcase(renderer, models, props, structures, own);
  display.configure(prefs);
  scene.add(...players.map(player => player.model), ...markers, ...crystals, paint, effects.points, highlights);

  function disposeBuild(entry) {
    batches.remove(entry);
    disposeMesh(entry.model);
    if (entry.pick !== entry.model) disposeMesh(entry.pick);
  }

  function syncBuilds(tiles) {
    if (tiles === previousTiles) return;
    previousTiles = tiles;
    const keys = new Set();
    for (const tile of tiles) {
      const key = pieceSlot(tile);
      keys.add(key);
      const previous = builds.get(key);
      const signature = [tile.k,tile.r,tile.material,tile.owner,tile.mask,tile.placedAt].join(':');
      if (previous?.signature === signature) { previous.tile=tile; continue; }
      if (previous) disposeBuild(previous);
      const model = structures.structure(tile,undefined,finish);
      const pick = tile.mask ? structures.structure({ ...tile, mask: 0 }) : model;
      pick.updateMatrixWorld(true);
      const entry = { model,tile,pick,signature };
      builds.set(key,entry);
      if (tile.placedAt === undefined || prefs.reduced) {
        model.userData.settled=true;
        batches.add(entry);
      } else scene.add(model);
    }
    for (const [key, entry] of builds) {
      if (keys.has(key)) continue;
      disposeBuild(entry);
      builds.delete(key);
    }
    renderer.shadowMap.needsUpdate = true;
  }

  function select(player, objects, point = null, angle) {
    eye.set(player.x, player.h + 1.42, -player.y);
    cameraRig.camera.updateMatrixWorld();
    center.set(point?.x || 0,point?.y || 0);
    ray.setFromCamera(center, cameraRig.camera);
    if (angle) ray.ray.direction.set(Math.sin(angle.yaw)*Math.cos(angle.pitch),-Math.sin(angle.pitch),-Math.cos(angle.yaw)*Math.cos(angle.pitch));
    ray.far = 17.5;
    const hits = ray.intersectObjects(objects.filter(object => object.getWorldPosition(worldPoint).distanceToSquared(eye) < 16 ** 2),false);
    const hit = hits[0];
    return hit?.point.distanceToSquared(eye) < 11.5 ** 2 ? hit : null;
  }

  function pickStructure(state, seat = 0) {
    syncBuilds(state.tiles);
    const hit = select(state.p[seat], [...builds.values()].map(entry => entry.pick));
    if (!hit) return null;
    for (const entry of builds.values()) {
      if (entry.pick === hit.object) return entry.tile;
    }
    return null;
  }

  function pickCell(player, point, tile = editTile, angle) {
    if (editTile !== tile) syncEdit(tile);
    if (!editGrid) return -1;
    editGrid.updateMatrixWorld(true);
    const other = [...builds.values()].filter(entry => entry.tile !== editTile).map(entry => entry.model);
    const hit = select(player, [...editGrid.children, ...other], point, angle);
    return hit?.object.userData.index ?? -1;
  }

  function aim(state, seat = 0) {
    const camera = cameraRig.camera;
    camera.getWorldDirection(direction);
    const rival = state.p[1 - seat];
    const distance = rival ? THREE.MathUtils.clamp(
      end.set(rival.x, rival.h + 1.15, -rival.y).sub(camera.position).dot(direction), 4, 34) : 18;
    end.copy(camera.position).addScaledVector(direction, distance);
    return { x: end.x, y: -end.z, h: end.y };
  }

  function syncEdit(tile) {
    if (editTile === tile) return;
    if (editGrid) disposeMesh(editGrid);
    editTile = tile;
    editGrid = tile ? structures.editGrid(tile) : null;
    if (editGrid) scene.add(editGrid);
  }

  function draw(state, look, dt, { target, valid, building, edit, seat = 0 }) {
    if (!display.size()) return;

    syncBuilds(state.tiles);
    const key = target && `${pieceSlot(target)}:${target.k}:${target.r}:${target.material}:${valid}:${prefs.contrastPreview}`;
    if (key !== previewKey) {
      if (previewMesh) disposeMesh(previewMesh);
      previewMesh = target ? structures.structure(target, valid, 0, prefs.contrastPreview) : null;
      previewKey = key;
      if (previewMesh) scene.add(previewMesh);
    }

    syncEdit(edit?.tile);
    physics.sync(state.tiles);
    const clearance = cameraRig.update(state.p[seat], look, dt, physics, prefs);
    highlights.count = 0;
    for (const entry of builds.values()) {
      const { tile,model } = entry;
      if (tile.placedAt === undefined || model.userData.settled) continue;
      const t = Math.min(1, Math.max(0,(state.time - tile.placedAt) / .29));
      model.position.y = tile.l * LEVEL_HEIGHT - (prefs.reduced ? 0 : .24 * (1 - t) ** 3);
      model.updateMatrixWorld(true);
      model.userData.settled = t === 1;
      if (model.userData.settled) batches.add(entry);
      if (!prefs.reduced && t < 1 && highlights.count < 18) {
        highlightPose.position.copy(model.position);
        highlightPose.position.y = tile.l * LEVEL_HEIGHT + (tile.k === 3 ? .40 : .075);
        highlightPose.scale.setScalar(.32 + t * 2.1);
        highlightPose.updateMatrix();
        highlights.setMatrixAt(highlights.count++,highlightPose.matrix);
      }
    }
    if (highlights.count) highlights.instanceMatrix.needsUpdate = true;
    if (batches.flush()) renderer.shadowMap.needsUpdate = true;
    if (editGrid) {
      editGrid.updateMatrixWorld(true);
      structures.highlight(editGrid, edit.mask, pickCell(state.p[seat],edit.point));
    }
    for (const [i, rig] of players.entries()) {
      const p = state.p[i];
      rig.model.visible = !!p && (i !== seat || clearance > .95);
      if (!p) continue;
      const plan = i === seat ? building : !!p.build;
      rig.blueprint.visible = plan;
      rig.skin(i === seat ? SKINS[prefs.skin][1] : '#5cd4d6');
      const item = plan ? null : i === seat && p.slot === 1 ? rig.tools[prefs.tool] : rig.items[p.slot - 1];
      if (rig.activeItem !== item) {
        rig.activeItem?.removeFromParent();
        rig.activeItem = item;
        if (item) {
          item.scale.setScalar(.24);
          rig.itemSocket.add(item);
        }
      }
      if (item) item.scale.setScalar(THREE.MathUtils.damp(item.scale.x, 1, 22, dt));
      rig.model.position.set(p.x, p.h, -p.y);
      rig.animator.update(p, dt, plan, state.time);
    }
    for (const [i, node] of state.nodes.entries()) {
      const marker = markers[i];
      marker.visible = node.n > 0;
      if (marker.visible) {
        const flash = Math.max(0, .33 - (state.time - node.flashAt));
        marker.position.y = Math.sin(flash * 8) * flash;
        marker.rotation.y = Math.sin(flash * 38) * flash;
        marker.scale.setScalar(.78 + node.n * .055);
      }
    }
    for (const [i, star] of state.stars.entries()) {
      const marker = crystals[i];
      marker.position.set(star.x, star.h + models.bob(state.time, i * 1.5), -star.y);
      marker.rotation.y = state.time * .86 + i;
    }

    while (paint.children.length < state.paint.length) {
      paint.add(props.projectile());
    }
    for (const [i, model] of paint.children.entries()) {
      const shot = state.paint[i];
      model.visible = !!shot;
      if (shot) props.poseProjectile(model, shot, state.time);
    }
    effects.update(state.effects, state.time);
    if (state.time !== shadowTime && frame++ % 3 === 0) {
      shadowTime = state.time;
      renderer.shadowMap.needsUpdate = true;
    }
    world.animate(cameraRig.camera,prefs.reduced ? 0 : state.time);
    display.render();
  }

  function dispose() {
    scene.traverse(object => {
      if (object.isInstancedMesh) object.dispose();
    });
    for (const entry of builds.values()) disposeBuild(entry);
    if (previewMesh) disposeMesh(previewMesh);
    if (editGrid) disposeMesh(editGrid);
    batches.dispose();
    sun.shadow.dispose();
    display.dispose();
    showcase.dispose();
    for (const resource of resources) resource.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  function reset() {
    cameraRig.reset();
    shadowTime = undefined;
    players.forEach(({ animator }) => animator.reset());
  }
  function configure(key) {
    if (key === 'finish' || key === 'all') {
      finish = prefs.finish;
      for (const entry of builds.values()) disposeBuild(entry);
      builds.clear();
      previousTiles = undefined;
    }
    if (['all','preset','resolution','aa','distance','shadows','textures'].includes(key)) display.configure(prefs);
  }
  return { draw, dispose, reset, pickStructure, pickCell, aim, configure,
    lobby(time) { if (display.size()) showcase.draw(time,prefs,canvas,display); },
    thumbnails: () => showcase.thumbnails(prefs),
    environment: world.environment
  };
}
