const mtbDownhillRender = (() => {
  const palettes = {
    Forest:{sky:0xa8ccda,land:0x4d7547,rough:0x75945e,trail:0x9e6745,edge:0xb88355,plant:0x315c49,far:0x618691},
    Mountain:{sky:0xacc6e5,land:0x69778a,rough:0x9fa5a7,trail:0x9b8c83,edge:0xc6ac91,plant:0x3d5266,far:0x7486b2},
    Desert:{sky:0xeac09c,land:0xaf6644,rough:0xd89259,trail:0xd6a267,edge:0xffcd81,plant:0x887447,far:0xbe886d},
    Canyon:{sky:0xffc694,land:0x9b4a31,rough:0xd48355,trail:0xd89f70,edge:0xdf9c64,plant:0x95804b,far:0xbb6350,light:0xffd0a3},
    Bush:{sky:0xc5d7c9,land:0x78814e,rough:0xaca264,trail:0xb08363,edge:0x9c7649,plant:0x81935e,far:0x8b9f80,light:0xffe6af},
    Snow:{sky:0xa6c3de,land:0xc7d4e1,rough:0xd6dde3,trail:0xb4c2ce,edge:0xd9e5eb,plant:0x607c83,far:0x7897b6,light:0xc2dbff},
    Park:{sky:0xb8d9e4,land:0x6a8a53,rough:0x87994c,trail:0xa9855e,edge:0xc6a077,plant:0x517d5b,far:0x7e9e95,light:0xffedcd},
    Night:{sky:0x141b31,land:0x333f5b,rough:0x394563,trail:0x61596b,edge:0x534c65,plant:0x304057,far:0x222b47,light:0xa3c0f8}
  };
  const profiles={
    low:{distance:93,detail:22,foliage:5.9,texture:1,shadow:'contact',effects:false},
    medium:{distance:132,detail:39,foliage:3.9,texture:2,shadow:'contact',effects:true},
    high:{distance:168,detail:52,foliage:3.2,texture:4,shadow:'dynamic',effects:true},
    ultra:{distance:205,detail:67,foliage:2.9,texture:8,shadow:'dynamic',effects:true}
  };

  function build(THREE,renderer,track,appearance,quality) {
    const {centre,ground,slope,heading,height,bank,sector,segments,checkpointAt} = mtbDownhillCore;
    const distances=profiles[quality.preset] ?? profiles.medium;
    const renderDistance=quality.distance || distances.distance;
    const shadowQuality=quality.shadow==='preset'?distances.shadow:quality.shadow;
    const lowDetail=quality.preset==='low';
    const p=palettes[track.area];
    const modern=!!track.dynamics;
    const night=track.area==='Night';
    const desert=['Desert','Canyon'].includes(track.area);
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(p.sky);
    scene.fog=new THREE.Fog(p.sky,renderDistance*.31,renderDistance-7);
    const camera=new THREE.PerspectiveCamera(68,1,.09,renderDistance);
    const hemi=new THREE.HemisphereLight(night?0x9ab8ff:0xfff1d9,0x687b9a,night?1.35:2.25);
    const sun=new THREE.DirectionalLight(p.light ?? 0xffedcd,night?.65:2);
    const cast=shadowQuality==='dynamic';
    renderer.shadowMap.enabled=cast;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    sun.castShadow=cast;
    if(cast) {
      Object.assign(sun.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:1,far:46});
      const size=quality.preset==='ultra'?1024:512;
      sun.shadow.mapSize.set(size,size);
      sun.shadow.normalBias=.045;
    }
    sun.position.set(-22,32,9);
    scene.add(hemi,sun,sun.target);
    const headlight=night && !lowDetail?new THREE.SpotLight(0xf1dec1,145,24,Math.PI/6,.65,1.5):null;
    if(headlight) scene.add(headlight,headlight.target);
    const material=colour=>new THREE.MeshLambertMaterial({color:colour});
    const stone=material(desert?0xa35b3e:track.area==='Snow'?0x8ca3b1:0x677777);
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
    groundTexture.anisotropy=distances.texture;
    groundTexture.needsUpdate=true;
    const trailColour=new THREE.Color();
    const trackSurface=new THREE.MeshLambertMaterial({vertexColors:true,map:groundTexture});
    const geometries=new Set(), materials=new Set(), ranges=[];
    const w=track.width/2;
    function terrainHeight(s,offset) {
      const roughness=Math.min(1,Math.max(0,Math.abs(offset)-w-.55)/8);
      const berm=modern ? roughness*(.7*Math.sin(s*.13+offset*.22)+Math.abs(offset)*(desert?.084:.041)) : 0;
      return height(track,s,offset)+.073+berm;
    }
    const piece=(geometry,mat,x,y,z,parent=scene)=>{
      geometries.add(geometry);materials.add(mat);
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.set(x,y,z);
      parent.add(mesh);
      return mesh;
    };

    function ribbon(columns,start,end,spacing,interior=null) {
      const xyz=[], rgb=[], uv=[], faces=[];
      const rows=Math.ceil((end-start)/spacing);
      const all=columns.map((_,index)=>index);
      let previous=null, previousStart=0;
      for(let row=0;row<=rows;row++) {
        const s=start+(end-start)*row/rows;
        const origin=centre(track,s), segment=sector(track,s);
        const indexes=row>0 && row<rows && interior ? interior : all;
        const base=xyz.length/3;
        for(const index of indexes) {
          const [offset,finish]=columns[index];
          const rough=finish==='land';
          xyz.push(origin+offset,terrainHeight(s,offset),-s);
          uv.push(offset*.26,s*.27);
          trailColour.setHex(rough ? index%2?p.rough:p.land : finish==='edge'?p.edge:segment?.tint ?? p.trail);
          const typicalLine=Math.sin(s*.052)*.50;
          const wear=rough?0:.12*Math.exp(-Math.abs(offset-typicalLine)*.85);
          trailColour.multiplyScalar(1+.10*Math.sin(s*.31+index)+.035*Math.sin(s*.216-index*2)+wear);
          rgb.push(trailColour.r,trailColour.g,trailColour.b);
        }
        if(previous) {
          // Stitch the narrower interior rows to the complete shared borders.
          let a=0,b=0;
          while(a+1<previous.length || b+1<indexes.length) {
            if(b+1>=indexes.length || (a+1<previous.length && previous[a+1]<=indexes[b+1])) {
              faces.push(previousStart+a,previousStart+a+1,base+b);
              a++;
            } else {
              faces.push(previousStart+a,base+b+1,base+b);
              b++;
            }
          }
        }
        previous=indexes;
        previousStart=base;
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geometry.setIndex(faces);
      geometry.computeVertexNormals();
      const mesh=piece(geometry,trackSurface,0,0,0);
      mesh.receiveShadow=cast;
      return mesh;
    }

    const columns=[[-58,'land'],[-25,'land'],[-13,'land'],[-w-.55,'edge'],[-w,'edge'],[-w+.28,'trail'],
      [-w*.38,'trail'],[0,'trail'],[w*.38,'trail'],[w-.28,'trail'],[w,'edge'],[w+.55,'edge'],[13,'land'],[25,'land'],[58,'land']];
    const lowColumns=[0,2,3,5,6,7,8,9,11,12,14];
    for(let start=-14;start<track.length+65;start+=36) {
      const end=Math.min(start+36,track.length+65);
      const near=ribbon(columns,start,end,lowDetail?1.5:.85,lowDetail?lowColumns:null);
      // Both levels share the same cross-section at the seam.
      const far=ribbon(columns,start,end,4.5,[0,2,3,5,7,9,11,12,14]);
      ranges.push({start,end,near:[near],far:[far]});
    }

    const rock=new THREE.DodecahedronGeometry(.62,0);
    for(const [s,x] of track.rocks)
      piece(rock,stone,centre(track,s)+x,height(track,s,x)+.29,-s).rotation.set(.3,s,.2);

    const bush=track.area==='Bush';
    const evergreen=[[.24,-.50],[.88,-.46],[.99,-.34],[.62,-.31],[.78,-.14],[.48,-.12],
      [.61,.05],[.33,.08],[.41,.24],[0,.52]];
    const prop=desert||bush?new THREE.DodecahedronGeometry(1,0):
      lowDetail?new THREE.LatheGeometry(evergreen.map(([radius,y])=>new THREE.Vector2(radius,y)),5):
        new THREE.ConeGeometry(1,1,6);
    const farProp=desert||bush?prop:new THREE.ConeGeometry(1,1,4);
    const spacing=distances.foliage, repeats=Math.floor(track.length/spacing);
    const layers=modern&&!desert&&!bush&&!lowDetail?3:1;
    const trunkGeometry=desert?null:new THREE.CylinderGeometry(.12,.22,1,5);
    const bark=trunkGeometry?material(0x593f32):null;
    const transform=new THREE.Object3D();
    const fraction = number=>number-Math.floor(number);
    const groupSize=Math.ceil(42/spacing);
    for(let start=0;start<repeats;start+=groupSize) {
      const count=Math.min(groupSize,repeats-start);
      const brush=new THREE.InstancedMesh(prop,plant,count*layers);
      const distant=new THREE.InstancedMesh(farProp,plant,count);
      const trunks=trunkGeometry?new THREE.InstancedMesh(trunkGeometry,bark,count):null;
      for(let local=0;local<count;local++) {
        const index=start+local;
        const s=index*spacing+spacing, side=index%2?1:-1;
        const spread=fraction(Math.sin(index*3.568)*4739);
        const treeHeight=desert?1.18+spread*3.4:4.5+spread*7.5;
        const offset=side*(w+3.1+spread*(index%5===0?29:12));
        const base=height(track,s,offset);
        transform.position.set(centre(track,s)+offset,base+treeHeight*.52,-s);
        transform.rotation.y=index;
        for(let layer=0;layer<layers;layer++) {
          const width=treeHeight*(.27-layer*.047);
          transform.position.y=base+treeHeight*(bush?.84:.55+layer*.20);
          transform.scale.set(width,treeHeight*(bush?.27:layers>1?.57:.85),width*.92);
          transform.updateMatrix();
          brush.setMatrixAt(local*layers+layer,transform.matrix);
          brush.setColorAt(local*layers+layer,new THREE.Color().setRGB(.61+spread*.25+layer*.06,.67+spread*.25+layer*.08,.67+layer*.09));
        }
        transform.position.y=base+treeHeight*(bush?.81:.63);
        transform.scale.set(treeHeight*.28,treeHeight*(bush?.23:.89),treeHeight*.26);
        transform.updateMatrix();
        distant.setMatrixAt(local,transform.matrix);
        if(trunks) {
          transform.position.y=base+treeHeight*(bush?.36:.18);
          transform.scale.set(1+spread,treeHeight*(bush?.82:.45),1+spread);
          transform.updateMatrix();
          trunks.setMatrixAt(local,transform.matrix);
        }
      }
      scene.add(brush,distant);
      if(trunks) scene.add(trunks);
      ranges.push({start:start*spacing,end:(start+count)*spacing,near:trunks?[brush,trunks]:[brush],far:[distant]});
    }
    if(modern&&!lowDetail) {
      const stones=new THREE.InstancedMesh(rock,stone,Math.floor(track.length/(lowDetail?12:7)));
      const grass=new THREE.InstancedMesh(new THREE.ConeGeometry(.6,.78,4),material(night?0x374662:track.area==='Snow'?0xaabbc7:0x546e38),stones.count*2);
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
    const summit=desert?new THREE.CylinderGeometry(.61,1,1,6):new THREE.ConeGeometry(1,1,5);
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
      const s=checkpointAt(track,marker), x=centre(track,s);
      const finish=marker===segments;
      const mat=finish?white:marker===0?edge:gate;
      const markers=new THREE.Group();
      scene.add(markers);
      const left=terrainHeight(s,-w-.24), right=terrainHeight(s,w+.24);
      const top=Math.max(left,right)+3.4;
      piece(arch,mat,x-w-.24,(top+left)*.5,-s,markers).scale.set(.2,top-left,.22);
      piece(arch,mat,x+w+.24,(top+right)*.5,-s,markers).scale.set(.2,top-right,.22);
      piece(arch,mat,x,top,-s,markers).scale.set(track.width+.68,.21,.27);
      if(finish||marker===0) {
        for(let i=0;i<10;i++) {
          const offset=-w+(i+.5)*track.width/10;
          const tile=piece(arch,i%2?dark:white,x+offset,terrainHeight(s,offset)+.012,-s,markers);
          tile.scale.set(track.width/10,.03,.42);
          tile.rotation.z=Math.atan(bank(track,s));
        }
      }
      batch(markers);
    }
    const jumpMarkers=new THREE.InstancedMesh(arch,material(p.edge),track.rises.length*2);
    for(const [index,s] of track.rises.entries()) {
      for(const [lane,side] of [-1,1].entries()) {
        const offset=side*(w-.36);
        transform.position.set(centre(track,s)+offset,terrainHeight(s,offset)+.36,-s);
        transform.scale.set(.27,.72,.34);
        transform.rotation.set(0,-heading(track,s),.12*side);
        transform.updateMatrix();
        jumpMarkers.setMatrixAt(index*2+lane,transform.matrix);
      }
    }
    scene.add(jumpMarkers);

    let starfield;
    if(night) {
      const positions=[];
      for(let i=0;i<124;i++) {
        positions.push((fraction(Math.sin(i*6.74)*7394)-.5)*150,
          28+fraction(Math.sin(i*.93)*6739)*62,-fraction(Math.sin(i*2.4)*1029)*155);
      }
      const stars=new THREE.BufferGeometry();
      stars.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      starfield=new THREE.Points(stars,new THREE.PointsMaterial({color:0xc6dafa,size:1.6,sizeAttenuation:false,fog:false}));
      scene.add(starfield);
      const lampMat=new THREE.MeshBasicMaterial({color:0xf8d592});
      for(let s=12;s<track.length;s+=36) {
        const side=s%72<36?-1:1, offset=side*(w+.65);
        const x=centre(track,s)+offset, y=height(track,s,offset);
        piece(arch,dark,x,y+.9,-s).scale.set(.12,1.8,.14);
        piece(arch,lampMat,x,y+1.83,-s).scale.set(.24,.22,.27);
        piece(arch,edge,x,y+1.98,-s).scale.set(.32,.09,.34);
      }
    }

    // Combine geometry within each moving group. Animation and palette changes stay independent.
    const paintedRigs=[];
    const painted=new THREE.MeshLambertMaterial({vertexColors:true});
    function batch(group, excluded=[], mergeColours=false) {
      const byMaterial=new Map();
      for(const node of group.children) {
        if(!node.isMesh || excluded.includes(node)) continue;
        const colour=mergeColours?painted:node.material;
        if(!byMaterial.has(colour)) byMaterial.set(colour,[]);
        byMaterial.get(colour).push(node);
      }
      const point=new THREE.Vector3(), normal=new THREE.Vector3(), normalMatrix=new THREE.Matrix3();
      for(const [mat,nodes] of byMaterial) {
        if(nodes.length<2) continue;
        const positions=[],normals=[],indices=[],parts=[];
        for(const node of nodes) {
          const base=positions.length/3;
          const source=node.geometry, vertices=source.getAttribute('position'), directions=source.getAttribute('normal');
          if(mergeColours) parts.push({start:base,count:vertices.count,colour:node.material.color});
          node.updateMatrix();
          normalMatrix.getNormalMatrix(node.matrix);
          for(let i=0;i<vertices.count;i++) {
            point.fromBufferAttribute(vertices,i).applyMatrix4(node.matrix);
            normal.fromBufferAttribute(directions,i).applyNormalMatrix(normalMatrix);
            positions.push(point.x,point.y,point.z);
            normals.push(normal.x,normal.y,normal.z);
          }
          const index=source.getIndex();
          for(let i=0;i<(index?.count ?? vertices.count);i++) indices.push(base+(index?index.getX(i):i));
          group.remove(node);
        }
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
        geometry.setIndex(indices);
        if(mergeColours) {
          const attribute=new THREE.BufferAttribute(new Float32Array(positions.length),3);
          geometry.setAttribute('color',attribute);
          paintedRigs.push({attribute,parts});
        }
        piece(geometry,mat,0,0,0,group);
      }
    }

    function paintRigs() {
      for(const {attribute,parts} of paintedRigs) {
        for(const {start,count,colour} of parts) {
          for(let i=start;i<start+count;i++) attribute.setXYZ(i,colour.r,colour.g,colour.b);
        }
        attribute.needsUpdate=true;
      }
    }
    const axle=new THREE.Vector3(1,0,0);
    const up=new THREE.Vector3(0,1,0);
    const cylinder=new THREE.CylinderGeometry(.065,.065,1,7);
    const tire=new THREE.TorusGeometry(.367,.057,6,lowDetail?14:22);
    const rim=new THREE.TorusGeometry(.318,.021,5,lowDetail?14:22);
    const spoke=new THREE.CylinderGeometry(.011,.011,.63,5);
    const rotor=new THREE.RingGeometry(.07,.13,12);
    const hub=new THREE.CylinderGeometry(.044,.044,.15,8);
    const lug=new THREE.BoxGeometry(.11,.026,.044);
    const helmet=new THREE.SphereGeometry(.21,12,8);
    const chainwheel=new THREE.TorusGeometry(.112,.011,4,lowDetail?11:18);
    const sprocket=new THREE.TorusGeometry(.075,.009,4,lowDetail?9:14);
    const saddle=new THREE.SphereGeometry(1,10,5);
    const limbGeometry=lowDetail?new THREE.CylinderGeometry(.068,.083,.448,6):
      new THREE.CapsuleGeometry(.074,.3,2,7);
    const limbMaterial=new THREE.MeshLambertMaterial();
    const transformLimb=new THREE.Object3D();
    const direction=new THREE.Vector3(), bendAxis=new THREE.Vector3();
    const hip=new THREE.Vector3(), shoulder=new THREE.Vector3(), pedal=new THREE.Vector3(), hand=new THREE.Vector3();
    const joint=new THREE.Vector3();
    const pedalReach=.158;
    function link(mesh,index,a,b,thickness) {
      direction.subVectors(b,a);
      const length=Math.max(.001,direction.length());
      transformLimb.position.copy(a).addScaledVector(direction,.5);
      transformLimb.quaternion.setFromUnitVectors(up,direction.multiplyScalar(1/length));
      transformLimb.scale.set(thickness,length/.448,thickness);
      transformLimb.updateMatrix();
      mesh.setMatrixAt(index,transformLimb.matrix);
    }
    function articulate(mesh,index,a,b,upper,lower,side,knee) {
      direction.subVectors(b,a);
      const length=Math.max(.001,direction.length());
      const distance=Math.min(length,upper+lower-.001);
      direction.multiplyScalar(1/length);
      const reach=THREE.MathUtils.clamp((upper*upper-lower*lower+distance*distance)/(2*distance),0,upper);
      bendAxis.set(side*.31,knee?.22:-.5,knee?-1:.67);
      bendAxis.addScaledVector(direction,-bendAxis.dot(direction)).normalize();
      joint.copy(a).addScaledVector(direction,reach).addScaledVector(bendAxis,Math.sqrt(Math.max(0,upper*upper-reach*reach)));
      link(mesh,index,a,joint,knee?1.14:1.02);
      link(mesh,index+1,joint,b,knee?.95:.82);
    }

    function bike(isGhost) {
      const rig=new THREE.Group(), rider=new THREE.Group(), frame=material(appearance.colour), jersey=material(appearance.jersey);
      const forkFinish=material(appearance.fork ?? 0xb4bac3);
      const grip=material(appearance.grips), alloy=material(appearance.wheels), steel=material(0xc6c7ba);
      const rubber=material(appearance.tyre ?? 0x1e242b), pedalFinish=material(appearance.pedals ?? 0x343942);
      const tyres=[],footrests=[],limbs=isGhost?null:new THREE.InstancedMesh(limbGeometry,limbMaterial,8);
      if(limbs) { limbs.name='Rider limbs';limbs.frustumCulled=false;limbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
      const ghostMat=new THREE.MeshBasicMaterial({color:0x73ffe1,transparent:true,opacity:.46,depthWrite:false,side:THREE.DoubleSide});
      rig.add(rider);scene.add(rig);
      function line(from,to,mat,width=1,parent=rider) {
        const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to), middle=a.clone().lerp(b,.5);
        const node=piece(cylinder,isGhost?ghostMat:mat,middle.x,middle.y,middle.z,parent);
        node.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize());
        node.scale.set(width,a.distanceTo(b),width);
      }
      const forkRoot=new THREE.Group(), forkTravel=new THREE.Group(), swingarm=new THREE.Group(), cranks=new THREE.Group();
      const rearShock=new THREE.Group(), stays=new THREE.Group();
      rider.add(rearShock,stays);
      rider.add(forkRoot);forkRoot.position.set(0,1.13,-.51);forkRoot.add(forkTravel);
      swingarm.position.set(0,.47,.18);rider.add(swingarm);
      cranks.position.set(0,.49,.135);rider.add(cranks);
      const cockpit=new THREE.Group();
      forkRoot.add(cockpit);
      const wheels=[[-.21,-.73,forkTravel],[.54,-.07,swingarm]].map(([z,y,parent])=>{
        const spin=new THREE.Group();
        parent.add(spin);spin.position.set(0,y,z);
        const tyre=piece(tire,isGhost?ghostMat:rubber,0,0,0,spin);
        tyres.push(tyre);
        tyre.rotateY(Math.PI/2);
        piece(rim,isGhost?ghostMat:alloy,0,0,0,spin).rotateY(Math.PI/2);
        if(!isGhost) {
          const spokes=lowDetail?4:7;
          for(let i=0;i<spokes;i++) piece(spoke,steel,0,0,0,spin).rotateX(i*Math.PI/spokes);
          const brake=piece(rotor,steel,-.07,0,0,spin);
          brake.rotation.y=-Math.PI/2;
          piece(hub,dark,0,0,0,spin).rotateZ(Math.PI/2);
          if(!lowDetail) for(let i=0;i<18;i++) {
            const angle=i*Math.PI/9;
            const tread=piece(lug,rubber,0,Math.cos(angle)*.417,Math.sin(angle)*.417,spin);
            tread.rotation.x=angle;
          }
        }
        batch(spin,tyres,!isGhost);
        return spin;
      });
      const seat=[0,1.06,.36], crank=[0,.49,.135], fork=[0,1.13,-.51];
      const crown=[0,.95,-.43], support=[0,.68,.27];
      line(seat,fork,frame,.79);line(crown,crank,frame,1.35);line(crank,support,frame,1);line(support,seat,steel,.69);
      line([0,.80,-.35],[0,.92,-.22],frame,1.1);
      if(!isGhost) {
        piece(chainwheel,steel,.116,0,0,cranks).rotateY(Math.PI/2);
        piece(chainwheel,frame,.127,0,0,cranks).rotateY(Math.PI/2).scale.setScalar(.82);
        for(const x of lowDetail?[.086]:[.056,.074,.092]) piece(sprocket,steel,x,-.07,.54,swingarm).rotateY(Math.PI/2);
        line([.095,.095,-.04],[.092,.006,.54],steel,.14,swingarm);
        line([.095,-.095,-.04],[.092,-.145,.54],steel,.14,swingarm);
      }
      for(const side of [-1,1]) {
        line([side*.071,0,0],[side*.071,-.07,.54],frame,.47,swingarm);
        line([side*.071,-.07,.54],[side*.065,.24,.10],frame,.40,swingarm);
        line([side*.112,0,0],[side*.145,side*pedalReach,0],steel,.40,cranks);
        const platform=piece(arch,pedalFinish,side*.158,side*pedalReach,0,cranks);
        footrests.push(platform);
        platform.scale.set(.108,.026,.107);
        line([side*.084,.4,.72],[side*.035,.98,.36],frame,.40,stays);
      }
      line([0,.84,.25],[0,.59,.10],steel,.53,rearShock);
      line([0,.76,.20],[0,.66,.14],dark,.92,rearShock);
      for(const x of [-.092,.092]) {
        line([x,0,0],[x,-.54,-.157],forkFinish,.56,forkRoot);
        line([x,-.29,-.09],[x,-.73,-.21],forkFinish,.78,forkTravel);
      }
      line([0,0,0],[0,.10,-.08],steel,.57,cockpit);
      line([-.23,.12,-.021],[0,.096,-.08],steel,.48,cockpit);
      line([0,.096,-.08],[.23,.12,-.021],steel,.48,cockpit);
      for(const side of [-1,1]) {
        line([side*.23,.12,-.021],[side*.36,.14,.024],grip,.61,cockpit);
        line([side*.20,.099,-.084],[side*.31,.106,-.072],steel,.23,cockpit);
        if(!isGhost) {
          line([side*.205,.092,-.075],[side*.095,-.035,-.19],dark,.13,cockpit);
          piece(helmet,dark,side*.29,.15,.027,cockpit).scale.set(.24,.21,.31);
        }
      }
      piece(saddle,dark,0,1.093,.35,rider).scale.set(.106,.035,.158);
      const hips=[0,1.31,.36], shoulders=[0,1.72,-.17];
      const body=new THREE.Group(); rider.add(body);
      if(limbs) rider.add(limbs);
      line(hips,shoulders,jersey,3,body);
      for(const sign of isGhost?[-1,1]:[]) {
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
      const excluded=[...Object.values(decals),...footrests,limbs];
      for(const group of [rider,forkRoot,forkTravel,cockpit,cranks,swingarm,rearShock,stays,body]) batch(group,excluded,!isGhost);
      if(!isGhost && cast) rider.traverse(node=>{ if(node.isMesh) node.castShadow=true; });
      return {rig,rider,body,frame,grip,forkFinish,alloy,jersey,pedalFinish,rubber,tyres,footrests,limbs,decals,forkRoot,forkTravel,cockpit,swingarm,cranks,rearShock,stays,wheels};
    }

    const player=bike(false), ghost=bike(true);
    const opponents=[];
    let opponentWheels;
    const wheelPose=new THREE.Object3D(), worldWheel=new THREE.Matrix4();
    const opponentColours=[0xffb66f,0x70d6ff,0xd7a8ff,0xf6e080,0x83e6a8,0xff93ac,0xbdcfff];
    function opponent(index) {
      const rig=new THREE.Group();
      const mat=material(opponentColours[index]);
      if(!opponentWheels) {
        opponentWheels=new THREE.InstancedMesh(tire,material(0x2a2f39),14);
        opponentWheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        opponentWheels.frustumCulled=false;
        scene.add(opponentWheels);
      }
      piece(cylinder,mat,0,.60,0,rig).rotateX(Math.PI/2).scale.set(1.35,1.26,1.35);
      piece(cylinder,mat,0,.78,-.47,rig).rotateX(-.28).scale.set(.95,.80,.95);
      piece(cylinder,mat,0,.91,.35,rig).rotateX(.24).scale.set(1.15,.81,1.15);
      piece(arch,mat,0,1.32,.01,rig).rotateX(-.42).scale.set(.28,.66,.24);
      piece(helmet,mat,0,1.72,-.19,rig).scale.set(.9,1,1.04);
      const legs=piece(arch,dark,0,.94,.18,rig);
      legs.scale.set(.20,.51,.26);
      rig.userData.legs=legs;
      batch(rig);
      scene.add(rig);
      return rig;
    }
    function setDecal(value) {
      for(const [name,mesh] of Object.entries(player.decals)) mesh.visible=name===value;
    }
    function setAppearance(value) {
      player.frame.color.setHex(value.colour);
      player.grip.color.setHex(value.grips);
      player.forkFinish.color.setHex(value.fork ?? 0xb4bac3);
      player.alloy.color.setHex(value.wheels);
      player.jersey.color.setHex(value.jersey);
      player.rubber.color.setHex(value.tyre ?? 0x1e242b);
      player.pedalFinish.color.setHex(value.pedals ?? 0x343942);
      for(const tyre of player.tyres) tyre.scale.z=value.wideTyre?1.33:1;
      for(const pedal of player.footrests) pedal.scale.set(value.clipless?.075:.108,.026,value.clipless?.078:.107);
      for(const side of [0,1]) {
        player.limbs.setColorAt(side*4,new THREE.Color(0x29313b));
        player.limbs.setColorAt(side*4+1,new THREE.Color(0x2d343e));
        player.limbs.setColorAt(side*4+2,player.jersey.color);
        player.limbs.setColorAt(side*4+3,player.grip.color);
      }
      player.limbs.instanceColor.needsUpdate=true;
      paintRigs();
      const hardtail=value.bike==='hardtail' || value.bike==='sprint';
      player.rearShock.visible=!hardtail;
      player.stays.visible=hardtail;
      player.cockpit.scale.x=value.bike==='downhill'?1.10:hardtail?.92:1;
      player.forkRoot.rotation.x=value.bike==='downhill'?-.035:hardtail?.023:0;
      setDecal(value.decal);
    }
    ghost.rearShock.visible=ghost.stays.visible=false;
    setAppearance(appearance);
    const shadowMat=new THREE.MeshBasicMaterial({color:0x242a28,transparent:true,opacity:.23,depthWrite:false});
    const shadow=piece(new THREE.CircleGeometry(.7,20),shadowMat,0,0,0);
    shadow.rotateX(-Math.PI/2);
    shadow.scale.set(.8,1.65,1);
    const target=new THREE.Vector3(), gaze=new THREE.Vector3(), smoothGaze=new THREE.Vector3();
    const snow=track.weather==='snow';
    const weather=distances.effects && modern;
    const dry=track.weather==='dust' || track.area==='Park';
    const calm=!snow && !dry && !night;
    const seedCount=snow?72:calm?32:42;
    const flecks=weather?new Float32Array(seedCount*3):null, fleckSeeds=weather?new Float32Array(seedCount*3):null;
    if(fleckSeeds) for(let i=0;i<fleckSeeds.length;i++) fleckSeeds[i]=fraction(Math.sin(i*9.612)*4092);
    let atmosphere, weatherTime=0;
    if(weather) {
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(flecks,3));
      const haze=new THREE.PointsMaterial({color:snow?0xeaf7ff:night?0x95a5c7:dry?0xcfa176:0xd8dda3,
        size:snow?.125:calm?.075:.22,transparent:true,opacity:snow?.67:calm?.43:.28,depthWrite:false});
      atmosphere=new THREE.Points(geometry,haze);
      atmosphere.frustumCulled=false;
      scene.add(atmosphere);
    }
    let placed=false;
    function place(model,state,animateLimbs=true) {
      const x=centre(track,state.s)+state.offset, y=height(track,state.s,state.offset)+state.hop;
      model.rig.position.set(x,y+.08,-state.s);
      model.rig.rotation.y=-heading(track,state.s)-(state.yaw || 0);
      model.rider.position.y=-(state.suspension || state.compression)*.38;
      const pitch=track.dynamics && Number.isFinite(state.pitch) ? state.pitch : Math.atan(slope(track,state.s));
      model.rider.quaternion.setFromAxisAngle(axle,pitch+(state.trickAxis?0:state.rotation));
      if (state.trickAxis) model.rider.rotateY(state.trickAxis*state.rotation);
      model.rider.rotateZ(state.lean ?? Math.atan(bank(track,state.s))-state.steer*.37);
      model.forkRoot.rotation.y=-state.steer*.27;
      model.forkTravel.position.y=state.suspension || 0;
      model.swingarm.rotation.x=-(state.rearTravel || 0)*1.25;
      const crouch=(state.landing || 0)*.14+(state.hop>0?.08:0);
      const shift=(state.load || 0)*.15;
      model.body.position.set((state.steer || 0)*-.085,-crouch,shift);
      model.body.rotation.x=(state.landing || 0)*.16+(state.load || 0)*.09;
      const crank=-(state.crank || 0);
      model.cranks.rotation.x=crank;
      for(const wheel of model.wheels) wheel.rotation.x=-(state.wheel || state.s/.4);
      if(model.limbs && animateLimbs) {
        const bar=model.forkRoot.rotation.y, width=model.cockpit.scale.x;
        const forkAngle=model.forkRoot.rotation.x;
        const sine=Math.sin(bar),cosine=Math.cos(bar);
        const forkSine=Math.sin(forkAngle),forkCosine=Math.cos(forkAngle);
        for(const [index,side] of [-1,1].entries()) {
          const pedalY=side*pedalReach*Math.cos(crank), pedalZ=side*pedalReach*Math.sin(crank);
          pedal.set(side*.162,.535+pedalY,.135+pedalZ);
          hip.set(side*.105+model.body.position.x,1.28-crouch,.32+shift);
          shoulder.set(side*.157+model.body.position.x,1.69-crouch,-.172+shift);
          const lateral=side*.33*width, forward=.018*cosine-lateral*sine;
          hand.set(lateral*cosine+.018*sine,1.13+.128*forkCosine-forward*forkSine,-.51+.128*forkSine+forward*forkCosine);
          articulate(model.limbs,index*4,hip,pedal,.455,.438,side,true);
          articulate(model.limbs,index*4+2,shoulder,hand,.305,.33,side,false);
        }
        model.limbs.instanceMatrix.needsUpdate=true;
      }
    }

    function render(state,best,{view,fov,reduced,delta,snap,rivals=[],orbit=0}) {
      const close=!orbit && (view==='first'||view==='chest');
      const cinematic=!orbit && view==='cinematic';
      player.body.visible=!close;
      player.limbs.visible=!close || view==='chest';
      place(player,state,player.limbs.visible);
      player.rider.visible=true;
      shadow.visible=shadowQuality!=='off'&&!cast;
      if(shadow.visible) {
        shadow.position.set(player.rig.position.x,height(track,state.s,state.offset)+.102,-state.s);
        shadow.rotation.set(-Math.PI/2,0,0);
        shadow.rotateY(Math.atan(bank(track,state.s)));
        shadowMat.opacity=.24/(1+state.hop);
      }
      ghost.rig.visible=!!best;
      if(best) place(ghost,best);
      const distance=close?-.32:cinematic?8.4+state.speed*.07:5.15+state.speed*.085;
      const rise=view==='first'?1.71:view==='chest'?1.47:cinematic?4.3:2.84;
      const behind=state.s-distance, offset=state.offset*(close?1:.84)+(cinematic?Math.sin(state.s*.036)*2.2+2.7:0);
      const shake=reduced?0:state.compression*Math.sin(state.s*12)*.17+(state.landing || 0)*.06;
      target.set(centre(track,behind)+offset,height(track,behind,offset)+state.hop*(close?.95:.54)+rise+shake,-behind);
      const ahead=state.s+(close?7:cinematic?6:10)+state.speed*.24;
      gaze.set(centre(track,ahead)+state.offset*(close?.91:.47)+(close?(state.yaw || 0)*4:0),
        ground(track,ahead)+(close?1.38:1.16)+state.hop*(close?.68:.34),-ahead);
      if(orbit) {
        const angle=orbit*Math.PI/180;
        target.set(player.rig.position.x+Math.sin(angle)*3.55,player.rig.position.y+1.59,player.rig.position.z+Math.cos(angle)*3.55);
        gaze.copy(player.rig.position).y+=1.0;
      }
      const blend=1-Math.exp(-delta*(close?21:cinematic?4.8:9.2));
      if(!placed || snap) { camera.position.copy(target);smoothGaze.copy(gaze); }
      else { camera.position.lerp(target,blend);smoothGaze.lerp(gaze,blend); }
      const base=terrainHeight(-camera.position.z,camera.position.x-centre(track,-camera.position.z));
      camera.position.y=Math.max(camera.position.y,base+.41);
      if(camera.fov!==fov) { camera.fov=fov;camera.updateProjectionMatrix(); }
      camera.lookAt(smoothGaze);
      if(close && !reduced) camera.rotateZ((state.lean || 0)*.17);
      const cameraDistance=-camera.position.z;
      for(const chunk of ranges) {
        const inside=chunk.end>=cameraDistance-12 && chunk.start<=cameraDistance+renderDistance;
        const lod=inside?(chunk.start<=cameraDistance+distances.detail?'near':'far'):'hidden';
        if(lod===chunk.lod) continue;
        chunk.lod=lod;
        for(const mesh of chunk.near) mesh.visible=lod==='near';
        for(const mesh of chunk.far) mesh.visible=lod==='far';
      }
      if(cast) {
        sun.target.position.copy(player.rig.position);
        sun.position.copy(sun.target.position).addScaledVector(lightDirection,26);
      }
      if(headlight) {
        headlight.position.copy(player.rig.position);
        headlight.position.y+=1.1;
        const ahead=state.s+14;
        headlight.target.position.set(centre(track,ahead)+state.offset,ground(track,ahead)+.26,-ahead);
      }
      starfield?.position.copy(camera.position);
      if(weather) {
        weatherTime+=delta;
        for(let i=0;i<flecks.length;i+=3) {
          const dist=fraction(fleckSeeds[i]+weatherTime*(snow?.12:.06))*25;
          flecks[i]=camera.position.x+(fleckSeeds[i+1]-.5)*21+Math.sin(weatherTime*.8+i)*.58;
          flecks[i+1]=camera.position.y+(fraction(fleckSeeds[i+2]-weatherTime*(snow?.23:calm?.03:.08))-.5)*(snow?11:6);
          flecks[i+2]=camera.position.z-dist;
        }
        atmosphere.geometry.attributes.position.needsUpdate=true;
        atmosphere.visible=!reduced;
      }
      placed=true;
      player.rig.updateMatrixWorld();
      if(best) ghost.rig.updateMatrixWorld();
      let wheelCount=0;
      for(let i=0;i<Math.max(rivals.length,opponents.length);i++) {
        const other=rivals[i];
        if(!other || other.s<cameraDistance-6 || other.s>cameraDistance+renderDistance) {
          if(opponents[i]) opponents[i].visible=false;
          continue;
        }
        const rig=opponents[i] ?? (opponents[i]=opponent(i));
        rig.visible=true;
        rig.position.set(centre(track,other.s)+other.offset,height(track,other.s,other.offset)+other.hop+.08,-other.s);
        rig.rotation.set(Math.atan(slope(track,other.s)),-heading(track,other.s)-other.yaw,other.lean,'YXZ');
        rig.userData.legs.rotation.x=Math.sin(other.crank || 0)*.45;
        rig.userData.legs.position.y=.94-(other.landing || 0)*.13;
        rig.updateMatrixWorld();
        for(const z of [-.62,.62]) {
          wheelPose.position.set(0,.42,z);
          wheelPose.rotation.set(-(other.wheel ?? other.s/.4),Math.PI/2,0,'XYZ');
          wheelPose.updateMatrix();
          worldWheel.multiplyMatrices(rig.matrixWorld,wheelPose.matrix);
          opponentWheels.setMatrixAt(wheelCount++,worldWheel);
        }
      }
      if(opponentWheels) {
        opponentWheels.count=wheelCount;
        if(wheelCount) opponentWheels.instanceMatrix.needsUpdate=true;
      }
      if(shadow.visible) shadow.updateMatrixWorld();
      if(cast) { sun.updateMatrixWorld();sun.target.updateMatrixWorld(); }
      if(headlight) { headlight.updateMatrixWorld();headlight.target.updateMatrixWorld(); }
      starfield?.updateMatrixWorld();
      renderer.render(scene,camera);
    }
    function resize(width,height) { camera.aspect=width/height;camera.updateProjectionMatrix(); }
    const lightDirection=new THREE.Vector3(-.58,.78,.29).normalize();
    scene.updateMatrixWorld(true);
    scene.matrixWorldAutoUpdate=false;
    function dispose() {
      scene.traverse(node=>{if(node.geometry) geometries.add(node.geometry);if(node.material) materials.add(node.material);if(node.isInstancedMesh) node.dispose();});
      for(const asset of [...geometries,...materials]) asset.dispose();
      groundTexture.dispose();
      sun.shadow.dispose();
    }
    return {render,resize,dispose,setAppearance};
  }

  return {build,profiles};
})();
