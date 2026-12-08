const blockWorldCore = (() => {
  const width=64,height=24,chunkSize=8,maxEdits=4096;
  const blocks=[
    null,{name:'Grass',color:0x65a55a},{name:'Earth',color:0x947049},
    {name:'Stone',color:0x8b9ba6},{name:'Sand',color:0xe4c489},
    {name:'Cedar',color:0xb58254},{name:'Leaves',color:0x427a57},
    {name:'Ice',color:0xb6e1ee},{name:'Clay brick',color:0xc97465}
  ];
  const biomes={meadow:'Meadow',mesa:'Mesa',frost:'Frostland'};
  const index=(x,y,z)=>x+z*width+y*width*width;
  const valid=(x,y,z)=>x>=0 && x<width && z>=0 && z<width && y>=0 && y<height;
  const unitColor=channel=>{
    const value=channel/255;
    return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
  };
  const palette=blocks.map(block=>block&&[16,8,0].map(bits=>unitColor((block.color>>bits)&255)));
  function noise(x,z,seed) {
    let h=Math.imul(x+311,374761393)^Math.imul(z+277,668265263)^Math.imul(seed+1831,1446647);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967295;
  }

  function clean(raw) {
    if (!raw || typeof raw!=='object' || Array.isArray(raw) || raw.format!==1 ||
      Object.keys(raw).some(key=>!['format','name','seed','biome','edits'].includes(key)) ||
      typeof raw.name!=='string' || raw.name.trim().length<2 || raw.name.length>45 ||
      !Number.isInteger(raw.seed) || raw.seed<0 || raw.seed>2147483647 ||
      typeof raw.biome!=='string' || !Object.hasOwn(biomes,raw.biome) || !Array.isArray(raw.edits) || raw.edits.length>maxEdits) {
      throw Error('Choose a valid Block World file.');
    }
    const seen=new Set();
    const edits=Array.from(raw.edits,entry=>{
      if (!Array.isArray(entry) || entry.length!==2 || !Number.isInteger(entry[0]) ||
        entry[0]<width*width || entry[0]>=width*width*height || !Number.isInteger(entry[1]) ||
        entry[1]<0 || entry[1]>=blocks.length || seen.has(entry[0])) throw Error('A block edit is out of bounds or repeated.');
      seen.add(entry[0]);
      return [entry[0],entry[1]];
    });
    return {format:1,name:raw.name.trim(),seed:raw.seed,biome:raw.biome,edits};
  }

  function create(raw) {
    const info=clean(raw);
    const base=new Uint8Array(width*width*height);
    const surface=new Uint8Array(width*width);
    const offset=(info.seed%433)/53;
    const top=info.biome==='mesa'?4:info.biome==='frost'?7:1;
    for (let x=0;x<width;x++) for (let z=0;z<width;z++) {
      const wave=4.8+Math.sin(x*.14+offset)*1.65+Math.cos(z*.15-offset)*1.6+Math.sin((x+z)*.18)*.95;
      const mound=Math.max(1,Math.round(wave+(info.biome==='mesa'?1.6:0)));
      surface[x+z*width]=mound;
      for (let y=0;y<=mound;y++) base[index(x,y,z)]=y===mound?top:y>=mound-2?(info.biome==='mesa'?4:2):3;
    }
    if (info.biome==='meadow') {
      for (let x=3;x<width-3;x++) for (let z=3;z<width-3;z++) {
        const y=surface[x+z*width];
        if ((Math.abs(x-32)<4 && Math.abs(z-32)<4) || noise(x,z,info.seed)<.985) continue;
        for (let trunk=1;trunk<=3;trunk++) base[index(x,y+trunk,z)]=5;
        for (let dx=-2;dx<=2;dx++) for (let dz=-2;dz<=2;dz++) {
          if (Math.abs(dx)+Math.abs(dz)>3) continue;
          base[index(x+dx,y+4,z+dz)]=6;
          if (Math.abs(dx)+Math.abs(dz)<=1) base[index(x+dx,y+5,z+dz)]=6;
        }
      }
    }
    const edits=new Map(info.edits);
    const cells=base.slice();
    for (const [address,value] of edits) cells[address]=value;
    return {info,base,cells,edits};
  }

  function get(world,x,y,z) {
    return valid(x,y,z)?world.cells[index(x,y,z)]:0;
  }

  function set(world,x,y,z,value) {
    if (!valid(x,y,z) || y===0 || !Number.isInteger(value) || value<0 || value>=blocks.length) return false;
    const address=index(x,y,z);
    if (world.cells[address]===value) return false;
    if (value===world.base[address]) world.edits.delete(address);
    else {
      if (!world.edits.has(address) && world.edits.size>=maxEdits) throw Error('This world has reached its edit limit.');
      world.edits.set(address,value);
    }
    world.cells[address]=value;
    return true;
  }

  function snapshot(world) {
    return {...world.info,edits:[...world.edits]};
  }

  function trace(world,origin,direction,reach=7) {
    const cell=origin.map(Math.floor);
    const sign=direction.map(Math.sign);
    const next=direction.map((axis,i)=>axis>0?(cell[i]+1-origin[i])/axis:
      axis<0?(cell[i]-origin[i])/axis:Infinity);
    const stride=direction.map(axis=>axis===0?Infinity:Math.abs(1/axis));
    let distance=0, adjacent=null;
    while (distance<=reach) {
      if (get(world,...cell)) return {cell,adjacent,distance};
      const axis=next.indexOf(Math.min(...next));
      distance=next[axis];
      adjacent=[...cell];
      cell[axis]+=sign[axis];
      next[axis]+=stride[axis];
    }
    return null;
  }

  function overlap(position,x,y,z) {
    return position[0]+.29>x && position[0]-.29<x+1 && position[1]+1.7>y &&
      position[1]<y+1 && position[2]+.29>z && position[2]-.29<z+1;
  }

  function obstructed(world,position) {
    const [x,y,z]=position;
    if (x<.3 || x>width-.3 || z<.3 || z>width-.3 || y<.05 || y>height+8) return true;
    for (let bx=Math.floor(x-.29);bx<=Math.floor(x+.29);bx++)
      for (let by=Math.floor(y);by<=Math.floor(y+1.7);by++)
        for (let bz=Math.floor(z-.29);bz<=Math.floor(z+.29);bz++)
          if (get(world,bx,by,bz) && overlap(position,bx,by,bz)) return true;
    return false;
  }

  function move(world,position,delta) {
    const blocked=[false,false,false];
    for (const axis of [0,2,1]) {
      const next=[...position];
      next[axis]+=delta[axis];
      if (obstructed(world,next)) blocked[axis]=true;
      else position[axis]=next[axis];
    }
    return blocked;
  }

  function spawn(world) {
    const x=Math.floor(width/2),z=Math.floor(width/2);
    let y=height-1;
    while (y>0 && !get(world,x,y,z)) y--;
    return [x+.5,y+1.02,z+.5];
  }

  const faces=[
    [[1,0,0],[[1,0,1],[1,0,0],[1,1,0],[1,1,1]]],
    [[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]]],
    [[0,1,0],[[0,1,1],[1,1,1],[1,1,0],[0,1,0]]],
    [[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],
    [[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],
    [[0,0,-1],[[1,0,0],[0,0,0],[0,1,0],[1,1,0]]]
  ];

  function meshChunk(world,cx,cz) {
    const positions=[], normals=[], colors=[];
    const startX=cx*chunkSize,startZ=cz*chunkSize;
    for (let x=startX;x<startX+chunkSize;x++) for (let z=startZ;z<startZ+chunkSize;z++) for (let y=0;y<height;y++) {
      const type=get(world,x,y,z);
      if (!type) continue;
      for (const [normal,points] of faces) {
        if ((y===0 && normal[1]===-1) || get(world,x+normal[0],y+normal[1],z+normal[2])) continue;
        const shade=normal[1]===1?1:normal[1]===-1?.56:normal[0]!==0?.88:.76;
        const color=palette[type].map(channel=>channel*shade);
        for (const i of [0,1,2,0,2,3]) {
          positions.push(x+points[i][0],y+points[i][1],z+points[i][2]);
          normals.push(...normal);
          colors.push(...color);
        }
      }
    }
    return {positions,normals,colors};
  }

  return {width,height,chunkSize,blocks,biomes,index,clean,create,get,set,snapshot,trace,overlap,obstructed,move,spawn,meshChunk};
})();
