const arcadeGameBindings = (() => {
  const games = {
    parkingmaster:{name:'Parking Master',actions:{
      forward:['Accelerate',['KeyW','ArrowUp'],7],reverse:['Reverse',['KeyS','ArrowDown'],6],
      left:['Steer left',['KeyA','ArrowLeft'],14],right:['Steer right',['KeyD','ArrowRight'],15],
      brake:['Brake',['Space'],0],continue:['Next level / retry',['Space','Enter'],0]
    }},
    'mtb-downhill': {name:'MTB Rider 3D',actions:{
      drive:['Pedal',['KeyW','ArrowUp'],7],brake:['Brake',['KeyS','ArrowDown'],6],
      left:['Steer left',['KeyA','ArrowLeft'],14],right:['Steer right',['KeyD','ArrowRight'],15],
      hop:['Hop',['Space'],0],trick:['Trick',['KeyX'],2],respawn:['Recover checkpoint',['KeyR'],3],
      rewind:['Hold to rewind',['KeyZ'],5],camera:['Change camera',['KeyC'],4],
      pause:['Pause / resume',['Escape'],9],start:['Start / retry',['Space','Enter'],0]
    }},
    'driftmasters': {name:'Drift Masters',actions:{
      drive:['Accelerate',['KeyW','ArrowUp'],7],brake:['Brake',['KeyS','ArrowDown'],6],
      left:['Steer left',['KeyA','ArrowLeft'],14],right:['Steer right',['KeyD','ArrowRight'],15],
      handbrake:['Handbrake',['Space'],0],retry:['Retry',['Space','Enter'],0]
    }},
    'rocket-arena': {name:'Rocket Arena',actions:{
      drive:['Accelerate',['KeyW','ArrowUp'],7], brake:['Brake / reverse',['KeyS','ArrowDown'],6],
      left:['Steer left',['KeyA','ArrowLeft']],right:['Steer right',['KeyD','ArrowRight']],
      jump:['Jump',['Space'],0],boost:['Boost',['ShiftLeft','ShiftRight'],2],pause:['Pause',['Escape'],9]
    }},
    'obstacle-royale': {name:'Obstacle Royale',actions:{
      drive:['Run',['KeyW','ArrowUp'],7],brake:['Brake',['KeyS','ArrowDown'],6],
      left:['Move left',['KeyA','ArrowLeft']],right:['Move right',['KeyD','ArrowRight']],
      jump:['Jump',['Space'],0],pause:['Pause',['Escape'],9]
    }},
    'speed-trials': {name:'Speed Trials',actions:{
      drive:['Accelerate',['KeyW','ArrowUp'],7],brake:['Brake / reverse',['KeyS','ArrowDown'],6],
      left:['Steer left',['KeyA','ArrowLeft'],14],right:['Steer right',['KeyD','ArrowRight'],15],
      respawn:['Respawn',['KeyR'],3],pause:['Pause / resume',['Escape'],9],camera:['Change camera',['KeyC'],4],
      start:['Start race',['Space','Enter'],0]
    },presets:{
      'Trigger racing':{drive:7,brake:6,left:14,right:15,respawn:3,pause:9,camera:4,start:0},
      'Shoulder racing':{drive:5,brake:4,left:14,right:15,respawn:3,pause:9,camera:2,start:0}
    }}
  };
  const buttons=['A / Cross','B / Circle','X / Square','Y / Triangle','Left bumper','Right bumper',
    'Left trigger','Right trigger','View / Share','Start / Options','Left stick click','Right stick click',
    'D-pad up','D-pad down','D-pad left','D-pad right'];
  const usable=code=>/^(Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Space|Escape|Shift(?:Left|Right)|Enter|Backspace)$/.test(code);
  const label=code=>code.replace(/^Key|^Digit/,'').replace(/^Arrow/,'Arrow ').replace(/^Shift(Left|Right)$/,'$1 Shift');
  const overrides=game=>store.d.settings.gameBindings?.[game] || {};
  function resolve(game) {
    const saved=overrides(game);
    const actions=games[game].actions;
    return Object.fromEntries(Object.entries(actions).map(([id,[name,codes,button]])=>{
      const key=saved[id]?.key, remapped=saved[id]?.button;
      return [id,{name,codes:usable(key)?[key]:codes,
        button:button!==undefined && Number.isInteger(remapped)&&remapped>=0&&remapped<buttons.length?remapped:button}];
    }));
  }

  function settings(root) {
    let current=Object.keys(games)[0];
    let capture=null;
    root.innerHTML=`<details><summary>Remap game controls</summary>
      <p>Analog steering and touch controls stay available. Build Battle has its own control settings.</p>
      <label>Game <select data-binding-game>${Object.entries(games).map(([id,game])=>`<option value="${id}">${game.name}</option>`).join('')}</select></label>
      <div data-binding-presets></div>
      <div data-binding-actions></div><p data-binding-status role="status"></p>
      <button type="button" class="btn" data-binding-reset>Restore this game’s defaults</button></details>`;
    const rows=root.querySelector('[data-binding-actions]'), status=root.querySelector('[data-binding-status]');
    const details=root.querySelector('details');
    const presets=root.querySelector('[data-binding-presets]');
    function say(message){status.textContent=message;}
    function draw() {
      const currentControls=resolve(current);
      const available=games[current].presets;
      presets.innerHTML=available ? `<label>Controller preset <select data-binding-preset>
        <option value="">Choose a preset</option>${Object.keys(available).map(name=>`<option>${name}</option>`).join('')}</select></label>` : '';
      rows.innerHTML=Object.entries(currentControls).map(([id,action])=>`<div class="game-binding-row">
        <strong>${action.name}</strong><button class="btn" type="button" data-binding-key="${id}"
          aria-label="Change ${action.name} key" aria-pressed="${capture===id}">${capture===id?'Press a key':action.codes.map(label).join(' / ')}</button>
        ${action.button!==undefined?`<label><span class="sr-only">${action.name} controller button</span><select data-binding-pad="${id}">
          ${buttons.map((name,i)=>`<option value="${i}" ${i===action.button?'selected':''}>${name}</option>`).join('')}</select></label>`:''}
      </div>`).join('');
    }
    function save(id,key,value,persist=true) {
      const saved=store.d.settings.gameBindings ||= {};
      const choices=saved[current] ||= {};
      const action=choices[id] ||= {};
      action[key]=value;
      if(persist)store.save();
    }
    root.addEventListener('click',event=>{
      const key=event.target.closest('[data-binding-key]')?.dataset.bindingKey;
      if(key){
        capture=capture===key?null:key;draw();
        rows.querySelector(`[data-binding-key="${key}"]`).focus();
        say(capture?'Press a new key. Activate this button again to cancel.':'');
      }
      if(event.target.closest('[data-binding-reset]')){
        if(store.d.settings.gameBindings)delete store.d.settings.gameBindings[current];
        store.save();capture=null;draw();say('Default controls restored.');
      }
    });
    root.addEventListener('change',event=>{
      if(event.target.matches('[data-binding-game]')){
        current=event.target.value;capture=null;draw();say('');
      }
      if(event.target.matches('[data-binding-preset]') && event.target.value){
        const preset=event.target.value;
        for(const [id,button] of Object.entries(games[current].presets[preset]))save(id,'button',button,false);
        store.save();draw();presets.querySelector('select').focus();say(preset+' controller preset applied.');
      }
      const id=event.target.dataset.bindingPad;
      if(!id)return;
      const value=Number(event.target.value);
      const conflict=Object.entries(resolve(current)).find(([other,action])=>other!==id&&action.button===value);
      if(conflict){event.target.value=resolve(current)[id].button;say('That button is already used for '+conflict[1].name+'.');return;}
      save(id,'button',value);say('Controller binding saved.');
    });
    root.addEventListener('keydown',event=>{
      const target=event.target.closest('[data-binding-key]');
      if(!target || target.dataset.bindingKey!==capture || event.repeat || event.ctrlKey || event.metaKey || event.altKey)return;
      if(event.code==='Tab'){capture=null;draw();say('');return;}
      event.preventDefault();event.stopPropagation();
      if(!usable(event.code)){say('Choose a letter, number, arrow, Space, Enter, Escape, Shift or Backspace.');return;}
      const id=capture;
      const conflict=Object.entries(resolve(current)).find(([other,action])=>other!==id&&action.codes.includes(event.code));
      if(conflict){say('That key is already used for '+conflict[1].name+'.');return;}
      save(id,'key',event.code);capture=null;draw();rows.querySelector(`[data-binding-key="${id}"]`).focus();say('Keyboard binding saved.');
    });
    details.addEventListener('toggle',()=>{if(!details.open){capture=null;draw();}});
    draw();
  }
  return {resolve,settings,keyLabel:label,buttonLabel:index=>buttons[index]};
})();
