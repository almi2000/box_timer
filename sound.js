/* Phone-speaker cues for the offline timer. No media downloads or permissions. */
(() => {
  'use strict';

  const TAU = 2 * Math.PI;
  const PEAK = 0.86;
  const DEFAULT_VOLUME = 0.95;
  // Each tuple is [offset seconds, length seconds, base Hz, instrument].
  const cues = {
    start: [[0, 0.32, 850, 'gong'], [0.32, 0.52, 850, 'gong']],
    rest: [[0, 0.45, 610, 'horn'], [0.58, 0.45, 610, 'horn']],
    done: [[0, 0.24, 710, 'gong'], [0.26, 0.24, 895, 'gong'], [0.52, 0.65, 1060, 'gong']],
    prep: [[0, 0.19, 960, 'pip']],
    random: [[0, 0.13, 1150, 'pip'], [0.19, 0.14, 1340, 'pip']],
  };

  let context, output, active;
  let volume = DEFAULT_VOLUME;
  const buffers = new Map();

  function makeBuffer(cue) {
    if (buffers.has(cue)) return buffers.get(cue);
    const hits = cues[cue];
    const rate = context.sampleRate;
    const length = Math.ceil(rate * Math.max(...hits.map(([t, d]) => t + d)));
    const buffer = context.createBuffer(1, length, rate);
    const samples = buffer.getChannelData(0);

    for (const [start, duration, freq, instrument] of hits) {
      const offset = Math.round(rate * start);
      const count = Math.min(Math.round(rate * duration), length - offset);
      for (let j = 0; j < count; j++) {
        const t = j / rate;
        const p = TAU * freq * t;
        const edge = Math.min(1, t / 0.008, (count - 1 - j) / (rate * 0.022));
        let tone;
        if (instrument === 'gong') {
          const body = 0.82 * Math.sin(p) + 0.48 * Math.sin(1.54 * p) + 0.28 * Math.sin(2.21 * p);
          const strike = 0.17 * Math.sin(2.93 * p) * Math.exp(-t / 0.04);
          tone = Math.tanh(1.8 * (body + strike)) * Math.exp(-2.3 * t / duration);
        } else if (instrument === 'horn') {
          const body = 0.75 * Math.sin(p) + 0.45 * Math.sin(2 * p) + 0.28 * Math.sin(3 * p);
          tone = Math.tanh(1.8 * body) * (0.82 + 0.18 * Math.cos(TAU * 12 * t));
        } else {
          tone = Math.tanh(1.7 * (Math.sin(p) + 0.25 * Math.sin(2 * p))) * Math.exp(-t / (duration * 0.9));
        }
        // Raise audible body without letting harmonics or overlapping cues clip.
        samples[offset + j] += edge * Math.tanh(2.5 * tone);
      }
    }

    let peak = 0;
    for (const s of samples) peak = Math.max(peak, Math.abs(s));
    if (peak > 0) {
      const scale = PEAK / peak;
      for (let i = 0; i < samples.length; i++) samples[i] *= scale;
    }
    buffers.set(cue, buffer);
    return buffer;
  }

  async function unlock() {
    try {
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return false;
        context = new Audio();
        buffers.clear();
        output = context.createGain();
        output.gain.value = volume;
        output.connect(context.destination);
      }
      // Invoke immediately while the click/tap still counts as user activation.
      if (context.state !== 'running') await context.resume();
      return context.state === 'running';
    } catch (_) {
      return false;
    }
  }

  function setVolume(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return volume;
    volume = Math.max(0, Math.min(1, numeric));
    if (output && context && context.state !== 'closed') output.gain.value = volume;
    return volume;
  }

  function cancel() {
    if (!active) return;
    const playback = active;
    active = null;
    try {
      // Disconnect before the next cue: two sounds must never sum above the cap.
      playback.disconnect();
      playback.stop();
    } catch (_) { /* the buffer may have just ended */ }
  }

  function play(cue) {
    if (!Object.prototype.hasOwnProperty.call(cues, cue) || !context ||
        context.state !== 'running' || volume === 0) return false;
    try {
      const buffer = makeBuffer(cue);
      cancel();
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.onended = () => {
        if (active === source) active = null;
        source.disconnect();
      };
      active = source;
      source.start();
      return true;
    } catch (_) {
      cancel();
      return false;
    }
  }

  window.BoxSound = Object.freeze({ unlock, play, setVolume, cancel });
})();
