
import * as THREE from './vendor/three/three.module.js';

const shadowSizes = { Off: 0, Low: 512, Medium: 1024, High: 1536 };
const textureLevels = { Low: 1, Medium: 2, High: 6 };
export function createDisplay(renderer, canvas, scene, camera, sun, owned) {
  const pass = new THREE.Scene();
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2,2);
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { frame: { value: null } },
    vertexShader: `varying vec2 tex; void main() { tex=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `uniform sampler2D frame; varying vec2 tex;
      void main() { gl_FragColor=texture2D(frame,tex);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`
  });
  pass.add(new THREE.Mesh(quad,material));
  let buffer, w, h, scale, options, resized = true;

  function configure(prefs) {
    options = prefs;
    const size = shadowSizes[prefs.shadows];
    renderer.shadowMap.enabled = size > 0;
    if (size && sun.shadow.mapSize.x !== size) {
      sun.shadow.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size,size);
    }
    renderer.shadowMap.needsUpdate = true;
    camera.far = prefs.distance;
    camera.updateProjectionMatrix();
    scene.fog.density = Math.max(.0105, 2.25 / prefs.distance);
    const level = textureLevels[prefs.textures];
    for (const resource of owned) {
      if (!resource.isTexture) continue;
      resource.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(),level);
      resource.minFilter = level === 1 ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
      resource.needsUpdate = true;
    }
    if (!prefs.aa && buffer) { buffer.dispose(); buffer = undefined; }
    resized = true;
  }

  function size() {
    const nextW = canvas.clientWidth, nextH = canvas.clientHeight;
    if (!nextW || !nextH) return false;
    const nextScale = Math.min(devicePixelRatio || 1, 1.25, 1600 / nextW, 900 / nextH) * options.resolution;
    if (resized || nextW !== w || nextH !== h || nextScale !== scale) {
      w = nextW; h = nextH; scale = nextScale; resized = false;
      renderer.setPixelRatio(scale);
      renderer.setSize(w,h,false);
      camera.aspect = w/h;
      camera.updateProjectionMatrix();
      if (options.aa) {
        if (!buffer) buffer = new THREE.WebGLRenderTarget(1,1,{ samples: 2, type: THREE.HalfFloatType });
        buffer.setSize(canvas.width,canvas.height);
        material.uniforms.frame.value = buffer.texture;
      }
    }
    return true;
  }

  function render(view = scene, lensCamera = camera) {
    renderer.setRenderTarget(buffer || null);
    renderer.render(view,lensCamera);
    if (buffer) {
      renderer.setRenderTarget(null);
      renderer.render(pass,lens);
    }
  }

  function dispose() { buffer?.dispose(); quad.dispose(); material.dispose(); }
  return { configure, size, render, dispose };
}
