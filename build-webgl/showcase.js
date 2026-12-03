
import * as THREE from './vendor/three/three.module.js';
import { SKINS, TOOLS } from './settings.js';

export function createShowcase(renderer, models, props, structures, own) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#203740');
  scene.add(new THREE.HemisphereLight('#e4f6ff', '#9c886a', 2.55));
  const sun = new THREE.DirectionalLight('#ffdec1', 3.4);
  sun.position.set(-2,4,4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(38,1,.05,30);
  const hero = models.character(0);
  hero.root.position.y = -.92;
  const group = new THREE.Group();
  scene.add(group);
  const target = new THREE.WebGLRenderTarget(96,96,{depthBuffer:true});
  const pixels = new Uint8Array(96*96*4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const bounds = new THREE.Box3(), size = new THREE.Vector3(), center = new THREE.Vector3();

  function frame(obj, kind) {
    bounds.setFromObject(obj).getCenter(center);
    bounds.getSize(size);
    const scale = 1.40 / Math.max(size.x,size.y,size.z,.01);
    obj.position.sub(center).multiplyScalar(scale);
    obj.scale.multiplyScalar(scale);
    group.clear();
    group.add(obj);
    camera.clearViewOffset();
    camera.aspect = 1;
    camera.position.set(2,kind ? 1.4 : .9,2.65);
    camera.lookAt(0,0,0);
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,96,96,pixels);
    renderer.setRenderTarget(null);
    const image = ctx.createImageData(96,96);
    for (let y=0;y<96;y++) for (let x=0;x<96;x++) {
      const from=((95-y)*96+x)*4, to=(y*96+x)*4;
      for (let i=0;i<3;i++) image.data[to+i] = Math.round(Math.sqrt(Math.min(1,pixels[from+i]/255))*255);
      image.data[to+3] = 255;
    }
    ctx.putImageData(image,0,0);
    group.clear();
    return canvas.toDataURL();
  }

  let cached, toolImages, finishImages;
  function thumbnails(prefs) {
    if (!toolImages) toolImages = TOOLS.map((_, index) => frame(props.item(1,index),false));
    if (!cached) cached = Array.from({length:5},(_, i)=>frame(props.item(i+2),false));
    if (!finishImages || finishImages.index !== prefs.finish) {
      const images = [1,2,3,4].map(k => {
        const piece=structures.structure({k,x:0,y:0,l:0,r:0,owner:0,material:0},undefined,prefs.finish);
        const image=frame(piece,true);
        piece.geometry.dispose();
        return image;
      });
      finishImages = {index:prefs.finish,images};
    }
    return { items:[toolImages[prefs.tool],...cached], pieces:finishImages.images, tools:toolImages };
  }

  const halo = new THREE.Mesh(own(new THREE.RingGeometry(.47,.51,64).rotateX(-Math.PI/2)),
    own(new THREE.MeshBasicMaterial({ color:'#72d6df',transparent:true,opacity:.45 })));
  halo.position.y=-.94;
  function draw(time, prefs, canvas, display) {
    const aspect = canvas.clientWidth / Math.max(1,canvas.clientHeight);
    if (hero.root.parent !== group) { group.clear(); group.add(hero.root,halo); }
    hero.skin(SKINS[prefs.skin][1]);
    hero.root.rotation.y = .30 + (prefs.reduced ? 0 : Math.sin(time*.0006)*.21);
    hero.body.position.y = .94 + (prefs.reduced ? 0 : Math.sin(time*.0025)*.012);
    camera.aspect = aspect;
    camera.position.set(0,.49,3.73);
    camera.lookAt(0,.05,0);
    camera.clearViewOffset();
    if (aspect > 1.2) camera.setViewOffset(1000*aspect,1000,-190*aspect,0,1000*aspect,1000);
    camera.updateProjectionMatrix();
    display.render(scene,camera);
  }

  return { draw, thumbnails, dispose: () => target.dispose() };
}
