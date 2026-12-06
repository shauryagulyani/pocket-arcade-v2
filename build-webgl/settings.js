
const KEY = 'pocket-arcade:build-webgl:settings:6';
export const SKINS = [['Amber Survey', '#ed9c53'], ['Glacier Crew', '#62d9f1'], ['Fern Patrol', '#9fe39b'], ['Afterlight', '#c0a0ff'], ['Dune Expedition','#cf9873'], ['Harbour Scout','#77a9bd']];
export const TOOLS = [['Trail Tiller', '#efd18a'], ['Glacier Edge', '#80edec'], ['Orchard Hook', '#f6a5ca']];
export const FINISHES = [['Field standard', '#ffffff'], ['Summit whitewash', '#b5d5ef'], ['Rosewood glaze', '#ebae9a']];
export const ACTIONS = [
  ['w','Move forward','KeyW'], ['s','Move back','KeyS'], ['a','Strafe left','KeyA'], ['d','Strafe right','KeyD'],
  ['shift','Sprint','ShiftLeft'], ['crouch','Crouch','ControlLeft','KeyC'], ['jump','Jump','Space'],
  ['lookLeft','Look left','ArrowLeft'], ['lookRight','Look right','ArrowRight'], ['lookUp','Look up','ArrowUp'], ['lookDown','Look down','ArrowDown'],
  ['build','Toggle building','KeyQ'], ['wall','Wall','F1'], ['floor','Floor','F2'], ['ramp','Ramp','F3'], ['cone','Cone','F4'],
  ['primary','Use item / Place / Mark edit','Mouse0'], ['alternate','Cycle material / Reset edit','Mouse2'],
  ['edit','Edit / Confirm','KeyG','Enter'], ['rotate','Rotate piece','KeyR'], ['interact','Interact','KeyE'],
  ['slot1','Harvesting tool','Digit1'], ...[2,3,4,5,6].map(n=>['slot'+n,'Equipment slot '+n,'Digit'+n]),
  ['next','Next slot','WheelDown'], ['previous','Previous slot','WheelUp'], ['inventory','Inventory','Tab'],
  ['pause','Pause / Cancel','Escape'], ['fullscreen','Fullscreen'], ['capture','Capture mouse'],
  ['settings','Open settings'], ['restart','Restart practice'], ['clear','Clear practice structures'],
  ['lobby','Return to Lobby'], ['rematch','Rematch']
];

export const PRESETS = {
  Low: { resolution: .67, shadows: 'Off', distance: 80, textures: 'Low', aa: false, limit: 60 },
  Medium: { resolution: .85, shadows: 'Low', distance: 120, textures: 'Medium', aa: true, limit: 60 },
  High: { resolution: 1, shadows: 'Medium', distance: 200, textures: 'High', aa: true, limit: 60 },
  Epic: { resolution: 1.15, shadows: 'High', distance: 280, textures: 'High', aa: true, limit: 120 }
};
const defaultBinds = () => Object.fromEntries(ACTIONS.map(([id,, a = '', b = '']) => [id, [a,b]]));
const base = () => ({ cameraFov: 58, cameraDistance: 5.17, cameraSmoothing: true, preset: 'High', ...PRESETS.High, fps: false, master: 80, buildingVolume: 85,
  arcadeVolume: 85, interfaceVolume: 60, horizontal: 75, vertical: 75, invert: false,
  captureOnStart: false, confirmRelease: false, continuousBuild: true, reduced: false, hints: true, compass: true, reticle: 'Cross', skin: 0, tool: 0, finish: 0,
  hudSize: 100, accessibleColors:false, contrastPreview:false, steadyCamera:false,
  arena: 'alpine', binds: defaultBinds(), customBinds: null });

const choices = new Map([
  ['preset',['Low','Medium','High','Epic','Custom']], ['shadows',['Off','Low','Medium','High']],
  ['distance',[80,120,160,200,240,280]], ['textures',['Low','Medium','High']],
  ['arena',['alpine','island','practice']], ['limit',[30,60,120,0]], ['reticle',['Cross','Dot','Ring']]
]);

export function isBind(code) {
  return typeof code === 'string' && /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|F(?:[1-9]|1[0-2])|Arrow(?:Up|Down|Left|Right)|(?:Shift|Control|Alt)(?:Left|Right)|Space|Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Bracket(?:Left|Right)|Backquote|Minus|Equal|Comma|Period|Slash|Backslash|Semicolon|Quote|Mouse[0-4]|Wheel(?:Up|Down))$/.test(code);
}
const continuous = new Set(['w','a','s','d','shift','crouch','lookLeft','lookRight','lookUp','lookDown']);
const accepts = (id, code) => isBind(code) && (!continuous.has(id) || !code.startsWith('Wheel'));

function loadBinds(saved) {
  const rebuilt=defaultBinds(), seen=new Set();
  for (const [id] of ACTIONS) {
    const pair=saved?.[id];
    if (Array.isArray(pair)) rebuilt[id]=[0,1].map(i=>accepts(id,pair[i])?pair[i]:'');
    for (const [i,code] of rebuilt[id].entries()) {
      if (code && seen.has(code)) rebuilt[id][i]='';
      else if (code) seen.add(code);
    }
  }
  return rebuilt;
}

export function readSettings(imported) {
  const output = base();
  try {
    const legacy = imported === undefined ? Number(localStorage.getItem('pocket-arcade:build-webgl:sensitivity')) : 0;
    if (legacy >= 20 && legacy <= 180) output.horizontal = output.vertical = legacy;
    const saved = imported ?? (JSON.parse(localStorage.getItem(KEY) || '{}') || {});
    for (const [key, fallback] of Object.entries(output)) {
      const value = saved[key];
      if (choices.has(key) && choices.get(key).includes(value)) output[key] = value;
      else if (typeof fallback === 'boolean' && typeof value === 'boolean') output[key] = value;
      else if (typeof fallback === 'number' && Number.isFinite(value) && !choices.has(key)) {
        const bounds = { cameraFov:[48,90], cameraDistance:[2.5,8], resolution: [.5,1.25], horizontal: [20,180], vertical: [20,180],
          hudSize:[75,150], skin: [0,SKINS.length-1], tool: [0,TOOLS.length-1], finish: [0,FINISHES.length-1] };
        const [min,max] = bounds[key] || [0,100];
        if (value >= min && value <= max && (!['skin','tool','finish'].includes(key) || Number.isInteger(value))) output[key] = value;
      }
    }
    output.binds=loadBinds(saved.binds);
    if(saved.customBinds && typeof saved.customBinds==='object')output.customBinds=loadBinds(saved.customBinds);
  } catch {}
  return output;
}

const names = { Mouse0:'Left mouse', Mouse1:'Middle mouse', Mouse2:'Right mouse', Mouse3:'Mouse 4',
  Mouse4:'Mouse 5', WheelUp:'Wheel up', WheelDown:'Wheel down', ControlLeft:'Left Ctrl',
  ControlRight:'Right Ctrl', ShiftLeft:'Left Shift', ShiftRight:'Right Shift', Escape:'Esc',
  ArrowLeft:'←', ArrowRight:'→', ArrowUp:'↑', ArrowDown:'↓', Space:'Space' };
export const keyName = code => names[code] || code.replace(/^(Key|Digit)/, '') || 'Unbound';

export function restoreKeyboardBindings(imported) {
  const state = readSettings();
  const {binds, customBinds} = readSettings(imported);
  localStorage.setItem(KEY, JSON.stringify({...state, binds, customBinds}));
}

export function createSettings(state, onChange) {
  const map = new Map();
  const defaults = defaultBinds();
  function refresh() {
    map.clear();
    for (const [action, codes] of Object.entries(state.binds)) for (const code of codes) if (code) map.set(code, action);
  }
  const isDefault = () => ACTIONS.every(([id])=>state.binds[id].every((code,i)=>code===defaults[id][i]));
  function changed(key) {
    if(key==='binds'&&!isDefault())state.customBinds=structuredClone(state.binds);
    refresh();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
    onChange(key);
  }
  refresh();
  return {
    action: code => map.get(code),
    label: (id, both = false) => (both ? state.binds[id].filter(Boolean).map(keyName).join(' / ') : keyName(state.binds[id][0] || state.binds[id][1])) || 'Unbound',
    set(key, value) {
      state[key] = value;
      if (key === 'preset' && PRESETS[value]) Object.assign(state, PRESETS[value]);
      else if (Object.hasOwn(PRESETS.High,key)) state.preset = 'Custom';
      changed(key);
    },
    resetSetting(key) { this.set(key, base()[key]); },
    bind(id, index, code) {
      if (code && !accepts(id, code)) return 'Choose another key or mouse button for this action.';
      const conflict = map.get(code);
      if (code && conflict && (conflict !== id || code !== state.binds[id][index])) {
        return keyName(code) + ' is assigned to ' + ACTIONS.find(action => action[0] === conflict)[1] + '.';
      }
      state.binds[id][index] = code;
      changed('binds');
      return '';
    },
    preset() {
      return isDefault() ? 'Fortnite-style' : 'Custom';
    },
    restoreCustom() {
      if(!state.customBinds)return;
      state.binds=structuredClone(state.customBinds);
      changed('binds');
    },
    resetOne(id) {
      const pair = defaults[id];
      const conflict = pair.find(code => code && map.has(code) && map.get(code) !== id);
      if (conflict) return keyName(conflict) + ' is assigned to ' + ACTIONS.find(action => action[0] === map.get(conflict))[1] + '.';
      state.binds[id] = [...pair];
      changed('binds');
      return '';
    },
    reset(keysOnly) {
      if (keysOnly) state.binds = defaultBinds();
      else Object.assign(state, base());
      changed(keysOnly ? 'binds' : 'all');
    }
  };
}

const select = (key, label, values) => [key,label,'select',values];
const range = (key, label, min, max, step, suffix = '%') => [key,label,'range',{min,max,step,suffix}];
const toggle = (key, label) => [key,label,'checkbox'];
const categories = {
  Graphics:[select('preset','Preset',['Low','Medium','High','Epic','Custom']), range('resolution','Resolution scale',.5,1.25,.01), select('shadows','Shadows',choices.get('shadows')),
    select('distance','Render distance',choices.get('distance')),select('textures','Texture quality',choices.get('textures')), toggle('aa','Anti-aliasing'),
    select('limit','Frame limit',[[30,'30 FPS'],[60,'60 FPS'],[120,'120 FPS'],[0,'Unlimited']]), toggle('fps','Show FPS')],
  Camera:[range('cameraFov','Field of view',48,90,1,'°'),range('cameraDistance','Camera distance',2.5,8,.1,' m'),
    toggle('cameraSmoothing','Smooth camera movement'),toggle('steadyCamera','Reduce camera motion')],
  Audio:[range('master','Master volume',0,100,5),range('buildingVolume','Building volume',0,100,5),
    range('arcadeVolume','Paint and harvesting volume',0,100,5), range('interfaceVolume','Menu and countdown volume',0,100,5)],
  'Mouse and keyboard':[range('horizontal','Horizontal sensitivity',20,180,5),range('vertical','Vertical sensitivity',20,180,5),toggle('invert','Invert vertical look')],
  Keybinds:[],
  Gameplay:[toggle('captureOnStart','Capture mouse on starting offline modes'),
    toggle('confirmRelease','Confirm edit on release'),toggle('continuousBuild','Continuous building while held')],
  Accessibility:[range('hudSize','HUD size',75,150,5),toggle('accessibleColors','Colour-friendly HUD'),
    toggle('contrastPreview','High-contrast placement previews'),toggle('hints','Show control hints'),toggle('compass','Show compass'),toggle('reduced','Reduce motion'),select('reticle','Crosshair',choices.get('reticle'))]
};

export function settingsMarkup() {
  return '<div class="bb-overlay bb-settings" data-settings hidden><section class="bb-modal-card" role="dialog" aria-modal="true" aria-label="Arena settings">' +
    '<div class="bb-modal-head"><h3>Arena settings</h3><button type="button" data-settings-close>Back</button></div>' +
    '<div class="bb-settings-tabs" role="group" aria-label="Settings category">' + Object.keys(categories).map(name =>
      '<button type="button" data-category="' + name + '">' + name + '</button>').join('') + '</div>' +
    '<div data-settings-fields class="bb-settings-fields"></div><p data-binding-message role="status"></p>' +
    '<button type="button" data-open-controller="tuning">Controller sensitivity</button> <button type="button" data-open-controller="gameplay">Controller binds</button> <button type="button" data-capture-cancel hidden>Cancel binding</button> <button type="button" data-defaults>Reset all settings</button></section></div>';
}

export function mountSettings(panel, state, config, options) {
  const fields = panel.querySelector('[data-settings-fields]'), message = panel.querySelector('[data-binding-message]');
  let category = 'Graphics', capture;
  const cancel = panel.querySelector('[data-capture-cancel]');
  function stopCapture() { capture = undefined; cancel.hidden = true; }
  const title = (key, value, suffix = '%') => (key === 'resolution' ? Math.round(value * 100) : value) + suffix;

  function render() {
    panel.querySelectorAll('[data-category]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.category === category)));
    fields.innerHTML = category === 'Keybinds' ?
      '<p>Preset · ' + config.preset() + '</p><div class="bb-binding-grid"><b>Action</b><b>Primary</b><b>Secondary</b><b>Reset</b>' +
      ACTIONS.map(([id,label]) => '<span>' + label + '</span>' + state.binds[id].map((code,i) =>
        '<button type="button" data-bind="' + id + '" data-bind-index="' + i + '" aria-label="' + label + (i ? ' secondary' : ' primary') + '">' +
        keyName(code) + '</button>').join('') + '<button type="button" data-reset-action="' + id + '" aria-label="Reset ' + label + '">↺</button>').join('') + '</div><button type="button" data-reset-binds>Restore Fortnite-style defaults</button> <button type="button" data-custom-binds ' + (state.customBinds ? '' : 'disabled') + '>Restore Custom preset</button>' :
      categories[category].map(([key,label,type,data]) => {
        const value = state[key];
        let input;
        if (type === 'select') input = '<select data-pref="' + key + '">' + data.map(entry => {
          const [v, text] = Array.isArray(entry) ? entry : [entry,entry];
          return '<option value="' + v + '"' + (value === v ? ' selected' : '') + '>' + text + '</option>';
        }).join('') + '</select>';
        else if (type === 'range') input = '<input type="range" data-pref="' + key + '" min="' + data.min + '" max="' + data.max +
          '" step="' + data.step + '" value="' + value + '"><output>' + title(key,value,data.suffix) + '</output>';
        else input = '<input type="checkbox" data-pref="' + key + '"' + (value ? ' checked' : '') + '>';
        return '<label><span>' + label + '</span>' + input + '</label><button type="button" data-reset-pref="' + key + '" aria-label="Reset ' + label + '">Reset</button>';
      }).join('');
  }

  function record(code, event) {
    if (!capture || panel.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    const error = config.bind(capture.id, capture.index, code === 'Delete' ? '' : code);
    message.textContent = error || 'Binding updated.';
    if (!error) {
      stopCapture();
      render();
      panel.querySelector('[data-category="Keybinds"]').focus();
    }
  }
  const listen = { ...options, capture: true };
  window.addEventListener('keydown', event => { if (!event.repeat) record(event.code, event); }, listen);
  window.addEventListener('pointerdown', event => {
    if (!event.target.closest?.('[data-capture-cancel],[data-settings-close]')) record('Mouse' + event.button, event);
  }, listen);
  window.addEventListener('wheel', event => {
    if (event.deltaY) record(event.deltaY > 0 ? 'WheelDown' : 'WheelUp', event);
  }, { ...listen, passive: false });

  panel.addEventListener('contextmenu', event => event.preventDefault(), options);
  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.category) {
      category = button.dataset.category;
      stopCapture();
      message.textContent = '';
      render();
    }
    if (button.dataset.bind) {
      capture = { id: button.dataset.bind, index: Number(button.dataset.bindIndex) };
      cancel.hidden = false;
      message.textContent = 'Press a key, mouse button, or wheel direction. Delete clears this binding.';
    }
    if (button.dataset.resetPref) { config.resetSetting(button.dataset.resetPref); render(); fields.querySelector('[data-reset-pref="'+button.dataset.resetPref+'"]').focus(); }
    if(button.matches('[data-custom-binds]')) {
      stopCapture();config.restoreCustom();message.textContent='Custom bindings restored.';render();
    }
    if (button.dataset.resetAction) {
      stopCapture();
      message.textContent = config.resetOne(button.dataset.resetAction) || 'Action reset.';
      render();
    }
    if (button.matches('[data-capture-cancel]')) { stopCapture(); message.textContent = ''; }
    if (button.matches('[data-reset-binds], [data-defaults]')) {
      config.reset(button.matches('[data-reset-binds]'));
      stopCapture();
      message.textContent = 'Defaults restored.';
      render();
    }
  }, options);
  fields.addEventListener('input', event => {
    const { target } = event, key = target.dataset.pref;
    if (!key) return;
    const value = typeof state[key] === 'number' ? Number(target.value) :
      target.type === 'checkbox' ? target.checked : target.value;
    config.set(key,value);
    if (key === 'preset') { render(); fields.querySelector('[data-pref="preset"]').focus(); }
    else {
      if (target.type === 'range') target.nextElementSibling.value = title(key,value,categories[category].find(field=>field[0]===key)?.[3]?.suffix);
      const preset = fields.querySelector('[data-pref="preset"]');
      if (preset) preset.value = state.preset;
    }
  }, options);
  render();
  return { cancel() { stopCapture(); message.textContent = ''; } };
}
