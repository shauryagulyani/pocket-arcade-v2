export function createBuildAudio() {
  let context, noise, mix = { master:80, buildingVolume:85, arcadeVolume:85, interfaceVolume:60 };
  const factor = channel => mix.master * mix[channel] / 10000;

  function unlock() {
    if (!globalThis.AudioContext) return;
    if (!context) {
      try { context = new AudioContext(); } catch { return; }
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * .16), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function play(material, edit = false) {
    if (!context || context.state !== 'running' || !factor('buildingVolume')) return;
    const now = context.currentTime;
    const output = context.createGain();
    output.gain.setValueAtTime(.11 * factor('buildingVolume'), now);
    output.gain.exponentialRampToValueAtTime(.001, now + .155);
    output.connect(context.destination);

    const strike = context.createBufferSource();
    strike.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = [740, 1280, 2760][material];
    filter.Q.value = material === 2 ? 1.8 : .6;
    strike.playbackRate.value = [1.10,.83,1.39][material];
    strike.connect(filter).connect(output);
    const tone = context.createOscillator();
    tone.type = material === 2 ? 'triangle' : 'sine';
    tone.frequency.setValueAtTime(edit ? 530 : [160, 107, 270][material], now);
    tone.frequency.exponentialRampToValueAtTime(edit ? 720 : [72, 62, 156][material], now + .105);
    tone.connect(output);
    tone.onended = () => output.disconnect();
    strike.start(now);
    tone.start(now);
    tone.stop(now + .16);
  }

  function cue(kind, variation = 0) {
    if (!context || context.state !== 'running') return;
    const choices = {
      menu: [420, 590, .10], start: [392, 784, .23], harvest: [450 + 100 * variation, 920 + 125 * variation, .20],
      swing: [160, 94, .10], paint: [310 + 50 * variation, 178, .13], tag: [650, 980, .18]
    };
    if (!Object.hasOwn(choices, kind) || !Number.isFinite(variation)) return;
    const volume = factor(kind === 'menu' || kind === 'start' ? 'interfaceVolume' : 'arcadeVolume');
    if (!volume) return;
    const [from, to, duration] = choices[kind];
    const oscillator = context.createOscillator();
    const level = context.createGain();
    oscillator.type = kind === 'paint' && variation % 2 ? 'sine' : 'triangle';
    const now = context.currentTime;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    level.gain.setValueAtTime(.0005, now);
    level.gain.exponentialRampToValueAtTime(Math.max(.0006,(kind === 'swing' ? .053 : .115) * volume), now + .02);
    level.gain.exponentialRampToValueAtTime(.0005, now + duration);
    oscillator.connect(level).connect(context.destination);
    oscillator.onended = () => level.disconnect();
    oscillator.start();
    oscillator.stop(now + duration);
  }

  function dispose() {
    context?.close().catch(() => {});
    context = null;
  }
  return { unlock, play, cue, dispose, levels(prefs) { mix = prefs; } };
}
