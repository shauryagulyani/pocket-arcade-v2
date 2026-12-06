const speedTrialsRender = (() => {
  function trackGeometry(THREE,data) {
    const curve = new THREE.CatmullRomCurve3(data.points.map(point=>new THREE.Vector3(...point)),true,'centripetal');
    curve.arcLengthDivisions = 720;
    const length = curve.getLength(), count = 420;
    const samples = curve.getSpacedPoints(count);
    const normal = index => {
      const a = samples[(index+count-1)%count], b = samples[(index+1)%count];
      return new THREE.Vector3(a.z-b.z,0,b.x-a.x).normalize();
    };
    function line(distance,offset=0) {
      const arc = ((distance%length)+length)%length;
      const fraction = arc/length;
      const point = curve.getPointAt(fraction);
      const direction = curve.getTangentAt(fraction);
      point.addScaledVector(new THREE.Vector3(-direction.z,0,direction.x).normalize(),offset);
      return {point,direction};
    }
    function bend(distance) {
      const before = line(distance-2).direction, after = line(distance+2).direction;
      return (before.x*after.z-before.z*after.x)/4;
    }
    return {...data,curve,length,count,samples,normal,line,bend};
  }

  function build(THREE,renderer,track,color) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(track.sky);
    scene.fog = new THREE.FogExp2(track.fog,.0052);
    const camera = new THREE.PerspectiveCamera(62,1,.15,900);
    scene.add(new THREE.HemisphereLight(0xffffff,track.land,2.35));
    const sun = new THREE.DirectionalLight(0xfff2df,2);
    sun.position.set(-20,50,-31);
    scene.add(sun);

    const material = color => new THREE.MeshStandardMaterial({color,roughness:.82});
    const land = new THREE.Mesh(new THREE.PlaneGeometry(1000,1000),material(track.land));
    land.rotation.x = -Math.PI/2;
    land.position.y = -.13;
    scene.add(land);
    const roadWidth = track.width/2;
    function ribbon(left,right,color,height) {
      const positions = [];
      function point(index,offset) {
        const i = index%track.count;
        return track.samples[i].clone().addScaledVector(track.normal(i),offset).add(new THREE.Vector3(0,height,0));
      }
      for (let i=0;i<track.count;i++) {
        const a=point(i,left), b=point(i,right), c=point(i+1,left), d=point(i+1,right);
        for (const vertex of [a,c,b,b,c,d]) positions.push(vertex.x,vertex.y,vertex.z);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.computeVertexNormals();
      const surface = material(color);
      surface.side = THREE.DoubleSide;
      scene.add(new THREE.Mesh(geometry,surface));
    }
    ribbon(-roadWidth-1.2,roadWidth+1.2,0x18213a,.025);
    ribbon(-roadWidth,roadWidth,0x333952,.05);
    ribbon(-roadWidth-.66,-roadWidth-.17,track.edge,.08);
    ribbon(roadWidth+.17,roadWidth+.66,track.edge,.08);
    const paint = material(0xeaf3fa);
    const dash = new THREE.BoxGeometry(.16,.026,2.15);
    for (let d=3;d<track.length-3;d+=8) {
      const {point,direction} = track.line(d);
      const mark = new THREE.Mesh(dash,paint);
      mark.position.copy(point); mark.position.y+=.06;
      mark.rotation.y=Math.atan2(direction.x,direction.z);
      scene.add(mark);
    }
    const markers = [];
    const beamMaterial = new THREE.MeshBasicMaterial({color:track.edge});
    const postMaterial = material(0x1a2040);
    for (let i=0;i<speedTrialsCore.checkpointsPerLap;i++) {
      const gate = new THREE.Group();
      const {point,direction} = track.line(track.length/speedTrialsCore.checkpointsPerLap*i);
      gate.position.copy(point);
      gate.rotation.y=Math.atan2(direction.x,direction.z);
      for (const x of [-roadWidth,roadWidth]) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(.38,4,.5),postMaterial);
        pole.position.set(x,2,0);
        gate.add(pole);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(track.width+.42,.27,.4),beamMaterial.clone());
      beam.position.y=3.84;
      gate.add(beam); markers.push(beam.material); scene.add(gate);
    }
    const propGeo = new THREE.ConeGeometry(1,3,5);
    const propMaterial = material(track.props);
    let randomState = 137;
    const random = () => {
      randomState = (randomState*48271)%2147483647;
      return randomState/2147483647;
    };
    const decorations = new THREE.InstancedMesh(propGeo,propMaterial,160);
    const marker = new THREE.Object3D();
    for (let i=0;i<160;i++) {
      const dir = i%2 ? 1 : -1;
      const {point} = track.line(random()*track.length,dir*(roadWidth+6+random()*23));
      marker.position.set(point.x,1.8,point.z);
      marker.rotation.y=random()*Math.PI;
      marker.scale.set(1+random()*2,1+random()*1.65,1+random()*2);
      marker.updateMatrix();
      decorations.setMatrixAt(i,marker.matrix);
    }
    scene.add(decorations);

    function car(accent,ghost=false) {
      const group = new THREE.Group();
      const shell = ghost ? new THREE.MeshBasicMaterial({color:accent,transparent:true,opacity:.34,depthWrite:false})
        : new THREE.MeshStandardMaterial({color:accent,metalness:.36,roughness:.29});
      const trim = ghost ? shell : material(0x10152b);
      const lamps = ghost ? shell : new THREE.MeshBasicMaterial({color:0xfce7a2});
      function part(size,position,surface) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size),surface);
        mesh.position.set(...position);
        group.add(mesh);
      }
      part([1.98,.45,3.3],[0,.52,0],shell);
      part([1.44,.45,1.42],[0,.89,-.28],trim);
      part([1.92,.14,.28],[0,1.03,-1.45],shell);
      part([2.07,.12,.58],[0,.33,1.42],trim);
      for (const x of [-.74,.74]) {
        part([.34,.14,.09],[x,.59,1.66],lamps);
        for (const z of [-1.03,1.06]) part([.46,.52,.67],[x*1.28,.34,z],trim);
      }
      scene.add(group);
      return {object:group,shell};
    }

    const player = car(color);
    const ghostCar = car(0x88fbea,true);
    const destination = new THREE.Vector3(), aim = new THREE.Vector3();
    let cameraPlaced = false, activeGate = -1;
    function place(car,state) {
      const {point,direction} = track.line(state.distance,state.offset);
      car.object.position.copy(point);
      car.object.position.y+=.06;
      car.object.rotation.y=Math.atan2(direction.x,direction.z);
      return {point,direction};
    }
    function render(state,ghost,wide,reset=false) {
      const {point,direction} = place(player,state);
      player.object.rotation.y-=state.sideSpeed*.023;
      ghostCar.object.visible = !!ghost;
      if (ghost) place(ghostCar,ghost);
      const focusGate = (state.checkpoint+1)%markers.length;
      if (focusGate!==activeGate) {
        markers.forEach((beam,i)=>beam.color.setHex(i===focusGate ? track.edge : 0x657188));
        activeGate=focusGate;
      }
      destination.copy(point).addScaledVector(direction,wide?-15:-8);
      destination.y+=wide?13:4.3;
      aim.copy(point).addScaledVector(direction,wide?6:10);
      aim.y+=.65;
      if (!cameraPlaced || reset) camera.position.copy(destination);
      else camera.position.lerp(destination,.14);
      cameraPlaced = true;
      camera.lookAt(aim);
      renderer.render(scene,camera);
    }
    function resize(width,height) {
      camera.aspect = width/height;
      camera.updateProjectionMatrix();
    }
    function dispose() {
      const geometry = new Set(), materials = new Set();
      scene.traverse(object=>{
        if (object.geometry) geometry.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      geometry.forEach(item=>item.dispose());
      materials.forEach(item=>item.dispose());
    }
    return {render, resize, dispose, setColor(color) { player.shell.color.setHex(color); }};
  }
  return {trackGeometry,build};
})();
