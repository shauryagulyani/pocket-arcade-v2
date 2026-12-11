const arcadeControllerNav = (() => {
  const shellViews = new Set(['menu','season','friends','multiplayer','spectator','clubs','career','tournaments','shop','locker','ranks','settings','online',
    'achievements','changelog','report','owner','creative','golf-online']);
  const selectors = 'button:not(:disabled), a[href], summary, input:not(:disabled), textarea:not(:disabled), select:not(:disabled)';
  const focus = target => target?.focus({preventScroll:true});
  let activePad = null, previous = [], previousDirection = null, repeatAt = 0, confirmButton = 0;
  const pressed = (pad,index) => !!pad.buttons[index]?.pressed;
  const focusable = root => [...root.querySelectorAll(selectors)].filter(element=>element.getClientRects().length &&
    element.tabIndex>=0 && !element.closest('[inert]'));

  function deadzone(fallback) {
    const configured = store.d.settings.controllerDeadzone;
    return Number.isFinite(configured) ? Math.max(.05,Math.min(.55,configured)) : fallback;
  }

  function axis(pad,index,fallback = .18) {
    const value = pad?.axes[index] || 0;
    if (Math.abs(value)<=deadzone(fallback)) return 0;
    return index===3 && store.d.settings.controllerInvertLook ? -value : value;
  }

  function settings(root) {
    const prefs = store.d.settings;
    root.innerHTML = `<label class="line">Menu buttons <select data-controller-confirm>
      <option value="0">A / Cross to select</option><option value="1">B / Circle to select</option></select></label>
      <label class="line">Stick deadzone <select data-controller-deadzone>
        <option value="default">Game default</option><option value="0.08">8%</option>
        <option value="0.18">18%</option><option value="0.3">30%</option><option value="0.45">45%</option>
      </select></label>
      <p class="hint">Deadzone adjusts analog input in Speed Trials, Rocket Arena, Block World, Mini Golf Courses and MTB Rider 3D.</p>
      <label class="line"><input type="checkbox" data-controller-invert> Invert vertical camera in Block World</label>`;
    const confirm = root.querySelector('[data-controller-confirm]');
    const zone = root.querySelector('[data-controller-deadzone]');
    const invert = root.querySelector('[data-controller-invert]');
    confirm.value = prefs.controllerSwapMenu ? '1' : '0';
    zone.value = prefs.controllerDeadzone ?? 'default';
    if (!zone.value) zone.value = 'default';
    invert.checked = !!prefs.controllerInvertLook;
    confirm.addEventListener('change',()=>{ prefs.controllerSwapMenu = confirm.value==='1'; store.save(); });
    zone.addEventListener('change',()=>{
      if (zone.value==='default') delete prefs.controllerDeadzone;
      else prefs.controllerDeadzone = Number(zone.value);
      store.save();
    });
    invert.addEventListener('change',()=>{ prefs.controllerInvertLook = invert.checked; store.save(); });
  }

  function direction(pad) {
    const [x,y] = pad.axes;
    if (pressed(pad,12)) return 'up';
    if (pressed(pad,13)) return 'down';
    if (pressed(pad,14)) return 'left';
    if (pressed(pad,15)) return 'right';
    if (Math.max(Math.abs(x),Math.abs(y)) < .54) return null;
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
  }

  function move(dir,root=document) {
    const modal = document.querySelector('dialog[open]');
    const controls = focusable(modal || root);
    const current = document.activeElement;
    if (!controls.includes(current)) {
      const target = modal ? controls[0] : controls.find(control=>control.matches('[aria-current=page]')) || controls[0];
      focus(target);
      return;
    }
    if ((dir==='left'||dir==='right') && ['SELECT','INPUT'].includes(current.tagName)) {
      const delta = dir==='left' ? -1 : 1;
      if (current.tagName==='SELECT') {
        let next=current.selectedIndex+delta;
        while(current.options[next]?.matches(':disabled')) next+=delta;
        if(current.options[next]) {
          current.selectedIndex=next;
          current.dispatchEvent(new Event('change',{bubbles:true}));
        }
        return;
      }
      if (current.type==='range') {
        if (delta===1) current.stepUp(); else current.stepDown();
        current.dispatchEvent(new Event('input',{bubbles:true}));
        current.dispatchEvent(new Event('change',{bubbles:true}));
        return;
      }
    }
    const vertical = dir==='up'||dir==='down';
    const sign = dir==='up'||dir==='left' ? -1 : 1;
    const point = element => {
      const rect = element.getBoundingClientRect();
      return [rect.left+rect.width/2,rect.top+rect.height/2];
    };
    const [x,y] = point(current);
    let best = null, bestDistance = Infinity;
    for (const control of controls) {
      if (control===current) continue;
      const [cx,cy] = point(control);
      const distance = sign*(vertical ? cy-y : cx-x);
      const cross = Math.abs(vertical ? cx-x : cy-y);
      const score = distance + cross*2.5;
      if (distance>5 && score<bestDistance) { best = control; bestDistance = score; }
    }
    if (best) {
      focus(best);
      best.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }

  function switchTab(delta) {
    const tabs = focusable(document.querySelector('.arcade-nav')).filter(button=>button.dataset.nav);
    if (!tabs.length || document.querySelector('dialog[open]')) return;
    const selected = Math.max(0,tabs.findIndex(button=>button.hasAttribute('aria-current')));
    const target = tabs[(selected+delta+tabs.length)%tabs.length];
    target.click();
    focus(target);
  }

  function goBack() {
    const modal = document.querySelector('dialog[open]');
    if (modal) { modal.close(); return; }
    const disclosure = document.activeElement.closest('details[open]') ||
      document.querySelector('.arcade-top details[open]');
    if (disclosure) {
      disclosure.open = false;
      focus(disclosure.querySelector('summary'));
    } else if (document.body.dataset.view!=='menu') {
      document.getElementById('back').click();
      focus(document.querySelector('[data-nav=menu]'));
    }
  }

  function mount() {
    const status = document.getElementById('controller-prompts');
    function tick() {
      if (document.hidden) return;
      const pad = Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
      const button = store.d.settings.controllerSwapMenu ? 1 : 0;
      if (pad?.id !== activePad || button!==confirmButton) {
        activePad = pad?.id;
        confirmButton = button;
        previous = pad?.buttons.map(button=>button.pressed) || [];
        previousDirection = null;
        const playstation = /dualshock|dualsense|playstation|054c/i.test(activePad || '');
        const labels = playstation ? ['Cross','Circle'] : ['A','B'];
        status.textContent = pad ? `Controller connected · D-pad navigate · ${labels[confirmButton]} select · ${labels[1-confirmButton]} back` : '';
      }
      status.hidden = !pad || !shellViews.has(document.body.dataset.view);
      if (!pad) return;
      const edge = index => pressed(pad,index) && !previous[index];
      if (!status.hidden) {
        const dir = direction(pad);
        if (dir && (dir!==previousDirection || performance.now()>=repeatAt)) {
          move(dir);
          repeatAt = performance.now()+(dir===previousDirection?145:310);
        } else if (edge(confirmButton)) {
          const current = document.activeElement;
          if (current.matches(selectors)) current.click();
          else move('down');
        } else if (edge(1-confirmButton)) goBack();
        else if (edge(4)) switchTab(-1);
        else if (edge(5)) switchTab(1);
        else if (pressed(pad,6) || pressed(pad,7)) window.scrollBy(0,pressed(pad,7)?62:-62);
        previousDirection = dir;
      }
      previous = pad.buttons.map(button=>button.pressed);
    }
    setInterval(tick,60);
    window.addEventListener('gamepadconnected',tick);
    window.addEventListener('gamepaddisconnected',tick);
  }
  return {mount,deadzone,axis,settings,move};
})();
