const mtbDownhillRender = (() => {
  const palettes = {
    Forest:{sky:0xa8ccda,land:0x4d7547,rough:0x75945e,trail:0x9e6745,edge:0xb88355,plant:0x315c49,far:0x618691},
    Mountain:{sky:0xacc6e5,land:0x69778a,rough:0x9fa5a7,trail:0x9b8c83,edge:0xc6ac91,plant:0x3d5266,far:0x7486b2},
    Desert:{sky:0xeac09c,land:0xaf6644,rough:0xd89259,trail:0xd6a267,edge:0xffcd81,plant:0x887447,far:0xbe886d}
  };

  function build(THREE,renderer,track,appearance,lowDetail) {
    const {centre,ground,slope,heading,height,bank,sector,segments} = mtbDownhillCore;
    const p=palettes[track.area];
    const pinewood=!!track.sectors;
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(p.sky);
    scene.fog=new THREE.Fog(p.sky,42,lowDetail?116:152);
    const camera=new THREE.PerspectiveCamera(68,1,.06,205);
    const hemi=new THREE.HemisphereLight(0xfff1d9,0x687b9a,2.55);
    const sun=new THREE.DirectionalLight(0xffedcd,2.1);
    sun.position.set(-25,45,10);
    scene.add(hemi,sun);
    const material=colour=>new THREE.MeshLambertMaterial({color:colour});
    const stone=material(track.area==='Desert'?0xa35b3e:0x677777);
    const dark=material(0x1b2330), white=material(0xf9e7ba);
    const edge=material(p.edge), plant=material(p.plant), relief=material(p.far);
    const detail=128, texels=new Uint8Array(detail*detail*4);
    let seed=431;
    for(let i=0;i<texels.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const grain=seed>>>24;
      const shade=grain<13 ? 148+grain*4 : 201+(grain%54);
      texels.set([shade,shade,shade,255],i);
    }
    const groundTexture=new THREE.DataTexture(texels,detail,detail);
    groundTexture.wrapS=groundTexture.wrapT=THREE.RepeatWrapping;
    groundTexture.magFilter=THREE.LinearFilter;
    groundTexture.minFilter=THREE.LinearMipmapLinearFilter;
    groundTexture.generateMipmaps=true;
    groundTexture.anisotropy=lowDetail?1:4;
    groundTexture.needsUpdate=true;
    const trackSurface=new THREE.MeshLambertMaterial({vertexColors:true,map:groundTexture});
    const piece=(geometry,mat,x,y,z,parent=scene)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.set(x,y,z);
      parent.add(mesh);
      return mesh;
    };

    function ribbon(columns,start,end) {
      const xyz=[], rgb=[], uv=[], faces=[];
      const rows=Math.ceil((end-start)/(lowDetail?2:1.25));
      for(let row=0;row<=rows;row++) {
        const s=start+(end-start)*row/rows;
        const origin=centre(track,s), segment=sector(track,s);
        columns.forEach(([offset,finish],index)=>{
          const rough=finish==='land';
          const edgeDistance=Math.max(0,Math.abs(offset)-track.width/2-.55);
          const roughness=Math.min(1,edgeDistance/8);
          const berm=pinewood ? roughness*(.6*Math.sin(s*.13+offset*.22)+Math.abs(offset)*.032) : 0;
          xyz.push(origin+offset,height(track,s,offset)+.073+berm,-s);
          uv.push(offset*.26,s*.27);
          const colour=new THREE.Color(rough ? index%2?p.rough:p.land : finish==='edge'?p.edge:segment?.tint ?? p.trail);
          colour.multiplyScalar(1+.07*Math.sin(s*.8+index)+.04*Math.sin(s*.216-index*2));
          rgb.push(colour.r,colour.g,colour.b);
        });
        const vertexEnd=xyz.length/3, size=columns.length;
        if(vertexEnd<=size) continue;
        for(let j=0;j<size-1;j++) {
          const a=vertexEnd-2*size+j, b=a+size;
          faces.push(a,a+1,b,a+1,b+1,b);
        }
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geometry.setIndex(faces);
      geometry.computeVertexNormals();
      piece(geometry,trackSurface,0,0,0);
    }

    const w=track.width/2;
    const columns=[[-58,'land'],[-25,'land'],[-13,'land'],[-w-.55,'edge'],[-w,'edge'],[-w+.28,'trail'],
      [-w*.38,'trail'],[0,'trail'],[w*.38,'trail'],[w-.28,'trail'],[w,'edge'],[w+.55,'edge'],[13,'land'],[25,'land'],[58,'land']];
    for(let start=-14;start<track.length+65;start+=70) {
      ribbon(columns,start,Math.min(start+70,track.length+65));
    }

    const rock=new THREE.DodecahedronGeometry(.62,0);
    for(const [s,x] of track.rocks)
      piece(rock,stone,centre(track,s)+x,height(track,s,x)+.29,-s).rotation.set(.3,s,.2);

    const prop = track.area==='Desert'?new THREE.DodecahedronGeometry(1,0):new THREE.ConeGeometry(1,1,6);
    const spacing=lowDetail?5:3.1, repeats=Math.floor(track.length/spacing);
    const layers=pinewood?3:1;
    const trunkGeometry=track.area==='Desert'?null:new THREE.CylinderGeometry(.12,.22,1,5);
    const bark=trunkGeometry?material(0x593f32):null;
    const transform=new THREE.Object3D();
    const fraction = number=>number-Math.floor(number);
    for(let start=0;start<repeats;start+=24) {
      const count=Math.min(24,repeats-start);
      const brush=new THREE.InstancedMesh(prop,plant,count*layers);
      const trunks=trunkGeometry?new THREE.InstancedMesh(trunkGeometry,bark,count):null;
      for(let local=0;local<count;local++) {
        const index=start+local;
        const s=index*spacing+spacing, side=index%2?1:-1;
        const spread=fraction(Math.sin(index*3.568)*4739);
        const treeHeight=track.area==='Desert'?1.6+spread*2.8:4.1+spread*7.6;
        const offset=side*(w+3.1+spread*(index%5===0?29:12));
        const base=height(track,s,offset);
        transform.position.set(centre(track,s)+offset,base+treeHeight*.52,-s);
        transform.rotation.y=index;
        for(let layer=0;layer<layers;layer++) {
          const width=treeHeight*(.27-layer*.047);
          transform.position.y=base+treeHeight*(.55+layer*.20);
          transform.scale.set(width,treeHeight*(layers>1?.58:.88),width*.92);
          transform.updateMatrix();
          brush.setMatrixAt(local*layers+layer,transform.matrix);
          brush.setColorAt(local*layers+layer,new THREE.Color().setRGB(.61+spread*.25+layer*.06,.67+spread*.25+layer*.08,.67+layer*.09));
        }
        if(trunks) {
          transform.position.y=base+treeHeight*.18;
          transform.scale.set(1+spread,treeHeight*.45,1+spread);
          transform.updateMatrix();
          trunks.setMatrixAt(local,transform.matrix);
        }
      }
      scene.add(brush);
      if(trunks) scene.add(trunks);
    }
    if(pinewood) {
      const stones=new THREE.InstancedMesh(rock,stone,Math.floor(track.length/(lowDetail?12:7)));
      const grass=new THREE.InstancedMesh(new THREE.ConeGeometry(.6,.78,4),material(0x546e38),stones.count*2);
      for(let i=0;i<stones.count;i++) {
        const s=i*(lowDetail?12:7), side=i%2?1:-1;
        const spread=fraction(Math.sin(i*14.329)*5729);
        const offset=side*(w+1.4+spread*9);
        const base=height(track,s,offset);
        const size=(s>460 && s<690 ? 1.4 : .7)+spread*1.2;
        transform.position.set(centre(track,s)+offset,base+.25,-s);
        transform.scale.set(size*1.22,size*.7,size);
        transform.rotation.set(spread,i,0);
        transform.updateMatrix();
        stones.setMatrixAt(i,transform.matrix);
        for(let j=0;j<2;j++) {
          const grassOffset=side*(w+1.1+j*1.3+spread);
          transform.position.set(centre(track,s)+grassOffset,height(track,s,grassOffset)+.29,-s+j);
          transform.scale.set(.45+spread,.66-.3*spread,.52+spread);
          transform.updateMatrix();
          grass.setMatrixAt(i*2+j,transform.matrix);
        }
      }
      scene.add(stones,grass);
    }
    const summit=new THREE.ConeGeometry(1,1,5);
    const mountains=new THREE.InstancedMesh(summit,relief,Math.ceil(track.length/26));
    for(let i=0;i<mountains.count;i++) {
      const s=i*26, side=i%2?-1:1;
      transform.position.set(centre(track,s)+side*(40+i%3*8),ground(track,s)+6+i%4*1.2,-s-30);
      transform.scale.set(18+i%4*2,15+i%3*8,22);
      transform.rotation.y=i*1.4;
      transform.updateMatrix();
      mountains.setMatrixAt(i,transform.matrix);
    }
    scene.add(mountains);

    const arch=new THREE.BoxGeometry(1,1,1), gate=material(0x4ee7ba);
    for(let marker=0;marker<=segments;marker++) {
      const s=track.length*marker/segments, x=centre(track,s), y=ground(track,s);
      const finish=marker===segments;
      const mat=finish?white:marker===0?edge:gate;
      for(const side of [-1,1]) piece(arch,mat,x+side*(w+.24),y+1.7,-s).scale.set(.2,3.4,.22);
      piece(arch,mat,x,y+3.4,-s).scale.set(track.width+.68,.21,.27);
      if(finish||marker===0) {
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
    const rim=new THREE.TorusGeometry(.326,.021,5,18);
    const spoke=new THREE.CylinderGeometry(.011,.011,.63,5);
    const helmet=new THREE.SphereGeometry(.21,12,8);
    function bike(isGhost) {
      const rig=new THREE.Group(), rider=new THREE.Group(), frame=material(appearance.colour), jersey=material(appearance.jersey);
      const grip=material(appearance.grips), alloy=material(appearance.wheels), steel=material(0xc6c7ba);
      const ghostMat=new THREE.MeshBasicMaterial({color:0x73ffe1,transparent:true,opacity:.46,depthWrite:false,side:THREE.DoubleSide});
      rig.add(rider);scene.add(rig);
      function line(from,to,mat,width=1,parent=rider) {
        const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to), middle=a.clone().lerp(b,.5);
        const node=piece(cylinder,isGhost?ghostMat:mat,middle.x,middle.y,middle.z,parent);
        node.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());
        node.scale.set(width,a.distanceTo(b),width);
      }
      const forkRoot=new THREE.Group(), forkTravel=new THREE.Group();
      rider.add(forkRoot);forkRoot.position.set(0,1.13,-.51);forkRoot.add(forkTravel);
      const wheels=[[-.21,-.73,forkTravel],[.72,.40,rider]].map(([z,y,parent])=>{
        const spin=new THREE.Group();
        parent.add(spin);spin.position.set(0,y,z);
        piece(tire,isGhost?ghostMat:dark,0,0,0,spin).rotateY(Math.PI/2);
        piece(rim,isGhost?ghostMat:alloy,0,0,0,spin).rotateY(Math.PI/2);
        for(let i=0;i<5;i++) piece(spoke,isGhost?ghostMat:steel,0,0,0,spin).rotateX(i*Math.PI/5);
        return spin;
      });
      const seat=[0,1.06,.36], crank=[0,.53,.15], fork=[0,1.13,-.51];
      line([0,.4,.72],seat,frame);line([0,.4,.72],crank,frame);
      line(seat,fork,frame);line(fork,crank,frame);line(crank,seat,frame);
      for(const x of [-.092,.092]) {
        line([x,0,0],[x,-.54,-.157],steel,.56,forkRoot);
        line([x,-.29,-.09],[x,-.73,-.21],frame,.78,forkTravel);
      }
      line([0,0,0],[0,.10,-.08],steel,.57,forkRoot);
      line([-.29,.10,-.08],[.29,.10,-.08],steel,.48,forkRoot);
      line([-.36,.10,-.08],[-.24,.10,-.08],grip,.68,forkRoot);
      line([.24,.10,-.08],[.36,.10,-.08],grip,.68,forkRoot);
      piece(arch,dark,0,1.10,.36,rider).scale.set(.19,.075,.33);
      const hips=[0,1.31,.36], shoulders=[0,1.72,-.17];
      const body=new THREE.Group(); rider.add(body);
      line(hips,shoulders,jersey,3,body);
      for(const sign of [-1,1]) {
        const knee=[sign*.18,.98,-.15];
        line(hips,knee,dark,1.4,body);line(knee,[sign*.17,.59,.24],dark,1.3,body);
        const elbow=[sign*.26,1.44,-.31];
        line([sign*.12,1.68,-.17],elbow,jersey,1.2,body);
        line(elbow,[sign*.29,1.24,-.57],dark,.88,body);
      }
      piece(helmet,isGhost?ghostMat:white,0,1.90,-.29,body).scale.set(.94,1,1.13);
      piece(arch,isGhost?ghostMat:dark,0,1.89,-.47,body).scale.set(.27,.064,.19);
      const decals={};
      if(!isGhost) {
        decals.stripe=piece(arch,white,0,1.47,.245,body);
        decals.stripe.scale.set(.25,.12,.032);
        decals.stripe.rotation.x=-.7;
        decals.diamond=piece(arch,edge,0,1.48,.237,body);
        decals.diamond.scale.set(.13,.13,.05);
        decals.diamond.rotation.set(-.7,0,Math.PI/4);
      }
      return {rig,rider,body,frame,grip,alloy,jersey,decals,forkRoot,forkTravel,wheels};
    }

    const player=bike(false), ghost=bike(true);
    function setDecal(value) {
      for(const [name,mesh] of Object.entries(player.decals)) mesh.visible=name===value;
    }
    setDecal(appearance.decal);
    function setAppearance(value) {
      player.frame.color.setHex(value.colour);
      player.grip.color.setHex(value.grips);
      player.alloy.color.setHex(value.wheels);
      player.jersey.color.setHex(value.jersey);
      setDecal(value.decal);
    }
    const shadowMat=new THREE.MeshBasicMaterial({color:0x242a28,transparent:true,opacity:.23,depthWrite:false});
    const shadow=piece(new THREE.CircleGeometry(.7,20),shadowMat,0,0,0);
    shadow.rotateX(-Math.PI/2);
    shadow.scale.set(.8,1.65,1);
    const target=new THREE.Vector3(), gaze=new THREE.Vector3();
    let placed=false;
    function place(model,state) {
      const x=centre(track,state.s)+state.offset, y=height(track,state.s,state.offset)+state.hop;
      model.rig.position.set(x,y+.08,-state.s);
      model.rig.rotation.y=-heading(track,state.s);
      model.rider.position.y=-(state.suspension || state.compression)*.38;
      model.rider.quaternion.setFromAxisAngle(axle,Math.atan(slope(track,state.s))+(state.trickAxis?0:state.rotation));
      if (state.trickAxis) model.rider.rotateY(state.trickAxis*state.rotation);
      model.rider.rotateZ(Math.atan(bank(track,state.s))-state.steer*.37);
      model.forkRoot.rotation.y=-state.steer*.31;
      model.forkTravel.position.y=state.suspension || 0;
      for(const wheel of model.wheels) wheel.rotation.x=-(state.wheel || state.s/.4);
    }

    function render(state,best,{view,fov,reduced,delta,snap}) {
      place(player,state);
      const close=view!=='chase';
      player.body.visible=!close;
      player.rider.visible=view!=='first';
      shadow.position.set(player.rig.position.x,height(track,state.s,state.offset)+.102,-state.s);
      shadow.rotation.set(-Math.PI/2,0,0);
      shadow.rotateY(Math.atan(bank(track,state.s)));
      shadowMat.opacity=.24/(1+state.hop);
      ghost.rig.visible=!!best;
      if(best) place(ghost,best);
      const distance=close?-.4:5.9, rise=view==='first'?1.78:view==='chest'?1.34:3.37;
      const behind=state.s-distance, offset=state.offset*(close?1:.84);
      const shake=reduced?0:state.compression*Math.sin(state.s*9)*.35;
      target.set(centre(track,behind)+offset,height(track,behind,offset)+state.hop*(close?.95:.54)+rise+shake,-behind);
      const ahead=state.s+(close?12:10);
      gaze.set(centre(track,ahead)+state.offset*.43,ground(track,ahead)+1.17+state.hop*.34,-ahead);
      if(!placed || snap) camera.position.copy(target);
      else camera.position.lerp(target,1-Math.exp(-delta*(close?23:10)));
      if(camera.fov!==fov) { camera.fov=fov;camera.updateProjectionMatrix(); }
      camera.lookAt(gaze);
      placed=true;
      renderer.render(scene,camera);
    }
    function resize(width,height) { camera.aspect=width/height;camera.updateProjectionMatrix(); }
    function dispose() {
      const geometries=new Set(), materials=new Set();
      scene.traverse(node=>{if(node.geometry) geometries.add(node.geometry);if(node.material) materials.add(node.material);if(node.isInstancedMesh) node.dispose();});
      for(const asset of [...geometries,...materials]) asset.dispose();
      groundTexture.dispose();
    }
    return {render,resize,dispose,setAppearance};
  }

  return {build};
})();
