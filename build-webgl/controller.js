
const KEY = 'pocket-arcade:build-webgl:controller';
const common = { jump:0, crouch:1, inventory:3, sprint:10, pause:9 };
const menu = {select:0, back:1, up:12, down:13, left:14, right:15, close:9};
export const DEFAULT_PAD = {
  gameplay:{ ...common, build:2, primary:7, previous:4, next:5, slot1:12, edit:11 },
  building:{ ...common, build:2, wall:7, floor:5, ramp:6, cone:4, edit:11, rotate:15, alternate:14, next:13, slot1:12 },
  editing:{ ...common, build:2, primary:7, edit:11, alternate:6, cancel:5 },
  inventory:{ ...menu, close:3 }, menu
};
export const PAD_PRESETS = {
  'Builder Pro': DEFAULT_PAD,
  'Combat Pro': { ...DEFAULT_PAD, gameplay:{ ...DEFAULT_PAD.gameplay, crouch:11, edit:14 },
    building:{ ...common, build:2, primary:7, piecePrevious:4, pieceNext:5, edit:11, rotate:15, alternate:14 } },
  Standard: { ...DEFAULT_PAD, building:{ ...common, build:2, primary:7, piecePrevious:4, pieceNext:5, edit:11, rotate:15, alternate:14 } }
};
export const PAD_OPTIONS = { horizontal:110, vertical:95, buildScale:125, editScale:85, leftDead:15, rightDead:15, triggerDead:25,
  curve:'Linear', rumble:false, sprintToggle:false, crouchToggle:false, buildToggle:false, editToggle:false,
  turnAcceleration:0, turnBoost:0, vibrationStrength:100, sprintDefault:false, instantBuild:true,
  layout:'Automatic', lx:0, ly:1, rx:2, ry:3 };
const contexts=Object.keys(DEFAULT_PAD);
export const PAD_ACTIONS = {
  gameplay:['jump','sprint','crouch','build','primary','interact','previous','next','inventory','pause','restart','settings','fullscreen','slot1','slot2','slot3','slot4','slot5','slot6'],
  building:['piecePrevious','pieceNext','jump','sprint','crouch','build','primary','wall','floor','ramp','cone','edit','rotate','alternate','previous','next','inventory','pause','restart','settings','fullscreen','slot1','slot2','slot3','slot4','slot5','slot6'],
  editing:['jump','sprint','crouch','build','primary','edit','alternate','cancel','inventory','pause','restart','settings','fullscreen','slot1','slot2','slot3','slot4','slot5','slot6'], inventory:['up','down','left','right','select','back','close'], menu:['up','down','left','right','select','back','close']
};
const numeric = {
  horizontal:[20,300], vertical:[20,300], buildScale:[20,200], editScale:[20,200], leftDead:[0,45], rightDead:[0,45], triggerDead:[5,85],
  turnAcceleration:[0,500], turnBoost:[0,100], vibrationStrength:[0,100],
  lx:[0,11],ly:[0,11],rx:[0,11],ry:[0,11]
};
const choices = { curve:['Linear','Exponential'],layout:['Automatic','Xbox','PlayStation'] };
const xbox = ['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS','D↑','D↓','D←','D→','Home'];
const ps = ['✕','○','□','△','L1','R1','L2','R2','Share','Options','L3','R3','D↑','D↓','D←','D→','PS'];
export const padName = (button,layout) => button == null ? 'Unbound' : (layout === 'PlayStation' ? ps : xbox)[button] || 'Button '+(button+1);
const copyDefaults=()=>structuredClone(DEFAULT_PAD);

export function readPad(imported) {
  const state={...PAD_OPTIONS, binds:copyDefaults(), custom:null, preset:'Builder Pro', customBase:'Builder Pro'};
  try {
    const saved=imported ?? JSON.parse(localStorage.getItem(KEY)||'{}');
    if(Object.hasOwn(PAD_PRESETS,saved.customBase))state.customBase=saved.customBase;
    if(saved.preset==='Custom'||Object.hasOwn(PAD_PRESETS,saved.preset))state.preset=saved.preset;
    for(const [k,v] of Object.entries(PAD_OPTIONS)){
      const value=saved[k];
      if(choices[k]?.includes(value)||typeof v==='boolean'&&typeof value==='boolean' ||
        numeric[k]&&Number.isInteger(value)&&value>=numeric[k][0]&&value<=numeric[k][1])state[k]=value;
    }
    for(const field of ['binds','custom']){
      if(!saved[field])continue;
      const result={};
      for(const mode of contexts){
        const used=new Set();
        const source=saved[field][mode]||DEFAULT_PAD[mode];
        result[mode]={};
        for(const action of PAD_ACTIONS[mode]){
          const n=source[action];
          if(Number.isInteger(n)&&n>=0&&n<64&&!used.has(n)){used.add(n);result[mode][action]=n;}
        }
      }
      state[field]=result;
    }
    if(saved.binds&&!saved.preset){state.preset='Custom';state.custom=structuredClone(state.binds);}
  } catch {}
  return state;
}

export function restoreControllerBindings(imported) {
  const state = readPad();
  const {binds, custom, preset, customBase} = readPad(imported);
  localStorage.setItem(KEY, JSON.stringify({...state, binds, custom, preset, customBase}));
}

export function stick(x,y,dead,curve) {
  const length=Math.hypot(x,y);
  if(length<=dead||!Number.isFinite(length))return [0,0];
  const strength=Math.min(1,(length-dead)/(1-dead)) ** (curve==='Exponential' ? 2.25 : 1);
  return [x/length*strength,y/length*strength];
}

export function createPad(state, events) {
  let turn = 0;
  let device, old=[], owner=-1, armed=false, context, direction='', repeatAt=0, sample={ report:'Connect a controller and press a button.', raw:[], left:[0,0], right:[0,0], values:[] };
  const latches=new Set();
  function clear(){ armed=false; turn=0; latches.clear(); }
  function vibration(strong=.18) {
    if(!state.rumble||!device?.vibrationActuator?.playEffect)return;
    try { Promise.resolve(device.vibrationActuator.playEffect('dual-rumble',{duration:65,startDelay:0,strongMagnitude:strong*state.vibrationStrength/100,weakMagnitude:strong*.7*state.vibrationStrength/100})).catch(()=>{}); } catch {}
  }
  function poll(now,dt,mode,menu) {
    if(document.hidden||!document.hasFocus()){ clear();return sample={...sample,left:[0,0],right:[0,0]}; }
    let devices;
    try { devices=Array.from(navigator.getGamepads?.()||[]).filter(p=>p?.connected); } catch { devices=[]; }
    const current=devices.find(p=>p.index===owner)||devices[0];
    if(!current){
      if(device){ clear();events.disconnect(); }
      device=undefined;owner=-1;old=[];
      return sample={report:'Connect a controller and press a button.',raw:[],left:[0,0],right:[0,0],values:[]};
    }
    if(!device||owner!==current.index||device.id!==current.id){
      clear();old=[];
      if(device)events.disconnect();
    }
    device=current;owner=current.index;
    const layout=state.layout==='Automatic' ? !/gamesir|xbox|xinput/i.test(device.id) && /054c|dualshock|dualsense|playstation|sony|wireless controller/i.test(device.id) ? 'PlayStation' : 'Xbox' : state.layout;
    const raw=[state.lx,state.ly,state.rx,state.ry].map(i=>device.axes[i]||0);
    const left=stick(raw[0],raw[1],state.leftDead/100,state.curve),right=stick(raw[2],raw[3],state.rightDead/100,state.curve);
    const values=Array.from(device.buttons,b=>Math.max(b.value||0,Number(b.pressed)||0));
    const buttons=values.map((v,i)=>v>(i===6||i===7?state.triggerDead/100:.5));
    if(buttons.some((v,i)=>v&&!old[i])||Math.hypot(...left)>.15||Math.hypot(...right)>.15) {
      events.device(layout);
    }
    const report=device.id+' · '+(device.mapping==='standard'?'Standard mapping':'Raw mapping');
    sample={report,raw,left,right,values,buttons,layout};
    const name=menu===true?'menu':menu||mode;
    if(name!==context){
      latches.clear();
      context=name;direction='';
      // Keep physical edges across gameplay transitions; do not replay a held trigger.
      if(menu)armed=false;
    }
    if(events.capturing?.()){
      old=buttons;
      events.capture(buttons);
      return sample;
    }
    if(!armed){
      old=buttons;
      if(!buttons.some(Boolean)&&Math.hypot(...left)<.20&&Math.hypot(...right)<.20)armed=true;
      return sample={...sample,left:[0,0],right:[0,0]};
    }
    if(menu){
      const binds=state.binds[name];
      const nav=buttons[binds.up]||left[1]<-.65?'up':buttons[binds.down]||left[1]>.65?'down':
        buttons[binds.left]||left[0]<-.65?'left':buttons[binds.right]||left[0]>.65?'right':'';
      if(nav&&(nav!==direction||now>=repeatAt)){
        events.menu(nav);
        repeatAt=now+(nav===direction?105:320);
      }
      direction=nav;
      for(const id of ['select','back','close']){
        const index=binds[id];
        if(buttons[index]&&!old[index])events.menu(id==='close'?'back':id);
        if(events.capturing?.())break;
      }
      old=buttons;
      return sample;
    }
    const binds=state.binds[mode], effective=Object.entries(binds);
    // Release before dispatching new actions so a stroke can finish before switching items.
    for(const [id,i] of effective)if(!buttons[i]&&old[i])events.up(id,mode);
    for(let i=0;i<buttons.length;i++){
      if(!buttons[i]||old[i])continue;
      const id=effective.find(([,n])=>i===n)?.[0];
      if(!id)continue;
      if((id==='sprint'&&state.sprintToggle)||(id==='crouch'&&state.crouchToggle)){
        if(latches.has(id))latches.delete(id);else latches.add(id);
      }else if(id!=='sprint'&&id!=='crouch')events.down(id,mode);
    }
    old=buttons;
    const scale=(mode==='editing'?state.editScale:mode==='building'?state.buildScale:100)/100;
    const acceleration=state.turnAcceleration/1000;
    turn = right[0] === 0 ? 0 : acceleration ? turn + (right[0]-turn)*(1-Math.exp(-dt/acceleration)) : right[0];
    const boost=1+state.turnBoost/100*Math.max(0,(Math.abs(right[0])-.8)/.2);
    events.look(turn*boost*dt*.032*state.horizontal*scale,right[1]*dt*.026*state.vertical*scale);
    return sample;
  }
  return {poll,clear,vibration, held(id,mode){
    if(!armed || context!==mode)return false;
    if(id==='sprint')return Boolean((state.sprintToggle?latches.has(id):old[state.binds[mode][id]])!==state.sprintDefault);
    if(id==='crouch'&&state.crouchToggle)return latches.has(id);
    return !!old[state.binds[mode][id]];
  }};
}
