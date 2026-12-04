
import { DEFAULT_PAD, padName } from './controller.js';

const ranges = [
 ['horizontal','Horizontal sensitivity',20,300],['vertical','Vertical sensitivity',20,300],
 ['buildScale','Building sensitivity',20,200],['editScale','Editing sensitivity',20,200],
 ['leftDead','Left stick deadzone',0,45],['rightDead','Right stick deadzone',0,45],['triggerDead','Trigger deadzone',5,85]
];
const toggles=[['rumble','Vibration'],['sprintToggle','Toggle sprint'],['crouchToggle','Toggle crouch'],
 ['buildToggle','Toggle continuous placement'],['editToggle','Toggle edit stroke']];
const actions='jump sprint crouch build primary wall floor ramp cone edit cancel rotate alternate interact previous next inventory pause restart settings fullscreen slot1 slot2 slot3 slot4 slot5 slot6'.split(' ');
const restricted={ gameplay:new Set(['wall','floor','ramp','cone','rotate','alternate','cancel']), building:new Set(['interact','cancel']),
 editing:new Set(['wall','floor','ramp','cone','rotate','interact','previous','next']) };
const write=state=>{try{localStorage.setItem('pocket-arcade:build-webgl:controller',JSON.stringify(state));}catch{}};

export function controllerMarkup() {
  return `<div class="bb-overlay bb-settings" data-controller hidden><section class="bb-modal-card" role="dialog" aria-label="Controller settings">
    <div class="bb-modal-head"><h3>Controller</h3><button type="button" data-pad-close>Back</button></div>
    <p data-pad-status role="status">Connect a controller and press a button.</p>
    <div class="bb-settings-tabs" role="group" aria-label="Controller settings section">
      <button data-pad-tab="tuning">Tuning</button><button data-pad-tab="gameplay">Gameplay binds</button>
      <button data-pad-tab="building">Building binds</button><button data-pad-tab="editing">Editing binds</button>
      <button data-pad-tab="test">Controller test</button>
    </div>
    <div data-pad-content class="bb-settings-fields"></div>
    <p data-pad-message role="status"></p><button data-pad-cancel hidden>Cancel binding</button>
  </section></div>`;
}

export function mountController(panel,state,options,onChange) {
  const content=panel.querySelector('[data-pad-content]'), note=panel.querySelector('[data-pad-message]');
  const cancel=panel.querySelector('[data-pad-cancel]');
  let page='tuning', capture, lastLayout='Xbox';
  function value(key,val){
    state[key]=val;write(state);onChange();
  }
  function stopCapture(){capture=undefined;cancel.hidden=true;}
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
      content.innerHTML=pick()+ranges.map(([id,title,min,max])=>`<label><span>${title}</span><input data-pad-pref="${id}" type="range" min="${min}" max="${max}" value="${state[id]}"><output>${state[id]}%</output></label>`).join('')+
        toggles.map(([id,title])=>`<label><span>${title}</span><input type="checkbox" data-pad-pref="${id}" ${state[id]?'checked':''}></label>`).join('');
    }else{
      content.innerHTML='<p>Preset · '+(JSON.stringify(state.binds)===JSON.stringify(DEFAULT_PAD)?'Builder Pro-inspired':'Custom')+'</p>'+
        '<div class="bb-pad-bindings"><b>Action</b><b>Button</b><b>Reset</b>'+actions.filter(id=>!restricted[page].has(id)).map(id=>
        `<span>${id[0].toUpperCase()+id.slice(1)}</span><button data-pad-bind="${id}">${name(state.binds[page][id])}</button><button data-pad-reset="${id}" aria-label="Reset ${id}">↺</button>`).join('')+
        '</div><button data-pad-default>Restore Builder Pro-inspired defaults</button> <button data-pad-custom '+(state.custom?'':'disabled')+'>Restore Custom</button>';
    }
  }
  function bind(id,index){
    const pair=state.binds[page];
    const conflict=Object.keys(pair).find(key=>key!==id&&pair[key]===index);
    if(conflict){note.textContent=name(index)+' is assigned to '+conflict+'.';return false;}
    if(index==null)delete pair[id];else pair[id]=index;
    state.custom=structuredClone(state.binds);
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
    if(padBind){capture=padBind;cancel.hidden=false;note.textContent='Press a controller button. Delete clears the binding.';}
    if(padReset){
      if(bind(padReset,DEFAULT_PAD[page][padReset])){render();focused('[data-pad-reset',padReset);}
    }
    if(button.matches('[data-pad-default],[data-pad-custom]')){
      state.binds=structuredClone(button.matches('[data-pad-default]')?DEFAULT_PAD:state.custom);
      write(state);onChange();render();focused('[data-pad-tab',page);
    }
    if(button===cancel){stopCapture();note.textContent='';focused('[data-pad-tab',page);}
  },options);
  panel.addEventListener('input',event=>{
    const field=event.target,key=field.dataset.padPref;
    if(!key)return;
    value(key,field.type==='checkbox'?field.checked:typeof state[key]==='number'?Number(field.value):field.value);
    if(field.type==='range')field.nextElementSibling.value=field.value+'%';
  },options);
  panel.addEventListener('keydown',event=>{
    if(capture&&event.code==='Delete'){const id=capture;bind(id,null);stopCapture();render();focused('[data-pad-bind',id);}
  },options);
  render();
  return { capture:()=>!!capture, cancel:stopCapture, button(i){
    if(!capture||panel.hidden)return;
    const id=capture;
    if(bind(id,i)){stopCapture();note.textContent='Binding updated.';render();focused('[data-pad-bind',id);}
  }, sample(data){
    if(panel.hidden)return;
    if(data.layout)lastLayout=data.layout;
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
