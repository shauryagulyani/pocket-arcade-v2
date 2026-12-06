const arcadePerformance = (() => {
  let frame = 0, previous = 0, elapsed = 0, count = 0;
  function sync() {
    const overlay = document.getElementById('arcade-performance');
    const enabled = !!store.d.settings.performanceOverlay;
    overlay.hidden = !enabled;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    elapsed = count = 0;
    if (!enabled || document.hidden) return;
    function update(now) {
      if (previous) { elapsed += now-previous; count++; }
      previous = now;
      if (elapsed >= 1000) {
        const ms = elapsed/count;
        overlay.textContent = `${Math.round(1000/ms)} FPS · ${ms.toFixed(1)} ms · ${navigator.onLine?'Network available':'Offline'}`;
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
  return {mount,sync};
})();
