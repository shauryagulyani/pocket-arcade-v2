const arcadePerformance = (() => {
  const presets = {
    auto:{label:'Auto',scale:1,antialias:true},
    low:{label:'Low',scale:.67,antialias:false},
    medium:{label:'Medium',scale:1,antialias:true},
    high:{label:'High',scale:1.25,antialias:true},
    ultra:{label:'Ultra',scale:1.5,antialias:true},
    custom:{label:'Custom'}
  };
  const supportedGraphics = new Set(['speed-trials','block-world','mtb-downhill']);
  let frame = 0, previous = 0, elapsed = 0, count = 0;

  function graphics() {
    const settings = store.d.settings;
    const preset = Object.hasOwn(presets,settings.graphicsPreset) ? settings.graphicsPreset : 'auto';
    if (preset !== 'custom') return {...presets[preset],preset};
    const scale = Number.isFinite(settings.graphicsScale) ? Math.max(.5,Math.min(1.5,settings.graphicsScale)) : 1;
    return {preset,label:presets.custom.label,scale,antialias:settings.graphicsAntialias!==false};
  }

  function rendererOptions(canvas) {
    const {antialias,preset} = graphics();
    return {canvas,antialias,powerPreference:preset==='low'?'low-power':'high-performance'};
  }

  function sizeRenderer(renderer, width, height, scaleLimit=1.5, requestedScale=graphics().scale) {
    const pixels = width*height;
    const ratio = Math.min((window.devicePixelRatio || 1),1.5)*Math.min(requestedScale,scaleLimit);
    const budgetedRatio = Math.min(ratio,Math.sqrt(5000000/Math.max(1,pixels)));
    if (renderer.getPixelRatio()!==budgetedRatio) renderer.setPixelRatio(budgetedRatio);
    const canvas=renderer.domElement;
    if(canvas.width!==Math.floor(width*budgetedRatio) || canvas.height!==Math.floor(height*budgetedRatio)) {
      renderer.setSize(width,height,false);
    }
  }

  function settings(root) {
    const current = graphics();
    root.innerHTML = `<label class="line">3D graphics <select data-graphics-preset>
      ${Object.entries(presets).map(([id,preset])=>`<option value="${id}" ${id===current.preset?'selected':''}>${preset.label}</option>`).join('')}
    </select></label>
    <p class="hint">Applies to Speed Trials, Block World and MTB Rider 3D. Auto lowers resolution during sustained slow frames in MTB Rider 3D.</p>
    <fieldset data-graphics-custom ${current.preset==='custom'?'':'hidden'}><legend>Custom graphics</legend>
      <label>Render resolution <input data-graphics-scale type="range" min="50" max="150" step="5" value="100" aria-describedby="graphics-scale-output"> <output id="graphics-scale-output"></output></label>
      <label class="line"><input data-graphics-antialias type="checkbox"> Smooth edges</label>
    </fieldset>`;
    const select = root.querySelector('[data-graphics-preset]');
    const custom = root.querySelector('[data-graphics-custom]');
    const scale = root.querySelector('[data-graphics-scale]');
    const antialias = root.querySelector('[data-graphics-antialias]');
    const output = root.querySelector('output');
    const prefs = store.d.settings;
    scale.value = (Number.isFinite(prefs.graphicsScale) ? prefs.graphicsScale : 1)*100;
    antialias.checked = prefs.graphicsAntialias!==false;
    output.value = scale.value+'%';
    select.addEventListener('change',()=>{
      prefs.graphicsPreset = select.value;
      custom.hidden = select.value!=='custom';
      store.save();
    });
    scale.addEventListener('input',()=>{ output.value = scale.value+'%'; });
    scale.addEventListener('change',()=>{
      prefs.graphicsScale = Number(scale.value)/100;
      store.save();
    });
    antialias.addEventListener('change',()=>{ prefs.graphicsAntialias = antialias.checked; store.save(); });
  }

  function sync() {
    const overlay = document.getElementById('arcade-performance');
    const enabled = !!store.d.settings.performanceOverlay;
    overlay.hidden = !enabled;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    elapsed = count = 0;
    let slowSamples = 0;
    if (!enabled || document.hidden) return;
    function update(now) {
      if (previous) { elapsed += now-previous; count++; }
      previous = now;
      if (elapsed >= 1000) {
        const ms = elapsed/count;
        const labels = [`${Math.round(1000/ms)} FPS`,`${ms.toFixed(1)} ms`,navigator.onLine?'Network available':'Offline'];
        if (supportedGraphics.has(document.body.dataset.view)) {
          const quality = graphics();
          labels.push(quality.label);
          slowSamples = ms>=40 && quality.scale>.67 ? slowSamples+1 : 0;
          if (slowSamples>=3) labels.push('Try Low in Settings');
        } else slowSamples = 0;
        overlay.textContent = labels.join(' · ');
        elapsed = count = 0;
      }
      frame = requestAnimationFrame(update);
    }
    overlay.textContent = 'Measuring frame timing…';
    frame = requestAnimationFrame(update);
  }
  function mount() {
    document.addEventListener('visibilitychange',sync);
    sync();
  }
  return {mount,sync,settings,rendererOptions,sizeRenderer};
})();
