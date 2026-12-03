
import * as THREE from './vendor/three/three.module.js';

function merge(entries) {
  const count = entries.reduce((n,mesh) => n+mesh.geometry.attributes.position.count,0);
  const position = new Float32Array(count*3), normal = new Float32Array(count*3), uv = new Float32Array(count*2);
  let offset=0;
  for (const mesh of entries) {
    const a=mesh.geometry.attributes,p=mesh.position;
    const coords=a.position.array;
    for(let i=0;i<coords.length;i+=3){
      position[offset*3+i]=coords[i]+p.x;
      position[offset*3+i+1]=coords[i+1]+p.y;
      position[offset*3+i+2]=coords[i+2]+p.z;
    }
    normal.set(a.normal.array,offset*3);
    uv.set(a.uv.array,offset*2);
    offset+=a.position.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normal,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.computeBoundingSphere();
  const result=new THREE.Mesh(geometry,entries[0].material);
  result.castShadow=result.receiveShadow=true;
  return result;
}

export function createBuildBatches(scene) {
  const chunks=new Map(), dirty=new Set();
  function add(entry) {
    const {tile,model}=entry;
    const key=(tile.x>>2)+':'+(tile.y>>2)+':'+model.material.uuid;
    if(!chunks.has(key))chunks.set(key,{models:new Set(),batch:null});
    chunks.get(key).models.add(model);
    entry.batchKey=key;
    model.removeFromParent();
    // The original meshes remain available for structure picking.
    dirty.add(key);
  }
  function remove(entry) {
    if(!entry.batchKey)return;
    chunks.get(entry.batchKey)?.models.delete(entry.model);
    dirty.add(entry.batchKey);
  }
  function clearBatch(chunk) {
    if(!chunk.batch)return;
    chunk.batch.removeFromParent();
    chunk.batch.geometry.dispose();
    chunk.batch=null;
  }
  function flush() {
    if(!dirty.size)return false;
    for(const key of dirty){
      const chunk=chunks.get(key);
      clearBatch(chunk);
      if(!chunk.models.size){chunks.delete(key);continue;}
      chunk.batch=merge([...chunk.models]);
      scene.add(chunk.batch);
    }
    dirty.clear();
    return true;
  }
  return {add,remove,flush,dispose(){ for(const chunk of chunks.values())clearBatch(chunk); chunks.clear(); dirty.clear(); }};
}
