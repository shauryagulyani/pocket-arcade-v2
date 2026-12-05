
import { PAD_ACTIONS, PAD_OPTIONS, PAD_PRESETS, padName } from './controller.js?v=8.3';

const ranges = [
 ['horizontal','Horizontal sensitivity',20,300],['vertical','Vertical sensitivity',20,300],
 ['buildScale','Building sensitivity',20,200],['editScale','Editing sensitivity',20,200],
 ['leftDead','Left stick deadzone',0,45],['rightDead','Right stick deadzone',0,45],['triggerDead','Trigger deadzone',5,85],['turnAcceleration','Turn acceleration (ms)',0,500],
 ['turnBoost','Turning boost',0,100],['vibrationStrength','Vibration strength',0,100]
];
const toggles=[['rumble','Vibration'],['sprintDefault','Sprint by default'],['instantBuild','Place immediately on piece selection'],['sprintToggle','Toggle sprint'],['crouchToggle','Toggle crouch'],
 ['buildToggle','Toggle continuous placement'],['editToggle','Toggle edit stroke']];
const actionName = id => ({primary:'Use / Place / Mark tiles', edit:'Edit / Confirm', piecePrevious:'Previous piece',
  pieceNext:'Next piece', close:'Alternate back', alternate:'Material / Reset edit', slot1:'Harvesting tool'}[id] || id[0].toUpperCase()+id.slice(1));
const write=state=>{try{localStorage.setItem('pocket-arcade:build-webgl:controller',JSON.stringify(state));}catch{}};

export function controllerMarkup() {
  return `<div class="bb-overlay bb-settings" data-controller hidden><section class="bb-modal-card" role="dialog" aria-label="Controller settings">
    <div class="bb-modal-head"><h3>Controller</h3><button type="button" data-pad-close>Back</button></div>
    <p data-pad-status role="status">Connect a controller and press a button.</p>
    <div class="bb-settings-tabs" role="group" aria-label="Controller settings section">
      <button data-pad-tab="tuning">Tuning</button><button data-pad-tab="gameplay">Gameplay binds</button>
      <button data-pad-tab="building">Building binds</button><button data-pad-tab="editing">Editing binds</button>
      <button data-pad-tab="inventory">Inventory binds</button><button data-pad-tab="menu">Menu binds</button>
      <button data-pad-tab="test">Controller test</button>
    </div>
    <div data-pad-content class="bb-settings-fields"></div>
    <p data-pad-message role="status"></p><button data-pad-cancel hidden>Cancel binding</button>
  </section></div>`;
}

export function mountController(panel,state,options,onChange) {
  const content=panel.querySelector('[data-pad-content]'), note=panel.querySelector('[data-pad-message]');
  const cancel=panel.querySelector('[data-pad-cancel]');
  let page='tuning', capture, released=false, heldButton, cancelSince, lastLayout='Xbox', buttonsAvailable=17;
  function value(key,val){
    state[key]=val;write(state);onChange();
  }
  function stopCapture(){capture=undefined;released=false;heldButton=undefined;cancelSince=undefined;cancel.hidden=true;}
  function name(i){return padName(i,state.layout==='Automatic'?lastLayout:state.layout);}
  function pick(){
    return [['curve','Input curve',['Linear','Exponential']],['layout','Prompt layout',['Automatic','Xbox','PlayStation']],
      ...['lx','ly','rx','ry'].map((id,i)=>[id,['Left X axis','Left Y axis','Right X axis','Right Y axis'][i],Array.from({length:12},(_,n)=>n)])]
      .map(([key,title,values])=>`<label><span>${title}</span><select data-pad-pref="${key}">${values.map(val=>
        `<option value="${val}"${val===state[key]?' selected':''}>${val}</option>`).join('')}</select></label>`).join('');
  }
  function render() {
    panel.querySelectorAll('[data-pad-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.padTab===page)));
    if(page==='test'){
      content.innerHTML='<p data-pad-diagnostic>Move the sticks or press a button.</p><button data-pad-rumble>Test vibration</button>';
    }else if(page==='tuning'){
      content.innerHTML=pick()+ranges.map(([id,title,min,max])=>`<label><span>${title}</span><input data-pad-pref="${id}" type="range" min="${min}" max="${max}" value="${state[id]}"><output>${state[id]}${id==='turnAcceleration'?' ms':'%'}</output></label>`).join('')+
        toggles.map(([id,title])=>`<label><span>${title}</span><input type="checkbox" data-pad-pref="${id}" ${state[id]?'checked':''}></label>`).join('')+'<button data-pad-reset-tuning>Reset controller sensitivity</button>';
    }else{
      const presetOptions=[...Object.keys(PAD_PRESETS),'Custom'];
      const bindings=state.binds[page];
      const diagram=[[6,7],[4,5],[12,3],[14,8,9,0],[13,1],[15,2],[10,11],[16]];
      content.innerHTML='<label>Controller preset<select data-pad-preset>'+presetOptions.map(p=>
        '<option'+(state.preset===p?' selected':'')+'>'+p+'</option>').join('')+'</select></label>'+
        '<p>Builder Pro and Combat Pro are Pocket Arcade adaptations.</p>'+
        '<div class="bb-pad-diagram" role="group" aria-label="Controller layout">'+diagram.map(row=>'<div>'+row.map(index=>{
          const action=Object.keys(bindings).find(key=>bindings[key]===index);
          return '<span><b>'+name(index)+'</b> '+(action?actionName(action):'')+'</span>';
        }).join('')+'</div>').join('')+'</div>'+
        '<div class="bb-pad-bindings"><b>Action</b><b>Capture</b><b>Button</b><b>Reset</b>'+PAD_ACTIONS[page].map(id=>
        '<span>'+actionName(id)+'</span><button data-pad-bind="'+id+'">'+name(bindings[id])+'</button>'+
        '<select data-pad-manual="'+id+'" aria-label="'+actionName(id)+' button"><option value="">Unbound</option>'+
        Array.from({length:Math.max(buttonsAvailable,(bindings[id]??0)+1)},(_,i)=>'<option value="'+i+'"'+
          (i===bindings[id]?' selected':'')+'>'+name(i)+'</option>').join('')+'</select>'+
        '<button data-pad-reset="'+id+'" aria-label="Reset '+actionName(id)+'">↺</button>').join('')+
        '</div><button data-pad-default>Reset preset bindings</button>';

    }
  }
  function bind(id,index){
    const pair=state.binds[page];
    const conflict=Object.keys(pair).find(key=>key!==id&&pair[key]===index);
    if(conflict){
      if(pair[id]===undefined)delete pair[conflict];
      else pair[conflict]=pair[id];
    }
    if(index==null)delete pair[id];else pair[id]=index;
    if(state.preset!=='Custom')state.customBase=state.preset;
    state.preset='Custom';
    state.custom=structuredClone(state.binds);
    note.textContent=conflict?'Swapped with '+actionName(conflict)+'.':'Binding updated.';
    write(state);onChange();return true;
  }
  function focused(selector,id){
    panel.querySelector(selector+(id?'="'+id+'"]':']'))?.focus();
  }
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const {padTab,padBind,padReset}=button.dataset;
    if(padTab){page=padTab;stopCapture();note.textContent='';render();}
    if(padBind){stopCapture();capture=padBind;cancel.hidden=false;note.textContent='Release all buttons, then press and release one button. Hold two buttons to cancel. Delete clears the binding.';}
    if(padReset){
      if(bind(padReset,PAD_PRESETS[state.preset==='Custom'?state.customBase:state.preset][page][padReset])){render();focused('[data-pad-reset',padReset);}
    }
    if(button.matches('[data-pad-reset-tuning]')){Object.assign(state,PAD_OPTIONS);write(state);onChange();render();panel.querySelector('[data-pad-reset-tuning]').focus();}
    if(button.matches('[data-pad-default]')){
      const preset=state.preset==='Custom'?state.customBase:state.preset;
      state.binds=structuredClone(PAD_PRESETS[preset]);
      if(state.preset==='Custom')state.custom=structuredClone(state.binds);
      write(state);onChange();render();focused('[data-pad-tab',page);
    }
    if(button===cancel){stopCapture();note.textContent='';focused('[data-pad-tab',page);}
  },options);
  panel.addEventListener('input',event=>{
    const field=event.target,key=field.dataset.padPref;
    if(field.matches('[data-pad-preset]')){
      state.preset=field.value;
      state.binds=structuredClone(PAD_PRESETS[field.value]||state.custom||PAD_PRESETS[state.customBase]);
      stopCapture();write(state);onChange();render();panel.querySelector('[data-pad-preset]').focus();return;
    }
    if(field.dataset.padManual){const id=field.dataset.padManual;stopCapture();bind(id,field.value===''?undefined:Number(field.value));render();focused('[data-pad-manual',id);return;}
    if(!key)return;
    value(key,field.type==='checkbox'?field.checked:typeof state[key]==='number'?Number(field.value):field.value);
    if(field.type==='range')field.nextElementSibling.value=field.value+(key==='turnAcceleration'?' ms':'%');
  },options);
  panel.addEventListener('keydown',event=>{
    if(capture&&event.code==='Delete'){const id=capture;bind(id,null);stopCapture();render();focused('[data-pad-bind',id);}
  },options);
  render();
  return { capture:()=>!!capture, cancel:stopCapture, page(next){
    page=next;
    stopCapture();
    note.textContent='';
    render();
  }, buttons(buttons){
    if(!capture||panel.hidden)return;
    const active=buttons.flatMap((value,index)=>value?[index]:[]);
    if(active.length>=2){
      cancelSince ??= performance.now();
      if(performance.now()-cancelSince>=950){stopCapture();note.textContent='Capture cancelled.';return;}
    }else cancelSince=undefined;
    if(!released){if(!active.length)released=true;return;}
    if(active.length>1 || active.length===1&&heldButton!==undefined&&heldButton!==active[0]){
      released=false;heldButton=undefined;note.textContent='Release all buttons and try one button.';return;
    }
    if(active.length){heldButton=active[0];return;}
    if(heldButton===undefined)return;
    const id=capture;
    bind(id,heldButton);stopCapture();render();focused('[data-pad-bind',id);
  }, sample(data){
    if(panel.hidden)return;
    const changed=data.layout&&lastLayout!==data.layout || Math.min(64,data.values.length)>buttonsAvailable;
    if(data.layout)lastLayout=data.layout;
    buttonsAvailable=Math.min(64,Math.max(buttonsAvailable,data.values.length));
    if(changed&&PAD_ACTIONS[page]&&!capture){
      const focus=document.activeElement?.dataset;
      render();
      if(focus?.padManual)focused('[data-pad-manual',focus.padManual);
      if(focus?.padBind)focused('[data-pad-bind',focus.padBind);
    }
    const status=panel.querySelector('[data-pad-status]');
    if(status.textContent!==data.report)status.textContent=data.report;
    if(page!=='test')return;
    const f=values=>values.map(n=>n.toFixed(2)).join(', ');
    const on=data.values.map((v,i)=>v>.04?name(i)+' '+v.toFixed(2):'').filter(Boolean).join(' · ');
    const message='Raw axes '+(f(data.raw)||'—')+' | Left '+f(data.left)+' ('+state.leftDead+'%) | Right '+f(data.right)+' ('+state.rightDead+'%) | Trigger '+state.triggerDead+'% | '+(on||'No buttons pressed');
    const out=content.querySelector('[data-pad-diagnostic]');
    if(out.textContent!==message)out.textContent=message;
  }};
}

export function navigatePad(scope,id){
  const candidates=[...scope.querySelectorAll('button:not(:disabled), summary, select:not(:disabled), input:not(:disabled):not([readonly])')]
    .filter(el=>el.getClientRects().length&&!el.closest('[hidden]'));
  if(!candidates.length)return;
  const current=document.activeElement;
  const index=candidates.indexOf(current);
  if(index<0){candidates[0].focus();return;}
  if(id==='select'){
    if(current.matches('input[type=text]')){
      const keypad=scope.querySelector('[data-room-keypad]');
      if(keypad){keypad.open=true;keypad.querySelector('button').focus();}
      return;
    }
    if(current.matches('input[type=range],select'))return;
    current.click();return;
  }
  const sign=id==='up'||id==='left'?-1:1;
  if((id==='left'||id==='right')&&current.matches('select,input[type=range]')){
    if(current.matches('select'))current.selectedIndex=Math.max(0,Math.min(current.length-1,current.selectedIndex+sign));
    else if(sign<0)current.stepDown();else current.stepUp();
    current.dispatchEvent(new Event('input',{bubbles:true}));
    current.dispatchEvent(new Event('change',{bubbles:true}));
    return;
  }
  candidates[(index+sign+candidates.length)%candidates.length].focus();
}
