const mtbDownhillRender = (() => {
  const palettes = {
    Forest:{sky:0xa8ccda,land:0x4d7547,rough:0x75945e,trail:0x9e6745,edge:0xb88355,plant:0x315c49,far:0x618691},
    Mountain:{sky:0xacc6e5,land:0x69778a,rough:0x9fa5a7,trail:0x9b8c83,edge:0xc6ac91,plant:0x3d5266,far:0x7486b2},
    Desert:{sky:0xeac09c,land:0xaf6644,rough:0xd89259,trail:0xd6a267,edge:0xffcd81,plant:0x887447,far:0xbe886d}
  };

  function build(THREE,renderer,track,colour,decal) {
    const {centre,ground,slope,heading,segments} = mtbDownhillCore;
    const p=palettes[track.area];
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(p.sky);
    scene.fog=new THREE.Fog(p.sky,57,152);
    const camera=new THREE.PerspectiveCamera(68,1,.06,205);
    const hemi=new THREE.HemisphereLight(0xfff1d9,0x687b9a,2.55);
    const sun=new THREE.DirectionalLight(0xffedcd,2.1);
    sun.position.set(-25,45,10);
    scene.add(hemi,sun);
    const material=colour=>new THREE.MeshLambertMaterial({color:colour});
    const stone=material(track.area==='Desert'?0xa35b3e:0x677777);
    const dark=material(0x1b2330), white=material(0xf9e7ba);
    const edge=material(p.edge), plant=material(p.plant), relief=material(p.far);
    const trackSurface=new THREE.MeshLambertMaterial({vertexColors:true});
    const piece=(geometry,mat,x,y,z,parent=scene)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.set(x,y,z);
      parent.add(mesh);
      return mesh;
    };

    function ribbon(columns) {
      const xyz=[], rgb=[], faces=[];
      for(let s=-14;s<=track.length+65;s+=1.4) {
        const origin=centre(track,s), level=ground(track,s);
        columns.forEach(([offset,finish],index)=>{
          const rough=finish==='land';
          const height=rough ? level+.22*Math.sin(s*.26+offset*.63)*Math.min(3,Math.abs(offset)/12) : level+.075;
          xyz.push(origin+offset,height,-s);
          const colour=new THREE.Color(rough ? index%2?p.rough:p.land : finish==='edge'?p.edge:p.trail);
          colour.multiplyScalar(1+.06*Math.sin(s*.8+index));
          rgb.push(colour.r,colour.g,colour.b);
        });
        const end=xyz.length/3, size=columns.length;
        if(end<=size) continue;
        for(let j=0;j<size-1;j++) {
          const a=end-2*size+j, b=a+size;
          faces.push(a,a+1,b,a+1,b+1,b);
        }
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
      geometry.setIndex(faces);
      geometry.computeVertexNormals();
      piece(geometry,trackSurface,0,0,0);
    }

    const w=track.width/2;
    ribbon([[-58,'land'],[-25,'land'],[-13,'land'],[-w-.55,'land'],[w+.55,'land'],[13,'land'],[25,'land'],[58,'land']]);
    ribbon([[-w-.55,'edge'],[-w,'edge'],[-w+.28,'trail'],[0,'trail'],[w-.28,'trail'],[w,'edge'],[w+.55,'edge']]);

    const rock=new THREE.DodecahedronGeometry(.62,0);
    for(const [s,x] of track.rocks) {
      piece(rock,stone,centre(track,s)+x,ground(track,s)+.33,-s).rotation.set(.3,s,.2);
    }

    const prop = track.area==='Desert'?new THREE.DodecahedronGeometry(1,0):new THREE.ConeGeometry(1,1,6);
    const repeats=Math.floor(track.length/3);
    const brush=new THREE.InstancedMesh(prop,plant,repeats);
    const trunks=track.area==='Desert'?null:new THREE.InstancedMesh(new THREE.CylinderGeometry(.12,.22,1,6),material(0x593f32),repeats);
    const transform=new THREE.Object3D();
    const fraction = number=>number-Math.floor(number);
    for(let index=0;index<repeats;index++) {
      const s=index*3+3, side=index%2?1:-1;
      const spread=fraction(Math.sin(index*3.568)*4739);
      const height=track.area==='Desert'?1.6+spread*2.8:3.4+spread*5.6;
      const base=ground(track,s);
      transform.position.set(centre(track,s)+side*(w+3.4+spread*24),base+height*.61,-s);
      transform.scale.set(height*.32,height,height*.29);
      transform.rotation.y=index;
      transform.updateMatrix();
      brush.setMatrixAt(index,transform.matrix);
      brush.setColorAt(index,new THREE.Color().setRGB(.79+spread*.21,.87+spread*.13,.9));
      if(trunks) {
        transform.position.y=base+height*.15;
        transform.scale.set(1+spread,height*.34,1+spread);
        transform.updateMatrix();
        trunks.setMatrixAt(index,transform.matrix);
      }
    }
    scene.add(brush);
    if(trunks) scene.add(trunks);
    const summit=new THREE.ConeGeometry(1,1,5);
    for(let i=0;i<22;i++) {
      const s=i*26, side=i%2?-1:1;
      const mountain=piece(summit,relief,centre(track,s)+side*(40+i%3*8),ground(track,s)+6+i%4*1.2,-s-30);
      mountain.scale.set(18+i%4*2,15+i%3*8,22);
      mountain.rotation.y=i*1.4;
    }

    const arch=new THREE.BoxGeometry(1,1,1), gate=material(0x4ee7ba);
    for(let marker=1;marker<=segments;marker++) {
      const s=track.length*marker/segments, x=centre(track,s), y=ground(track,s);
      const finish=marker===segments;
      const mat=finish?white:gate;
      for(const side of [-1,1]) piece(arch,mat,x+side*(w+.24),y+1.7,-s).scale.set(.2,3.4,.22);
      piece(arch,mat,x,y+3.4,-s).scale.set(track.width+.68,.21,.27);
      if(finish) {
        for(let i=0;i<10;i++) {
          piece(arch,i%2?dark:white,x-w+i*track.width/10+track.width/20,y+.104,-s)
            .scale.set(track.width/10,.12,.42);
        }
      }
    }
    for(const s of track.rises) {
      for(const side of [-1,1]) piece(arch,edge,centre(track,s)+side*(w-.36),ground(track,s)+.33,-s)
        .scale.set(.26,.64,.35);
    }

    const axle=new THREE.Vector3(1,0,0);
    const cylinder=new THREE.CylinderGeometry(.065,.065,1,7);
    const tire=new THREE.TorusGeometry(.4,.076,8,18);
    const rim=new THREE.CircleGeometry(.3,18);
    const helmet=new THREE.SphereGeometry(.21,12,8);
    function bike(isGhost) {
      const rig=new THREE.Group(), rider=new THREE.Group(), frame=material(colour), jersey=material(0x305078);
      const ghostMat=new THREE.MeshBasicMaterial({color:0x73ffe1,transparent:true,opacity:.46,depthWrite:false,side:THREE.DoubleSide});
      rig.add(rider);scene.add(rig);
      function line(from,to,mat,width=1) {
        const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to), middle=a.clone().lerp(b,.5);
        const node=piece(cylinder,isGhost?ghostMat:mat,middle.x,middle.y,middle.z,rider);
        node.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());
        node.scale.set(width,a.distanceTo(b),width);
      }
      for(const z of [-.72,.72]) {
        piece(tire,isGhost?ghostMat:dark,0,.40,z,rider).rotateY(Math.PI/2);
        const disk=piece(rim,isGhost?ghostMat:material(0x676f7a),0,.40,z,rider).rotateY(Math.PI/2);
        disk.material.side=THREE.DoubleSide;
      }
      const seat=[0,1.06,.36], crank=[0,.53,.15], fork=[0,1.13,-.51];
      line([0,.4,.72],seat,frame);line([0,.4,.72],crank,frame);
      line(seat,fork,frame);line(fork,crank,frame);line(crank,seat,frame);
      line(fork,[0,.4,-.72],white);line([-.34,1.22,-.59],[.34,1.22,-.59],dark);
      const hips=[0,1.31,.36], shoulders=[0,1.72,-.17];
      line(hips,shoulders,jersey,3);
      for(const sign of [-1,1]) {
        const knee=[sign*.18,.98,-.15];
        line(hips,knee,dark,1.4);line(knee,[sign*.17,.59,.24],dark,1.3);
        line([sign*.12,1.68,-.17],[sign*.29,1.24,-.57],jersey,1.2);
      }
      piece(helmet,isGhost?ghostMat:white,0,1.90,-.29,rider);
      const decals={};
      if(!isGhost) {
        decals.stripe=piece(arch,white,0,1.47,.245,rider);
        decals.stripe.scale.set(.25,.12,.032);
        decals.stripe.rotation.x=-.7;
        decals.diamond=piece(arch,edge,0,1.48,.237,rider);
        decals.diamond.scale.set(.13,.13,.05);
        decals.diamond.rotation.set(-.7,0,Math.PI/4);
      }
      return {rig,rider,frame,decals};
    }

    const player=bike(false), ghost=bike(true);
    function setDecal(value) {
      for(const [name,mesh] of Object.entries(player.decals)) mesh.visible=name===value;
    }
    setDecal(decal);
    const shadowMat=new THREE.MeshBasicMaterial({color:0x242a28,transparent:true,opacity:.23,depthWrite:false});
    const shadow=piece(new THREE.CircleGeometry(.7,20),shadowMat,0,0,0);
    shadow.rotateX(-Math.PI/2);
    shadow.scale.set(.8,1.65,1);
    const target=new THREE.Vector3(), gaze=new THREE.Vector3();
    let placed=false;
    function place(model,state) {
      const x=centre(track,state.s)+state.offset, y=ground(track,state.s)+state.hop;
      model.rig.position.set(x,y+.08,-state.s);
      model.rig.rotation.y=-heading(track,state.s);
      model.rider.position.y=-state.compression;
      model.rider.quaternion.setFromAxisAngle(axle,Math.atan(slope(track,state.s))+state.rotation);
      model.rider.rotateZ(-state.steer*.35);
    }

    function render(state,best,wide,snap) {
      place(player,state);
      shadow.position.set(player.rig.position.x,ground(track,state.s)+.105,-state.s);
      shadowMat.opacity=.24/(1+state.hop);
      ghost.rig.visible=!!best;
      if(best) place(ghost,best);
      const distance=wide?8.2:4.7;
      const rise=wide?5.5:2.85;
      target.set(centre(track,state.s-distance)+state.offset*.67,ground(track,state.s-distance)+state.hop*.59+rise,-state.s+distance);
      const ahead=state.s+(wide?10:7);
      gaze.set(centre(track,ahead)+state.offset*.38,ground(track,ahead)+1.1,-ahead);
      if(!placed || snap) camera.position.copy(target);
      else camera.position.lerp(target,.16);
      camera.lookAt(gaze);
      placed=true;
      renderer.render(scene,camera);
    }
    function resize(width,height) { camera.aspect=width/height;camera.updateProjectionMatrix(); }
    function dispose() {
      const geometries=new Set(), materials=new Set();
      scene.traverse(node=>{if(node.geometry) geometries.add(node.geometry);if(node.material) materials.add(node.material);});
      for(const asset of [...geometries,...materials]) asset.dispose();
    }
    return {render,resize,dispose,setDecal,setColour:value=>player.frame.color.setHex(value)};
  }

  return {build};
})();
