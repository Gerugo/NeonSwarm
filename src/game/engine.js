(function () {
  'use strict';

  const Logic = window.NeonSwarmLogic;
  const FX = typeof window !== 'undefined' ? window.NeonSwarmFX : (typeof globalThis !== 'undefined' ? globalThis.NeonSwarmFX : null);

  /* =====================================================================
   * 1. PROCEDURAL WEB AUDIO API SYNTHESIZER & RHYTHMIC MUSIC ENGINE
   * =================================================================== */
  const SoundFX = (function () {
    let ctx = null;
    let masterGain = null;
    let compressor = null;
    let musicBus = null;
    let sfxBus = null;
    let ambientBus = null;
    let musicFilter = null;
    let reverbSend = null;
    let reverbReturn = null;
    let delaySend = null;
    let delayReturn = null;
    let sharedNoiseBuffer = null;
    let sharedAmbientNoiseBuffer = null;
    let ambNodes = null;
    let lastAmbState = null;

    let userMuted = false;
    let systemAudioEnabled = true;
    let systemPaused = false;
    let musicVolume = 0.75;
    let sfxVolume = 0.85;
    let unlocked = false;
    let lastGemTime = 0;
    let gemCombo = 0;
    let lastShootTimeMs = 0;
    let lastHitTimeMs = 0;
    let lastShieldTimeMs = 0;

    // Adaptive rhythmic synthwave sequencer state
    let musicRunning = false;
    let musicDucked = false;
    let musicTimerId = null;
    let nextNoteTime = 0;
    let currentStep = 0;
    let currentBar = 0;
    let lastBeatTimestamp = 0;
    let musicProfile = Logic.computeMusicIntensity({ wave: 1, enemyCount: 0, bossActive: false, hpRatio: 1 });

    const SECTOR_DRONE_HZ = [73.42, 65.41, 82.41, 61.74, 77.78];

    function setParamSmooth(param, val, acTime, tau) {
      if (!param) return;
      if (typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(val, acTime, tau);
      } else if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(val, acTime);
      } else {
        param.value = val;
      }
    }

    function setParamNow(param, val, acTime) {
      if (!param) return;
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(val, acTime);
      } else {
        param.value = val;
      }
    }

    function getAmbientBusTarget() {
      const level = Math.max(musicVolume * 0.42, sfxVolume * 0.22);
      return (musicVolume <= 0.001 && sfxVolume <= 0.001) ? 0 : Math.min(0.45, level);
    }

    function isEffectivelyMuted() {
      return userMuted || !systemAudioEnabled || systemPaused;
    }

    function applyMasterGain() {
      if (masterGain && ctx) {
        setParamSmooth(masterGain.gain, isEffectivelyMuted() ? 0 : 0.34, ctx.currentTime, 0.015);
      }
      if (ambientBus && ctx) {
        setParamSmooth(ambientBus.gain, isEffectivelyMuted() ? 0 : getAmbientBusTarget(), ctx.currentTime, 0.06);
      }
    }

    function buildSpaceImpulse(ac) {
      const dur = 1.65;
      const len = Math.max(64, Math.floor(ac.sampleRate * dur));
      const ir = ac.createBuffer(2, len, ac.sampleRate);
      let lL = 0;
      let lR = 0;
      for (let c = 0; c < 2; c++) {
        let ch = null;
        try { ch = ir.getChannelData(c); } catch (_e) { ch = null; }
        if (!ch) continue;
        let prev = 0;
        for (let i = 0; i < len; i++) {
          const env = Math.pow(1 - i / len, 2.55) * (i < 180 ? i / 180 : 1);
          const white = Math.random() * 2 - 1;
          prev = prev * 0.72 + white * 0.28;
          if (c === 0) lL = prev; else lR = prev;
          ch[i] = (c === 0 ? lL : lR) * env;
        }
      }
      return ir;
    }

    function buildSeamlessAmbientNoise(ac) {
      const dur = 3.0;
      const len = Math.max(256, Math.floor(ac.sampleRate * dur));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const ch = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        ch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.02) * 1.45));
      }
      const fadeLen = Math.min(Math.floor(len * 0.12), Math.floor(ac.sampleRate * 0.08));
      for (let i = 0; i < fadeLen; i++) {
        const alpha = i / Math.max(1, fadeLen);
        const tailIdx = len - fadeLen + i;
        ch[i] = ch[i] * alpha + ch[tailIdx] * (1 - alpha);
      }
      return buf;
    }

    function ensureAmbienceNodes(ac) {
      if (ambNodes || !ac || !ambientBus || !sfxBus || !sharedAmbientNoiseBuffer) return;
      try {
        const droneOsc1 = ac.createOscillator();
        const droneOsc2 = ac.createOscillator();
        const droneFilter = ac.createBiquadFilter();
        const droneGain = ac.createGain();
        droneOsc1.type = 'triangle';
        droneOsc2.type = 'sine';
        setParamNow(droneOsc1.frequency, 73.42, ac.currentTime);
        setParamNow(droneOsc2.frequency, 110.0, ac.currentTime);
        droneFilter.type = 'lowpass';
        setParamNow(droneFilter.frequency, 260, ac.currentTime);
        droneFilter.Q.value = 1.6;
        setParamNow(droneGain.gain, 0.14, ac.currentTime);
        droneOsc1.connect(droneFilter);
        droneOsc2.connect(droneFilter);
        droneFilter.connect(droneGain);
        droneGain.connect(ambientBus);
        if (reverbSend) {
          const dRev = ac.createGain();
          setParamNow(dRev.gain, 0.34, ac.currentTime);
          droneGain.connect(dRev);
          dRev.connect(reverbSend);
        }
        droneOsc1.start();
        droneOsc2.start();

        const windSrc = ac.createBufferSource();
        windSrc.buffer = sharedAmbientNoiseBuffer;
        windSrc.loop = true;
        const windFilter = ac.createBiquadFilter();
        windFilter.type = 'bandpass';
        setParamNow(windFilter.frequency, 340, ac.currentTime);
        windFilter.Q.value = 1.15;
        const windGain = ac.createGain();
        setParamNow(windGain.gain, 0.22, ac.currentTime);
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(ambientBus);
        if (reverbSend) {
          const wRev = ac.createGain();
          setParamNow(wRev.gain, 0.25, ac.currentTime);
          windGain.connect(wRev);
          wRev.connect(reverbSend);
        }
        windSrc.start();

        // Slow organic LFO breathing for deep-space drone and cosmic solar wind
        try {
          const lfo = ac.createOscillator();
          const lfoDrone = ac.createGain();
          const lfoWind = ac.createGain();
          lfo.type = 'sine';
          setParamNow(lfo.frequency, 0.085, ac.currentTime);
          setParamNow(lfoDrone.gain, 68, ac.currentTime);
          setParamNow(lfoWind.gain, 115, ac.currentTime);
          lfo.connect(lfoDrone);
          lfo.connect(lfoWind);
          lfoDrone.connect(droneFilter.frequency);
          lfoWind.connect(windFilter.frequency);
          lfo.start();
        } catch (_lfoErr) {}

        // Reactive ship thruster purr
        const thrustSrc = ac.createBufferSource();
        thrustSrc.buffer = sharedAmbientNoiseBuffer;
        thrustSrc.loop = true;
        const thrustOsc = ac.createOscillator();
        const thrustOscGain = ac.createGain();
        const thrustFilter = ac.createBiquadFilter();
        const thrustGain = ac.createGain();
        thrustOsc.type = 'sawtooth';
        setParamNow(thrustOsc.frequency, 58, ac.currentTime);
        setParamNow(thrustOscGain.gain, 0.14, ac.currentTime);
        thrustFilter.type = 'lowpass';
        setParamNow(thrustFilter.frequency, 160, ac.currentTime);
        thrustFilter.Q.value = 1.8;
        setParamNow(thrustGain.gain, 0.0001, ac.currentTime);
        thrustSrc.connect(thrustFilter);
        thrustOsc.connect(thrustOscGain);
        thrustOscGain.connect(thrustFilter);
        thrustFilter.connect(thrustGain);
        thrustGain.connect(sfxBus);
        thrustSrc.start();
        thrustOsc.start();

        // Planetary aura & Singularity spatial proximity bed
        const planetSrc = ac.createBufferSource();
        planetSrc.buffer = sharedAmbientNoiseBuffer;
        planetSrc.loop = true;
        const planetOsc = ac.createOscillator();
        const planetOscGain = ac.createGain();
        const planetFilter = ac.createBiquadFilter();
        const planetGain = ac.createGain();
        planetOsc.type = 'sine';
        setParamNow(planetOsc.frequency, 62, ac.currentTime);
        setParamNow(planetOscGain.gain, 0.18, ac.currentTime);
        planetFilter.type = 'bandpass';
        setParamNow(planetFilter.frequency, 300, ac.currentTime);
        planetFilter.Q.value = 2.4;
        setParamNow(planetGain.gain, 0.0001, ac.currentTime);
        planetSrc.connect(planetFilter);
        planetOsc.connect(planetOscGain);
        planetOscGain.connect(planetFilter);
        planetFilter.connect(planetGain);
        planetGain.connect(sfxBus);
        if (reverbSend) {
          const pRev = ac.createGain();
          setParamNow(pRev.gain, 0.36, ac.currentTime);
          planetGain.connect(pRev);
          pRev.connect(reverbSend);
        }
        planetSrc.start();
        planetOsc.start();

        ambNodes = {
          droneOsc1: droneOsc1,
          droneOsc2: droneOsc2,
          droneFilter: droneFilter,
          droneGain: droneGain,
          windFilter: windFilter,
          windGain: windGain,
          thrustOsc: thrustOsc,
          thrustFilter: thrustFilter,
          thrustGain: thrustGain,
          planetOsc: planetOsc,
          planetFilter: planetFilter,
          planetGain: planetGain
        };
      } catch (_ambErr) {}
    }

    function connectWithPan(ac, node, dryBus, panVal, reverbAmt, delayAmt) {
      let outNode = node;
      if (panVal && Math.abs(panVal) > 0.01 && typeof ac.createStereoPanner === 'function') {
        const panner = ac.createStereoPanner();
        const p = Math.max(-0.9, Math.min(0.9, panVal));
        setParamNow(panner.pan, p, ac.currentTime);
        node.connect(panner);
        outNode = panner;
      }
      outNode.connect(dryBus);
      if (reverbAmt > 0 && reverbSend) {
        const rg = ac.createGain();
        setParamNow(rg.gain, reverbAmt, ac.currentTime);
        outNode.connect(rg);
        rg.connect(reverbSend);
      }
      if (delayAmt > 0 && delaySend) {
        const dg = ac.createGain();
        setParamNow(dg.gain, delayAmt, ac.currentTime);
        outNode.connect(dg);
        dg.connect(delaySend);
      }
    }

    function ensureContext() {
      if (isEffectivelyMuted() || !unlocked) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        try {
          ctx = new AudioCtx();
          compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -14;
          compressor.knee.value = 18;
          compressor.ratio.value = 6;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.14;

          masterGain = ctx.createGain();
          masterGain.gain.value = 0.34;
          masterGain.connect(compressor);
          compressor.connect(ctx.destination);

          musicFilter = ctx.createBiquadFilter();
          musicFilter.type = 'lowpass';
          musicFilter.frequency.value = musicProfile.filterCutoff;
          musicFilter.Q.value = 1.4;

          sfxBus = ctx.createGain();
          sfxBus.gain.value = sfxVolume;
          sfxBus.connect(masterGain);

          musicBus = ctx.createGain();
          musicBus.gain.value = 0.42 * musicVolume;
          musicBus.connect(musicFilter);
          musicFilter.connect(masterGain);

          ambientBus = ctx.createGain();
          ambientBus.gain.value = getAmbientBusTarget();
          ambientBus.connect(masterGain);

          // Procedural Dark Space Hall Reverb (guarded for mocks)
          if (typeof ctx.createConvolver === 'function') {
            try {
              reverbSend = ctx.createGain();
              const revHp = ctx.createBiquadFilter();
              revHp.type = 'highpass';
              revHp.frequency.value = 160;
              const conv = ctx.createConvolver();
              conv.buffer = buildSpaceImpulse(ctx);
              const revLp = ctx.createBiquadFilter();
              revLp.type = 'lowpass';
              revLp.frequency.value = 4100;
              reverbReturn = ctx.createGain();
              reverbReturn.gain.value = 0.36;
              reverbSend.connect(revHp);
              revHp.connect(conv);
              conv.connect(revLp);
              revLp.connect(reverbReturn);
              reverbReturn.connect(masterGain);
            } catch (_revErr) { reverbSend = null; }
          }

          // Stereo Ping-Pong Space Delay (guarded for mocks)
          if (typeof ctx.createDelay === 'function') {
            try {
              delaySend = ctx.createGain();
              const dL = ctx.createDelay(1.0);
              const dR = ctx.createDelay(1.0);
              dL.delayTime.value = 0.27;
              dR.delayTime.value = 0.35;
              const dLp = ctx.createBiquadFilter();
              dLp.type = 'lowpass';
              dLp.frequency.value = 2500;
              const dFb = ctx.createGain();
              dFb.gain.value = 0.24;
              delayReturn = ctx.createGain();
              delayReturn.gain.value = 0.22;

              delaySend.connect(dL);
              dL.connect(dLp);
              dLp.connect(dR);
              dR.connect(dFb);
              dFb.connect(dL);

              if (typeof ctx.createStereoPanner === 'function') {
                const pL = ctx.createStereoPanner();
                const pR = ctx.createStereoPanner();
                pL.pan.value = -0.65;
                pR.pan.value = 0.65;
                dLp.connect(pL);
                dR.connect(pR);
                pL.connect(delayReturn);
                pR.connect(delayReturn);
              } else {
                dLp.connect(delayReturn);
                dR.connect(delayReturn);
              }
              delayReturn.connect(masterGain);
            } catch (_delErr) { delaySend = null; }
          }

          // Pre-allocate shared white noise & seamless 3s ambient noise buffers
          const len = Math.floor(ctx.sampleRate * 0.5);
          sharedNoiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
          const ch = sharedNoiseBuffer.getChannelData(0);
          for (let i = 0; i < len; i++) {
            ch[i] = Math.random() * 2 - 1;
          }
          sharedAmbientNoiseBuffer = buildSeamlessAmbientNoise(ctx);
          ensureAmbienceNodes(ctx);
          if (lastAmbState) updateAmbience(lastAmbState);
        } catch (_e) {
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function updateAmbience(state) {
      if (state) lastAmbState = state;
      if (!ctx || !ambNodes || isEffectivelyMuted()) return;
      const st = lastAmbState || { mode: 'title', sectorIndex: 1 };
      const t = ctx.currentTime;
      const isPlaying = st.mode === 'playing';
      const isDucked = Boolean(st.ducked || st.mode === 'paused' || st.mode === 'levelup' || st.mode === 'gameover');
      const secIdx = Math.max(0, Math.min(SECTOR_DRONE_HZ.length - 1, (st.sectorIndex || 1) - 1));
      let rootHz = SECTOR_DRONE_HZ[secIdx];
      if (st.bossActive) rootHz *= 0.9438;
      setParamSmooth(ambNodes.droneOsc1.frequency, rootHz, t, 0.35);
      setParamSmooth(ambNodes.droneOsc2.frequency, rootHz * 1.498, t, 0.35);

      const droneTarget = isDucked ? 0.065 : (isPlaying ? 0.13 : 0.16);
      const windTarget = isDucked ? 0.095 : (isPlaying ? 0.21 : 0.24);
      setParamSmooth(ambNodes.droneGain.gain, droneTarget, t, 0.18);
      setParamSmooth(ambNodes.windGain.gain, windTarget, t, 0.18);
      setParamSmooth(ambNodes.droneFilter.frequency, isDucked ? 185 : (st.overdrive ? 410 : (st.bossActive ? 340 : 275)), t, 0.2);
      setParamSmooth(ambNodes.windFilter.frequency, isDucked ? 240 : (st.overdrive ? 520 : 360), t, 0.2);

      // Ship thruster purr only active during live flight
      if (isPlaying && !isDucked) {
        const spd = Math.max(0, Math.min(1, st.speedRatio || 0));
        const boost = st.dashing ? 1.0 : (st.overdrive ? 0.55 : 0);
        const thGain = 0.035 + spd * 0.11 + boost * 0.12;
        const thCut = 155 + spd * 290 + boost * 520;
        const thHz = 56 + spd * 34 + boost * 48;
        setParamSmooth(ambNodes.thrustGain.gain, thGain, t, 0.1);
        setParamSmooth(ambNodes.thrustFilter.frequency, thCut, t, 0.1);
        setParamSmooth(ambNodes.thrustOsc.frequency, thHz, t, 0.1);
      } else {
        setParamSmooth(ambNodes.thrustGain.gain, 0.0001, t, 0.1);
      }

      // Planetary aura / Singularity proximity hum
      if (isPlaying && !isDucked && (st.singularityNear || st.planetType)) {
        const depth = Math.max(0, Math.min(1, st.planetDepth || 0));
        let pFreq = 150;
        let pOscHz = 58;
        let pGain = 0.12 + depth * 0.13;
        if (st.singularityNear) {
          pFreq = 115;
          pOscHz = 52;
          pGain = 0.22;
        } else if (st.planetType === 'thermal') {
          pFreq = 440;
          pOscHz = 92;
          pGain = 0.11 + depth * 0.14;
        } else if (st.planetType === 'cryo') {
          pFreq = 2250;
          pOscHz = 146.8;
          pGain = 0.08 + depth * 0.11;
        } else if (st.planetType === 'ion') {
          pFreq = 1080;
          pOscHz = 110;
          pGain = 0.09 + depth * 0.11;
        }
        setParamSmooth(ambNodes.planetFilter.frequency, pFreq, t, 0.18);
        setParamSmooth(ambNodes.planetOsc.frequency, pOscHz, t, 0.18);
        setParamSmooth(ambNodes.planetGain.gain, pGain, t, 0.18);
      } else {
        setParamSmooth(ambNodes.planetGain.gain, 0.0001, t, 0.16);
      }
    }

    function scheduleKick(ac, t, heavy) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(heavy ? 158 : 142, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.095);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(heavy ? 0.68 : 0.56, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(musicBus);
      osc.start(t);
      osc.stop(t + 0.2);

      // Gentle rhythmic sidechain breathing on cosmic ambient bed
      if (heavy && ambientBus && !isEffectivelyMuted()) {
        const baseAmb = getAmbientBusTarget();
        if (baseAmb > 0.001) {
          setParamNow(ambientBus.gain, baseAmb * 0.72, t);
          setParamSmooth(ambientBus.gain, baseAmb, t + 0.02, 0.11);
        }
      }
    }

    function scheduleSnare(ac, t) {
      if (sharedNoiseBuffer) {
        const src = ac.createBufferSource();
        src.buffer = sharedNoiseBuffer;
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1950, t);
        bp.Q.value = 0.9;
        const nGain = ac.createGain();
        nGain.gain.setValueAtTime(0.28, t);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        src.connect(bp);
        bp.connect(nGain);
        connectWithPan(ac, nGain, musicBus, 0.05, 0.18, 0);
        src.start(t);
        src.stop(t + 0.14);
      }
      const body = ac.createOscillator();
      const bGain = ac.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(205, t);
      body.frequency.exponentialRampToValueAtTime(110, t + 0.075);
      bGain.gain.setValueAtTime(0.24, t);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      body.connect(bGain);
      bGain.connect(musicBus);
      body.start(t);
      body.stop(t + 0.1);
    }

    function scheduleHat(ac, t, open) {
      if (!sharedNoiseBuffer) return;
      const src = ac.createBufferSource();
      src.buffer = sharedNoiseBuffer;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7600, t);
      const gain = ac.createGain();
      const dur = open ? 0.085 : 0.032;
      gain.gain.setValueAtTime(open ? 0.13 : 0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(hp);
      hp.connect(gain);
      connectWithPan(ac, gain, musicBus, open ? 0.25 : -0.22, 0.08, 0);
      src.start(t);
      src.stop(t + dur + 0.01);
    }

    function scheduleBass(ac, t, freq, accent, stepDur) {
      const osc = ac.createOscillator();
      const filt = ac.createBiquadFilter();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filt.type = 'lowpass';
      filt.Q.value = 3.2;
      filt.frequency.setValueAtTime(accent ? 1180 : 720, t);
      filt.frequency.exponentialRampToValueAtTime(190, t + stepDur * 0.88);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(accent ? 0.25 : 0.18, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.92);

      osc.connect(filt);
      filt.connect(gain);
      gain.connect(musicBus);
      osc.start(t);
      osc.stop(t + stepDur);
    }

    function schedulePadChord(ac, t, rootHz, barDur) {
      if (!rootHz || rootHz <= 0) return;
      const ratios = [2.0, 2.378, 3.0];
      for (let r = 0; r < ratios.length; r++) {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = r === 1 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(Math.max(55, rootHz * ratios[r]), t);
        const peak = r === 0 ? 0.055 : 0.04;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + barDur * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + barDur * 0.96);
        osc.connect(gain);
        connectWithPan(ac, gain, musicBus, (r - 1) * 0.35, 0.38, 0);
        osc.start(t);
        osc.stop(t + barDur);
      }
    }

    function scheduleArp(ac, t, freq, stepDur, stepIdx) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.35);
      osc.connect(gain);
      connectWithPan(ac, gain, musicBus, (stepIdx & 1) === 0 ? -0.32 : 0.32, 0.22, 0.26);
      osc.start(t);
      osc.stop(t + stepDur * 1.45);
    }

    function scheduleLead(ac, t, freq, stepDur) {
      const osc1 = ac.createOscillator();
      const osc2 = ac.createOscillator();
      const gain = ac.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 1.003, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.064, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.85);
      osc1.connect(gain);
      osc2.connect(gain);
      connectWithPan(ac, gain, musicBus, 0.14, 0.28, 0.32);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + stepDur * 1.95);
      osc2.stop(t + stepDur * 1.95);
    }

    function musicSchedulerTick() {
      if (!musicRunning || isEffectivelyMuted() || !unlocked || document.hidden || musicVolume <= 0.001) return;
      const ac = ensureContext();
      if (!ac || !musicBus) return;
      if (nextNoteTime < ac.currentTime - 0.15) {
        nextNoteTime = ac.currentTime + 0.03;
      }
      const stepDur = 60 / musicProfile.bpm / 4; // 16th note
      while (nextNoteTime < ac.currentTime + 0.12) {
        const data = Logic.getMusicStepData(currentStep, currentBar, musicProfile.level);
        if (data.step === 0) {
          schedulePadChord(ac, nextNoteTime, data.bassHz, stepDur * 16);
        }
        if (data.kick) {
          scheduleKick(ac, nextNoteTime, data.step % 4 === 0);
          if (data.step % 4 === 0) {
            lastBeatTimestamp = performance.now();
          }
        }
        if (data.snare) scheduleSnare(ac, nextNoteTime);
        if (data.hat) scheduleHat(ac, nextNoteTime, data.openHat);
        scheduleBass(ac, nextNoteTime, data.bassHz, data.bassAccent, stepDur);
        if (data.arpHz > 0) scheduleArp(ac, nextNoteTime, data.arpHz, stepDur, data.step);
        if (data.leadHz > 0) scheduleLead(ac, nextNoteTime, data.leadHz, stepDur);

        nextNoteTime += stepDur;
        currentStep = (currentStep + 1) % 16;
        if (currentStep === 0) {
          currentBar = (currentBar + 1) % 4;
        }
      }
    }

    function startMusic() {
      musicRunning = true;
      musicDucked = false;
      if (isEffectivelyMuted()) return;
      const ac = ensureContext();
      if (ac) {
        nextNoteTime = ac.currentTime + 0.04;
        if (musicFilter) {
          setParamSmooth(musicFilter.frequency, musicProfile.filterCutoff, ac.currentTime, 0.12);
        }
        if (musicBus) {
          setParamSmooth(musicBus.gain, 0.42 * musicVolume, ac.currentTime, 0.1);
        }
      }
      if (!musicTimerId) {
        musicTimerId = window.setInterval(musicSchedulerTick, 25);
      }
    }

    function stopMusic() {
      musicRunning = false;
      if (musicTimerId) {
        window.clearInterval(musicTimerId);
        musicTimerId = null;
      }
    }

    function setMusicDucked(ducked) {
      musicDucked = Boolean(ducked);
      if (!ctx || !musicFilter || !musicBus) return;
      const targetCut = musicDucked ? 460 : musicProfile.filterCutoff;
      const targetGain = (musicDucked ? 0.2 : 0.42) * musicVolume;
      setParamSmooth(musicFilter.frequency, targetCut, ctx.currentTime, 0.08);
      setParamSmooth(musicBus.gain, targetGain, ctx.currentTime, 0.08);
      if (lastAmbState) {
        updateAmbience(Object.assign({}, lastAmbState, { ducked: musicDucked }));
      }
    }

    function updateMusicProfile(nextProfile) {
      if (!nextProfile) return;
      const changed = nextProfile.level !== musicProfile.level || nextProfile.bpm !== musicProfile.bpm;
      musicProfile = nextProfile;
      if (changed && ctx && musicFilter && !musicDucked) {
        setParamSmooth(musicFilter.frequency, musicProfile.filterCutoff, ctx.currentTime, 0.25);
      }
    }

    function getBeatPulse() {
      if (!musicRunning || isEffectivelyMuted() || musicDucked) return 0;
      const beatMs = (60 / musicProfile.bpm) * 1000;
      const dtMs = performance.now() - lastBeatTimestamp;
      if (dtMs < 0 || dtMs > beatMs) return 0;
      return Math.pow(1 - dtMs / beatMs, 2.2);
    }

    function unlock() {
      unlocked = true;
      if (isEffectivelyMuted()) return;
      ensureContext();
      if (lastAmbState) updateAmbience(lastAmbState);
      if (musicRunning && ctx) {
        nextNoteTime = ctx.currentTime + 0.04;
        if (!musicTimerId) {
          musicTimerId = window.setInterval(musicSchedulerTick, 25);
        }
      }
    }

    function setMuted(nextMuted) {
      userMuted = Boolean(nextMuted);
      applyMasterGain();
      if (userMuted) {
        if (musicTimerId) {
          window.clearInterval(musicTimerId);
          musicTimerId = null;
        }
        if (ctx && ctx.state === 'running') {
          try { ctx.suspend().catch(function () {}); } catch (_e) {}
        }
      } else if (!isEffectivelyMuted()) {
        if (ctx && ctx.state === 'suspended') {
          try { ctx.resume().catch(function () {}); } catch (_e) {}
        }
        if (lastAmbState) updateAmbience(lastAmbState);
        if (musicRunning && ctx) {
          if (musicFilter) {
            setParamSmooth(musicFilter.frequency, musicDucked ? 460 : musicProfile.filterCutoff, ctx.currentTime, 0.08);
          }
          if (musicBus) {
            setParamSmooth(musicBus.gain, (musicDucked ? 0.2 : 0.42) * musicVolume, ctx.currentTime, 0.08);
          }
          nextNoteTime = ctx.currentTime + 0.04;
          if (!musicTimerId) {
            musicTimerId = window.setInterval(musicSchedulerTick, 25);
          }
        }
      }
      return isMuted();
    }

    function isMuted() {
      return userMuted || !systemAudioEnabled;
    }

    function isUserMuted() {
      return userMuted;
    }

    function isSystemAudioEnabled() {
      return systemAudioEnabled;
    }

    function setSystemAudioEnabled(enabled) {
      systemAudioEnabled = Boolean(enabled);
      applyMasterGain();
      if (!systemAudioEnabled) {
        if (ctx && ctx.state === 'running') {
          try { ctx.suspend().catch(function () {}); } catch (_e) {}
        }
        return;
      }
      if (!isEffectivelyMuted()) {
        if (ctx && ctx.state === 'suspended') {
          try { ctx.resume().catch(function () {}); } catch (_e) {}
        }
        if (lastAmbState) updateAmbience(lastAmbState);
        if (musicRunning && unlocked && !musicTimerId) {
          if (ctx) nextNoteTime = ctx.currentTime + 0.04;
          musicTimerId = window.setInterval(musicSchedulerTick, 25);
        }
      }
    }

    function setSystemPaused(paused) {
      systemPaused = Boolean(paused);
      if (systemPaused) {
        if (musicTimerId) {
          window.clearInterval(musicTimerId);
          musicTimerId = null;
        }
        if (masterGain && ctx) {
          setParamNow(masterGain.gain, 0, ctx.currentTime);
        }
        if (ctx && ctx.state === 'running') {
          try { ctx.suspend().catch(function () {}); } catch (_e) {}
        }
        return;
      }
      applyMasterGain();
      if (!isEffectivelyMuted()) {
        if (ctx && ctx.state === 'suspended') {
          try { ctx.resume().catch(function () {}); } catch (_e) {}
        }
        if (lastAmbState) updateAmbience(lastAmbState);
        if (musicRunning && unlocked && !musicTimerId) {
          if (ctx) nextNoteTime = ctx.currentTime + 0.04;
          musicTimerId = window.setInterval(musicSchedulerTick, 25);
        }
      }
    }

    function playTone(type, freqStart, freqEnd, duration, volume, delaySec, pan, reverbAmt, delayAmt, filterCutoff) {
      if (sfxVolume <= 0.001) return;
      const ac = ensureContext();
      if (!ac || !sfxBus) return;
      const now = ac.currentTime + (delaySec || 0);
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(36, freqStart), now);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(36, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      if (filterCutoff && filterCutoff > 0) {
        const filt = ac.createBiquadFilter();
        filt.type = 'lowpass';
        setParamNow(filt.frequency, filterCutoff, now);
        filt.frequency.exponentialRampToValueAtTime(Math.max(120, filterCutoff * 0.25), now + duration);
        osc.connect(filt);
        filt.connect(gain);
      } else {
        osc.connect(gain);
      }
      connectWithPan(ac, gain, sfxBus, pan || 0, reverbAmt || 0, delayAmt || 0);
      osc.start(now);
      osc.stop(now + duration + 0.015);
    }

    function playNoiseBurst(duration, cutoffHz, volume, pan, reverbAmt, filterType) {
      if (sfxVolume <= 0.001) return;
      const ac = ensureContext();
      if (!ac || !sfxBus) return;
      const now = ac.currentTime;
      const length = Math.max(1, Math.floor(ac.sampleRate * duration));
      const buffer = ac.createBuffer(1, length, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const src = ac.createBufferSource();
      src.buffer = buffer;

      const filter = ac.createBiquadFilter();
      filter.type = filterType || 'lowpass';
      filter.frequency.setValueAtTime(cutoffHz, now);
      filter.frequency.exponentialRampToValueAtTime(filterType === 'highpass' ? Math.max(400, cutoffHz * 0.4) : 140, now + duration);

      const gain = ac.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      connectWithPan(ac, gain, sfxBus, pan || 0, reverbAmt || 0, 0);
      src.start(now);
    }

    return {
      unlock: unlock,
      setMuted: setMuted,
      isMuted: isMuted,
      isUserMuted: isUserMuted,
      isSystemAudioEnabled: isSystemAudioEnabled,
      setSystemAudioEnabled: setSystemAudioEnabled,
      setSystemPaused: setSystemPaused,
      setMusicVolume: function (v) {
        const num = typeof v === 'number' && isFinite(v) ? v : 0.75;
        musicVolume = Math.max(0, Math.min(1, Number(num.toFixed(2))));
        if (ctx && musicBus) {
          const base = musicDucked ? 0.2 : 0.42;
          setParamSmooth(musicBus.gain, base * musicVolume, ctx.currentTime, 0.04);
        }
        applyMasterGain();
      },
      getMusicVolume: function () { return musicVolume; },
      setSfxVolume: function (v) {
        const num = typeof v === 'number' && isFinite(v) ? v : 0.85;
        sfxVolume = Math.max(0, Math.min(1, Number(num.toFixed(2))));
        if (ctx && sfxBus) {
          setParamSmooth(sfxBus.gain, sfxVolume, ctx.currentTime, 0.04);
        }
        applyMasterGain();
      },
      getSfxVolume: function () { return sfxVolume; },
      suspend: function () {
        setSystemPaused(true);
      },
      resume: function () {
        setSystemPaused(false);
      },
      startMusic: startMusic,
      stopMusic: stopMusic,
      setMusicDucked: setMusicDucked,
      updateMusicProfile: updateMusicProfile,
      updateAmbience: updateAmbience,
      getBeatPulse: getBeatPulse,
      getMusicInfo: function () {
        return {
          running: musicRunning,
          ducked: musicDucked,
          bpm: musicProfile.bpm,
          level: musicProfile.level
        };
      },
      shoot: function (pan, opts) {
        const nowMs = performance.now();
        if (nowMs - lastShootTimeMs < 46) return;
        lastShootTimeMs = nowMs;
        const o = opts || {};
        const jitter = 0.94 + Math.random() * 0.12;
        if (o.hyperBeam) {
          playTone('sawtooth', 980 * jitter, 240, 0.085, 0.14, 0, pan, 0.22, 0.12, 3400);
          playTone('sine', 1420 * jitter, 520, 0.06, 0.08, 0, pan, 0.28, 0.14);
        } else {
          const mul = o.overdrive ? 1.15 : 1.0;
          playTone('sawtooth', 620 * jitter * mul, 200 * jitter, 0.065, 0.13, 0, pan, 0.12, 0, 2400);
          playTone('triangle', 880 * jitter * mul, 320, 0.04, 0.06, 0, pan, 0.14, 0);
        }
      },
      hit: function (pan) {
        const nowMs = performance.now();
        if (nowMs - lastHitTimeMs < 36) return;
        lastHitTimeMs = nowMs;
        const jitter = 0.91 + Math.random() * 0.18;
        playTone('triangle', 195 * jitter, 78 * jitter, 0.048, 0.11, 0, pan, 0.08, 0, 1400);
      },
      crit: function (pan) {
        playTone('triangle', 740, 260, 0.1, 0.16, 0, pan, 0.26, 0.12, 3200);
        playTone('sine', 1320, 1760, 0.09, 0.12, 0.01, pan, 0.34, 0.18);
        playNoiseBurst(0.08, 1700, 0.14, pan, 0.18);
      },
      explosion: function (pan, isHeavy) {
        const subDur = isHeavy ? 0.34 : 0.24;
        playTone('sine', isHeavy ? 115 : 135, 36, subDur, isHeavy ? 0.38 : 0.32, 0, pan, 0.28, 0);
        playTone('triangle', 210, 58, 0.18, 0.18, 0, pan, 0.25, 0.1);
        playNoiseBurst(isHeavy ? 0.32 : 0.22, isHeavy ? 1150 : 950, isHeavy ? 0.3 : 0.24, pan, 0.32);
      },
      shieldHit: function (pan) {
        const nowMs = performance.now();
        if (nowMs - lastShieldTimeMs < 42) return;
        lastShieldTimeMs = nowMs;
        const j = 0.94 + Math.random() * 0.12;
        playTone('sine', 960 * j, 1520 * j, 0.08, 0.13, 0, pan, 0.36, 0.16);
        playTone('triangle', 1420 * j, 680, 0.09, 0.09, 0, pan, 0.32, 0);
      },
      shieldBreak: function (pan) {
        playTone('sine', 110, 42, 0.24, 0.28, 0, pan, 0.28, 0);
        playTone('sine', 1650, 420, 0.22, 0.18, 0, pan, 0.45, 0.28);
        playTone('triangle', 2280, 620, 0.24, 0.14, 0.03, pan, 0.45, 0.25);
        playNoiseBurst(0.18, 2200, 0.22, pan, 0.35, 'highpass');
      },
      gem: function (pan) {
        const nowMs = performance.now();
        if (nowMs - lastGemTime < 360) {
          gemCombo = Math.min(8, gemCombo + 1);
        } else {
          gemCombo = 0;
        }
        lastGemTime = nowMs;
        const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
        const f = scale[gemCombo];
        playTone('sine', f, f * 1.18, 0.09, 0.14, 0, pan, 0.24, 0.22);
      },
      heal: function () {
        playTone('sine', 440, 660, 0.14, 0.2, 0, 0, 0.32, 0.18);
        playTone('sine', 660, 880, 0.16, 0.2, 0.09, 0, 0.36, 0.22);
      },
      playerHurt: function () {
        playTone('sawtooth', 145, 52, 0.2, 0.32, 0, 0, 0.2, 0, 950);
        playNoiseBurst(0.16, 680, 0.24, 0, 0.18);
      },
      enemyTelegraph: function (pan) {
        playTone('sine', 340, 620, 0.15, 0.1, 0, pan, 0.25, 0.12);
      },
      thermalTick: function () {
        playNoiseBurst(0.09, 1150, 0.11, 0, 0.18);
        playTone('triangle', 145, 92, 0.1, 0.09, 0, 0, 0.18, 0);
      },
      ionSurge: function () {
        playTone('sawtooth', 780, 290, 0.14, 0.15, 0, 0, 0.28, 0.2, 2600);
      },
      bossWarn: function () {
        playTone('sawtooth', 65.41, 61.74, 0.42, 0.26, 0, -0.18, 0.42, 0.14, 680);
        playTone('sawtooth', 98.0, 92.5, 0.42, 0.22, 0.02, 0.18, 0.42, 0.14, 820);
        playTone('sawtooth', 65.41, 55.0, 0.52, 0.28, 0.38, 0, 0.48, 0.18, 560);
      },
      chargeReady: function (chargeNum) {
        const base = chargeNum >= 3 ? 659.25 : (chargeNum === 2 ? 587.33 : 523.25);
        playTone('triangle', base, base * 1.5, 0.15, 0.18, 0, 0, 0.32, 0.24);
        playTone('sine', base * 1.5, base * 2, 0.18, 0.16, 0.07, 0, 0.38, 0.28);
      },
      ultNova: function () {
        playTone('sine', 175, 40, 0.42, 0.4, 0, 0, 0.38, 0);
        playTone('triangle', 640, 150, 0.3, 0.24, 0.02, 0, 0.4, 0.22);
        playNoiseBurst(0.34, 1750, 0.32, 0, 0.35);
      },
      ultStorm: function () {
        playTone('sawtooth', 920, 260, 0.14, 0.22, 0, -0.45, 0.35, 0.26, 3200);
        playTone('square', 740, 180, 0.14, 0.18, 0.06, 0.45, 0.35, 0.26, 2800);
        playTone('sawtooth', 1080, 320, 0.18, 0.2, 0.12, 0, 0.4, 0.3, 3600);
        playNoiseBurst(0.24, 2400, 0.26, 0, 0.3);
      },
      ultSolar: function () {
        playTone('sawtooth', 220, 680, 0.24, 0.24, 0, 0, 0.38, 0.2, 2400);
        playTone('sine', 110, 76, 0.7, 0.34, 0.12, 0, 0.42, 0);
        playTone('triangle', 440, 310, 0.58, 0.2, 0.14, 0, 0.42, 0.24);
        playNoiseBurst(0.48, 1800, 0.24, 0, 0.34);
      },
      levelUp: function () {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        for (let i = 0; i < notes.length; i++) {
          playTone('triangle', notes[i], notes[i] * 1.02, 0.18, 0.2, i * 0.065, (i - 1.5) * 0.25, 0.34, 0.24);
        }
      },
      gameOver: function () {
        playTone('sawtooth', 240, 105, 0.28, 0.24, 0, 0, 0.42, 0.18, 1200);
        playTone('sawtooth', 175, 58, 0.48, 0.26, 0.22, 0, 0.48, 0.22, 850);
      },
      dash: function () {
        playTone('triangle', 300, 960, 0.13, 0.2, 0, 0, 0.26, 0.16);
        playNoiseBurst(0.12, 2300, 0.15, 0, 0.22);
      },
      perfectDodge: function () {
        playTone('sine', 880, 1320, 0.16, 0.24, 0, -0.25, 0.4, 0.28);
        playTone('triangle', 1320, 1760, 0.22, 0.2, 0.06, 0.25, 0.44, 0.32);
      },
      slingshot: function () {
        playTone('sawtooth', 240, 820, 0.2, 0.18, 0, 0, 0.32, 0.22, 2600);
        playTone('sine', 520, 1040, 0.22, 0.16, 0.05, 0, 0.38, 0.26);
      },
      overload: function () {
        playTone('sawtooth', 160, 480, 0.28, 0.26, 0, 0, 0.4, 0.25, 2200);
        playTone('triangle', 480, 720, 0.28, 0.22, 0.1, 0, 0.42, 0.28);
        playNoiseBurst(0.24, 1500, 0.22, 0, 0.32);
      },
      asteroidBreak: function (pan) {
        playNoiseBurst(0.16, 720, 0.22, pan, 0.22);
        playTone('sine', 125, 44, 0.18, 0.25, 0, pan, 0.2, 0);
      },
      victory: function () {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        for (let i = 0; i < notes.length; i++) {
          playTone('triangle', notes[i], notes[i] * 1.01, 0.22, 0.22, i * 0.08, (i - 2) * 0.2, 0.38, 0.26);
        }
      }
    };
  })();

  /* =====================================================================
   * 1b. DIFFERENTIATED MOBILE HAPTIC FEEDBACK ENGINE
   * =================================================================== */
  const Haptics = (function () {
    let enabled = true;
    let lastGemVib = 0;
    function pulse(pattern) {
      if (!enabled) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(pattern); } catch (_e) {}
      }
    }
    return {
      setEnabled: function (v) { enabled = Boolean(v); },
      isEnabled: function () { return enabled; },
      gem: function () {
        const now = performance.now();
        if (now - lastGemVib < 65) return;
        lastGemVib = now;
        pulse(8);
      },
      crit: function () { pulse(16); },
      dash: function () { pulse([14, 16, 12]); },
      perfectDodge: function () { pulse([16, 22, 34]); },
      slingshot: function () { pulse([14, 18, 26]); },
      overload: function () { pulse([26, 24, 44]); },
      ultimate: function () { pulse([45, 28, 65]); },
      boss: function () { pulse([55, 32, 55]); },
      hurt: function () { pulse([36, 20, 36]); }
    };
  })();

  /* =====================================================================
   * 2. UPGRADE ICON SVG LIBRARY (CODE-AUTHORED, 1-TO-1 COLOR CODED)
   * =================================================================== */
  function getUpgradeIconSvg(iconName, color) {
    switch (iconName) {
      case 'bolt':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>';
      case 'spread':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="20" x2="12" y2="5"></line><polyline points="9.5 7.5 12 4.5 14.5 7.5"></polyline><line x1="11" y1="20" x2="5" y2="9"></line><polyline points="4.5 12.2 4.8 8.6 8.2 9.8"></polyline><line x1="13" y1="20" x2="19" y2="9"></line><polyline points="15.8 9.8 19.2 8.6 19.5 12.2"></polyline></svg>';
      case 'orbit':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7.5" stroke-dasharray="4 3"></circle><circle cx="12" cy="12" r="2.5" fill="' + color + '"></circle><circle cx="19.5" cy="12" r="2.2" fill="' + color + '"></circle><circle cx="4.5" cy="12" r="2.2" fill="' + color + '"></circle></svg>';
      case 'blast':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15 8.5 22 9.2 17 14 18.5 21 12 17.4 5.5 21 7 14 2 9.2 9 8.5 12 2"></polygon></svg>';
      case 'magnet':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5v7a6 6 0 0 0 12 0V5"></path><line x1="6" y1="9" x2="9" y2="9"></line><line x1="15" y1="9" x2="18" y2="9"></line></svg>';
      case 'shield':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><line x1="12" y1="8" x2="12" y2="14"></line><line x1="9" y1="11" x2="15" y2="11"></line></svg>';
      case 'tesla':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke-dasharray="3 2"></circle><polygon points="13 5 7 13 12 13 11 19 17 11 12 11 13 5" fill="' + color + '33"></polygon></svg>';
      case 'cluster':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="' + color + '"></circle><circle cx="6" cy="7" r="2.2"></circle><circle cx="18" cy="7" r="2.2"></circle><circle cx="6" cy="17" r="2.2"></circle><circle cx="18" cy="17" r="2.2"></circle></svg>';
      case 'hyperbeam':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="12" x2="22" y2="12" stroke-width="3.2"></line><polyline points="15 6 21 12 15 18"></polyline><circle cx="5" cy="12" r="2.5" fill="' + color + '"></circle></svg>';
      case 'drone':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 4 19 10 15 19 9 19 5 10 12 4"></polygon><circle cx="12" cy="11.5" r="2.4" fill="' + color + '"></circle><line x1="2" y1="9" x2="5" y2="10"></line><line x1="22" y1="9" x2="19" y2="10"></line></svg>';
      case 'singularity':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.4" fill="' + color + '"></circle><path d="M12 3a9 9 0 0 1 8.5 6"></path><path d="M21 12a9 9 0 0 1-6 8.5"></path><path d="M12 21a9 9 0 0 1-8.5-6"></path><path d="M3 12a9 9 0 0 1 6-8.5"></path></svg>';
      case 'cryoshield':
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5 12 2"></polygon><line x1="12" y1="6.5" x2="12" y2="17.5"></line><line x1="7.2" y1="9.2" x2="16.8" y2="14.8"></line><line x1="16.8" y1="9.2" x2="7.2" y2="14.8"></line></svg>';
      default:
        return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"></circle><circle cx="12" cy="12" r="3" fill="' + color + '"></circle></svg>';
    }
  }

  /* =====================================================================
   * 3. DOM ELEMENTS & STATE REFERENCES
   * =================================================================== */
  const shellEl = document.getElementById('game-shell');
  const canvas = document.getElementById('game-canvas');
  const fxLayerEl = document.getElementById('game-fx-layer');
  const supportsP3 = Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(color-gamut: p3)').matches);
  let ctx = null;
  if (supportsP3) {
    try { ctx = canvas.getContext('2d', { alpha: true, colorSpace: 'display-p3' }); } catch (_e) { ctx = null; }
  }
  if (!ctx) {
    try { ctx = canvas.getContext('2d', { alpha: true }); } catch (_e) { ctx = canvas.getContext('2d'); }
  }
  const fxCompositor = FX && fxLayerEl ? FX.createCompositor(fxLayerEl, canvas) : null;
  const spaceGrid = FX ? FX.createSpaceTimeGrid(13, 22) : null;
  const fracturePool = FX ? FX.createFracturePool(132) : null;

  const hudEl = document.getElementById('hud');
  const titleScreenEl = document.getElementById('title-screen');
  const levelupScreenEl = document.getElementById('levelup-screen');
  const pauseScreenEl = document.getElementById('pause-screen');
  const gameoverScreenEl = document.getElementById('gameover-screen');

  const xpFillEl = document.getElementById('xp-fill');
  const xpProgressbarEl = document.getElementById('xp-progressbar');
  const hudLevelEl = document.getElementById('hud-level');
  const hudTimeEl = document.getElementById('hud-time');
  const hudKillsEl = document.getElementById('hud-kills');
  const hudHpEl = document.getElementById('hud-hp');
  const hudWaveEl = document.getElementById('hud-wave');
  const hpFillEl = document.getElementById('hp-fill');
  const hpGhostEl = document.getElementById('hp-ghost');
  const bossHudEl = document.getElementById('boss-hud');
  const bossNameEl = document.getElementById('boss-name');
  const bossHpPctEl = document.getElementById('boss-hp-pct');
  const bossBarFillEl = document.getElementById('boss-bar-fill');
  const planetZoneHudEl = document.getElementById('planet-zone-hud');
  const planetZoneNameEl = document.getElementById('planet-zone-name');
  const planetZoneEffectEl = document.getElementById('planet-zone-effect');
  const alertBannerEl = document.getElementById('alert-banner');

  const ultChargeTextEl = document.getElementById('ult-charge-text');
  const ultProgressbarEl = document.getElementById('ult-progressbar');
  const ultSegEls = [
    document.getElementById('ult-seg-1'),
    document.getElementById('ult-seg-2'),
    document.getElementById('ult-seg-3')
  ];
  const ultSegFillEls = [
    document.getElementById('ult-seg-fill-1'),
    document.getElementById('ult-seg-fill-2'),
    document.getElementById('ult-seg-fill-3')
  ];
  const ultBarEl = document.getElementById('ult-bar');
  const ultBtnMap = {
    nova: document.getElementById('btn-ult-nova'),
    storm: document.getElementById('btn-ult-storm'),
    beam: document.getElementById('btn-ult-beam')
  };
  const btnAutoHud = document.getElementById('btn-auto-hud');
  const autoHudLabelEl = document.getElementById('auto-hud-label');

  const bestTimeValEl = document.getElementById('best-time-val');
  const bestKillsValEl = document.getElementById('best-kills-val');
  const bestLevelValEl = document.getElementById('best-level-val');

  const levelupKickerEl = document.getElementById('levelup-kicker');
  const upgradeCardsEl = document.getElementById('upgrade-cards');

  const pauseTimeEl = document.getElementById('pause-time');
  const pauseKillsEl = document.getElementById('pause-kills');
  const pauseLevelEl = document.getElementById('pause-level');

  const goWaveSummaryEl = document.getElementById('gameover-wave-summary');
  const newRecordBannerEl = document.getElementById('new-record-banner');
  const goTimeEl = document.getElementById('go-time');
  const goKillsEl = document.getElementById('go-kills');
  const goLevelEl = document.getElementById('go-level');
  const goBestTimeEl = document.getElementById('go-best-time');
  const goBestKillsEl = document.getElementById('go-best-kills');

  const btnPlay = document.getElementById('btn-play');
  const btnPause = document.getElementById('btn-pause');
  const btnResume = document.getElementById('btn-resume');
  const btnRestartPause = document.getElementById('btn-restart-pause');
  const btnHomePause = document.getElementById('btn-home-pause');
  const btnRetry = document.getElementById('btn-retry');
  const btnHomeOver = document.getElementById('btn-home-over');
  const btnMuteHud = document.getElementById('btn-mute-hud');
  const btnMuteTitle = document.getElementById('btn-mute-title');
  const iconSoundHud = document.getElementById('icon-sound-hud');
  const iconSoundTitle = document.getElementById('icon-sound-title');

  const eventHudEl = document.getElementById('event-hud');
  const eventHudNameEl = document.getElementById('event-hud-name');
  const eventHudDetailEl = document.getElementById('event-hud-detail');
  const btnDash = document.getElementById('btn-dash');
  const dashBtnLabelEl = document.getElementById('dash-btn-label');
  const dashCdFillEl = document.getElementById('dash-cd-fill');

  const titleCreditsEl = document.getElementById('title-credits');
  const titleShipCalloutEl = document.getElementById('title-ship-callout');
  const btnOpenHangar = document.getElementById('btn-open-hangar');
  const btnOpenOptions = document.getElementById('btn-open-options');
  const modeTabEls = Array.prototype.slice.call(document.querySelectorAll('.mode-tab'));
  const btnSectorPrev = document.getElementById('btn-sector-prev');
  const btnSectorNext = document.getElementById('btn-sector-next');
  const modeContextTitleEl = document.getElementById('mode-context-title');
  const modeContextSubEl = document.getElementById('mode-context-sub');
  const btnOpenDailyLb = document.getElementById('btn-open-daily-lb');

  const hangarScreenEl = document.getElementById('hangar-screen');
  const hangarCreditsEl = document.getElementById('hangar-credits');
  const btnCloseHangar = document.getElementById('btn-close-hangar');
  const hangarTabEls = Array.prototype.slice.call(document.querySelectorAll('.hangar-tab'));
  const hangarPanelShips = document.getElementById('hangar-panel-ships');
  const hangarPanelUpgrades = document.getElementById('hangar-panel-upgrades');
  const hangarPanelMissions = document.getElementById('hangar-panel-missions');
  const hangarPanelCodex = document.getElementById('hangar-panel-codex');
  const hangarPanelOptions = document.getElementById('hangar-panel-options');
  const hangarViewportEl = document.getElementById('hangar-viewport');
  const hangarCanvas = document.getElementById('hangar-canvas');
  const hangarCtx = hangarCanvas ? hangarCanvas.getContext('2d') : null;
  const btnShipPrev = document.getElementById('btn-ship-prev');
  const btnShipNext = document.getElementById('btn-ship-next');
  const hangarShipNameEl = document.getElementById('hangar-ship-name');
  const hangarShipRoleEl = document.getElementById('hangar-ship-role');
  const hangarShipWeaponEl = document.getElementById('hangar-ship-weapon');
  const hangarShipPassiveEl = document.getElementById('hangar-ship-passive');
  const btnShipAction = document.getElementById('btn-ship-action');
  const btnToggleLang = document.getElementById('btn-toggle-lang');
  const btnToggleHaptics = document.getElementById('btn-toggle-haptics');
  const btnToggleSoundOpt = document.getElementById('btn-toggle-sound-opt');
  const btnHapticsPause = document.getElementById('btn-haptics-pause');
  const rangeMusicVol = document.getElementById('range-music-vol');
  const valMusicVol = document.getElementById('val-music-vol');
  const rangeSfxVol = document.getElementById('range-sfx-vol');
  const valSfxVol = document.getElementById('val-sfx-vol');
  const pauseBuildChipsEl = document.getElementById('pause-build-chips');
  const pauseEvoHintEl = document.getElementById('pause-evo-hint');
  const rangeMusicPause = document.getElementById('range-music-pause');
  const valMusicPause = document.getElementById('val-music-pause');
  const rangeSfxPause = document.getElementById('range-sfx-pause');
  const valSfxPause = document.getElementById('val-sfx-pause');
  const goBuildStripEl = document.getElementById('go-build-strip');

  const btnTitleMissions = document.getElementById('btn-title-missions');
  const titleMissionKickerEl = document.getElementById('title-mission-kicker');
  const titleMissionTextEl = document.getElementById('title-mission-text');
  const titleMissionProgressEl = document.getElementById('title-mission-progress');
  const titleMissionRewardEl = document.getElementById('title-mission-reward');
  const titleControlHintEl = document.getElementById('title-control-hint');

  const dailyScreenEl = document.getElementById('daily-screen');
  const dailySeedKickerEl = document.getElementById('daily-seed-kicker');
  const dailyLbBodyEl = document.getElementById('daily-lb-body');
  const btnCloseDaily = document.getElementById('btn-close-daily');
  const btnPlayDailyModal = document.getElementById('btn-play-daily-modal');

  const levelupSubtitleEl = document.getElementById('levelup-subtitle');
  const rerollRowEl = document.getElementById('reroll-row');
  const btnReroll = document.getElementById('btn-reroll');
  const goKickerEl = document.getElementById('gameover-kicker');
  const goHeadingEl = document.getElementById('gameover-heading');
  const creditsEarnedBannerEl = document.getElementById('credits-earned-banner');
  const missionsCompletedBannerEl = document.getElementById('missions-completed-banner');
  const btnNextSector = document.getElementById('btn-next-sector');
  const btnHangarOver = document.getElementById('btn-hangar-over');

  const comboHudEl = document.getElementById('combo-hud');
  const comboMultValEl = document.getElementById('combo-mult-val');
  const comboLabelEl = document.getElementById('combo-label');
  const comboCountValEl = document.getElementById('combo-count-val');
  const comboBarFillEl = document.getElementById('combo-bar-fill');

  const riskModRowEl = document.getElementById('risk-mod-row');
  const riskChipEls = Array.prototype.slice.call(document.querySelectorAll('.risk-chip'));
  const riskMultBadgeEl = document.getElementById('risk-mult-badge');

  const hangarSkinLabelEl = document.getElementById('hangar-skin-label');
  const hangarSkinBarEl = document.getElementById('hangar-skin-bar');
  const hangarSkinHintEl = document.getElementById('hangar-skin-hint');
  const btnToggleOneHand = document.getElementById('btn-toggle-onehand');
  const btnOneHandPause = document.getElementById('btn-onehand-pause');
  const btnToggleGfx = document.getElementById('btn-toggle-gfx');
  const btnGfxPause = document.getElementById('btn-gfx-pause');

  const rouletteScreenEl = document.getElementById('roulette-screen');
  const rouletteKickerEl = document.getElementById('roulette-kicker');
  const rouletteHeadingEl = document.getElementById('roulette-heading');
  const rouletteTierBadgeEl = document.getElementById('roulette-tier-badge');
  const rouletteSlotWindowEl = document.getElementById('roulette-slot-window');
  const rouletteSlotIconEl = document.getElementById('roulette-slot-icon');
  const rouletteSlotNameEl = document.getElementById('roulette-slot-name');
  const rouletteRewardsListEl = document.getElementById('roulette-rewards-list');
  const btnRouletteClaim = document.getElementById('btn-roulette-claim');

  const skinUnlockBannerEl = document.getElementById('skin-unlock-banner');
  const damageReportBoxEl = document.getElementById('damage-report-box');
  const dmgReportTitleEl = document.getElementById('dmg-report-title');
  const dmgReportBarsEl = document.getElementById('dmg-report-bars');

  // Orbital Empire Orbital Empire DOM references
  const btnOpenEmpire = document.getElementById('btn-open-empire');
  const btnEmpireOver = document.getElementById('btn-empire-over');
  const empireNotifDotEl = document.getElementById('empire-notif-dot');
  const empireScreenEl = document.getElementById('empire-screen');
  const btnEmpireHelp = document.getElementById('btn-empire-help');
  const btnCloseEmpire = document.getElementById('btn-close-empire');
  const empTutorialCardEl = document.getElementById('emp-tutorial-card');
  const empTabEls = Array.prototype.slice.call(document.querySelectorAll('.emp-tab'));
  const empValMetalEl = document.getElementById('emp-val-metal');
  const empRateMetalEl = document.getElementById('emp-rate-metal');
  const empValCrystalEl = document.getElementById('emp-val-crystal');
  const empRateCrystalEl = document.getElementById('emp-rate-crystal');
  const empValDeutEl = document.getElementById('emp-val-deut');
  const empRateDeutEl = document.getElementById('emp-rate-deut');
  const empValEnergyEl = document.getElementById('emp-val-energy');
  const empRateEnergyEl = document.getElementById('emp-rate-energy');
  const empOfflineBannerEl = document.getElementById('emp-offline-banner');
  const empScrollBodyEl = document.getElementById('emp-scroll-body');
  const empireLootBoxEl = document.getElementById('empire-loot-box');
  const colonyHudEl = document.getElementById('colony-hud');
  const colonyHudTitleEl = document.getElementById('colony-hud-title');
  const colonyHudValEl = document.getElementById('colony-hud-val');
  const colonyShieldFillEl = document.getElementById('colony-shield-fill');
  const colonyHpFillEl = document.getElementById('colony-hp-fill');

  /* =====================================================================
   * 4. LOGICAL VIEWPORT & DPR SCALING (LIVE ResizeObserver)
   * =================================================================== */
  const LOGICAL_WIDTH = 390;
  let viewW = 390;
  let viewH = 693;
  let cssW = 390;
  let cssH = 693;
  let dpr = 1;
  let worldScale = 1;

  function updateCanvasSize() {
    const rect = shellEl.getBoundingClientRect();
    cssW = Math.max(240, rect.width);
    cssH = Math.max(360, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const nextW = Math.round(cssW * dpr);
    const nextH = Math.round(cssH * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    worldScale = cssW / LOGICAL_WIDTH;
    viewW = LOGICAL_WIDTH;
    viewH = cssH / worldScale;
    if (fxCompositor) {
      fxCompositor.resize(canvas.width, canvas.height);
    }
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(updateCanvasSize).observe(shellEl);
  }
  window.addEventListener('resize', updateCanvasSize);
  updateCanvasSize();

  /* =====================================================================
   * 5. ZERO-GC PRE-ALLOCATED POOLS (PARTICLES, RINGS, DAMAGE NUMBERS)
   * =================================================================== */
  const MAX_PARTICLES = 420;
  const particles = new Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles[i] = { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 2, color: '#00f0ff', drag: 0.92 };
  }
  let particleCursor = 0;

  function spawnParticle(x, y, vx, vy, size, color, maxLife, drag) {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.color = color;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.drag = drag || 0.91;
  }

  function spawnBurst(x, y, color, count, speedMin, speedMax, sizeMin, sizeMax, life) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const sz = sizeMin + Math.random() * (sizeMax - sizeMin);
      spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        sz,
        color,
        (life || 0.35) * (0.72 + Math.random() * 0.56),
        0.89
      );
    }
  }

  const MAX_RINGS = 32;
  const shockwaves = new Array(MAX_RINGS);
  for (let i = 0; i < MAX_RINGS; i++) {
    shockwaves[i] = { active: false, x: 0, y: 0, r: 4, maxR: 50, life: 0, maxLife: 0.25, color: '#00f0ff', width: 2.5 };
  }
  let ringCursor = 0;

  const fxRipples = [];
  let fxChroma = 0;

  function triggerFxChroma(amount, zoomBoost) {
    fxChroma = Math.min(1.0, Math.max(fxChroma, amount || 0.25));
    if (zoomBoost && typeof camera !== 'undefined' && camera) {
      camera.zoom = Math.min(1.06, Math.max(camera.zoom || 1, 1 + zoomBoost));
    }
  }

  function spawnShockwave(x, y, maxR, color, duration, lineWidth) {
    const r = shockwaves[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r = 6;
    r.maxR = maxR;
    r.life = duration || 0.26;
    r.maxLife = duration || 0.26;
    r.color = color;
    r.width = lineWidth || 2.5;

    if (spaceGrid && maxR >= 40) {
      spaceGrid.applyImpulse(x, y, maxR * 1.15, Math.min(340, (maxR || 60) * 2.2));
    }
    if (maxR >= 42 && fxRipples.length < 6) {
      fxRipples.push({
        x: x,
        y: y,
        r: 8,
        maxR: Math.min(260, maxR * 1.12),
        life: duration || 0.3,
        maxLife: duration || 0.3,
        strength: Math.min(1.0, 0.36 + (maxR / 180) * 0.48)
      });
    }
  }

  const MAX_FLOAT_TEXTS = 72;
  const floatTexts = new Array(MAX_FLOAT_TEXTS);
  for (let i = 0; i < MAX_FLOAT_TEXTS; i++) {
    floatTexts[i] = { active: false, x: 0, y: 0, vy: -36, text: '', color: '#ffffff', life: 0, maxLife: 0.55, crit: false };
  }
  let floatTextCursor = 0;

  function spawnFloatText(x, y, text, color, isCrit) {
    const ft = floatTexts[floatTextCursor];
    floatTextCursor = (floatTextCursor + 1) % MAX_FLOAT_TEXTS;
    ft.active = true;
    ft.x = x + (Math.random() - 0.5) * 14;
    ft.y = y - 8;
    ft.vy = isCrit ? -54 : -38;
    ft.text = text;
    ft.color = color;
    ft.life = isCrit ? 0.7 : 0.48;
    ft.maxLife = ft.life;
    ft.crit = Boolean(isCrit);
  }

  const TRAIL_LEN = 22;
  const playerTrail = new Array(TRAIL_LEN);
  for (let i = 0; i < TRAIL_LEN; i++) {
    playerTrail[i] = { x: 0, y: 0, valid: false };
  }

  /* =====================================================================
   * 6. GAME STATE, YOUTUBE PLAYABLES BRIDGE & BILINGUAL ES/EN I18N
   * =================================================================== */
  const YT_API = typeof window !== 'undefined' ? window.ytgame : null;
  function detectYouTubePlayablesEnv() {
    if (!YT_API || !YT_API.IN_PLAYABLES_ENV) return false;
    let host = '';
    try {
      host = (window.location && window.location.hostname) ? String(window.location.hostname) : '';
    } catch (_e) {}
    const origins = [];
    try {
      if (window.location && window.location.ancestorOrigins && window.location.ancestorOrigins.length) {
        for (let i = 0; i < window.location.ancestorOrigins.length; i++) {
          origins.push(String(window.location.ancestorOrigins[i]));
        }
      }
    } catch (_e) {}
    try {
      if (typeof document !== 'undefined' && document.referrer) {
        origins.push(String(document.referrer));
      }
    } catch (_e) {}

    if (/(^|\/\/|\.)(itch\.io|itch\.zone)(\/|:|$)/i.test(host)) return false;
    for (let i = 0; i < origins.length; i++) {
      if (/(^|\/\/|\.)(itch\.io|itch\.zone)(\/|:|$)/i.test(origins[i])) return false;
    }

    if (/(^|\.)(youtube\.com|youtu\.be|usercontent\.goog|googleapis\.com|google\.com|ytimg\.com)$/i.test(host)) {
      return true;
    }
    for (let i = 0; i < origins.length; i++) {
      if (/(^|\/\/|\.)(youtube\.com|youtu\.be|google\.com|googleusercontent\.com|usercontent\.goog)(\/|:|$)/i.test(origins[i])) {
        return true;
      }
    }
    try {
      if (typeof window !== 'undefined' && window.parent === window) {
        return true;
      }
    } catch (_e) {}
    return false;
  }
  const IN_YT_PLAYABLES = detectYouTubePlayablesEnv();
  let ytSystemPaused = false;
  let rafId = null;
  let roulettePausedSpin = false;
  let empirePausedTimer = false;

  let bestRecord = Logic.parseBestRecord(safeStorageGet(Logic.STORAGE_KEY));
  let metaState = Logic.parseMetaState(safeStorageGet(Logic.META_STORAGE_KEY));
  Haptics.setEnabled(metaState.hapticsEnabled);
  SoundFX.setMusicVolume(metaState.musicVolume);
  SoundFX.setSfxVolume(metaState.sfxVolume);

  let detectedSystemLang = Logic.normalizeLanguage(
    typeof navigator !== 'undefined' ? (navigator.language || 'es') : 'es'
  );

  function getActiveLang() {
    if (metaState.language === 'es' || metaState.language === 'en') return metaState.language;
    return detectedSystemLang;
  }

  const I18N = {
    es: {
      mode_campaign: 'Campaña',
      mode_infinite: 'Infinito',
      mode_daily: 'Diario',
      best_record: 'Mejor marca',
      kills_word: 'bajas',
      lv_short: 'NV',
      play: 'Jugar',
      play_sector: 'Jugar Sector ',
      sector_locked: 'Sector bloqueado',
      play_daily: 'Jugar Diario',
      play_infinite: 'Jugar Infinito',
      orbit_hint: ' en órbita · Arrastra para rotar nave 3D',
      ctrl_mobile: '1 o 2 pulgares · 2º toque Ulti · Doble toque Dash · P Pausa',
      ctrl_desktop: 'WASD o arrastrar · Clic dcho/Shift Dash · Q/E/R/Espacio Ultis · P Pausa',
      hangar_title: 'Hangar Estelar',
      htab_ships: 'Naves 3D',
      htab_upgrades: 'Mejoras',
      htab_missions: 'Misiones',
      htab_codex: 'Códice',
      htab_options: 'Opciones',
      drag_360: 'Arrastra 360°',
      base_weapon: 'Arma base',
      passive: 'Pasiva',
      equipped: 'Equipada',
      equip: 'Equipar ',
      unlock: 'Desbloquear (',
      max_label: 'MÁX',
      mission_kicker: 'MISIÓN ACTIVA',
      missions_done_prefix: '¡Misiones completadas! +',
      opt_lang_title: 'Idioma / Language',
      opt_lang_desc: 'Detección automática de idioma o cambio manual ES / EN',
      opt_haptics_title: 'Vibración háptica',
      opt_haptics_desc: 'Pulsos táctiles diferenciados en gemas, críticos, Dash, Ultimates y jefes',
      opt_sound_title: 'Audio y música rítmica',
      opt_sound_desc: 'Efectos procedurales y banda sonora electrónica adaptativa',
      on_f: 'ACTIVADA',
      off_f: 'DESACT.',
      on_m: 'ACTIVADO',
      off_m: 'SILENCIO',
      haptics_pause: 'Vibración háptica: ',
      yes: 'SÍ',
      no: 'NO',
      hud_time: 'Tiempo',
      hud_kills: 'Bajas',
      ult_label: 'Energía Ultimate',
      levelup_heading: 'Elige una mejora',
      levelup_sub: 'Toca una carta para potenciar tu núcleo',
      levelup_sub_evo: '¡Sinergia dorada disponible para evolucionar tu arma!',
      levelup_key_hint: 'Atajo rápido: teclas 1 · 2 · 3',
      pause_heading: 'Partida en pausa',
      resume: 'Reanudar',
      restart: 'Reiniciar',
      back_home: 'Volver al inicio',
      retry: 'Reintentar',
      next_sector: 'Siguiente Sector',
      hangar_btn: 'Hangar y Mejoras',
      home: 'Inicio',
      new_record: '¡NUEVA MEJOR MARCA!',
      daily_heading: 'Clasificación del Día',
      daily_desc: 'Mismos planetas y baraja de cartas para todos hoy.',
      daily_play: 'Jugar Desafío Diario',
      arrow_beacon: 'BALIZA',
      arrow_boss: 'JEFE',
      arrow_overload: 'SOBRECARGA',
      arrow_gravity: 'HONDA',
      ftue_planet: 'TIP: Roza el borde violeta para Honda Gravitatoria (+ULT)',
      ftue_ult: 'TIP: ¡1 carga lista! Toca Nova [Q] para onda expansiva',
      ftue_dash: 'TIP: Usa Dash [Shift / doble toque] para esquivar balas',
      skin_label: 'Pintura Neón',
      opt_onehand_title: 'Asistencia 1 Mano',
      opt_onehand_desc: 'Auto-Dash ante balas inminentes y Ultimates tácticas automáticas',
      onehand_pause: 'Asistencia 1 Mano: ',
      roulette_kicker: 'COFRE ORBITAL',
      roulette_heading: 'Ruleta de Botín',
      roulette_claim: 'Recoger Botín',
      dmg_report_title: 'REPORTE DE DAÑO POR ARMA',
      pause_kicker: 'SISTEMA EN ESPERA',
      stat_level: 'Nivel',
      record_word: 'Récord',
      daily_rank_btn: 'Ranking',
      lb_pilot: 'Piloto',
      lb_pts: 'Puntos',
      mode_defense: 'Defensa',
      play_defense: 'Defender Colonia',
      empire_btn: 'Imperio',
      hangar_short: 'Hangar',
      empire_kicker: 'COLONIA ORBITAL · [1:1:0]',
      empire_title: 'Imperio Galáctico',
      emp_metal: 'Metal',
      emp_crystal: 'Cristal',
      emp_deut: 'Deuterio',
      emp_energy: 'Energía',
      etab_colony: 'Colonia',
      etab_research: 'I+D',
      etab_fleet: 'Flota',
      etab_defense: 'Defensa',
      etab_galaxy: 'Galaxia',
      opt_music_vol: 'Volumen de música',
      opt_sfx_vol: 'Volumen de efectos',
      pause_music_lbl: 'Música',
      pause_sfx_lbl: 'Efectos',
      pause_build_title: 'ARSENAL ACTIVO',
      pause_build_empty: 'Recoge gemas para instalar tus primeras mejoras',
      auto_hud_on: 'AUTO: SÍ',
      auto_hud_off: 'AUTO: NO',
      codex_recipes_title: 'RECETAS DE EVOLUCIÓN DORADA',
      codex_history_title: 'HISTORIAL RECIENTE (ÚLTIMAS 5)',
      codex_history_empty: 'Completa una partida para registrar tu historial y builds.',
      opt_gfx_title: 'Gráficos HDR GPU',
      opt_gfx_desc: 'Bloom HDR, sombras planetarias y nebulosa WebGPU / WebGL2',
      gfx_pause: 'Gráficos: ',
      gfx_auto: 'AUTO',
      gfx_ultra: 'ULTRA',
      gfx_high: 'ALTA',
      gfx_classic: 'CLÁSICO'
    },
    en: {
      mode_campaign: 'Campaign',
      mode_infinite: 'Endless',
      mode_daily: 'Daily',
      best_record: 'Best run',
      kills_word: 'kills',
      lv_short: 'LV',
      play: 'Play',
      play_sector: 'Play Sector ',
      sector_locked: 'Sector Locked',
      play_daily: 'Play Daily',
      play_infinite: 'Play Endless',
      orbit_hint: ' in orbit · Drag to rotate 3D ship',
      ctrl_mobile: '1 or 2 thumbs · 2nd-finger tap Ult · Double-tap Dash · P Pause',
      ctrl_desktop: 'WASD or drag · Right-click/Shift Dash · Q/E/R/Space Ults · P Pause',
      hangar_title: 'Star Hangar',
      htab_ships: '3D Ships',
      htab_upgrades: 'Upgrades',
      htab_missions: 'Missions',
      htab_codex: 'Codex',
      htab_options: 'Options',
      drag_360: 'Drag 360°',
      base_weapon: 'Base weapon',
      passive: 'Passive',
      equipped: 'Equipped',
      equip: 'Equip ',
      unlock: 'Unlock (',
      max_label: 'MAX',
      mission_kicker: 'ACTIVE MISSION',
      missions_done_prefix: 'Missions completed! +',
      opt_lang_title: 'Language / Idioma',
      opt_lang_desc: 'Auto-detected language or switch ES / EN manually',
      opt_haptics_title: 'Haptic vibration',
      opt_haptics_desc: 'Tactile pulses for gems, crits, Dash, Ultimates & bosses',
      opt_sound_title: 'Audio & rhythmic music',
      opt_sound_desc: 'Procedural SFX and adaptive electronic soundtrack',
      on_f: 'ON',
      off_f: 'OFF',
      on_m: 'ON',
      off_m: 'MUTED',
      haptics_pause: 'Haptic vibration: ',
      yes: 'ON',
      no: 'OFF',
      hud_time: 'Time',
      hud_kills: 'Kills',
      ult_label: 'Ultimate Energy',
      levelup_heading: 'Choose an Upgrade',
      levelup_sub: 'Tap a card to power up your core',
      levelup_sub_evo: 'Golden Synergy ready to evolve your weapon!',
      levelup_key_hint: 'Quick pick: keys 1 · 2 · 3',
      pause_heading: 'Game Paused',
      resume: 'Resume',
      restart: 'Restart',
      back_home: 'Back to Title',
      retry: 'Play Again',
      next_sector: 'Next Sector',
      hangar_btn: 'Hangar & Upgrades',
      home: 'Title',
      new_record: 'NEW BEST RECORD!',
      daily_heading: 'Daily Leaderboard',
      daily_desc: 'Same seeded planets and card deck for everyone today.',
      daily_play: 'Play Daily Challenge',
      arrow_beacon: 'BEACON',
      arrow_boss: 'BOSS',
      arrow_overload: 'OVERLOAD',
      arrow_gravity: 'SLING',
      ftue_planet: 'TIP: Graze the violet rim for Gravity Slingshot (+ULT)',
      ftue_ult: 'TIP: 1 charge ready! Tap Nova [Q] for a shockwave',
      ftue_dash: 'TIP: Use Dash [Shift / double-tap] to phase through shots',
      skin_label: 'Neon Paint',
      opt_onehand_title: '1-Hand Smart Assist',
      opt_onehand_desc: 'Auto-Dash perpendicular to incoming bullets & tactical auto-Ultimates',
      onehand_pause: '1-Hand Assist: ',
      roulette_kicker: 'ORBITAL CHEST',
      roulette_heading: 'Loot Roulette',
      roulette_claim: 'Claim Loot',
      dmg_report_title: 'WEAPON DAMAGE BREAKDOWN',
      pause_kicker: 'SYSTEM STANDBY',
      stat_level: 'Level',
      record_word: 'Record',
      daily_rank_btn: 'Ranking',
      lb_pilot: 'Pilot',
      lb_pts: 'Score',
      mode_defense: 'Defense',
      play_defense: 'Defend Colony',
      empire_btn: 'Empire',
      hangar_short: 'Hangar',
      empire_kicker: 'ORBITAL COLONY · [1:1:0]',
      empire_title: 'Galactic Empire',
      emp_metal: 'Metal',
      emp_crystal: 'Crystal',
      emp_deut: 'Deuterium',
      emp_energy: 'Energy',
      etab_colony: 'Colony',
      etab_research: 'Tech',
      etab_fleet: 'Fleet',
      etab_defense: 'Defense',
      etab_galaxy: 'Galaxy',
      opt_music_vol: 'Music volume',
      opt_sfx_vol: 'SFX volume',
      pause_music_lbl: 'Music',
      pause_sfx_lbl: 'SFX',
      pause_build_title: 'ACTIVE ARSENAL',
      pause_build_empty: 'Collect gems to install your first upgrades',
      auto_hud_on: 'AUTO: ON',
      auto_hud_off: 'AUTO: OFF',
      codex_recipes_title: 'GOLDEN EVOLUTION RECIPES',
      codex_history_title: 'RECENT RUNS (LAST 5)',
      codex_history_empty: 'Finish a run to record your builds and results.',
      opt_gfx_title: 'HDR GPU Graphics',
      opt_gfx_desc: 'HDR Bloom, planetary shadows & WebGPU / WebGL2 nebula',
      gfx_pause: 'Graphics: ',
      gfx_auto: 'AUTO',
      gfx_ultra: 'ULTRA',
      gfx_high: 'HIGH',
      gfx_classic: 'CLASSIC'
    }
  };

  function t(key) {
    const lang = getActiveLang();
    const dict = I18N[lang] || I18N.es;
    return dict[key] !== undefined ? dict[key] : (I18N.es[key] || key);
  }

  const isDesktopPointer = Boolean(
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(pointer: fine)').matches
  );

  function applyLanguageUI() {
    const lang = getActiveLang();
    document.documentElement.lang = lang;
    const setTxt = function (id, val) {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('label-best-record', t('best_record'));
    setTxt('label-best-kills', t('kills_word'));
    setTxt('label-best-lv', t('lv_short'));
    setTxt('hangar-heading', t('hangar_title'));
    setTxt('htab-ships', t('htab_ships'));
    setTxt('htab-upgrades', t('htab_upgrades'));
    setTxt('htab-missions', t('htab_missions'));
    setTxt('htab-codex', t('htab_codex'));
    setTxt('htab-options', t('htab_options'));
    setTxt('hangar-drag-label', t('drag_360'));
    setTxt('hangar-skin-label', t('skin_label'));
    setTxt('label-ship-weapon', t('base_weapon'));
    setTxt('label-ship-passive', t('passive'));
    setTxt('opt-lang-title', t('opt_lang_title'));
    setTxt('opt-lang-desc', t('opt_lang_desc'));
    setTxt('opt-haptics-title', t('opt_haptics_title'));
    setTxt('opt-haptics-desc', t('opt_haptics_desc'));
    setTxt('opt-sound-title', t('opt_sound_title'));
    setTxt('opt-sound-desc', t('opt_sound_desc'));
    setTxt('opt-music-vol-title', t('opt_music_vol'));
    setTxt('opt-sfx-vol-title', t('opt_sfx_vol'));
    setTxt('lbl-music-pause', t('pause_music_lbl'));
    setTxt('lbl-sfx-pause', t('pause_sfx_lbl'));
    setTxt('pause-build-title', t('pause_build_title'));
    setTxt('opt-onehand-title', t('opt_onehand_title'));
    setTxt('opt-onehand-desc', t('opt_onehand_desc'));
    setTxt('opt-gfx-title', t('opt_gfx_title'));
    setTxt('opt-gfx-desc', t('opt_gfx_desc'));
    setTxt('levelup-heading', t('levelup_heading'));
    setTxt('roulette-kicker', t('roulette_kicker'));
    setTxt('roulette-heading', t('roulette_heading'));
    setTxt('btn-roulette-claim', t('roulette_claim'));
    setTxt('dmg-report-title', t('dmg_report_title'));
    setTxt('pause-heading', t('pause_heading'));
    setTxt('btn-resume', t('resume'));
    setTxt('btn-restart-pause', t('restart'));
    setTxt('btn-home-pause', t('back_home'));
    setTxt('btn-retry', t('retry'));
    setTxt('btn-next-sector', t('next_sector'));
    setTxt('btn-hangar-over', t('hangar_btn'));
    setTxt('btn-home-over', t('home'));
    setTxt('new-record-banner', t('new_record'));
    setTxt('daily-heading', t('daily_heading'));
    setTxt('daily-desc', t('daily_desc'));
    setTxt('btn-play-daily-modal', t('daily_play'));
    setTxt('btn-open-daily-lb', t('daily_rank_btn'));

    const pauseKicker = pauseScreenEl ? pauseScreenEl.querySelector('.modal-kicker') : null;
    if (pauseKicker) pauseKicker.textContent = t('pause_kicker');
    const statLabels = document.querySelectorAll('.stat-tile-label');
    for (let si = 0; si < statLabels.length; si++) {
      const mod = si % 3;
      statLabels[si].textContent = mod === 0 ? t('hud_time') : (mod === 1 ? t('hud_kills') : t('stat_level'));
    }
    const goRecLine = gameoverScreenEl ? gameoverScreenEl.querySelector('.best-record-line') : null;
    if (goRecLine) {
      const spans = goRecLine.querySelectorAll('span');
      if (spans[0]) spans[0].textContent = t('record_word');
    }
    const lbHeaders = dailyScreenEl ? dailyScreenEl.querySelectorAll('th') : [];
    if (lbHeaders.length >= 5) {
      lbHeaders[1].textContent = t('lb_pilot');
      lbHeaders[2].textContent = t('hud_time');
      lbHeaders[3].textContent = t('hud_kills');
      lbHeaders[4].textContent = t('lb_pts');
    }

    for (let ri = 0; ri < riskChipEls.length; ri++) {
      const chip = riskChipEls[ri];
      const rDef = Logic.RISK_MODIFIERS.find(function (m) { return m.id === chip.dataset.riskId; });
      if (!rDef) continue;
      const nm = chip.querySelector('.risk-name');
      if (nm) nm.textContent = lang === 'en' ? rDef.nameEn : rDef.nameEs;
    }

    const keyHintEl = document.querySelector('.upgrade-key-hint');
    if (keyHintEl) keyHintEl.textContent = t('levelup_key_hint');
    const ultLbl = document.querySelector('.ult-charge-label');
    if (ultLbl) ultLbl.textContent = t('ult_label');
    const hudLabels = document.querySelectorAll('.hud-stat-label');
    if (hudLabels[0]) hudLabels[0].textContent = t('hud_time');
    if (hudLabels[1]) hudLabels[1].textContent = t('hud_kills');
    const lvKicker = document.querySelector('.level-kicker');
    if (lvKicker) lvKicker.textContent = t('lv_short');
    setTxt('hangar-kicker', lang === 'en' ? '3D ORBITAL BASE' : 'BASE ORBITAL 3D');
    const stormBtnName = ultBtnMap.storm ? ultBtnMap.storm.querySelector('.ult-name') : null;
    if (stormBtnName) stormBtnName.textContent = lang === 'en' ? 'Storm' : 'Rayos';
    const ultCostSpans = document.querySelectorAll('.ult-cost-row span:first-child');
    for (let ui = 0; ui < ultCostSpans.length; ui++) {
      ultCostSpans[ui].textContent = (ui + 1) + (lang === 'en' ? ' CHG' : ' CRG');
    }
    if (ultChargeTextEl) {
      ultChargeTextEl.textContent = ultimateState.charges + '/' + ultimateState.maxCharges + (lang === 'en' ? ' CHARGES' : ' CARGAS');
    }

    setTxt('btn-hangar-over', t('hangar_short'));
    setTxt('btn-empire-over', t('empire_btn'));
    setTxt('btn-empire-label', t('empire_btn'));
    setTxt('btn-hangar-label', t('hangar_short'));
    setTxt('empire-kicker', t('empire_kicker'));
    setTxt('empire-heading', t('empire_title'));
    setTxt('emp-lbl-metal', t('emp_metal'));
    setTxt('emp-lbl-crystal', t('emp_crystal'));
    setTxt('emp-lbl-deut', t('emp_deut'));
    setTxt('emp-lbl-energy', t('emp_energy'));
    setTxt('etab-colony', t('etab_colony'));
    setTxt('etab-research', t('etab_research'));
    setTxt('etab-fleet', t('etab_fleet'));
    setTxt('etab-defense', t('etab_defense'));
    setTxt('etab-galaxy', t('etab_galaxy'));

    for (let i = 0; i < modeTabEls.length; i++) {
      const m = modeTabEls[i].dataset.mode;
      if (m === 'campaign') modeTabEls[i].textContent = t('mode_campaign');
      else if (m === 'defense') modeTabEls[i].textContent = t('mode_defense');
      else if (m === 'infinite') modeTabEls[i].textContent = t('mode_infinite');
      else if (m === 'daily') modeTabEls[i].textContent = t('mode_daily');
    }
    if (titleControlHintEl) {
      titleControlHintEl.textContent = isDesktopPointer ? t('ctrl_desktop') : t('ctrl_mobile');
    }
    if (btnToggleLang) {
      btnToggleLang.textContent = lang.toUpperCase();
    }
    if (btnEmpireHelp) {
      const helpLabel = lang === 'en' ? 'Empire Guide' : 'Guía del Imperio';
      btnEmpireHelp.setAttribute('aria-label', helpLabel);
      btnEmpireHelp.setAttribute('title', helpLabel);
    }
    if (typeof empireModal !== 'undefined' && empireModal.open && empireModal.tutorialOpen) {
      renderEmpireTutorial();
    }
  }

  const YTPlayables = (function () {
    const api = YT_API;
    const inYT = IN_YT_PLAYABLES;
    let firstFrameRendered = false;
    let firstFrameSent = false;
    let gameReadySent = false;
    let readyUnlocked = false;
    let cloudLoaded = !inYT;
    let cloudCanWrite = !inYT;
    let lastScoreSubmitted = 0;
    let saveDebounceTimer = null;
    let pendingSavePayload = null;
    let readyTimeoutId = null;

    if (inYT && typeof document !== 'undefined' && document.body) {
      document.body.classList.add('yt-env');
    }

    function utf8ByteLength(str) {
      if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(str).length;
      }
      return str.length * 2;
    }

    function tryNotifyGameReady() {
      if (gameReadySent || !firstFrameRendered || !readyUnlocked) return;
      gameReadySent = true;
      if (inYT && api && api.game && typeof api.game.gameReady === 'function') {
        try { api.game.gameReady(); } catch (_e) {}
      }
    }

    function notifyFirstFrame() {
      firstFrameRendered = true;
      if (!firstFrameSent) {
        firstFrameSent = true;
        if (inYT && api && api.game && typeof api.game.firstFrameReady === 'function') {
          try { api.game.firstFrameReady(); } catch (_e) {}
        }
      }
      tryNotifyGameReady();
    }

    function notifyGameReady() {
      readyUnlocked = true;
      tryNotifyGameReady();
    }

    function flushCloudSave() {
      if (saveDebounceTimer) {
        window.clearTimeout(saveDebounceTimer);
        saveDebounceTimer = null;
      }
      if (!inYT || !cloudCanWrite || !pendingSavePayload || !api || !api.game || typeof api.game.saveData !== 'function') {
        return;
      }
      const payload = pendingSavePayload;
      pendingSavePayload = null;
      try {
        Promise.resolve(api.game.saveData(payload)).catch(function () {});
      } catch (_e) {}
    }

    function saveCloud(best, meta, immediate) {
      if (!inYT || !cloudCanWrite || !api || !api.game || typeof api.game.saveData !== 'function') return;
      try {
        const metaForCloud = Object.assign({}, meta, { language: 'auto' });
        const payload = JSON.stringify({
          v: 4,
          updatedAt: Date.now(),
          best: best,
          meta: metaForCloud
        });
        if (utf8ByteLength(payload) >= 2800000) return;
        pendingSavePayload = payload;
        if (immediate) {
          flushCloudSave();
        } else {
          if (saveDebounceTimer) window.clearTimeout(saveDebounceTimer);
          saveDebounceTimer = window.setTimeout(flushCloudSave, 400);
        }
      } catch (_e) {}
    }

    function submitScore(score) {
      const val = Math.max(0, Math.floor(Number(score) || 0));
      lastScoreSubmitted = val;
      if (!api || !api.engagement || typeof api.engagement.sendScore !== 'function') return;
      try {
        Promise.resolve(api.engagement.sendScore({ value: val })).catch(function () {});
      } catch (_e) {}
    }

    function handleSystemPause() {
      ytSystemPaused = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      clearAllInputs();
      if (gameState === 'playing') pauseGame();
      SoundFX.setSystemPaused(true);
      if (empireModal.timerId) {
        clearInterval(empireModal.timerId);
        empireModal.timerId = null;
        empirePausedTimer = true;
      }
      if (rouletteState.timerId) {
        window.clearInterval(rouletteState.timerId);
        rouletteState.timerId = null;
        roulettePausedSpin = true;
      }
      flushCloudSave();
    }

    function handleSystemResume() {
      if (!ytSystemPaused) return;
      ytSystemPaused = false;
      SoundFX.setSystemPaused(false);
      lastFrameTime = performance.now();
      if (rafId === null) {
        rafId = requestAnimationFrame(loop);
      }
      if (empirePausedTimer && empireModal.open) {
        empirePausedTimer = false;
        startEmpireTimer();
      }
      if (roulettePausedSpin && rouletteState.open) {
        roulettePausedSpin = false;
        resumeRouletteSpin();
      }
    }

    function bindLifecycle() {
      if (api && api.system) {
        try {
          if (typeof api.system.isAudioEnabled === 'function') {
            const ytAudio = Boolean(api.system.isAudioEnabled());
            if (inYT) {
              SoundFX.setSystemAudioEnabled(ytAudio);
              updateMuteIcons();
            }
          }
          if (typeof api.system.onAudioEnabledChange === 'function') {
            api.system.onAudioEnabledChange(function (isEnabled) {
              if (!inYT) return;
              SoundFX.setSystemAudioEnabled(Boolean(isEnabled));
              updateMuteIcons();
              syncMetaUI();
            });
          }
          if (typeof api.system.onPause === 'function') {
            api.system.onPause(handleSystemPause);
          }
          if (typeof api.system.onResume === 'function') {
            api.system.onResume(handleSystemResume);
          }
          if (typeof api.system.getLanguage === 'function') {
            try {
              Promise.resolve(api.system.getLanguage()).then(function (ytLang) {
                if (ytLang) {
                  detectedSystemLang = Logic.normalizeLanguage(ytLang);
                  syncMetaUI();
                }
              }).catch(function () {});
            } catch (_langErr) {}
          }
        } catch (_sysErr) {}
      }

      if (!inYT || !api) {
        SoundFX.setSystemAudioEnabled(true);
        SoundFX.setMuted(true);
        updateMuteIcons();
        cloudLoaded = true;
        cloudCanWrite = true;
        readyUnlocked = true;
        tickEmpireResources(false);
        tryNotifyGameReady();
        return;
      }

      if (api.game && typeof api.game.loadData === 'function') {
        let settled = false;
        function finishLoad() {
          if (settled) return;
          settled = true;
          if (readyTimeoutId) {
            window.clearTimeout(readyTimeoutId);
            readyTimeoutId = null;
          }
          cloudLoaded = true;
          cloudCanWrite = true;
          readyUnlocked = true;
          tickEmpireResources(false);
          syncTitleBestUI();
          syncMetaUI();
          tryNotifyGameReady();
        }

        readyTimeoutId = window.setTimeout(function () {
          readyTimeoutId = null;
          readyUnlocked = true;
          tryNotifyGameReady();
        }, 2500);

        try {
          Promise.resolve(api.game.loadData()).then(function (raw) {
            if (raw && typeof raw === 'string' && raw.length > 2) {
              try {
                const cloudEnv = JSON.parse(raw);
                const mergedEnv = Logic.mergeCloudSave(
                  { v: 4, updatedAt: 0, best: bestRecord, meta: metaState },
                  cloudEnv
                );
                bestRecord = mergedEnv.best;
                metaState = mergedEnv.meta;
                metaState.language = 'auto';
                Haptics.setEnabled(metaState.hapticsEnabled);
                SoundFX.setMusicVolume(metaState.musicVolume);
                SoundFX.setSfxVolume(metaState.sfxVolume);
              } catch (_parseErr) {}
            }
          }).catch(function () {}).finally(finishLoad);
        } catch (_loadErr) {
          finishLoad();
        }
      } else {
        cloudLoaded = true;
        cloudCanWrite = true;
        readyUnlocked = true;
        tickEmpireResources(false);
        tryNotifyGameReady();
      }
    }

    return {
      inYT: inYT,
      notifyFirstFrame: notifyFirstFrame,
      notifyGameReady: notifyGameReady,
      saveCloud: saveCloud,
      flushCloud: flushCloudSave,
      submitScore: submitScore,
      bindLifecycle: bindLifecycle,
      getStatus: function () {
        return {
          inYT: inYT,
          firstFrameSent: firstFrameSent,
          gameReadySent: gameReadySent,
          cloudLoaded: cloudLoaded,
          cloudCanWrite: cloudCanWrite,
          language: getActiveLang(),
          lastScoreSubmitted: lastScoreSubmitted
        };
      }
    };
  })();

  function safeStorageGet(key) {
    if (IN_YT_PLAYABLES) return null;
    try {
      return window.localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    if (IN_YT_PLAYABLES) return;
    try {
      window.localStorage.setItem(key, val);
    } catch (_e) {}
  }

  function saveMetaState(immediate) {
    safeStorageSet(Logic.META_STORAGE_KEY, JSON.stringify(metaState));
    YTPlayables.saveCloud(bestRecord, metaState, Boolean(immediate));
    syncMetaUI();
  }

  function syncTitleBestUI() {
    bestTimeValEl.textContent = Logic.formatTime(bestRecord.bestTime);
    bestKillsValEl.textContent = String(bestRecord.bestKills);
    bestLevelValEl.textContent = String(bestRecord.bestLevel);
  }
  syncTitleBestUI();

  // Core simulation state
  let gameState = 'title'; // 'title' | 'playing' | 'levelup' | 'paused' | 'dying' | 'gameover'
  let stats = Logic.createInitialPlayerStats();
  let upgradeLevels = {};
  let ownedEvolutions = {};
  let pendingChoices = [];

  let activeMode = metaState.selectedMode || 'campaign';
  let activeSector = Logic.SECTOR_CATALOG[(metaState.selectedSectorIndex || 1) - 1] || Logic.SECTOR_CATALOG[0];
  let dailyChallengeInfo = Logic.getDailyChallengeInfo();
  let runRng = Math.random;
  let runDominantPlanet = 'mixed';
  let bossesKilledThisRun = 0;
  let sectorBossSpawned = false;
  let runVictory = false;

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 13,
    angle: -Math.PI / 2,
    bankRoll: 0,
    hp: 100,
    ghostHp: 100,
    invulnTimer: 0,
    hitFlash: 0,
    recoil: 0,
    fireCooldown: 0,
    orbAngle: 0,
    xp: 0,
    xpNeeded: Logic.xpForLevel(1),
    level: 1
  };

  const dashState = {
    activeTimer: 0,
    cooldown: 0,
    dirX: 0,
    dirY: -1,
    perfectWindow: 0,
    perfectTriggered: false,
    ghostTimer: 0
  };
  let dashGhosts = [];
  let slowMoTimer = 0;
  let slowMoFlash = 0;
  let lastTapTimeMs = 0;
  let playerStillTimer = 0;

  const camera = {
    x: 0,
    y: 0,
    zoom: 1,
    shakeTrauma: 0,
    shakeX: 0,
    shakeY: 0
  };

  let elapsedTime = 0;
  let kills = 0;
  let currentWave = 1;
  let spawnTimer = 0.7;
  let nextBossTime = 55;
  let bossCount = 0;
  let hitstopTimer = 0;
  let dyingTimer = 0;
  let alertTimer = 0;
  let trailTimer = 0;
  let hudThrottleTime = -1;
  let ambUpdateTimer = 0;
  let lastRenderedKills = -1;
  let lastRenderedLevel = -1;
  let lastRenderedHp = -1;
  let lastRenderedMaxHp = -1;
  let lastRenderedWave = -1;

  let enemies = [];
  let projectiles = [];
  let clusterBombs = [];
  let hyperBeams = [];
  let enemyBullets = [];
  let gems = [];
  let pickups = [];
  let koFragments = [];
  let asteroids = [];
  let asteroidSpawnTimer = 0;
  let visiblePlanets = [];
  let worldSeed = 1337;
  let activePlanetState = Logic.evaluatePlanetEffects({ x: 0, y: 0 }, [], 0);
  let slingshotCooldowns = {};
  let slingshotCount = 0;
  let planetKillCounts = {};
  let planetOverloads = {};
  let planetOverloadCount = 0;
  let thermalSoundCd = 0;
  let thermalFloatAccum = 0;
  let ionPulseCd = 0;
  let lastRenderedPlanetId = '';
  let ultimateState = Logic.createInitialUltimateState();
  let lastRenderedUltCharges = -1;
  let lastRenderedUltEnergyInt = -1;
  let ultActivations = 0;
  let activeLightningArcs = [];
  const activeSolarBeam = {
    active: false,
    timer: 0,
    maxDuration: 2.2,
    angle: -Math.PI / 2,
    tickTimer: 0,
    length: 420,
    halfWidth: 26
  };
  let lockedTarget = null;
  let nextEnemyId = 1;

  // Surprise wave event state (~90s cadence, first at 48s)
  let nextWaveEventTime = 48;
  let waveEventCount = 0;
  let activeWaveEvent = null; // { id, name, color, timer, meteorCd, beacon: {x,y,radius,hold,req} }
  let meteors = [];

  // Orbital Empire Fleet Escort Wingmen & Colony Defense Mode state
  let escortWingmen = [];
  let colonyLasers = [];
  const colonyState = {
    active: false,
    x: 0,
    y: 0,
    radius: 42,
    hp: 450,
    maxHp: 450,
    shield: 160,
    maxShield: 160,
    hitCooldown: 0,
    regenDelay: 0,
    hitFlash: 0,
    turrets: []
  };

  // 3D interactive orbit camera state (Title screen & Hangar preview)
  const orbit3D = {
    yaw: 0.45,
    pitch: 0.34,
    dragging: false,
    lastX: 0,
    lastY: 0
  };
  const hangar3D = {
    open: false,
    tab: 'ships',
    previewShipIndex: 0,
    yaw: 0.6,
    pitch: 0.32,
    dragging: false,
    lastX: 0,
    lastY: 0
  };
  let dailyModalOpen = false;
  let dashCount = 0;
  let perfectDodgeCount = 0;
  let asteroidsDestroyed = 0;

  // Combo & Overdrive, Damage Report, Escort Drone, Singularity, Cryo-Aegis, Chest Roulette & Risk Modifiers
  let comboState = Logic.createInitialComboState();
  let overdriveActivations = 0;
  let damageLog = {};
  let activeRiskMods = Logic.evaluateRiskModifiers(metaState.riskModifiers || []);
  let singularities = [];
  const droneState = { x: 0, y: 0, angle: 0, fireCd: 0.4, laser: null };
  const cryoAegis = { ready: false, cd: 0 };
  let oneHandAssistCd = 0;
  const rouletteState = { open: false, result: null, timerId: null, step: 0 };

  // Pre-computed two-layer cosmic parallax starfield (zero per-frame allocations)
  const STAR_COUNT = 74;
  const starfield = new Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const s3 = Math.sin(i * 419.2 + 97.1) * 43758.5453;
    const rx = s1 - Math.floor(s1);
    const ry = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);
    starfield[i] = {
      x: rx * 480,
      y: ry * 860,
      layer: i % 3 === 0 ? 0.34 : 0.14,
      size: i % 5 === 0 ? 1.85 : (i % 2 === 0 ? 1.2 : 0.85),
      twinkle: r3 * Math.PI * 2,
      color: i % 7 === 0 ? '#9deeff' : (i % 11 === 0 ? '#d8b8ff' : '#dce8ff')
    };
  }

  // Ambient title-screen decorative swarmers (never harm player)
  const attractSwarm = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    attractSwarm.push({
      angle: ang,
      dist: 96 + (i % 3) * 26,
      speed: (0.28 + (i % 4) * 0.09) * (i % 2 === 0 ? 1 : -1),
      size: 6.5 + (i % 3) * 2,
      color: i % 4 === 0 ? '#ffaa22' : (i % 3 === 0 ? '#c06cff' : '#ff2e7e')
    });
  }

  /* =====================================================================
   * 7. UNIFIED INPUT HUB (FLOATING THUMB JOYSTICK + KEYBOARD WASD/ARROWS)
   * =================================================================== */
  const keysPressed = new Set();
  const joystick = {
    active: false,
    pointerId: null,
    originX: 0,
    originY: 0,
    curX: 0,
    curY: 0,
    dx: 0,
    dy: 0,
    lastDx: 0,
    lastDy: 0,
    cruiseTimer: 0,
    maxRadius: 52
  };
  let lastSecondFingerCastMs = 0;
  const titleParallax = { x: 0, y: 0 };

  function clearAllInputs() {
    keysPressed.clear();
    joystick.active = false;
    joystick.pointerId = null;
    joystick.dx = 0;
    joystick.dy = 0;
    joystick.lastDx = 0;
    joystick.lastDy = 0;
    joystick.cruiseTimer = 0;
    lastSecondFingerCastMs = 0;
  }

  function castBestReadyUltOrDash() {
    if (Logic.canActivateUltimate(ultimateState, 'beam')) return activateUltimate('beam');
    if (Logic.canActivateUltimate(ultimateState, 'storm')) return activateUltimate('storm');
    if (Logic.canActivateUltimate(ultimateState, 'nova')) return activateUltimate('nova');
    return triggerDash();
  }

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / (worldScale || 1),
      y: (clientY - rect.top) / (worldScale || 1)
    };
  }

  canvas.addEventListener('pointerdown', function (e) {
    SoundFX.unlock();
    if (gameState === 'title' && !hangar3D.open && !dailyModalOpen) {
      orbit3D.dragging = true;
      orbit3D.lastX = e.clientX;
      orbit3D.lastY = e.clientY;
      return;
    }
    if (gameState !== 'playing') return;
    if (e.pointerType === 'mouse' && e.button === 2) {
      e.preventDefault();
      triggerDash();
      return;
    }
    e.preventDefault();

    const nowMs = performance.now();
    // Second finger tap anywhere triggers best ready Ultimate (or Dash) without interrupting Finger #1 steering!
    if (joystick.active && e.pointerId !== joystick.pointerId) {
      if (nowMs - lastSecondFingerCastMs > 220) {
        lastSecondFingerCastMs = nowMs;
        castBestReadyUltOrDash();
      }
      return;
    }

    // Double-tap anywhere on arena triggers tactile Dash!
    if (nowMs - lastTapTimeMs < 275) {
      lastTapTimeMs = 0;
      triggerDash();
    } else {
      lastTapTimeMs = nowMs;
    }

    if (joystick.active) return;
    const pt = clientToLogical(e.clientX, e.clientY);
    joystick.active = true;
    joystick.pointerId = e.pointerId;
    joystick.originX = pt.x;
    joystick.originY = pt.y;
    joystick.curX = pt.x;
    joystick.curY = pt.y;
    joystick.dx = 0;
    joystick.dy = 0;
    joystick.cruiseTimer = 0;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_err) {}
    }
  });

  canvas.addEventListener('contextmenu', function (e) {
    if (gameState === 'playing') {
      e.preventDefault();
    }
  });

  canvas.addEventListener('pointermove', function (e) {
    if (gameState === 'title') {
      if (orbit3D.dragging) {
        orbit3D.yaw += (e.clientX - orbit3D.lastX) * 0.012;
        orbit3D.pitch = Math.max(-0.85, Math.min(0.95, orbit3D.pitch + (e.clientY - orbit3D.lastY) * 0.01));
        orbit3D.lastX = e.clientX;
        orbit3D.lastY = e.clientY;
      }
      const pt = clientToLogical(e.clientX, e.clientY);
      titleParallax.x = ((pt.x / viewW) - 0.5) * 18;
      titleParallax.y = ((pt.y / viewH) - 0.5) * 18;
      return;
    }
    if (!joystick.active || e.pointerId !== joystick.pointerId) return;
    e.preventDefault();
    const pt = clientToLogical(e.clientX, e.clientY);
    const rawX = pt.x - joystick.originX;
    const rawY = pt.y - joystick.originY;
    const dist = Math.hypot(rawX, rawY);
    const clamped = Math.min(dist, joystick.maxRadius);
    const nx = dist > 0.001 ? rawX / dist : 0;
    const ny = dist > 0.001 ? rawY / dist : 0;
    joystick.curX = joystick.originX + nx * clamped;
    joystick.curY = joystick.originY + ny * clamped;
    const deadzone = 5;
    if (dist <= deadzone) {
      joystick.dx = 0;
      joystick.dy = 0;
    } else {
      const mag = Math.min(1, (dist - deadzone) / (joystick.maxRadius - deadzone));
      joystick.dx = nx * mag;
      joystick.dy = ny * mag;
      if (mag > 0.15) {
        joystick.lastDx = joystick.dx;
        joystick.lastDy = joystick.dy;
      }
    }
  });

  function endPointer(e) {
    orbit3D.dragging = false;
    if (!joystick.active || e.pointerId !== joystick.pointerId) return;
    if (gameState === 'playing' && Math.hypot(joystick.lastDx, joystick.lastDy) > 0.2) {
      joystick.cruiseTimer = 0.26;
    }
    joystick.active = false;
    joystick.pointerId = null;
    joystick.dx = 0;
    joystick.dy = 0;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  window.addEventListener('keydown', function (e) {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(code) !== -1) {
      e.preventDefault();
    }
    SoundFX.unlock();

    if (!e.repeat) {
      if (code === 'Escape' && hangar3D.open) {
        closeHangarModal();
        return;
      }
      if (code === 'Escape' && empireModal.open) {
        closeEmpireModal();
        return;
      }
      if (code === 'Escape' && dailyModalOpen) {
        closeDailyModal();
        return;
      }
      if (code === 'KeyM') {
        toggleMute();
        return;
      }
      if ((code === 'KeyP' || code === 'Escape') && (gameState === 'playing' || gameState === 'paused')) {
        if (gameState === 'playing') pauseGame();
        else resumeGame();
        return;
      }
      if ((code === 'Enter' || code === 'Space') && gameState === 'title' && !hangar3D.open && !dailyModalOpen && !empireModal.open) {
        startNewRun();
        return;
      }
      if ((code === 'Enter' || code === 'Space') && gameState === 'gameover') {
        startNewRun();
        return;
      }
      if (gameState === 'playing') {
        if (code === 'ShiftLeft' || code === 'ShiftRight') {
          triggerDash();
          return;
        }
        if (code === 'KeyQ') {
          activateUltimate('nova');
          return;
        }
        if (code === 'KeyE') {
          activateUltimate('storm');
          return;
        }
        if (code === 'KeyR') {
          activateUltimate('beam');
          return;
        }
        if (code === 'Space') {
          castBestReadyUltOrDash();
          return;
        }
      }
      if (gameState === 'levelup') {
        if (code === 'Digit1' && pendingChoices[0]) selectUpgrade(pendingChoices[0].id);
        else if (code === 'Digit2' && pendingChoices[1]) selectUpgrade(pendingChoices[1].id);
        else if (code === 'Digit3' && pendingChoices[2]) selectUpgrade(pendingChoices[2].id);
        return;
      }
    }
    keysPressed.add(code);
  });

  window.addEventListener('keyup', function (e) {
    keysPressed.delete(e.code);
  });

  window.addEventListener('blur', clearAllInputs);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      clearAllInputs();
      if (!IN_YT_PLAYABLES) SoundFX.suspend();
    } else if (!IN_YT_PLAYABLES) {
      SoundFX.resume();
    }
  });

  function getMoveInputVector() {
    let kx = 0;
    let ky = 0;
    if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) kx -= 1;
    if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) kx += 1;
    if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) ky -= 1;
    if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      joystick.cruiseTimer = 0;
      const len = Math.hypot(kx, ky);
      return { x: kx / len, y: ky / len };
    }
    if (joystick.active) {
      return { x: joystick.dx, y: joystick.dy };
    }
    if (joystick.cruiseTimer > 0) {
      const ratio = Math.min(1, joystick.cruiseTimer / 0.36) * 0.72;
      return { x: joystick.lastDx * ratio, y: joystick.lastDy * ratio };
    }
    return { x: 0, y: 0 };
  }

  /* =====================================================================
   * 8. UI STATE MACHINE & CONTROLS
   * =================================================================== */
  function setBodyState(next) {
    gameState = next;
    document.body.dataset.state = next === 'dying' ? 'playing' : next;
  }

  function updateMuteIcons() {
    const m = SoundFX.isMuted();
    const svgContent = m
      ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="22" y1="9" x2="16" y2="15"></line><line x1="16" y1="9" x2="22" y2="15"></line>'
      : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
    iconSoundHud.innerHTML = svgContent;
    iconSoundTitle.innerHTML = svgContent;
    const label = m ? 'Activar sonido' : 'Silenciar sonido';
    btnMuteHud.setAttribute('aria-label', label);
    btnMuteTitle.setAttribute('aria-label', label);
    btnMuteHud.setAttribute('aria-pressed', String(m));
    btnMuteTitle.setAttribute('aria-pressed', String(m));
  }

  function worldToPan(wx) {
    if (typeof wx !== 'number' || !isFinite(wx)) return 0;
    const halfSpan = Math.max(120, (viewW || 390) * 0.52 / (camera.zoom || 1));
    const p = (wx - camera.x) / halfSpan;
    return p < -0.92 ? -0.92 : (p > 0.92 ? 0.92 : p);
  }

  function syncAmbienceNow(forceMode) {
    const mode = forceMode || gameState;
    const isPlaying = mode === 'playing';
    let bossActive = false;
    if (isPlaying) {
      for (let i = 0; i < enemies.length; i++) {
        if (enemies[i].type === 'boss' && !enemies[i].dead) {
          bossActive = true;
          break;
        }
      }
    }
    let planetType = null;
    let planetDepth = 0;
    const pp = isPlaying && activePlanetState ? activePlanetState.primaryPlanet : null;
    if (pp) {
      planetType = pp.type || null;
      const dist = Math.hypot(pp.x - player.x, pp.y - player.y);
      planetDepth = Math.max(0, Math.min(1, 1 - (dist - pp.coreRadius) / Math.max(1, pp.auraRadius - pp.coreRadius)));
    }
    let singularityNear = false;
    if (isPlaying && singularities.length > 0) {
      for (let s = 0; s < singularities.length; s++) {
        const sv = singularities[s];
        const sRad = (sv.radius || 76) * 2.2;
        if (Math.hypot(sv.x - player.x, sv.y - player.y) <= sRad) {
          singularityNear = true;
          break;
        }
      }
    }
    const maxSpd = Math.max(120, stats.moveSpeed || 200);
    const speedRatio = isPlaying ? Math.min(1, Math.hypot(player.vx, player.vy) / maxSpd) : 0;
    const sectorIdx = activeMode === 'campaign'
      ? (activeSector ? activeSector.index : 1)
      : (metaState.selectedSectorIndex || 1);
    SoundFX.updateAmbience({
      mode: mode,
      sectorIndex: sectorIdx,
      speedRatio: speedRatio,
      dashing: isPlaying && dashState.activeTimer > 0,
      overdrive: isPlaying && comboState.overdriveTimer > 0,
      planetType: planetType,
      planetDepth: planetDepth,
      singularityNear: singularityNear,
      bossActive: bossActive,
      ducked: mode === 'paused' || mode === 'levelup'
    });
  }

  function toggleMute() {
    if (!SoundFX.isSystemAudioEnabled()) {
      updateMuteIcons();
      return;
    }
    SoundFX.setMuted(!SoundFX.isUserMuted());
    if (!SoundFX.isMuted()) {
      SoundFX.unlock();
      syncAmbienceNow();
      SoundFX.gem(0);
    }
    updateMuteIcons();
  }

  function showAlert(text, durationSec) {
    alertBannerEl.textContent = text;
    alertBannerEl.classList.add('visible');
    alertTimer = durationSec || 2.4;
  }

  function updateVolumeUI() {
    const mPct = Math.round((typeof metaState.musicVolume === 'number' ? metaState.musicVolume : 0.75) * 100);
    const sPct = Math.round((typeof metaState.sfxVolume === 'number' ? metaState.sfxVolume : 0.85) * 100);
    SoundFX.setMusicVolume(mPct / 100);
    SoundFX.setSfxVolume(sPct / 100);
    if (rangeMusicVol) rangeMusicVol.value = String(mPct);
    if (valMusicVol) valMusicVol.textContent = mPct + '%';
    if (rangeSfxVol) rangeSfxVol.value = String(sPct);
    if (valSfxVol) valSfxVol.textContent = sPct + '%';
    if (rangeMusicPause) rangeMusicPause.value = String(mPct);
    if (valMusicPause) valMusicPause.textContent = mPct + '%';
    if (rangeSfxPause) rangeSfxPause.value = String(sPct);
    if (valSfxPause) valSfxPause.textContent = sPct + '%';
  }

  function syncMetaUI() {
    applyLanguageUI();
    const lang = getActiveLang();
    const creditsLabel = metaState.credits + ' CR';
    if (titleCreditsEl) titleCreditsEl.textContent = creditsLabel;
    if (hangarCreditsEl) hangarCreditsEl.textContent = creditsLabel;

    const equipped = Logic.SHIP_CATALOG.find(function (s) { return s.id === metaState.selectedShip; }) || Logic.SHIP_CATALOG[0];
    if (titleShipCalloutEl) {
      titleShipCalloutEl.textContent = equipped.name + t('orbit_hint');
    }

    // Sync Title active mission strip (highlight closest-to-completion mission)
    const activeMissions = Logic.ensureActiveMissions(metaState);
    metaState.missions = activeMissions;
    if (activeMissions.length > 0 && titleMissionTextEl) {
      let featured = activeMissions[0];
      let featuredDef = Logic.MISSION_CATALOG.find(function (m) { return m.id === featured.id; }) || Logic.MISSION_CATALOG[0];
      let bestRatio = -1;
      for (let mi = 0; mi < activeMissions.length; mi++) {
        const mEntry = activeMissions[mi];
        const mDef = Logic.MISSION_CATALOG.find(function (m) { return m.id === mEntry.id; });
        if (!mDef) continue;
        const ratio = mEntry.progress / Math.max(1, mDef.target);
        if (ratio > bestRatio) {
          bestRatio = ratio;
          featured = mEntry;
          featuredDef = mDef;
        }
      }
      if (titleMissionKickerEl) titleMissionKickerEl.textContent = t('mission_kicker') + ' (' + activeMissions.length + ')';
      titleMissionTextEl.textContent = lang === 'en' ? featuredDef.titleEn : featuredDef.titleEs;
      if (titleMissionProgressEl) titleMissionProgressEl.textContent = featured.progress + '/' + featuredDef.target;
      if (titleMissionRewardEl) titleMissionRewardEl.textContent = '+' + featuredDef.reward + ' CR';
    }

    // Sync 3-mode switcher & context bar
    activeMode = metaState.selectedMode || 'campaign';
    for (let i = 0; i < modeTabEls.length; i++) {
      const isAct = modeTabEls[i].dataset.mode === activeMode;
      modeTabEls[i].classList.toggle('active', isAct);
      modeTabEls[i].setAttribute('aria-selected', String(isAct));
    }

    const sectorIdx = Math.max(1, Math.min(Logic.SECTOR_CATALOG.length, metaState.selectedSectorIndex || 1));
    activeSector = Logic.SECTOR_CATALOG[sectorIdx - 1] || Logic.SECTOR_CATALOG[0];

    if (activeMode === 'campaign') {
      btnSectorPrev.classList.remove('hidden');
      btnSectorNext.classList.remove('hidden');
      btnOpenDailyLb.classList.add('hidden');
      btnSectorPrev.disabled = sectorIdx <= 1;
      btnSectorNext.disabled = sectorIdx >= Logic.SECTOR_CATALOG.length;
      const locked = sectorIdx > metaState.unlockedSectorIndex;
      const cleared = metaState.clearedSectors.indexOf(activeSector.id) !== -1;
      const secName = lang === 'en' ? (activeSector.nameEn || activeSector.name) : activeSector.name;
      const bossNm = lang === 'en' ? (activeSector.bossNameEn || activeSector.bossName) : activeSector.bossName;
      const spiedNow = metaState.empire && Array.isArray(metaState.empire.spiedSectors) && metaState.empire.spiedSectors.indexOf(activeSector.index) !== -1;
      modeContextTitleEl.textContent = (locked ? '🔒 ' : (cleared ? '★ ' : '')) + 'Sector ' + activeSector.index + ' · ' + secName + (spiedNow ? ' 👁' : '');
      modeContextSubEl.textContent = locked
        ? (lang === 'en' ? 'Clear Sector ' + (activeSector.index - 1) + ' to unlock' : 'Completa Sector ' + (activeSector.index - 1) + ' para desbloquear')
        : ((lang === 'en' ? 'Boss: ' : 'Jefe: ') + bossNm + ' · +' + activeSector.creditBonus + ' CR' + (spiedNow ? ' · +15% DMG' : ''));
      btnPlay.disabled = locked;
      btnPlay.textContent = locked ? t('sector_locked') : (t('play_sector') + activeSector.index);
    } else if (activeMode === 'defense') {
      btnSectorPrev.classList.add('hidden');
      btnSectorNext.classList.add('hidden');
      btnOpenDailyLb.classList.add('hidden');
      const empDef = (metaState.empire && metaState.empire.defenses) || { light_laser: 2, gauss_cannon: 0, shield_dome: 1 };
      const totalTurrets = (empDef.light_laser || 0) + (empDef.gauss_cannon || 0);
      const domeHp = (empDef.shield_dome || 0) * 160;
      modeContextTitleEl.textContent = lang === 'en' ? 'Colony Siege · [1:1:0]' : 'Asedio a Colonia · [1:1:0]';
      modeContextSubEl.textContent = lang === 'en'
        ? (totalTurrets + ' Turrets · ' + domeHp + ' Dome Shield · 5 Waves')
        : (totalTurrets + ' Torretas · ' + domeHp + ' Cúpula · 5 Oleadas');
      btnPlay.disabled = false;
      btnPlay.textContent = t('play_defense');
    } else if (activeMode === 'daily') {
      dailyChallengeInfo = Logic.getDailyChallengeInfo();
      btnSectorPrev.classList.add('hidden');
      btnSectorNext.classList.add('hidden');
      btnOpenDailyLb.classList.remove('hidden');
      const myDaily = metaState.dailyScores[dailyChallengeInfo.dateKey];
      modeContextTitleEl.textContent = (lang === 'en' ? 'Daily ' : 'Desafío ') + dailyChallengeInfo.code;
      modeContextSubEl.textContent = myDaily
        ? ((lang === 'en' ? 'Your best: ' : 'Tu mejor: ') + myDaily.score + ' pts · ' + Logic.formatTime(myDaily.time))
        : (lang === 'en' ? 'Shared seeded planets & cards today' : 'Planetas y cartas fijas para todos hoy');
      btnPlay.disabled = false;
      btnPlay.textContent = t('play_daily');
    } else {
      btnSectorPrev.classList.add('hidden');
      btnSectorNext.classList.add('hidden');
      btnOpenDailyLb.classList.add('hidden');
      modeContextTitleEl.textContent = lang === 'en' ? 'Endless Survival' : 'Supervivencia Infinita';
      modeContextSubEl.textContent = lang === 'en' ? 'Escalating waves without limit · Arcade' : 'Oleadas escalonadas sin límite · Arcade';
      btnPlay.disabled = false;
      btnPlay.textContent = t('play_infinite');
    }

    // Empire notification dot (ready expedition or recyclable debris field)
    if (empireNotifDotEl && metaState.empire) {
      const nowTs = Date.now();
      const hasReadyExp = (metaState.empire.expeditions || []).some(function (ex) { return nowTs >= ex.endsAt; });
      const hasDebris = Object.keys(metaState.empire.debrisFields || {}).length > 0 && Logic.getAvailableFleet(metaState.empire).recycler > 0;
      empireNotifDotEl.classList.toggle('hidden', !(hasReadyExp || hasDebris));
    }
    if (empireModal.open) {
      renderEmpireUI();
    }

    // Sync Risk Modifiers row (hidden in Daily seeded mode so rankings stay fair)
    if (riskModRowEl) {
      const showRisk = activeMode !== 'daily';
      riskModRowEl.classList.toggle('hidden', !showRisk);
      const rmEval = Logic.evaluateRiskModifiers(metaState.riskModifiers || []);
      for (let ri = 0; ri < riskChipEls.length; ri++) {
        const chip = riskChipEls[ri];
        const isOn = rmEval.ids.indexOf(chip.dataset.riskId) !== -1;
        chip.classList.toggle('active', isOn);
        chip.setAttribute('aria-pressed', String(isOn));
      }
      if (riskMultBadgeEl) {
        riskMultBadgeEl.classList.toggle('hidden', rmEval.ids.length === 0);
        riskMultBadgeEl.textContent = 'x' + rmEval.creditMultiplier.toFixed(2) + ' CR';
      }
    }

    // Sync haptics, sound & 1-Hand Smart Assist toggles
    Haptics.setEnabled(metaState.hapticsEnabled);
    if (btnToggleHaptics) {
      btnToggleHaptics.textContent = metaState.hapticsEnabled ? t('on_f') : t('off_f');
      btnToggleHaptics.classList.toggle('off', !metaState.hapticsEnabled);
      btnToggleHaptics.setAttribute('aria-pressed', String(metaState.hapticsEnabled));
    }
    if (btnHapticsPause) {
      btnHapticsPause.textContent = t('haptics_pause') + (metaState.hapticsEnabled ? t('yes') : t('no'));
    }
    if (btnToggleSoundOpt) {
      const on = !SoundFX.isMuted();
      btnToggleSoundOpt.textContent = on ? t('on_m') : t('off_m');
      btnToggleSoundOpt.classList.toggle('off', !on);
      btnToggleSoundOpt.setAttribute('aria-pressed', String(on));
    }
    if (btnToggleOneHand) {
      const ohOn = Boolean(metaState.oneHandAssist);
      btnToggleOneHand.textContent = ohOn ? t('on_f') : t('off_f');
      btnToggleOneHand.classList.toggle('off', !ohOn);
      btnToggleOneHand.setAttribute('aria-pressed', String(ohOn));
    }
    if (btnOneHandPause) {
      btnOneHandPause.textContent = t('onehand_pause') + (metaState.oneHandAssist ? t('yes') : t('no'));
    }
    if (btnAutoHud) {
      const autoOn = Boolean(metaState.oneHandAssist);
      btnAutoHud.classList.toggle('active', autoOn);
      btnAutoHud.setAttribute('aria-pressed', String(autoOn));
      if (autoHudLabelEl) {
        autoHudLabelEl.textContent = autoOn ? t('auto_hud_on') : t('auto_hud_off');
      }
    }
    syncGfxButtonsUI();
    if (typeof document !== 'undefined' && document.body && document.body.style && typeof document.body.style.setProperty === 'function') {
      const bio = getActiveBiome();
      document.body.style.setProperty('--biome-accent', bio.accent || '#22e8ff');
      document.body.style.setProperty('--biome-glow', bio.nebA || 'rgba(34, 232, 255, 0.2)');
    }
    updateVolumeUI();

    if (hangar3D.open) {
      renderHangarUI();
    }
  }

  function renderHangarUI() {
    const lang = getActiveLang();
    const ship = Logic.SHIP_CATALOG[hangar3D.previewShipIndex] || Logic.SHIP_CATALOG[0];
    const effectiveShip = Logic.getEffectiveShipPalette(ship, metaState.selectedSkin);
    const unlocked = metaState.unlockedShips.indexOf(ship.id) !== -1;
    const equipped = metaState.selectedShip === ship.id;
    hangarShipNameEl.textContent = ship.name;
    hangarShipRoleEl.textContent = lang === 'en' ? (ship.roleEn || ship.role) : ship.role;
    hangarShipRoleEl.style.color = effectiveShip.primaryColor;
    hangarShipWeaponEl.textContent = lang === 'en' ? (ship.weaponLabelEn || ship.weaponLabel) : ship.weaponLabel;
    hangarShipPassiveEl.textContent = lang === 'en' ? (ship.passiveLabelEn || ship.passiveLabel) : ship.passiveLabel;

    // Render Unlockable Neon Skins swatch bar
    if (hangarSkinBarEl) {
      hangarSkinBarEl.innerHTML = '';
      const unlockedSkins = metaState.unlockedSkins || ['default'];
      const activeSkinId = metaState.selectedSkin || 'default';
      const activeSkinDef = Logic.SKIN_CATALOG.find(function (sk) { return sk.id === activeSkinId; }) || Logic.SKIN_CATALOG[0];
      if (hangarSkinHintEl) {
        hangarSkinHintEl.textContent = (lang === 'en' ? activeSkinDef.nameEn : activeSkinDef.nameEs) + ' · ' + (lang === 'en' ? activeSkinDef.unlockHintEn : activeSkinDef.unlockHintEs);
      }
      for (let si = 0; si < Logic.SKIN_CATALOG.length; si++) {
        const sk = Logic.SKIN_CATALOG[si];
        const isUnlocked = unlockedSkins.indexOf(sk.id) !== -1;
        const isSel = activeSkinId === sk.id;
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'skin-swatch' + (isSel ? ' active' : '') + (isUnlocked ? '' : ' locked');
        sw.dataset.skinId = sk.id;
        sw.style.background = sk.swatch;
        sw.title = lang === 'en' ? sk.nameEn : sk.nameEs;
        sw.setAttribute('aria-label', (lang === 'en' ? sk.nameEn : sk.nameEs) + (isUnlocked ? '' : ' (Locked)'));
        if (!isUnlocked) {
          sw.innerHTML = '<span class="skin-swatch-lock">🔒</span>';
        }
        sw.addEventListener('click', function () {
          if (isUnlocked) {
            metaState.selectedSkin = sk.id;
            SoundFX.gem();
            Haptics.crit();
            saveMetaState();
          } else if (hangarSkinHintEl) {
            hangarSkinHintEl.textContent = '🔒 ' + (lang === 'en' ? sk.nameEn : sk.nameEs) + ': ' + (lang === 'en' ? sk.unlockHintEn : sk.unlockHintEs);
            SoundFX.hit();
          }
        });
        hangarSkinBarEl.appendChild(sw);
      }
    }

    if (equipped) {
      btnShipAction.textContent = t('equipped');
      btnShipAction.disabled = true;
    } else if (unlocked) {
      btnShipAction.textContent = t('equip') + ship.name;
      btnShipAction.disabled = false;
    } else {
      btnShipAction.textContent = t('unlock') + ship.cost + ' CR)';
      btnShipAction.disabled = metaState.credits < ship.cost;
    }

    // Render permanent upgrades list
    hangarPanelUpgrades.innerHTML = '';
    for (let i = 0; i < Logic.META_UPGRADES.length; i++) {
      const u = Logic.META_UPGRADES[i];
      const rank = metaState.upgrades[u.id] || 0;
      const maxed = rank >= u.maxRank;
      const cost = maxed ? 0 : u.costs[rank];
      const uName = lang === 'en' ? (u.nameEn || u.name) : u.name;
      const uDesc = lang === 'en' && u.describeEn ? u.describeEn(rank) : u.describe(rank);
      const row = document.createElement('div');
      row.className = 'meta-row';
      row.innerHTML =
        '<div class="meta-row-info">' +
          '<div class="meta-row-title"><span>' + uName + '</span><span class="meta-row-rank">' + t('lv_short') + ' ' + rank + '/' + u.maxRank + '</span></div>' +
          '<div class="meta-row-desc">' + uDesc + '</div>' +
        '</div>';
      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'meta-buy-btn';
      buyBtn.textContent = maxed ? t('max_label') : (cost + ' CR');
      buyBtn.disabled = maxed || metaState.credits < cost;
      buyBtn.addEventListener('click', function () {
        const res = Logic.buyMetaUpgrade(metaState, u.id);
        if (res.ok) {
          metaState = res.meta;
          SoundFX.levelUp();
          Haptics.crit();
          saveMetaState();
        }
      });
      row.appendChild(buyBtn);
      hangarPanelUpgrades.appendChild(row);
    }

    // Render active quick session missions list
    if (hangarPanelMissions) {
      hangarPanelMissions.innerHTML = '';
      const activeList = Logic.ensureActiveMissions(metaState);
      for (let mIdx = 0; mIdx < activeList.length; mIdx++) {
        const entry = activeList[mIdx];
        const def = Logic.MISSION_CATALOG.find(function (m) { return m.id === entry.id; });
        if (!def) continue;
        const pct = Math.min(100, Math.round((entry.progress / Math.max(1, def.target)) * 100));
        const card = document.createElement('div');
        card.className = 'mission-card';
        card.innerHTML =
          '<div class="mission-card-top">' +
            '<span class="mission-card-title">' + (lang === 'en' ? def.titleEn : def.titleEs) + '</span>' +
            '<span class="mission-reward">+' + def.reward + ' CR</span>' +
          '</div>' +
          '<div class="mission-bar-row">' +
            '<div class="mission-bar-track"><div class="mission-bar-fill" style="width:' + pct + '%;"></div></div>' +
            '<span class="mission-count">' + entry.progress + '/' + def.target + '</span>' +
          '</div>';
        hangarPanelMissions.appendChild(card);
      }
    }

    // Render Codex (Golden Evolutions + Recent Run History)
    if (hangarPanelCodex) {
      hangarPanelCodex.innerHTML = '';
      const isEnCodex = lang === 'en';
      const recipesTitle = document.createElement('div');
      recipesTitle.className = 'codex-section-title';
      recipesTitle.textContent = t('codex_recipes_title');
      hangarPanelCodex.appendChild(recipesTitle);

      const codexList = Logic.getEvolutionCodex({}, {}, lang);
      for (let ci = 0; ci < codexList.length; ci++) {
        const evo = codexList[ci];
        const card = document.createElement('div');
        card.className = 'codex-evo-card';
        const reqPills = evo.requirements.map(function (req) {
          return '<span class="codex-req-pill" style="border-color:' + req.color + '55;color:' + req.color + ';">' +
            req.name + ' ' + t('lv_short') + ' ' + req.required + '</span>';
        }).join('<span style="color:var(--text-muted);font-weight:900;">+</span>');
        card.innerHTML =
          '<div class="codex-evo-head">' +
            '<div class="codex-evo-title-wrap">' +
              getUpgradeIconSvg(evo.icon, evo.color) +
              '<span style="color:' + evo.color + ';">' + evo.name + '</span>' +
            '</div>' +
            '<span class="codex-evo-status">' + (isEnCodex ? 'GOLDEN' : 'DORADA') + '</span>' +
          '</div>' +
          '<div class="codex-evo-desc">' + evo.description + '</div>' +
          '<div class="codex-req-row">' + reqPills + '</div>';
        hangarPanelCodex.appendChild(card);
      }

      const histTitle = document.createElement('div');
      histTitle.className = 'codex-section-title';
      histTitle.textContent = t('codex_history_title');
      hangarPanelCodex.appendChild(histTitle);

      const historyList = Array.isArray(metaState.runHistory) ? metaState.runHistory : [];
      if (historyList.length === 0) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'history-empty';
        emptyEl.textContent = t('codex_history_empty');
        hangarPanelCodex.appendChild(emptyEl);
      } else {
        for (let hi = 0; hi < historyList.length; hi++) {
          const run = historyList[hi];
          const shipObj = Logic.SHIP_CATALOG.find(function (s) { return s.id === run.shipId; }) || Logic.SHIP_CATALOG[0];
          const modeLabel = run.mode === 'campaign'
            ? ('Sector ' + run.sectorIndex)
            : (run.mode === 'defense' ? t('mode_defense') : (run.mode === 'daily' ? t('mode_daily') : t('mode_infinite')));
          const outLabel = run.victory ? (isEnCodex ? 'VICTORY' : 'VICTORIA') : (isEnCodex ? 'DEFEAT' : 'DERROTA');
          const weaponsHtml = (run.topWeapons && run.topWeapons.length > 0)
            ? '<div class="build-chip-row">' + run.topWeapons.map(function (w) {
                return '<span class="build-chip">' + w + '</span>';
              }).join('') + '</div>'
            : '';
          const hCard = document.createElement('div');
          hCard.className = 'history-card';
          hCard.innerHTML =
            '<div class="history-card-top">' +
              '<span>' + shipObj.name + ' · ' + modeLabel + '</span>' +
              '<span class="history-outcome ' + (run.victory ? 'win' : 'loss') + '">' + outLabel + '</span>' +
            '</div>' +
            '<div class="history-card-stats">' +
              '<span>⏱ ' + Logic.formatTime(run.time) + '</span>' +
              '<span>☠ ' + run.kills + '</span>' +
              '<span>' + t('lv_short') + ' ' + run.level + '</span>' +
              '<span>★ ' + run.score + '</span>' +
            '</div>' +
            weaponsHtml;
          hangarPanelCodex.appendChild(hCard);
        }
      }
    }
  }

  function syncGfxButtonsUI() {
    const gfxMode = Logic.normalizeGfxQuality(metaState.gfxQuality);
    if (fxCompositor) {
      fxCompositor.setQuality(gfxMode);
    }
    const fxStatus = fxCompositor ? fxCompositor.getStatus() : { backend: 'canvas2d' };
    const backendTag = gfxMode === 'classic' || fxStatus.backend === 'canvas2d'
      ? ''
      : (fxStatus.backend === 'webgpu' ? ' · WebGPU' : ' · WebGL2');
    const gfxLabel = t('gfx_' + gfxMode) + backendTag;
    if (btnToggleGfx) {
      btnToggleGfx.textContent = gfxLabel;
      btnToggleGfx.classList.toggle('off', gfxMode === 'classic');
    }
    if (btnGfxPause) {
      btnGfxPause.textContent = t('gfx_pause') + gfxLabel;
    }
  }

  function openHangarModal(initialTab) {
    hangar3D.open = true;
    hangar3D.tab = initialTab || 'ships';
    const idx = Logic.SHIP_CATALOG.findIndex(function (s) { return s.id === metaState.selectedShip; });
    hangar3D.previewShipIndex = idx >= 0 ? idx : 0;
    syncGfxButtonsUI();
    switchHangarTab(hangar3D.tab);
    hangarScreenEl.classList.remove('hidden');
    renderHangarUI();
  }

  function closeHangarModal() {
    hangar3D.open = false;
    hangarScreenEl.classList.add('hidden');
  }

  /* -------------------------------------------------------------------
   * ORBITAL EMPIRE MODAL CONTROLLER
   * ----------------------------------------------------------------- */
  const empireModal = {
    open: false,
    tab: 'colony',
    timerId: null,
    bannerMsg: '',
    tutorialOpen: false,
    tutorialStep: 0
  };

  function tickEmpireResources(showOfflineMsg) {
    const res = Logic.tickEmpireProduction(metaState.empire, Date.now());
    metaState.empire = res.empire;
    const totalGained = res.gained.metal + res.gained.crystal + res.gained.deuterium;
    if (totalGained > 0) {
      if (showOfflineMsg && res.elapsedSec >= 30) {
        const isEn = getActiveLang() === 'en';
        empireModal.bannerMsg = (isEn ? 'Colony produced: ' : 'Producción acumulada: ') +
          '+' + res.gained.metal + ' M · +' + res.gained.crystal + ' C' +
          (res.gained.deuterium > 0 ? ' · +' + res.gained.deuterium + ' D' : '');
      }
      saveMetaState();
    }
  }

  function renderEmpireTutorial() {
    if (!empTutorialCardEl) return;
    const steps = Logic.EMPIRE_TUTORIAL_STEPS || [];
    if (btnEmpireHelp) {
      btnEmpireHelp.classList.toggle('active', empireModal.tutorialOpen);
      btnEmpireHelp.setAttribute('aria-expanded', String(empireModal.tutorialOpen));
    }
    if (!empireModal.tutorialOpen || steps.length === 0) {
      empTutorialCardEl.classList.add('hidden');
      empTutorialCardEl.innerHTML = '';
      for (let i = 0; i < empTabEls.length; i++) {
        empTabEls[i].classList.remove('tut-focus');
      }
      return;
    }
    const idx = Math.max(0, Math.min(steps.length - 1, empireModal.tutorialStep));
    empireModal.tutorialStep = idx;
    const step = steps[idx];
    const isEn = getActiveLang() === 'en';
    const isLast = idx >= steps.length - 1;

    for (let i = 0; i < empTabEls.length; i++) {
      empTabEls[i].classList.toggle('tut-focus', empTabEls[i].dataset.etab === step.tab);
    }

    let dotsHtml = '';
    for (let d = 0; d < steps.length; d++) {
      const dCls = d === idx ? ' active' : (d < idx ? ' done' : '');
      dotsHtml += '<span class="emp-tut-dot' + dCls + '"></span>';
    }

    empTutorialCardEl.classList.remove('hidden');
    empTutorialCardEl.innerHTML =
      '<div class="emp-tut-top">' +
        '<span class="emp-tut-kicker">' + (isEn ? 'EMPIRE GUIDE · STEP ' : 'GUÍA DEL IMPERIO · PASO ') + (idx + 1) + '/' + steps.length + '</span>' +
        '<span class="emp-tut-dots">' + dotsHtml + '</span>' +
      '</div>' +
      '<div class="emp-tut-title">' + (isEn ? step.titleEn : step.titleEs) + '</div>' +
      '<div class="emp-tut-body">' + (isEn ? step.bodyEn : step.bodyEs) + '</div>' +
      '<div class="emp-tut-tip">' + (isEn ? step.tipEn : step.tipEs) + '</div>' +
      '<div class="emp-tut-actions">' +
        '<button type="button" class="emp-tut-btn-ghost" id="btn-emp-tut-prev">' +
          (idx === 0 ? (isEn ? 'Skip guide' : 'Saltar guía') : (isEn ? '← Back' : '← Atrás')) +
        '</button>' +
        '<button type="button" class="emp-tut-btn-primary' + (isLast ? ' finish' : '') + '" id="btn-emp-tut-next">' +
          (isLast ? (isEn ? 'Got it!' : '¡Entendido!') : (isEn ? 'Next →' : 'Siguiente →')) +
        '</button>' +
      '</div>';

    const prevBtn = document.getElementById('btn-emp-tut-prev');
    const nextBtn = document.getElementById('btn-emp-tut-next');
    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        if (empireModal.tutorialStep <= 0) {
          closeEmpireTutorial(true);
        } else {
          setEmpireTutorialStep(empireModal.tutorialStep - 1);
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (empireModal.tutorialStep >= steps.length - 1) {
          closeEmpireTutorial(true);
        } else {
          setEmpireTutorialStep(empireModal.tutorialStep + 1);
        }
      });
    }
  }

  function setEmpireTutorialStep(stepIndex) {
    const steps = Logic.EMPIRE_TUTORIAL_STEPS || [];
    if (!steps.length) return;
    const clamped = Math.max(0, Math.min(steps.length - 1, stepIndex));
    empireModal.tutorialOpen = true;
    empireModal.tutorialStep = clamped;
    const targetTab = steps[clamped].tab;
    if (empireModal.tab !== targetTab) {
      switchEmpireTab(targetTab);
    }
    renderEmpireTutorial();
  }

  function closeEmpireTutorial(markDone) {
    empireModal.tutorialOpen = false;
    if (markDone) {
      if (!metaState.ftueFlags) metaState.ftueFlags = { planet: false, ult: false, dash: false, empireTutorial: true };
      metaState.ftueFlags.empireTutorial = true;
      saveMetaState();
    }
    renderEmpireTutorial();
  }

  function startEmpireTimer() {
    if (empireModal.timerId || ytSystemPaused || !empireModal.open) return;
    empireModal.timerId = setInterval(function () {
      if (!empireModal.open || ytSystemPaused) return;
      tickEmpireResources(false);
      renderEmpireUI();
    }, 1000);
  }

  function openEmpireModal(initialTab) {
    empireModal.open = true;
    empireModal.tab = initialTab || 'colony';
    empireModal.bannerMsg = '';
    tickEmpireResources(true);
    const needTutorial = !(metaState.ftueFlags && metaState.ftueFlags.empireTutorial);
    if (needTutorial) {
      empireModal.tutorialOpen = true;
      empireModal.tutorialStep = 0;
      empireModal.tab = 'colony';
    } else {
      empireModal.tutorialOpen = false;
    }
    switchEmpireTab(empireModal.tab);
    renderEmpireTutorial();
    if (empireScreenEl) empireScreenEl.classList.remove('hidden');
    if (empireModal.timerId) {
      clearInterval(empireModal.timerId);
      empireModal.timerId = null;
    }
    empirePausedTimer = false;
    startEmpireTimer();
  }

  function closeEmpireModal() {
    empireModal.open = false;
    empireModal.tutorialOpen = false;
    empirePausedTimer = false;
    if (empireModal.timerId) {
      clearInterval(empireModal.timerId);
      empireModal.timerId = null;
    }
    renderEmpireTutorial();
    if (empireScreenEl) empireScreenEl.classList.add('hidden');
    syncMetaUI();
  }

  function switchEmpireTab(tabId) {
    empireModal.tab = tabId;
    for (let i = 0; i < empTabEls.length; i++) {
      const isAct = empTabEls[i].dataset.etab === tabId;
      empTabEls[i].classList.toggle('active', isAct);
      empTabEls[i].setAttribute('aria-selected', String(isAct));
    }
    if (empireModal.tutorialOpen) {
      const steps = Logic.EMPIRE_TUTORIAL_STEPS || [];
      const matchIdx = steps.findIndex(function (s) { return s.tab === tabId; });
      if (matchIdx !== -1 && matchIdx !== empireModal.tutorialStep) {
        empireModal.tutorialStep = matchIdx;
        renderEmpireTutorial();
      }
    }
    renderEmpireUI();
  }

  function formatEmpireCostHtml(cost, res) {
    const parts = [];
    if (cost.metal > 0) {
      parts.push('<span class="emp-cost-m' + (res.metal < cost.metal ? ' emp-cost-lack' : '') + '">' + cost.metal + ' M</span>');
    }
    if (cost.crystal > 0) {
      parts.push('<span class="emp-cost-c' + (res.crystal < cost.crystal ? ' emp-cost-lack' : '') + '">' + cost.crystal + ' C</span>');
    }
    if (cost.deuterium > 0) {
      parts.push('<span class="emp-cost-d' + (res.deuterium < cost.deuterium ? ' emp-cost-lack' : '') + '">' + cost.deuterium + ' D</span>');
    }
    return parts.join('');
  }

  function renderEmpireUI() {
    if (!empScrollBodyEl) return;
    const lang = getActiveLang();
    const isEn = lang === 'en';
    const emp = Logic.normalizeEmpireState(metaState.empire);
    const rates = Logic.getEmpireProductionRates(emp);
    const res = emp.resources;

    if (empValMetalEl) empValMetalEl.textContent = String(res.metal);
    if (empRateMetalEl) empRateMetalEl.textContent = '+' + rates.metalPerMin + '/m';
    if (empValCrystalEl) empValCrystalEl.textContent = String(res.crystal);
    if (empRateCrystalEl) empRateCrystalEl.textContent = '+' + rates.crystalPerMin + '/m';
    if (empValDeutEl) empValDeutEl.textContent = String(res.deuterium);
    if (empRateDeutEl) empRateDeutEl.textContent = '+' + rates.deutPerMin + '/m';
    if (empValEnergyEl) {
      empValEnergyEl.textContent = rates.energy.produced + '/' + rates.energy.consumed;
      empValEnergyEl.style.color = rates.energy.net >= 0 ? '#ffd166' : '#ff6b81';
    }
    if (empRateEnergyEl) {
      empRateEnergyEl.textContent = Math.round(rates.energy.factor * 100) + '%';
      empRateEnergyEl.style.color = rates.energy.factor >= 1 ? '#38ff9c' : '#ff6b81';
    }

    if (empOfflineBannerEl) {
      empOfflineBannerEl.classList.toggle('hidden', !empireModal.bannerMsg);
      empOfflineBannerEl.textContent = empireModal.bannerMsg;
    }

    empScrollBodyEl.innerHTML = '';

    // TAB 1: COLONY BUILDINGS
    if (empireModal.tab === 'colony') {
      for (let i = 0; i < Logic.EMPIRE_BUILDINGS.length; i++) {
        const b = Logic.EMPIRE_BUILDINGS[i];
        const lv = emp.buildings[b.id] || 0;
        const maxed = lv >= b.maxLv;
        const cost = Logic.getBuildingCost(b.id, lv);
        const afford = !maxed && Logic.canAffordResources(res, cost);
        const card = document.createElement('div');
        card.className = 'emp-item-card';
        const lvSuffix = isEn ? '/lv' : '/nv';
        const extraTag = b.energyUse ? ('⚡-' + b.energyUse + lvSuffix) : (b.energyProd ? ('⚡+' + b.energyProd + '+') : (isEn ? '-5% Tech/lv' : '-5% I+D/nv'));
        card.innerHTML =
          '<div class="emp-item-top">' +
            '<div class="emp-item-title">' + (isEn ? b.nameEn : b.nameEs) + ' <span class="emp-lv-tag">' + (isEn ? 'LV ' : 'NV ') + lv + '/' + b.maxLv + '</span></div>' +
            '<span style="font-family:var(--font-mono);font-size:10px;color:#ffd166;">' + extraTag + '</span>' +
          '</div>' +
          '<div class="emp-item-desc">' + (isEn ? b.descEn : b.descEs) + '</div>' +
          '<div class="emp-item-foot">' +
            '<div class="emp-cost-row">' + (maxed ? '<span style="color:#ffd166;">MAX</span>' : formatEmpireCostHtml(cost, res)) + '</div>' +
            '<button type="button" class="emp-action-btn" data-emp-build="' + b.id + '"' + (!afford ? ' disabled' : '') + '>' + (maxed ? 'MAX' : (isEn ? 'Upgrade' : 'Mejorar')) + '</button>' +
          '</div>';
        const btn = card.querySelector('[data-emp-build]');
        if (btn) {
          btn.addEventListener('click', function () {
            const out = Logic.upgradeEmpireBuilding(metaState, b.id);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = (isEn ? b.nameEn : b.nameEs) + ' -> ' + (isEn ? 'LV ' : 'NV ') + out.newLevel;
              SoundFX.levelUp();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        empScrollBodyEl.appendChild(card);
      }
      return;
    }

    // TAB 2: RESEARCH LAB TECH TREE
    if (empireModal.tab === 'research') {
      const labLv = emp.buildings.research_lab || 0;
      for (let i = 0; i < Logic.EMPIRE_RESEARCH.length; i++) {
        const tech = Logic.EMPIRE_RESEARCH[i];
        const lv = emp.research[tech.id] || 0;
        const maxed = lv >= tech.maxLv;
        const pre = Logic.checkResearchPrereqs(emp, tech.id);
        const cost = Logic.getResearchCost(tech.id, lv, labLv);
        const afford = !maxed && pre.met && Logic.canAffordResources(res, cost);
        const reqText = !pre.met
          ? ((isEn ? 'Requires: ' : 'Requiere: ') + pre.missing.map(function (m) {
              const bDef = Logic.EMPIRE_BUILDINGS.find(function (x) { return x.id === m.id; });
              const tDef = Logic.EMPIRE_RESEARCH.find(function (x) { return x.id === m.id; });
              const nm = bDef ? (isEn ? bDef.nameEn : bDef.nameEs) : (tDef ? (isEn ? tDef.nameEn : tDef.nameEs) : m.id);
              return nm + ' ' + (isEn ? 'LV ' : 'NV ') + m.need;
            }).join(', '))
          : '';
        const card = document.createElement('div');
        card.className = 'emp-item-card';
        card.innerHTML =
          '<div class="emp-item-top">' +
            '<div class="emp-item-title">' + (isEn ? tech.nameEn : tech.nameEs) + ' <span class="emp-lv-tag">' + (isEn ? 'LV ' : 'NV ') + lv + '/' + tech.maxLv + '</span></div>' +
          '</div>' +
          '<div class="emp-item-desc">' + (isEn ? tech.descEn : tech.descEs) + '</div>' +
          (reqText ? '<div style="font-family:var(--font-mono);font-size:10px;color:#ffb74d;font-weight:800;">🔒 ' + reqText + '</div>' : '') +
          '<div class="emp-item-foot">' +
            '<div class="emp-cost-row">' + (maxed ? '<span style="color:#ffd166;">MAX</span>' : formatEmpireCostHtml(cost, res)) + '</div>' +
            '<button type="button" class="emp-action-btn" data-emp-tech="' + tech.id + '"' + (!afford ? ' disabled' : '') + '>' + (maxed ? 'MAX' : (isEn ? 'Research' : 'Investigar')) + '</button>' +
          '</div>';
        const btn = card.querySelector('[data-emp-tech]');
        if (btn) {
          btn.addEventListener('click', function () {
            const out = Logic.upgradeEmpireResearch(metaState, tech.id);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = (isEn ? tech.nameEn : tech.nameEs) + ' -> ' + (isEn ? 'LV ' : 'NV ') + out.newLevel;
              SoundFX.levelUp();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        empScrollBodyEl.appendChild(card);
      }
      return;
    }

    // TAB 3: FLEET SHIPYARD + EXPEDITIONS
    if (empireModal.tab === 'fleet') {
      const avail = Logic.getAvailableFleet(emp);
      const maxSlots = Logic.getMaxExpeditionSlots(emp);
      const nowTs = Date.now();

      const expBox = document.createElement('div');
      expBox.className = 'emp-exp-box';
      let expHtml =
        '<div class="emp-item-top">' +
          '<div class="emp-item-title">' + (isEn ? 'Deep Space Expeditions' : 'Expediciones Espaciales') + '</div>' +
          '<span class="emp-lv-tag">' + emp.expeditions.length + '/' + maxSlots + '</span>' +
        '</div>' +
        '<div class="emp-item-desc">' + (isEn ? 'Send available ships to salvage resources, Dark Matter (CR), or lost vessels.' : 'Envía naves disponibles a buscar recursos, Créditos o naves abandonadas.') + '</div>';

      for (let ei = 0; ei < emp.expeditions.length; ei++) {
        const ex = emp.expeditions[ei];
        const remSec = Math.max(0, Math.ceil((ex.endsAt - nowTs) / 1000));
        const ready = remSec <= 0;
        const shipSummary = (ex.ships.light_fighter ? ex.ships.light_fighter + ' LF ' : '') +
          (ex.ships.cruiser ? ex.ships.cruiser + ' CR ' : '') +
          (ex.ships.recycler ? ex.ships.recycler + ' REC ' : '') +
          (ex.ships.espionage_probe ? ex.ships.espionage_probe + ' PRB' : '');
        expHtml +=
          '<div class="emp-exp-slot">' +
            '<div><strong>' + (isEn ? 'Fleet' : 'Flota') + ' (' + shipSummary.trim() + ')</strong><div style="font-size:10px;color:#8fa6c9;">' +
              (ready ? (isEn ? 'Returned! Ready to claim' : '¡Regresó! Lista para recoger') : ((isEn ? 'ETA: ' : 'Regreso: ') + Logic.formatTime(remSec))) +
            '</div></div>' +
            '<button type="button" class="emp-action-btn' + (ready ? ' claim-ready' : '') + '" data-exp-claim="' + ex.id + '"' + (!ready ? ' disabled' : '') + '>' +
              (ready ? (isEn ? 'Claim' : 'Recoger') : Logic.formatTime(remSec)) +
            '</button>' +
          '</div>';
      }

      const canSend = emp.expeditions.length < maxSlots && (avail.light_fighter + avail.cruiser + avail.recycler + avail.espionage_probe) > 0;
      expHtml +=
        '<div class="emp-exp-btns">' +
          '<button type="button" class="emp-action-btn" data-exp-dur="30"' + (!canSend ? ' disabled' : '') + '>' + (isEn ? 'Patrol 30s' : 'Patrulla 30s') + '</button>' +
          '<button type="button" class="emp-action-btn" data-exp-dur="90"' + (!(canSend && res.deuterium >= 8) ? ' disabled' : '') + '>' + (isEn ? 'Sector 90s · 8D' : 'Sector 90s · 8D') + '</button>' +
          '<button type="button" class="emp-action-btn" data-exp-dur="180"' + (!(canSend && res.deuterium >= 15) ? ' disabled' : '') + '>' + (isEn ? 'Void 3m · 15D' : 'Vacío 3m · 15D') + '</button>' +
        '</div>';
      expBox.innerHTML = expHtml;

      const claimBtns = expBox.querySelectorAll('[data-exp-claim]');
      for (let ci = 0; ci < claimBtns.length; ci++) {
        claimBtns[ci].addEventListener('click', function (ev) {
          const id = ev.currentTarget.getAttribute('data-exp-claim');
          const out = Logic.claimEmpireExpedition(metaState, id, Date.now());
          if (out.ok) {
            metaState = out.meta;
            const rw = out.outcome.reward;
            const labels = isEn
              ? { treasure: 'Treasure Salvaged!', abandoned_ship: 'Abandoned Ship Found!', dark_matter: 'Dark Matter Anomaly!', pirates: 'Pirate Skirmish Won!' }
              : { treasure: '¡Tesoro de Escombros!', abandoned_ship: '¡Nave Abandonada Recuperada!', dark_matter: '¡Anomalía de Materia Oscura!', pirates: '¡Botín de Emboscada Pirata!' };
            empireModal.bannerMsg = (labels[out.outcome.type] || 'OK') + ' +' + rw.metal + ' M · +' + rw.crystal + ' C' +
              (rw.deuterium > 0 ? ' · +' + rw.deuterium + ' D' : '') +
              (rw.credits > 0 ? ' · +' + rw.credits + ' CR' : '') +
              (rw.bonusShip ? ' · +1 ' + rw.bonusShip.replace('_', ' ') : '');
            SoundFX.overload();
            Haptics.ultimate();
            saveMetaState();
          }
        });
      }
      const durBtns = expBox.querySelectorAll('[data-exp-dur]');
      for (let di = 0; di < durBtns.length; di++) {
        durBtns[di].addEventListener('click', function (ev) {
          const dur = Number(ev.currentTarget.getAttribute('data-exp-dur')) || 30;
          const out = Logic.launchEmpireExpedition(metaState, dur, Date.now());
          if (out.ok) {
            metaState = out.meta;
            empireModal.bannerMsg = isEn ? ('Expedition launched (' + dur + 's)!') : ('¡Expedición lanzada (' + dur + 's)!');
            SoundFX.gem();
            Haptics.crit();
            saveMetaState();
          }
        });
      }
      empScrollBodyEl.appendChild(expBox);

      for (let fi = 0; fi < Logic.EMPIRE_FLEET.length; fi++) {
        const sh = Logic.EMPIRE_FLEET[fi];
        const owned = emp.fleet[sh.id] || 0;
        const free = avail[sh.id] || 0;
        const afford = Logic.canAffordResources(res, sh.cost);
        const card = document.createElement('div');
        card.className = 'emp-item-card';
        card.innerHTML =
          '<div class="emp-item-top">' +
            '<div class="emp-item-title">' + (isEn ? sh.nameEn : sh.nameEs) + ' <span class="emp-lv-tag">' + free + '/' + owned + '</span></div>' +
          '</div>' +
          '<div class="emp-item-desc">' + (isEn ? sh.descEn : sh.descEs) + '</div>' +
          '<div class="emp-item-foot">' +
            '<div class="emp-cost-row">' + formatEmpireCostHtml(sh.cost, res) + '</div>' +
            '<button type="button" class="emp-action-btn" data-emp-ship="' + sh.id + '"' + (!afford ? ' disabled' : '') + '>' + (isEn ? 'Build +1' : 'Construir +1') + '</button>' +
          '</div>';
        const btn = card.querySelector('[data-emp-ship]');
        if (btn) {
          btn.addEventListener('click', function () {
            const out = Logic.buildEmpireShip(metaState, sh.id, 1);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = '+1 ' + (isEn ? sh.nameEn : sh.nameEs);
              SoundFX.gem();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        empScrollBodyEl.appendChild(card);
      }
      return;
    }

    // TAB 4: COLONY DEFENSES
    if (empireModal.tab === 'defense') {
      const launchCard = document.createElement('div');
      launchCard.className = 'emp-exp-box';
      const lasers = emp.defenses.light_laser || 0;
      const gauss = emp.defenses.gauss_cannon || 0;
      const domes = emp.defenses.shield_dome || 0;
      launchCard.innerHTML =
        '<div class="emp-item-top">' +
          '<div class="emp-item-title">' + (isEn ? 'Colony Defense Battery' : 'Batería de Defensa Planetaria') + '</div>' +
          '<span class="emp-lv-tag">' + (lasers + gauss) + ' ' + (isEn ? 'Turrets' : 'Torretas') + '</span>' +
        '</div>' +
        '<div class="emp-item-desc">' + (isEn ? 'Your built Lasers, Gauss Cannons, and Shield Domes actively fight beside you in Colony Defense mode.' : 'Tus Láseres, Cañones Gauss y Cúpulas combaten de verdad protegiendo tu planeta en el modo Defensa.') + '</div>' +
        '<button type="button" class="emp-action-btn claim-ready" id="btn-launch-colony-def">' + (isEn ? 'Launch Colony Defense (5 Waves)' : 'Lanzar Defensa de Colonia (5 Oleadas)') + '</button>';
      const launchBtn = launchCard.querySelector('#btn-launch-colony-def');
      if (launchBtn) {
        launchBtn.addEventListener('click', function () {
          metaState.selectedMode = 'defense';
          saveMetaState();
          closeEmpireModal();
          startNewRun();
        });
      }
      empScrollBodyEl.appendChild(launchCard);

      for (let di = 0; di < Logic.EMPIRE_DEFENSES.length; di++) {
        const d = Logic.EMPIRE_DEFENSES[di];
        const qty = emp.defenses[d.id] || 0;
        const maxed = qty >= d.maxQty;
        const afford = !maxed && Logic.canAffordResources(res, d.cost);
        const card = document.createElement('div');
        card.className = 'emp-item-card';
        card.innerHTML =
          '<div class="emp-item-top">' +
            '<div class="emp-item-title">' + (isEn ? d.nameEn : d.nameEs) + ' <span class="emp-lv-tag">' + qty + '/' + d.maxQty + '</span></div>' +
          '</div>' +
          '<div class="emp-item-desc">' + (isEn ? d.descEn : d.descEs) + '</div>' +
          '<div class="emp-item-foot">' +
            '<div class="emp-cost-row">' + (maxed ? '<span style="color:#ffd166;">MAX</span>' : formatEmpireCostHtml(d.cost, res)) + '</div>' +
            '<button type="button" class="emp-action-btn" data-emp-def="' + d.id + '"' + (!afford ? ' disabled' : '') + '>' + (maxed ? 'MAX' : (isEn ? 'Build +1' : 'Construir +1')) + '</button>' +
          '</div>';
        const btn = card.querySelector('[data-emp-def]');
        if (btn) {
          btn.addEventListener('click', function () {
            const out = Logic.buildEmpireDefense(metaState, d.id, 1);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = '+1 ' + (isEn ? d.nameEn : d.nameEs);
              SoundFX.gem();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        empScrollBodyEl.appendChild(card);
      }
      return;
    }

    // TAB 5: GALAXY MAP (SOLAR SYSTEM 1:1 + SPYING + DEBRIS FIELDS)
    if (empireModal.tab === 'galaxy') {
      const avail = Logic.getAvailableFleet(emp);
      const probes = emp.fleet.espionage_probe || 0;
      const infoBar = document.createElement('div');
      infoBar.className = 'emp-item-desc';
      infoBar.style.padding = '0 2px';
      infoBar.textContent = isEn
        ? ('System [1:1] · Probes: ' + probes + ' · Recyclers: ' + avail.recycler)
        : ('Sistema [1:1] · Sondas: ' + probes + ' · Recicladores: ' + avail.recycler);
      empScrollBodyEl.appendChild(infoBar);

      for (let gi = 0; gi < Logic.EMPIRE_GALAXY_PLANETS.length; gi++) {
        const g = Logic.EMPIRE_GALAXY_PLANETS[gi];
        const sec = Logic.SECTOR_CATALOG[gi];
        const orbColor = (sec && sec.accent) || '#22e8ff';
        const unlocked = g.sectorIndex <= metaState.unlockedSectorIndex;
        const spied = emp.spiedSectors.indexOf(g.sectorIndex) !== -1;
        const debris = emp.debrisFields[g.sectorIndex];
        const row = document.createElement('div');
        row.className = 'emp-gal-row';
        const secName = isEn ? (sec.nameEn || sec.name) : sec.name;
        row.innerHTML =
          '<div class="emp-gal-head">' +
            '<div style="display:flex;align-items:center;gap:7px;">' +
              '<span class="emp-gal-orb" style="background:' + orbColor + ';box-shadow:0 0 8px ' + orbColor + ';"></span>' +
              '<div>' +
                '<div style="font-size:12.5px;font-weight:900;color:#f4f8ff;">[' + g.coord + '] ' + secName + '</div>' +
                '<div style="font-size:10.5px;color:' + (spied ? '#6df2ff' : '#8fa6c9') + ';">' +
                  (spied ? ('👁 ' + (isEn ? g.intelEn : g.intelEs) + ' · +15% DMG') : (isEn ? 'Unscanned · Send Spy Probe for +15% DMG' : 'Sin escanear · Envía Sonda para +15% DMG')) +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          (debris ? '<div style="font-family:var(--font-mono);font-size:10.5px;color:#ffd166;font-weight:800;">☄ ' + (isEn ? 'Debris Field: ' : 'Campo Escombros: ') + debris.metal + ' M · ' + debris.crystal + ' C</div>' : '') +
          '<div class="emp-gal-actions">' +
            (!spied ? '<button type="button" class="emp-action-btn" data-gal-spy="' + g.sectorIndex + '"' + (probes < 1 ? ' disabled' : '') + '>' + (isEn ? 'Spy (1 Probe)' : 'Espiar (1 Sonda)') + '</button>' : '') +
            (debris ? '<button type="button" class="emp-action-btn claim-ready" data-gal-rec="' + g.sectorIndex + '"' + (avail.recycler < 1 ? ' disabled' : '') + '>' + (isEn ? 'Recycle' : 'Reciclar') + '</button>' : '') +
            '<button type="button" class="emp-action-btn" data-gal-atk="' + g.sectorIndex + '"' + (!unlocked ? ' disabled' : '') + '>' + (unlocked ? (isEn ? 'Attack' : 'Atacar') : '🔒') + '</button>' +
          '</div>';

        const spyBtn = row.querySelector('[data-gal-spy]');
        if (spyBtn) {
          spyBtn.addEventListener('click', function () {
            const out = Logic.spyGalaxySector(metaState, g.sectorIndex);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = isEn ? ('Spy report [' + g.coord + ']: +15% tactical damage unlocked!') : ('¡Informe [' + g.coord + ']: +15% daño táctico desbloqueado!');
              SoundFX.gem();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        const recBtn = row.querySelector('[data-gal-rec]');
        if (recBtn) {
          recBtn.addEventListener('click', function () {
            const out = Logic.recycleGalaxyDebris(metaState, g.sectorIndex);
            if (out.ok) {
              metaState = out.meta;
              empireModal.bannerMsg = (isEn ? 'Debris Recycled! ' : '¡Escombros Reciclados! ') + '+' + out.gained.metal + ' M · +' + out.gained.crystal + ' C';
              SoundFX.overload();
              Haptics.crit();
              saveMetaState();
            }
          });
        }
        const atkBtn = row.querySelector('[data-gal-atk]');
        if (atkBtn) {
          atkBtn.addEventListener('click', function () {
            metaState.selectedMode = 'campaign';
            metaState.selectedSectorIndex = g.sectorIndex;
            saveMetaState();
            closeEmpireModal();
            startNewRun();
          });
        }
        empScrollBodyEl.appendChild(row);
      }
    }
  }

  function switchHangarTab(tabId) {
    hangar3D.tab = tabId;
    for (let i = 0; i < hangarTabEls.length; i++) {
      const isAct = hangarTabEls[i].dataset.htab === tabId;
      hangarTabEls[i].classList.toggle('active', isAct);
      hangarTabEls[i].setAttribute('aria-selected', String(isAct));
    }
    hangarPanelShips.classList.toggle('hidden', tabId !== 'ships');
    hangarPanelUpgrades.classList.toggle('hidden', tabId !== 'upgrades');
    if (hangarPanelMissions) hangarPanelMissions.classList.toggle('hidden', tabId !== 'missions');
    if (hangarPanelCodex) hangarPanelCodex.classList.toggle('hidden', tabId !== 'codex');
    hangarPanelOptions.classList.toggle('hidden', tabId !== 'options');
  }

  function openDailyModal() {
    dailyModalOpen = true;
    dailyChallengeInfo = Logic.getDailyChallengeInfo();
    dailySeedKickerEl.textContent = 'SEMILLA ' + dailyChallengeInfo.code + ' · ' + dailyChallengeInfo.dateKey;
    const myEntry = metaState.dailyScores[dailyChallengeInfo.dateKey] || null;
    const rows = Logic.buildDailyLeaderboard(dailyChallengeInfo.dateKey, myEntry);
    dailyLbBodyEl.innerHTML = '';
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const tr = document.createElement('tr');
      if (r.isPlayer) tr.className = 'is-player';
      tr.innerHTML =
        '<td>#' + r.rank + '</td>' +
        '<td>' + r.name + '</td>' +
        '<td class="lb-num">' + Logic.formatTime(r.time) + '</td>' +
        '<td class="lb-num">' + r.kills + '</td>' +
        '<td class="lb-num">' + r.score + '</td>';
      dailyLbBodyEl.appendChild(tr);
    }
    dailyScreenEl.classList.remove('hidden');
  }

  function closeDailyModal() {
    dailyModalOpen = false;
    dailyScreenEl.classList.add('hidden');
  }

  function triggerDash(overrideDirX, overrideDirY) {
    if (gameState !== 'playing') return false;
    if (dashState.cooldown > 0 || dashState.activeTimer > 0) return false;
    if (!joystick.active && joystick.cruiseTimer > 0) {
      joystick.cruiseTimer = Math.max(joystick.cruiseTimer, 0.36);
    }
    let dx = typeof overrideDirX === 'number' ? overrideDirX : 0;
    let dy = typeof overrideDirY === 'number' ? overrideDirY : 0;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) {
      const move = getMoveInputVector();
      dx = move.x;
      dy = move.y;
    }
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) {
      dx = Math.cos(player.angle);
      dy = Math.sin(player.angle);
    } else {
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
    }
    dashState.activeTimer = 0.22;
    dashState.cooldown = (stats.dashCooldown || 2.35) * (stats.dashCooldownMult || 1);
    dashState.dirX = dx;
    dashState.dirY = dy;
    dashState.perfectWindow = 0.34;
    dashState.perfectTriggered = false;
    dashState.ghostTimer = 0;
    dashCount += 1;
    player.invulnTimer = Math.max(player.invulnTimer, 0.30);
    player.vx = dx * 560;
    player.vy = dy * 560;
    SoundFX.dash();
    Haptics.dash();
    addShake(0.16);
    triggerFxChroma(0.28, 0.025);
    if (spaceGrid) spaceGrid.applyImpulse(player.x, player.y, 130, 260);
    spawnShockwave(player.x, player.y, 44, '#22e8ff', 0.22, 2.4);
    spawnBurst(player.x, player.y, '#22e8ff', 10, 60, 175, 1.8, 3.6, 0.26);
    return true;
  }

  function startNewRun(fromUserGesture) {
    if (fromUserGesture !== false) {
      SoundFX.unlock();
    }
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    closeHangarModal();
    closeEmpireModal();
    closeDailyModal();
    clearAllInputs();

    activeMode = metaState.selectedMode || 'campaign';
    const sectorIdx = Math.max(1, Math.min(Logic.SECTOR_CATALOG.length, metaState.selectedSectorIndex || 1));
    activeSector = Logic.SECTOR_CATALOG[sectorIdx - 1] || Logic.SECTOR_CATALOG[0];

    if (activeMode === 'daily') {
      dailyChallengeInfo = Logic.getDailyChallengeInfo();
      worldSeed = dailyChallengeInfo.seed;
      runDominantPlanet = dailyChallengeInfo.dominantPlanet;
      runRng = Logic.createSeededRng(dailyChallengeInfo.seed + 991);
    } else if (activeMode === 'campaign') {
      worldSeed = activeSector.worldSeed;
      runDominantPlanet = activeSector.dominantPlanet;
      runRng = Math.random;
    } else {
      worldSeed = 1337;
      runDominantPlanet = 'mixed';
      runRng = Math.random;
    }

    activeRiskMods = Logic.evaluateRiskModifiers(activeMode === 'daily' ? [] : (metaState.riskModifiers || []));
    stats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), metaState);
    upgradeLevels = {};
    ownedEvolutions = {};
    pendingChoices = [];
    comboState = Logic.createInitialComboState();
    overdriveActivations = 0;
    damageLog = {};
    singularities = [];
    droneState.x = 34;
    droneState.y = -24;
    droneState.angle = 0;
    droneState.fireCd = 0.4;
    droneState.laser = null;
    cryoAegis.ready = false;
    cryoAegis.cd = 0;
    oneHandAssistCd = 0;
    if (rouletteState.timerId) {
      window.clearInterval(rouletteState.timerId);
      rouletteState.timerId = null;
    }
    rouletteState.open = false;
    rouletteState.result = null;

    player.x = 0;
    player.y = activeMode === 'defense' ? -88 : 0;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI / 2;
    player.hp = stats.maxHp;
    player.ghostHp = stats.maxHp;
    player.shield = stats.startingShield || 0;
    player.maxShield = player.shield;
    player.invulnTimer = 0.6;
    player.hitFlash = 0;
    player.recoil = 0;
    player.fireCooldown = 0.15;
    player.orbAngle = 0;
    player.xp = 0;
    player.level = 1;
    player.xpNeeded = Logic.xpForLevel(1);

    // Build Orbital Empire Allied Fleet Escort Wingmen (Light Fighters & Cruisers)
    escortWingmen = [];
    const totalWingmen = (stats.escortFighters || 0) + (stats.escortCruisers || 0);
    for (let wi = 0; wi < (stats.escortFighters || 0); wi++) {
      const ang = (wi / Math.max(1, totalWingmen)) * Math.PI * 2;
      escortWingmen.push({
        kind: 'light_fighter',
        angle: ang,
        orbitR: 54,
        x: player.x + Math.cos(ang) * 54,
        y: player.y + Math.sin(ang) * 54,
        heading: -Math.PI / 2,
        fireCd: 0.4 + wi * 0.22,
        laser: null
      });
    }
    for (let ci = 0; ci < (stats.escortCruisers || 0); ci++) {
      const ang = ((ci + (stats.escortFighters || 0)) / Math.max(1, totalWingmen)) * Math.PI * 2;
      escortWingmen.push({
        kind: 'cruiser',
        angle: ang,
        orbitR: 72,
        x: player.x + Math.cos(ang) * 72,
        y: player.y + Math.sin(ang) * 72,
        heading: -Math.PI / 2,
        fireCd: 0.75 + ci * 0.35,
        laser: null
      });
    }

    // Initialize Colony Defense Mode core, shield dome & built Orbital Empire turrets
    colonyLasers = [];
    if (activeMode === 'defense') {
      const emp = Logic.normalizeEmpireState(metaState.empire);
      const armorLv = (emp.research && emp.research.armor_tech) || 0;
      const lasers = (emp.defenses && emp.defenses.light_laser) || 0;
      const gauss = (emp.defenses && emp.defenses.gauss_cannon) || 0;
      const domes = (emp.defenses && emp.defenses.shield_dome) || 0;
      colonyState.active = true;
      colonyState.x = 0;
      colonyState.y = 0;
      colonyState.maxHp = 450 + armorLv * 40;
      colonyState.hp = colonyState.maxHp;
      colonyState.maxShield = domes * 160;
      colonyState.shield = colonyState.maxShield;
      colonyState.hitCooldown = 0;
      colonyState.regenDelay = 0;
      colonyState.hitFlash = 0;
      colonyState.turrets = [];
      const totalT = Math.max(1, lasers + gauss);
      let ti = 0;
      for (let li = 0; li < lasers; li++, ti++) {
        colonyState.turrets.push({
          kind: 'light_laser',
          angle: (ti / totalT) * Math.PI * 2,
          aim: (ti / totalT) * Math.PI * 2,
          fireCd: 0.25 + (ti % 4) * 0.14
        });
      }
      for (let gi = 0; gi < gauss; gi++, ti++) {
        colonyState.turrets.push({
          kind: 'gauss_cannon',
          angle: (ti / totalT) * Math.PI * 2,
          aim: (ti / totalT) * Math.PI * 2,
          fireCd: 0.65 + (ti % 3) * 0.25
        });
      }
    } else {
      colonyState.active = false;
      colonyState.turrets = [];
    }
    if (colonyHudEl) colonyHudEl.classList.toggle('hidden', !colonyState.active);

    dashState.activeTimer = 0;
    dashState.cooldown = 0;
    dashState.perfectWindow = 0;
    dashState.perfectTriggered = false;
    dashGhosts = [];
    slowMoTimer = 0;
    slowMoFlash = 0;
    playerStillTimer = 0;
    dashCount = 0;
    perfectDodgeCount = 0;

    camera.x = player.x;
    camera.y = player.y;
    camera.zoom = 1;
    camera.shakeTrauma = 0;
    camera.shakeX = 0;
    camera.shakeY = 0;
    fxChroma = 0;
    fxRipples.length = 0;
    if (spaceGrid) spaceGrid.reset();
    if (fracturePool) fracturePool.reset();
    if (typeof document !== 'undefined' && document.body) {
      const bio = getActiveBiome();
      if (document.body.style && typeof document.body.style.setProperty === 'function') {
        document.body.style.setProperty('--biome-accent', bio.accent || '#22e8ff');
        document.body.style.setProperty('--biome-glow', bio.nebA || 'rgba(34, 232, 255, 0.2)');
      }
      if (document.body.dataset) document.body.dataset.overdrive = '0';
    }

    elapsedTime = 0;
    kills = 0;
    currentWave = 1;
    spawnTimer = 0.72;
    nextBossTime = activeMode === 'campaign' ? activeSector.bossTimeSec : (activeMode === 'defense' ? 110 : 55);
    bossCount = 0;
    bossesKilledThisRun = 0;
    sectorBossSpawned = false;
    runVictory = false;
    hitstopTimer = 0;
    dyingTimer = 0;
    alertTimer = 0;
    alertBannerEl.classList.remove('visible');

    enemies = [];
    projectiles = [];
    clusterBombs = [];
    hyperBeams = [];
    enemyBullets = [];
    gems = [];
    pickups = [];
    koFragments = [];
    asteroids = [];
    asteroidSpawnTimer = 0.5;
    asteroidsDestroyed = 0;

    visiblePlanets = Logic.getPlanetsNear(0, 0, 720, worldSeed, runDominantPlanet);
    activePlanetState = Logic.evaluatePlanetEffects({ x: 0, y: 0 }, visiblePlanets, 0);
    slingshotCooldowns = {};
    slingshotCount = 0;
    planetKillCounts = {};
    planetOverloads = {};
    planetOverloadCount = 0;
    thermalSoundCd = 0;
    thermalFloatAccum = 0;
    ionPulseCd = 0;
    lastRenderedPlanetId = '';
    ultimateState = Logic.createInitialUltimateState();
    lastRenderedUltCharges = -1;
    lastRenderedUltEnergyInt = -1;
    ultActivations = 0;
    activeLightningArcs = [];
    activeSolarBeam.active = false;
    activeSolarBeam.timer = 0;
    activeSolarBeam.tickTimer = 0;
    lockedTarget = null;

    nextWaveEventTime = 48;
    waveEventCount = 0;
    activeWaveEvent = null;
    meteors = [];
    eventHudEl.classList.add('hidden');

    for (let i = 0; i < MAX_PARTICLES; i++) particles[i].active = false;
    for (let i = 0; i < MAX_RINGS; i++) shockwaves[i].active = false;
    for (let i = 0; i < MAX_FLOAT_TEXTS; i++) floatTexts[i].active = false;
    for (let i = 0; i < TRAIL_LEN; i++) playerTrail[i].valid = false;

    // Seed 4 initial swarmers + 5 destructible asteroids around arena
    for (let i = 0; i < 4; i++) {
      spawnEnemyAtEdge('swarmer', 1, 1, (i * Math.PI * 2) / 4 + 0.35, { spawnDist: 195 });
    }
    for (let a = 0; a < 5; a++) {
      const ang = (a / 5) * Math.PI * 2 + 0.35;
      const dist = 120 + (a % 2) * 58;
      spawnAsteroidAt(Math.cos(ang) * dist, Math.sin(ang) * dist, a % 3 === 0);
    }

    titleScreenEl.classList.add('hidden');
    levelupScreenEl.classList.add('hidden');
    if (rouletteScreenEl) rouletteScreenEl.classList.add('hidden');
    pauseScreenEl.classList.add('hidden');
    gameoverScreenEl.classList.add('hidden');
    bossHudEl.classList.add('hidden');
    planetZoneHudEl.classList.add('hidden');
    if (comboHudEl) comboHudEl.classList.add('hidden');
    hudEl.classList.remove('hidden');

    hudThrottleTime = -1;
    lastRenderedKills = -1;
    lastRenderedLevel = -1;
    lastRenderedHp = -1;
    lastRenderedMaxHp = -1;
    lastRenderedWave = -1;

    setBodyState('playing');
    SoundFX.updateMusicProfile(Logic.computeMusicIntensity({
      wave: currentWave,
      enemyCount: enemies.length,
      bossActive: false,
      hpRatio: 1,
      solarBeamActive: false,
      overdriveActive: false
    }));
    SoundFX.startMusic();
    ambUpdateTimer = 0;
    syncAmbienceNow('playing');
    syncHudDOM(true);
    spawnShockwave(0, 0, 88, '#00f0ff', 0.36, 3);
    const lang = getActiveLang();
    if (activeMode === 'campaign') {
      const secNm = lang === 'en' ? (activeSector.nameEn || activeSector.name) : activeSector.name;
      showAlert('SECTOR ' + activeSector.index + ': ' + secNm.toUpperCase(), 2.2);
    } else if (activeMode === 'daily') {
      showAlert((lang === 'en' ? 'DAILY CHALLENGE ' : 'DESAFÍO DIARIO ') + dailyChallengeInfo.code, 2.2);
    }
  }

  function renderPauseBuildUI() {
    if (!pauseBuildChipsEl) return;
    const lang = getActiveLang();
    const isEn = lang === 'en';
    const summary = Logic.getBuildSummary(upgradeLevels, ownedEvolutions, lang);
    pauseBuildChipsEl.innerHTML = '';

    for (let ei = 0; ei < summary.evolutions.length; ei++) {
      const evo = summary.evolutions[ei];
      const chip = document.createElement('span');
      chip.className = 'build-chip is-evo';
      chip.innerHTML = '<span>★ ' + evo.name + '</span>';
      pauseBuildChipsEl.appendChild(chip);
    }
    for (let ui = 0; ui < summary.upgrades.length; ui++) {
      const u = summary.upgrades[ui];
      const chip = document.createElement('span');
      chip.className = 'build-chip';
      chip.style.borderColor = u.color + '66';
      chip.innerHTML =
        '<span style="color:' + u.color + ';">' + u.name + '</span>' +
        '<span class="build-chip-lv">' + t('lv_short') + ' ' + u.level + '/' + u.maxLevel + '</span>';
      pauseBuildChipsEl.appendChild(chip);
    }
    if (summary.evolutions.length === 0 && summary.upgrades.length === 0) {
      const empty = document.createElement('span');
      empty.style.fontSize = '11px';
      empty.style.color = 'var(--text-muted)';
      empty.textContent = t('pause_build_empty');
      pauseBuildChipsEl.appendChild(empty);
    }

    if (pauseEvoHintEl) {
      const codex = Logic.getEvolutionCodex(upgradeLevels, ownedEvolutions, lang);
      let closest = null;
      let minMissing = 99;
      for (let ci = 0; ci < codex.length; ci++) {
        const c = codex[ci];
        if (c.owned) continue;
        let missing = 0;
        for (let ri = 0; ri < c.requirements.length; ri++) {
          missing += Math.max(0, c.requirements[ri].required - c.requirements[ri].current);
        }
        if (missing < minMissing) {
          minMissing = missing;
          closest = c;
        }
      }
      if (closest) {
        const reqStr = closest.requirements.map(function (r) {
          return r.name + ' ' + r.current + '/' + r.required;
        }).join(' + ');
        pauseEvoHintEl.textContent = (isEn ? 'Next Evolution: ' : 'Próxima Evolución: ') + closest.name + ' (' + reqStr + ')';
        pauseEvoHintEl.classList.remove('hidden');
      } else {
        pauseEvoHintEl.classList.add('hidden');
      }
    }
  }

  function pauseGame() {
    if (gameState !== 'playing') return;
    clearAllInputs();
    SoundFX.setMusicDucked(true);
    pauseTimeEl.textContent = Logic.formatTime(elapsedTime);
    pauseKillsEl.textContent = String(kills);
    pauseLevelEl.textContent = String(player.level);
    if (btnHapticsPause) {
      btnHapticsPause.textContent = t('haptics_pause') + (metaState.hapticsEnabled ? t('yes') : t('no'));
    }
    if (btnOneHandPause) {
      btnOneHandPause.textContent = t('onehand_pause') + (metaState.oneHandAssist ? t('yes') : t('no'));
    }
    syncGfxButtonsUI();
    renderPauseBuildUI();
    updateVolumeUI();
    pauseScreenEl.classList.remove('hidden');
    setBodyState('paused');
  }

  function resumeGame() {
    if (gameState !== 'paused') return;
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    clearAllInputs();
    SoundFX.setMusicDucked(false);
    pauseScreenEl.classList.add('hidden');
    setBodyState('playing');
  }

  function returnToTitle() {
    clearAllInputs();
    if (rouletteState.timerId) {
      window.clearInterval(rouletteState.timerId);
      rouletteState.timerId = null;
    }
    roulettePausedSpin = false;
    rouletteState.open = false;
    SoundFX.stopMusic();
    syncAmbienceNow('title');
    hudEl.classList.add('hidden');
    pauseScreenEl.classList.add('hidden');
    levelupScreenEl.classList.add('hidden');
    if (rouletteScreenEl) rouletteScreenEl.classList.add('hidden');
    gameoverScreenEl.classList.add('hidden');
    titleScreenEl.classList.remove('hidden');
    syncTitleBestUI();
    syncMetaUI();
    setBodyState('title');
  }

  let levelupReadyAt = 0;

  function renderUpgradeDraftCards() {
    const lang = getActiveLang();
    upgradeCardsEl.innerHTML = '';
    for (let i = 0; i < pendingChoices.length; i++) {
      const c = pendingChoices[i];
      const preview = Logic.getUpgradeImpactPreview(c.id, stats, upgradeLevels, lang);
      const btn = document.createElement('button');
      btn.type = 'button';
      let cardCls = 'upgrade-card';
      if (c.isEvolution) cardCls += ' is-evolution';
      else if (preview.roleKind === 'new') cardCls += ' is-new-weapon';
      else if (preview.roleKind === 'max') cardCls += ' is-max-rank';
      btn.className = cardCls;
      btn.dataset.upgradeId = c.id;
      const tierLabel = c.isEvolution
        ? (lang === 'en' ? 'EVOLUTION' : 'EVOLUCIÓN')
        : (c.currentLevel > 0 ? (t('lv_short') + ' ' + c.currentLevel + '→' + c.nextLevel) : (t('lv_short') + ' 1'));
      let pipsHtml = '';
      if (!c.isEvolution && c.maxLevel <= 6) {
        pipsHtml = '<span class="upgrade-pips" style="color:' + c.color + ';">';
        for (let p = 1; p <= c.maxLevel; p++) {
          const pCls = p <= c.currentLevel ? ' filled' : (p === c.nextLevel ? ' next' : '');
          pipsHtml += '<span class="upgrade-pip' + pCls + '"></span>';
        }
        pipsHtml += '</span>';
      }
      const roleHtml = preview.roleTag
        ? '<span class="upgrade-role-tag ' + preview.roleKind + '">' + preview.roleTag + '</span>'
        : '';
      const deltaHtml = preview.deltaLabel
        ? '<span class="upgrade-delta-pill">' + preview.deltaLabel + '</span>'
        : '';
      const synergy = !c.isEvolution
        ? Logic.getUpgradeSynergyHint(c.id, upgradeLevels, ownedEvolutions, lang)
        : null;
      const synergyHtml = synergy
        ? '<div class="upgrade-synergy' + (synergy.pairWillBeReady ? ' ready' : '') + '">★ ' + synergy.text + '</div>'
        : '';
      btn.innerHTML =
        '<div class="upgrade-icon-box" style="border-color:' + c.color + '66;">' +
        getUpgradeIconSvg(c.icon, c.color) +
        '</div>' +
        '<div class="upgrade-body">' +
          '<div class="upgrade-top">' +
            '<span class="upgrade-name">' + c.name + '</span>' +
            '<span class="upgrade-tier-wrap">' + pipsHtml + '<span class="upgrade-tier" style="color:' + c.color + ';">' + tierLabel + '</span></span>' +
          '</div>' +
          '<div class="upgrade-desc">' + c.description + '</div>' +
          '<div class="upgrade-impact-row">' + roleHtml + deltaHtml + '</div>' +
          synergyHtml +
        '</div>';
      btn.addEventListener('click', function () {
        selectUpgrade(c.id);
      });
      btn.addEventListener('pointermove', function (ev) {
        if (ev.pointerType === 'touch' || !btn.style || !btn.style.setProperty) return;
        const rect = btn.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const py = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
        btn.style.setProperty('--holo-x', (px * 100).toFixed(1) + '%');
        btn.style.setProperty('--holo-y', (py * 100).toFixed(1) + '%');
        btn.style.setProperty('--tilt-x', ((0.5 - py) * 6).toFixed(2) + 'deg');
        btn.style.setProperty('--tilt-y', ((px - 0.5) * 6).toFixed(2) + 'deg');
      });
      btn.addEventListener('pointerleave', function () {
        if (!btn.style || !btn.style.setProperty) return;
        btn.style.setProperty('--holo-x', '50%');
        btn.style.setProperty('--holo-y', '20%');
        btn.style.setProperty('--tilt-x', '0deg');
        btn.style.setProperty('--tilt-y', '0deg');
      });
      upgradeCardsEl.appendChild(btn);
    }

    if (stats.rerollsLeft > 0) {
      rerollRowEl.classList.remove('hidden');
      btnReroll.textContent = (lang === 'en' ? 'Re-roll cards (' : 'Re-roll cartas (') + stats.rerollsLeft + ')';
    } else {
      rerollRowEl.classList.add('hidden');
    }
  }

  function openLevelUpDraft(fromBeaconChest) {
    clearAllInputs();
    levelupReadyAt = performance.now() + 320;
    SoundFX.setMusicDucked(true);
    SoundFX.levelUp();
    const lang = getActiveLang();
    pendingChoices = Logic.rollUpgradeChoices(upgradeLevels, runRng, ownedEvolutions, lang);
    levelupKickerEl.textContent = fromBeaconChest
      ? (lang === 'en' ? 'EVOLUTION CHEST' : 'COFRE DE EVOLUCIÓN')
      : (lang === 'en' ? ('LEVEL ' + player.level + ' REACHED') : ('NIVEL ' + player.level + ' ALCANZADO'));
    if (levelupSubtitleEl) {
      const hasEvo = pendingChoices.some(function (c) { return c.isEvolution; });
      levelupSubtitleEl.textContent = hasEvo ? t('levelup_sub_evo') : t('levelup_sub');
    }
    renderUpgradeDraftCards();
    levelupScreenEl.classList.remove('hidden');
    setBodyState('levelup');
  }

  function openChestRoulette(fromBeacon) {
    if (gameState !== 'playing' || !rouletteScreenEl) return;
    clearAllInputs();
    SoundFX.setMusicDucked(true);
    SoundFX.victory();
    Haptics.overload();

    const lang = getActiveLang();
    const roll = Logic.rollChestRoulette(upgradeLevels, ownedEvolutions, runRng, lang);
    rouletteState.open = true;
    rouletteState.result = roll;
    rouletteState.step = 0;

    if (rouletteKickerEl) {
      rouletteKickerEl.textContent = fromBeacon
        ? (lang === 'en' ? 'SUPPLY BEACON CHEST' : 'COFRE DE BALIZA')
        : t('roulette_kicker');
    }
    if (rouletteTierBadgeEl) {
      rouletteTierBadgeEl.textContent = lang === 'en' ? 'SPINNING...' : 'GIRANDO...';
      rouletteTierBadgeEl.classList.remove('jackpot');
    }
    if (rouletteSlotWindowEl) rouletteSlotWindowEl.classList.remove('hidden');
    if (rouletteRewardsListEl) {
      rouletteRewardsListEl.innerHTML = '';
      rouletteRewardsListEl.classList.add('hidden');
    }
    if (btnRouletteClaim) btnRouletteClaim.classList.add('hidden');

    rouletteScreenEl.classList.remove('hidden');
    setBodyState('levelup');
    roulettePausedSpin = false;
    startRouletteInterval(roll, lang);
  }

  function startRouletteInterval(roll, lang) {
    if (rouletteState.timerId) {
      window.clearInterval(rouletteState.timerId);
      rouletteState.timerId = null;
    }
    if (!rouletteState.open || !roll || ytSystemPaused) return;
    const spinPool = Logic.UPGRADE_CATALOG.concat(Logic.EVOLUTION_CATALOG);
    const totalTicks = 12;
    rouletteState.timerId = window.setInterval(function () {
      if (ytSystemPaused || !rouletteState.open) return;
      rouletteState.step += 1;
      const pick = spinPool[rouletteState.step % spinPool.length];
      if (rouletteSlotIconEl) rouletteSlotIconEl.innerHTML = getUpgradeIconSvg(pick.icon, pick.color);
      if (rouletteSlotNameEl) rouletteSlotNameEl.textContent = lang === 'en' ? (pick.nameEn || pick.name) : pick.name;
      SoundFX.gem();
      if (rouletteState.step >= totalTicks) {
        window.clearInterval(rouletteState.timerId);
        rouletteState.timerId = null;
        revealChestRouletteResults(roll, lang);
      }
    }, 95);
  }

  function resumeRouletteSpin() {
    if (!rouletteState.open || !rouletteState.result) return;
    if (rouletteState.step >= 12) {
      revealChestRouletteResults(rouletteState.result, getActiveLang());
      return;
    }
    startRouletteInterval(rouletteState.result, getActiveLang());
  }

  function revealChestRouletteResults(roll, lang) {
    if (!roll) return;
    SoundFX.levelUp();
    Haptics.ultimate();
    if (rouletteTierBadgeEl) {
      const tierLabel = roll.tier === 'jackpot'
        ? (lang === 'en' ? 'JACKPOT x5!' : '¡JACKPOT x5!')
        : (roll.tier === 'triple'
          ? (lang === 'en' ? 'TRIPLE LOOT x3!' : '¡TRIPLE BOTÍN x3!')
          : (lang === 'en' ? 'ORBITAL LOOT x1' : 'BOTÍN ORBITAL x1'));
      rouletteTierBadgeEl.textContent = tierLabel;
      rouletteTierBadgeEl.classList.toggle('jackpot', roll.tier === 'jackpot' || roll.tier === 'triple');
    }
    const lead = roll.rewards[0];
    if (lead && rouletteSlotIconEl && rouletteSlotNameEl) {
      rouletteSlotIconEl.innerHTML = getUpgradeIconSvg(lead.icon, lead.color);
      rouletteSlotNameEl.textContent = lead.name;
    }
    if (rouletteRewardsListEl) {
      rouletteRewardsListEl.innerHTML = '';
      for (let i = 0; i < roll.rewards.length; i++) {
        const rw = roll.rewards[i];
        const chip = document.createElement('div');
        chip.className = 'roulette-reward-chip' + (rw.isEvolution ? ' evo' : '');
        chip.innerHTML =
          '<div class="upgrade-icon-box" style="width:34px;height:34px;border-color:' + rw.color + '66;">' +
            getUpgradeIconSvg(rw.icon, rw.color) +
          '</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div class="roulette-reward-title">' + rw.name + (rw.isEvolution ? ' ★' : '') + '</div>' +
            '<div class="roulette-reward-desc">' + rw.description + '</div>' +
          '</div>';
        rouletteRewardsListEl.appendChild(chip);
      }
      rouletteRewardsListEl.classList.remove('hidden');
    }
    if (btnRouletteClaim) btnRouletteClaim.classList.remove('hidden');
  }

  function claimChestRoulette() {
    if (!rouletteState.open || !rouletteState.result) return;
    if (rouletteState.timerId) {
      window.clearInterval(rouletteState.timerId);
      rouletteState.timerId = null;
    }
    const rewards = rouletteState.result.rewards || [];
    let gotEvo = false;
    for (let i = 0; i < rewards.length; i++) {
      const rw = rewards[i];
      const applied = Logic.applyUpgrade(stats, upgradeLevels, rw.id, ownedEvolutions);
      stats = applied.stats;
      upgradeLevels = applied.upgradeLevels;
      ownedEvolutions = applied.ownedEvolutions || ownedEvolutions;
      if (rw.isEvolution) gotEvo = true;
      if (applied.healAmount > 0 && !stats.noHealActive) {
        player.hp = Math.min(stats.maxHp, player.hp + applied.healAmount);
      }
      if (applied.shieldGain > 0) {
        player.shield = (player.shield || 0) + applied.shieldGain;
        player.maxShield = Math.max(player.maxShield || 0, player.shield);
      }
      if (applied.ultEnergyGain > 0) {
        grantUltimateEnergy(applied.ultEnergyGain);
      }
    }
    if (stats.evoCryoAegis && !cryoAegis.ready && cryoAegis.cd <= 0) {
      cryoAegis.ready = true;
    }
    rouletteState.open = false;
    rouletteState.result = null;
    if (rouletteScreenEl) rouletteScreenEl.classList.add('hidden');
    spawnShockwave(player.x, player.y, gotEvo ? 175 : 135, '#ffd166', 0.4, 4.2);
    spawnBurst(player.x, player.y, '#ffd166', 24, 70, 220, 2.2, 4.8, 0.42);
    SoundFX.setMusicDucked(false);
    clearAllInputs();
    setBodyState('playing');
    syncHudDOM(true);
  }

  function selectUpgrade(upgradeId) {
    if (gameState !== 'levelup') return;
    if (performance.now() < levelupReadyAt) return;
    const lang = getActiveLang();
    const preview = Logic.getUpgradeImpactPreview(upgradeId, stats, upgradeLevels, lang);
    const result = Logic.applyUpgrade(stats, upgradeLevels, upgradeId, ownedEvolutions);
    stats = result.stats;
    upgradeLevels = result.upgradeLevels;
    ownedEvolutions = result.ownedEvolutions || ownedEvolutions;
    if (stats.evoCryoAegis && !cryoAegis.ready && cryoAegis.cd <= 0) {
      cryoAegis.ready = true;
    }
    const pickedEvo = upgradeId.indexOf('evo_') === 0;
    if (result.healAmount > 0 && !stats.noHealActive) {
      player.hp = Math.min(stats.maxHp, player.hp + result.healAmount);
      spawnFloatText(player.x, player.y - 18, '+' + result.healAmount + ' HP', '#22e58b', true);
    }
    if (result.shieldGain > 0) {
      player.shield = (player.shield || 0) + result.shieldGain;
      player.maxShield = Math.max(player.maxShield || 0, player.shield);
    }
    if (result.ultEnergyGain > 0) {
      grantUltimateEnergy(result.ultEnergyGain);
    }
    if (preview && preview.callout && !pickedEvo) {
      spawnFloatText(player.x, player.y - 34, preview.callout, '#38f8d4', true);
    }
    if (pickedEvo) {
      showAlert(lang === 'en' ? 'GOLDEN EVOLUTION ACTIVATED!' : '¡EVOLUCIÓN DORADA ACTIVADA!', 2.4);
      Haptics.ultimate();
    }

    // Protective repulse shockwave on resume (fair mobile survivor feel)
    spawnShockwave(player.x, player.y, pickedEvo ? 160 : 128, pickedEvo ? '#ffd166' : '#00f0ff', 0.36, 3.8);
    spawnBurst(player.x, player.y, pickedEvo ? '#ffd166' : '#00f0ff', 18, 70, 210, 2, 4.5, 0.38);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 135) {
        const push = (1 - d / 135) * (e.type === 'boss' ? 40 : 140);
        e.kx += (dx / d) * push;
        e.ky += (dy / d) * push;
      }
    }
    SoundFX.gem();
    SoundFX.setMusicDucked(false);

    levelupScreenEl.classList.add('hidden');
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
    clearAllInputs();
    setBodyState('playing');
    syncHudDOM(true);
  }

  function triggerDefeatSequence() {
    if (gameState !== 'playing') return;
    runVictory = false;
    clearAllInputs();
    SoundFX.stopMusic();
    syncAmbienceNow('gameover');
    SoundFX.gameOver();
    Haptics.boss();
    addShake(0.95);
    spawnShockwave(player.x, player.y, 145, '#ff2e7e', 0.5, 4);
    spawnBurst(player.x, player.y, '#00f0ff', 28, 60, 260, 2.5, 5.5, 0.55);
    spawnBurst(player.x, player.y, '#ff2e7e', 20, 40, 210, 2, 4.5, 0.52);
    dyingTimer = 0.52;
    setBodyState('dying');
  }

  function triggerVictorySequence() {
    if (gameState !== 'playing') return;
    runVictory = true;
    clearAllInputs();
    SoundFX.stopMusic();
    syncAmbienceNow('gameover');
    SoundFX.victory();
    Haptics.ultimate();
    spawnShockwave(player.x, player.y, 185, '#ffd166', 0.6, 5);
    spawnBurst(player.x, player.y, '#ffd166', 32, 70, 270, 2.5, 5.5, 0.6);
    dyingTimer = 0.72;
    setBodyState('dying');
  }

  function finalizeGameOver() {
    const merged = Logic.mergeBestRecord(bestRecord, {
      time: elapsedTime,
      kills: kills,
      level: player.level
    });
    bestRecord = merged.record;
    safeStorageSet(Logic.STORAGE_KEY, JSON.stringify(bestRecord));
    syncTitleBestUI();

    // Award Stellar Credits & campaign/daily progression (with Combo + Risk Modifiers multiplier!)
    const earnedCredits = Logic.calculateRunCredits({
      kills: kills,
      time: elapsedTime,
      bossesKilled: bossesKilledThisRun,
      victory: runVictory,
      sectorCreditBonus: activeSector ? activeSector.creditBonus : 90,
      mode: activeMode,
      maxCombo: comboState.maxCombo || 0,
      overdriveActivations: overdriveActivations,
      riskCreditMultiplier: activeRiskMods ? activeRiskMods.creditMultiplier : 1
    });
    metaState.credits += earnedCredits;

    let hasNextSector = false;
    if (runVictory && activeMode === 'campaign' && activeSector) {
      if (metaState.clearedSectors.indexOf(activeSector.id) === -1) {
        metaState.clearedSectors.push(activeSector.id);
      }
      if (activeSector.index < Logic.SECTOR_CATALOG.length) {
        metaState.unlockedSectorIndex = Math.max(metaState.unlockedSectorIndex, activeSector.index + 1);
        hasNextSector = true;
      }
    }
    if (activeMode === 'daily') {
      const dScore = Logic.computeDailyScore(elapsedTime, kills, player.level);
      const prev = metaState.dailyScores[dailyChallengeInfo.dateKey];
      if (!prev || dScore > prev.score) {
        metaState.dailyScores[dailyChallengeInfo.dateKey] = {
          score: dScore,
          time: Math.round(elapsedTime),
          kills: kills,
          level: player.level
        };
      }
    }
    // Apply Quick Session Missions progress & instant CR bonus
    const missionResult = Logic.applyRunToMissions(metaState, {
      slingshots: slingshotCount,
      asteroidsDestroyed: asteroidsDestroyed,
      planetOverloads: planetOverloadCount,
      perfectDodges: perfectDodgeCount,
      kills: kills,
      ultActivations: ultActivations
    });
    metaState = missionResult.meta;

    // Award Orbital Empire Empire resources (Metal, Crystal, Deuterium) + spawn Galaxy Debris Fields
    const empLoot = Logic.calculateRunEmpireLoot({
      mode: activeMode,
      sectorIndex: activeSector ? activeSector.index : 1,
      kills: kills,
      asteroidsDestroyed: asteroidsDestroyed,
      bossesKilled: bossesKilledThisRun,
      planetOverloadCount: planetOverloadCount,
      slingshotCount: slingshotCount,
      level: player.level,
      victory: runVictory
    }, metaState.empire);
    metaState.empire = Logic.normalizeEmpireState(metaState.empire);
    metaState.empire.resources.metal += empLoot.metal;
    metaState.empire.resources.crystal += empLoot.crystal;
    metaState.empire.resources.deuterium += empLoot.deuterium;
    if (runVictory && activeMode === 'defense') {
      metaState.empire.defenseClears = (metaState.empire.defenseClears || 0) + 1;
    }
    if (empLoot.debrisMetal > 0 || empLoot.debrisCrystal > 0) {
      const targetSec = activeMode === 'campaign' && activeSector ? activeSector.index : 1;
      metaState = Logic.addCombatDebris(metaState, targetSec, empLoot.debrisMetal, empLoot.debrisCrystal);
    }

    const lang = getActiveLang();
    const runScore = Logic.computeDailyScore(elapsedTime, kills, player.level);
    const report = Logic.buildDamageReport(damageLog, lang);
    const buildSummary = Logic.getBuildSummary(upgradeLevels, ownedEvolutions, lang);
    const topWeapons = report.length > 0
      ? report.slice(0, 3).map(function (r) { return r.label; })
      : buildSummary.evolutions.map(function (ev) { return '★ ' + ev.name; })
          .concat(buildSummary.upgrades.map(function (u) { return u.name; })).slice(0, 3);

    // Evaluate Achievement Neon Skin unlocks
    const skinResult = Logic.evaluateSkinUnlocks(metaState, {
      victory: runVictory,
      overdriveActivations: overdriveActivations,
      slingshots: slingshotCount,
      planetOverloads: planetOverloadCount,
      perfectDodges: perfectDodgeCount,
      maxCombo: comboState.maxCombo || 0
    });
    metaState = Logic.recordRunHistory(skinResult.meta, {
      ts: Date.now(),
      mode: activeMode,
      sectorIndex: activeSector ? activeSector.index : 1,
      victory: runVictory,
      shipId: metaState.selectedShip,
      time: Math.round(elapsedTime),
      kills: kills,
      level: player.level,
      wave: currentWave,
      score: runScore,
      topWeapons: topWeapons
    });
    saveMetaState(true);

    // Submit run score to YouTube Playables engagement API
    YTPlayables.submitScore(runScore);

    if (runVictory && activeMode === 'defense') {
      goKickerEl.textContent = lang === 'en' ? 'COLONY DEFENDED · [1:1:0]' : 'COLONIA DEFENDIDA · [1:1:0]';
      goKickerEl.classList.remove('danger');
      goHeadingEl.textContent = lang === 'en' ? 'Colony Saved!' : '¡Colonia a Salvo!';
      goWaveSummaryEl.textContent = lang === 'en' ? 'All 5 siege waves repelled' : 'Las 5 oleadas de asedio repelidas';
    } else if (runVictory) {
      const secNm = lang === 'en' ? (activeSector.nameEn || activeSector.name) : activeSector.name;
      goKickerEl.textContent = 'SECTOR ' + activeSector.index + (lang === 'en' ? ' CLEARED' : ' COMPLETADO');
      goKickerEl.classList.remove('danger');
      goHeadingEl.textContent = lang === 'en' ? 'Orbital Victory!' : '¡Victoria Orbital!';
      goWaveSummaryEl.textContent = secNm + (lang === 'en' ? ' secured' : ' liberado');
    } else {
      goKickerEl.textContent = activeMode === 'defense' && colonyState.hp <= 0
        ? (lang === 'en' ? 'COLONY FALLEN' : 'COLONIA CAÍDA')
        : (lang === 'en' ? 'CORE DESTROYED' : 'NÚCLEO DESTRUIDO');
      goKickerEl.classList.add('danger');
      goHeadingEl.textContent = lang === 'en' ? 'Run Over' : 'Fin de la partida';
      goWaveSummaryEl.textContent = activeMode === 'daily'
        ? ((lang === 'en' ? 'Daily ' : 'Desafío ') + dailyChallengeInfo.code + ' · ' + runScore + ' pts')
        : (lang === 'en' ? ('Wave ' + currentWave + ' reached') : ('Oleada ' + currentWave + ' alcanzada'));
    }

    if (empireLootBoxEl) {
      const debSec = activeMode === 'campaign' && activeSector ? activeSector.index : 1;
      empireLootBoxEl.innerHTML =
        '<span class="emp-cost-m">+' + empLoot.metal + ' M</span>' +
        '<span class="emp-cost-c">+' + empLoot.crystal + ' C</span>' +
        '<span class="emp-cost-d">+' + empLoot.deuterium + ' D</span>' +
        (empLoot.debrisMetal > 0
          ? '<span style="color:#ffd166;">☄ ' + (lang === 'en' ? 'Debris' : 'Escombros') + ' [1:1:' + debSec + ']</span>'
          : '');
      empireLootBoxEl.classList.remove('hidden');
    }

    const totalEarned = earnedCredits + missionResult.bonusCredits;
    const multSuffix = activeRiskMods && activeRiskMods.creditMultiplier > 1.01
      ? (' [x' + activeRiskMods.creditMultiplier.toFixed(2) + ']')
      : '';
    creditsEarnedBannerEl.textContent = '+' + totalEarned + multSuffix + (lang === 'en' ? ' Stellar Credits (Total: ' : ' Créditos Estelares (Total: ') + metaState.credits + ' CR)';

    if (skinUnlockBannerEl) {
      if (skinResult.newlyUnlocked.length > 0) {
        const skNames = skinResult.newlyUnlocked.map(function (sk) {
          return lang === 'en' ? sk.nameEn : sk.nameEs;
        }).join(', ');
        skinUnlockBannerEl.textContent = (lang === 'en' ? '★ NEW NEON SKIN UNLOCKED: ' : '★ NUEVA PINTURA DESBLOQUEADA: ') + skNames;
        skinUnlockBannerEl.classList.remove('hidden');
      } else {
        skinUnlockBannerEl.classList.add('hidden');
      }
    }

    if (missionsCompletedBannerEl) {
      if (missionResult.completed.length > 0) {
        const titles = missionResult.completed.map(function (m) {
          return lang === 'en' ? m.titleEn : m.titleEs;
        }).join(' · ');
        missionsCompletedBannerEl.textContent = t('missions_done_prefix') + missionResult.bonusCredits + ' CR (' + titles + ')';
        missionsCompletedBannerEl.classList.remove('hidden');
      } else {
        missionsCompletedBannerEl.classList.add('hidden');
      }
    }

    if (goBuildStripEl) {
      goBuildStripEl.innerHTML = '';
      for (let ei = 0; ei < buildSummary.evolutions.length; ei++) {
        const ev = buildSummary.evolutions[ei];
        const ch = document.createElement('span');
        ch.className = 'build-chip is-evo';
        ch.textContent = '★ ' + ev.name;
        goBuildStripEl.appendChild(ch);
      }
      for (let ui = 0; ui < buildSummary.upgrades.length; ui++) {
        const up = buildSummary.upgrades[ui];
        const ch = document.createElement('span');
        ch.className = 'build-chip';
        ch.style.borderColor = up.color + '66';
        ch.innerHTML = '<span style="color:' + up.color + ';">' + up.name + '</span><span class="build-chip-lv">' + t('lv_short') + ' ' + up.level + '</span>';
        goBuildStripEl.appendChild(ch);
      }
      goBuildStripEl.classList.toggle('hidden', buildSummary.evolutions.length === 0 && buildSummary.upgrades.length === 0);
    }

    // Render Weapon Damage Breakdown bar chart
    if (damageReportBoxEl && dmgReportBarsEl) {
      if (report.length > 0) {
        dmgReportBarsEl.innerHTML = '';
        for (let di = 0; di < report.length; di++) {
          const row = document.createElement('div');
          row.className = 'dmg-bar-row';
          row.innerHTML =
            '<span class="dmg-bar-label">' + report[di].label + '</span>' +
            '<div class="dmg-bar-track"><div class="dmg-bar-fill" style="width:' + Math.max(4, report[di].pct) + '%;background:' + report[di].color + ';"></div></div>' +
            '<span class="dmg-bar-pct">' + report[di].pct + '%</span>';
          dmgReportBarsEl.appendChild(row);
        }
        damageReportBoxEl.classList.remove('hidden');
      } else {
        damageReportBoxEl.classList.add('hidden');
      }
    }

    btnNextSector.classList.toggle('hidden', !hasNextSector);
    goTimeEl.textContent = Logic.formatTime(elapsedTime);
    goKillsEl.textContent = String(kills);
    goLevelEl.textContent = String(player.level);
    goBestTimeEl.textContent = Logic.formatTime(bestRecord.bestTime);
    goBestKillsEl.textContent = String(bestRecord.bestKills);

    if (merged.isNewBest && (elapsedTime >= 3 || kills > 0)) {
      newRecordBannerEl.classList.remove('hidden');
    } else {
      newRecordBannerEl.classList.add('hidden');
    }

    gameoverScreenEl.classList.remove('hidden');
    setBodyState('gameover');
  }

  btnPlay.addEventListener('click', startNewRun);
  btnRetry.addEventListener('click', startNewRun);
  btnNextSector.addEventListener('click', function () {
    if (activeSector && activeSector.index < Logic.SECTOR_CATALOG.length) {
      metaState.selectedSectorIndex = activeSector.index + 1;
      saveMetaState();
    }
    startNewRun();
  });
  btnHangarOver.addEventListener('click', function () {
    returnToTitle();
    openHangarModal('ships');
  });
  if (btnEmpireOver) {
    btnEmpireOver.addEventListener('click', function () {
      returnToTitle();
      openEmpireModal('colony');
    });
  }
  btnPause.addEventListener('click', function (e) {
    e.currentTarget.blur();
    pauseGame();
  });
  btnResume.addEventListener('click', resumeGame);
  btnHapticsPause.addEventListener('click', function () {
    metaState.hapticsEnabled = !metaState.hapticsEnabled;
    saveMetaState();
    if (metaState.hapticsEnabled) Haptics.crit();
  });
  btnRestartPause.addEventListener('click', startNewRun);
  btnHomePause.addEventListener('click', returnToTitle);
  btnHomeOver.addEventListener('click', returnToTitle);
  btnMuteTitle.addEventListener('click', function (e) {
    e.currentTarget.blur();
    toggleMute();
    syncMetaUI();
  });

  function bindInstantActionButton(btn, actionFn) {
    if (!btn) return;
    btn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      SoundFX.unlock();
      if (btn.disabled) return;
      if (btn.blur) btn.blur();
      btn._lastPointerFire = performance.now();
      actionFn();
    });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
      if (performance.now() - (btn._lastPointerFire || 0) < 420) return;
      actionFn();
    });
  }

  bindInstantActionButton(btnMuteHud, function () {
    toggleMute();
    syncMetaUI();
  });

  bindInstantActionButton(btnDash, function () {
    triggerDash();
  });

  bindInstantActionButton(btnAutoHud, function () {
    metaState.oneHandAssist = !metaState.oneHandAssist;
    SoundFX.gem();
    Haptics.crit();
    const lang = getActiveLang();
    showAlert(
      metaState.oneHandAssist
        ? (lang === 'en' ? '1-HAND AUTO ASSIST: ON' : 'ASISTENCIA 1 MANO: ACTIVADA')
        : (lang === 'en' ? '1-HAND AUTO ASSIST: OFF' : 'ASISTENCIA 1 MANO: DESACTIVADA'),
      1.5
    );
    saveMetaState(false);
  });

  function bindVolumeSlider(el, kind) {
    if (!el) return;
    el.addEventListener('input', function () {
      const val = Math.max(0, Math.min(1, Number(el.value) / 100));
      if (kind === 'music') metaState.musicVolume = val;
      else metaState.sfxVolume = val;
      updateVolumeUI();
    });
    el.addEventListener('change', function () {
      saveMetaState(false);
    });
  }
  bindVolumeSlider(rangeMusicVol, 'music');
  bindVolumeSlider(rangeSfxVol, 'sfx');
  bindVolumeSlider(rangeMusicPause, 'music');
  bindVolumeSlider(rangeSfxPause, 'sfx');

  btnReroll.addEventListener('click', function () {
    if (gameState !== 'levelup' || stats.rerollsLeft <= 0) return;
    stats.rerollsLeft -= 1;
    SoundFX.gem();
    Haptics.crit();
    pendingChoices = Logic.rollUpgradeChoices(upgradeLevels, runRng, ownedEvolutions, getActiveLang());
    renderUpgradeDraftCards();
  });

  if (btnRouletteClaim) {
    btnRouletteClaim.addEventListener('click', claimChestRoulette);
  }

  riskChipEls.forEach(function (chip) {
    chip.addEventListener('click', function () {
      SoundFX.unlock();
      const id = chip.dataset.riskId;
      const list = Array.isArray(metaState.riskModifiers) ? metaState.riskModifiers.slice() : [];
      const idx = list.indexOf(id);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(id);
      metaState.riskModifiers = list;
      SoundFX.gem();
      saveMetaState();
    });
  });

  if (btnToggleOneHand) {
    btnToggleOneHand.addEventListener('click', function () {
      metaState.oneHandAssist = !metaState.oneHandAssist;
      SoundFX.gem();
      saveMetaState();
    });
  }
  if (btnOneHandPause) {
    btnOneHandPause.addEventListener('click', function () {
      metaState.oneHandAssist = !metaState.oneHandAssist;
      SoundFX.gem();
      saveMetaState();
    });
  }
  function cycleGfxQualityMode() {
    const order = ['auto', 'ultra', 'high', 'classic'];
    const cur = Logic.normalizeGfxQuality(metaState.gfxQuality);
    const next = order[(order.indexOf(cur) + 1) % order.length];
    metaState.gfxQuality = next;
    SoundFX.gem();
    saveMetaState();
  }
  if (btnToggleGfx) btnToggleGfx.addEventListener('click', cycleGfxQualityMode);
  if (btnGfxPause) btnGfxPause.addEventListener('click', cycleGfxQualityMode);

  // Title Mode Switcher, Sector Carousel, Hangar & Daily Leaderboard handlers
  modeTabEls.forEach(function (tab) {
    tab.addEventListener('click', function () {
      SoundFX.unlock();
      metaState.selectedMode = tab.dataset.mode;
      saveMetaState();
    });
  });

  btnSectorPrev.addEventListener('click', function () {
    metaState.selectedSectorIndex = Math.max(1, (metaState.selectedSectorIndex || 1) - 1);
    saveMetaState();
  });
  btnSectorNext.addEventListener('click', function () {
    metaState.selectedSectorIndex = Math.min(Logic.SECTOR_CATALOG.length, (metaState.selectedSectorIndex || 1) + 1);
    saveMetaState();
  });

  btnOpenHangar.addEventListener('click', function () {
    SoundFX.unlock();
    openHangarModal('ships');
  });
  if (btnOpenEmpire) {
    btnOpenEmpire.addEventListener('click', function () {
      SoundFX.unlock();
      openEmpireModal('colony');
    });
  }
  if (btnEmpireHelp) {
    btnEmpireHelp.addEventListener('click', function () {
      SoundFX.unlock();
      if (empireModal.tutorialOpen) {
        closeEmpireTutorial(false);
      } else {
        const steps = Logic.EMPIRE_TUTORIAL_STEPS || [];
        const curIdx = steps.findIndex(function (s) { return s.tab === empireModal.tab; });
        setEmpireTutorialStep(curIdx !== -1 ? curIdx : 0);
      }
    });
  }
  if (btnCloseEmpire) {
    btnCloseEmpire.addEventListener('click', closeEmpireModal);
  }
  empTabEls.forEach(function (tab) {
    tab.addEventListener('click', function () {
      switchEmpireTab(tab.dataset.etab);
    });
  });
  btnOpenOptions.addEventListener('click', function () {
    SoundFX.unlock();
    openHangarModal('options');
  });
  btnCloseHangar.addEventListener('click', closeHangarModal);
  hangarTabEls.forEach(function (tab) {
    tab.addEventListener('click', function () {
      switchHangarTab(tab.dataset.htab);
    });
  });
  btnShipPrev.addEventListener('click', function () {
    hangar3D.previewShipIndex = (hangar3D.previewShipIndex - 1 + Logic.SHIP_CATALOG.length) % Logic.SHIP_CATALOG.length;
    renderHangarUI();
  });
  btnShipNext.addEventListener('click', function () {
    hangar3D.previewShipIndex = (hangar3D.previewShipIndex + 1) % Logic.SHIP_CATALOG.length;
    renderHangarUI();
  });
  btnShipAction.addEventListener('click', function () {
    const ship = Logic.SHIP_CATALOG[hangar3D.previewShipIndex];
    if (!ship) return;
    const res = Logic.unlockShip(metaState, ship.id);
    if (res.ok) {
      metaState = res.meta;
      SoundFX.levelUp();
      Haptics.crit();
      saveMetaState();
    }
  });
  if (btnTitleMissions) {
    btnTitleMissions.addEventListener('click', function () {
      SoundFX.unlock();
      openHangarModal('missions');
    });
  }
  if (btnToggleLang) {
    btnToggleLang.addEventListener('click', function () {
      const nextLang = getActiveLang() === 'es' ? 'en' : 'es';
      metaState.language = nextLang;
      saveMetaState();
    });
  }
  btnToggleHaptics.addEventListener('click', function () {
    metaState.hapticsEnabled = !metaState.hapticsEnabled;
    saveMetaState();
    if (metaState.hapticsEnabled) Haptics.crit();
  });
  btnToggleSoundOpt.addEventListener('click', function () {
    toggleMute();
    syncMetaUI();
  });

  if (hangarViewportEl) {
    hangarViewportEl.addEventListener('pointerdown', function (e) {
      hangar3D.dragging = true;
      hangar3D.lastX = e.clientX;
      hangar3D.lastY = e.clientY;
    });
    window.addEventListener('pointermove', function (e) {
      if (!hangar3D.dragging) return;
      hangar3D.yaw += (e.clientX - hangar3D.lastX) * 0.015;
      hangar3D.pitch = Math.max(-0.9, Math.min(0.95, hangar3D.pitch + (e.clientY - hangar3D.lastY) * 0.012));
      hangar3D.lastX = e.clientX;
      hangar3D.lastY = e.clientY;
    });
    window.addEventListener('pointerup', function () {
      hangar3D.dragging = false;
    });
  }

  btnOpenDailyLb.addEventListener('click', function () {
    SoundFX.unlock();
    openDailyModal();
  });
  btnCloseDaily.addEventListener('click', closeDailyModal);
  btnPlayDailyModal.addEventListener('click', function () {
    metaState.selectedMode = 'daily';
    saveMetaState();
    startNewRun();
  });

  if (ultBarEl) {
    ultBarEl.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      SoundFX.unlock();
    });
  }

  ['nova', 'storm', 'beam'].forEach(function (ultId) {
    bindInstantActionButton(ultBtnMap[ultId], function () {
      activateUltimate(ultId);
    });
  });

  syncMetaUI();

  /* =====================================================================
   * 9. ENTITY SPAWNING & COMBAT MECHANICS
   * =================================================================== */
  function addShake(amount) {
    camera.shakeTrauma = Math.min(1, camera.shakeTrauma + amount);
  }

  function getEquippedShip() {
    let base = Logic.SHIP_CATALOG[0];
    for (let i = 0; i < Logic.SHIP_CATALOG.length; i++) {
      if (Logic.SHIP_CATALOG[i].id === metaState.selectedShip) {
        base = Logic.SHIP_CATALOG[i];
        break;
      }
    }
    return Logic.getEffectiveShipPalette(base, metaState.selectedSkin);
  }

  function spawnAsteroidAt(x, y, isExplosive) {
    const radius = isExplosive ? (18 + Math.random() * 5) : (19 + Math.random() * 7);
    const verts = [];
    const sides = 7 + Math.floor(Math.random() * 3);
    for (let i = 0; i < sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const jitter = 0.78 + Math.random() * 0.34;
      verts.push({ a: ang, r: radius * jitter });
    }
    const maxHp = isExplosive ? 38 : 54;
    asteroids.push({
      x: x,
      y: y,
      radius: radius,
      hp: maxHp,
      maxHp: maxHp,
      isExplosive: Boolean(isExplosive),
      verts: verts,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.45,
      hitFlash: 0
    });
  }

  function damageAsteroid(ast, dmg) {
    if (!ast || ast.hp <= 0) return;
    ast.hp -= dmg;
    ast.hitFlash = 0.08;
    spawnBurst(ast.x, ast.y, ast.isExplosive ? '#ff9e2c' : '#8da5cc', 4, 30, 95, 1.5, 2.8, 0.2);

    if (ast.hp <= 0) {
      asteroidsDestroyed += 1;
      SoundFX.asteroidBreak(worldToPan(ast.x));
      Haptics.crit();
      addShake(ast.isExplosive ? 0.42 : 0.18);
      if (fracturePool) {
        fracturePool.spawn(ast.x, ast.y, ast.radius, ast.isExplosive ? '#ff9e2c' : '#9bb4d8', 6, ast.rotation, true);
      }

      if (ast.isExplosive) {
        const blastR = 104;
        const blastDmg = Math.round(48 + stats.damage * 1.9);
        spawnShockwave(ast.x, ast.y, blastR, '#ff7b29', 0.36, 4.2);
        spawnShockwave(ast.x, ast.y, blastR * 0.65, '#ffd166', 0.25, 2.4);
        spawnBurst(ast.x, ast.y, '#ff7b29', 20, 60, 220, 2.2, 4.8, 0.42);
        spawnFloatText(ast.x, ast.y - 16, getActiveLang() === 'en' ? 'CHAIN!' : '¡CADENA!', '#ffd166', true);

        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const dx = e.x - ast.x;
          const dy = e.y - ast.y;
          const d = Math.hypot(dx, dy);
          if (d <= blastR + e.radius) {
            damageEnemy(e, blastDmg, d > 0.1 ? dx / d : 1, d > 0.1 ? dy / d : 0, 210, false, false);
          }
        }
        // Chain reaction into nearby asteroids
        for (let k = 0; k < asteroids.length; k++) {
          const other = asteroids[k];
          if (other === ast || other.hp <= 0) continue;
          if (Math.hypot(other.x - ast.x, other.y - ast.y) <= blastR + other.radius) {
            damageAsteroid(other, 60);
          }
        }
      } else {
        spawnShockwave(ast.x, ast.y, 44, '#22e8ff', 0.24, 2.2);
        spawnBurst(ast.x, ast.y, '#9bb4d8', 12, 40, 145, 2, 3.8, 0.34);
        for (let g = 0; g < 3; g++) {
          const a = (g / 3) * Math.PI * 2 + Math.random() * 0.4;
          spawnGem(ast.x + Math.cos(a) * 10, ast.y + Math.sin(a) * 10, 4, '#38ff8c', 5.5);
        }
        grantUltimateEnergy(18);
        spawnFloatText(ast.x, ast.y - 14, getActiveLang() === 'en' ? '+ENERGY' : '+ENERGÍA', '#22e8ff', false);
      }
    }
  }

  function triggerPlanetOverload(planet) {
    if (!planet) return;
    const dur = stats.planetOverloadDuration || Logic.PLANET_OVERLOAD_DURATION || 8.0;
    planetOverloads[planet.id] = {
      timer: dur,
      max: dur,
      tickCd: 0.18,
      planet: planet
    };
    planetKillCounts[planet.id] = 0;
    planetOverloadCount += 1;
    SoundFX.overload();
    Haptics.overload();
    addShake(0.45);
    triggerFxChroma(0.5, 0.045);
    spawnShockwave(planet.x, planet.y, planet.auraRadius * 1.25, '#ffd166', 0.42, 4.5);
    spawnBurst(planet.x, planet.y, planet.accent, 22, 65, 210, 2.2, 4.6, 0.42);
    const isEnOv = getActiveLang() === 'en';
    const labelMap = isEnOv ? {
      thermal: 'VOLCANIC OVERLOAD!',
      cryo: 'GLACIAL OVERLOAD!',
      ion: 'IONIC EMP OVERLOAD!',
      gravity: 'GRAVITY SINGULARITY!'
    } : {
      thermal: '¡SOBRECARGA VOLCÁNICA!',
      cryo: '¡SOBRECARGA GLACIAL!',
      ion: '¡SOBRECARGA IÓNICA EMP!',
      gravity: '¡SINGULARIDAD GRAVITATORIA!'
    };
    showAlert(labelMap[planet.type] || (isEnOv ? 'PLANETARY OVERLOAD!' : '¡SOBRECARGA PLANETARIA!'), 2.2);
    spawnFloatText(planet.x, planet.y - planet.coreRadius - 14, isEnOv ? 'OVERLOAD 8s' : 'SOBRECARGA 8s', '#ffd166', true);
  }

  function isOnScreen(x, y, marginX, marginY) {
    return Math.abs(x - camera.x) <= viewW * (marginX || 0.50) &&
      Math.abs(y - camera.y) <= viewH * (marginY || 0.48);
  }

  function getTargetableEnemies() {
    const out = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.hp <= 0) continue;
      if (e.type === 'boss' && e.bossIntroTimer > 0) continue;
      if (!isOnScreen(e.x, e.y, 0.50, 0.48)) continue;
      out.push(e);
    }
    return out;
  }

  function spawnEnemyAtEdge(type, hpScale, speedScale, fixedAngle, opts) {
    const options = opts || {};
    const angle = typeof fixedAngle === 'number' ? fixedAngle : Math.random() * Math.PI * 2;
    const halfDiag = typeof options.spawnDist === 'number'
      ? options.spawnDist
      : (Math.hypot(viewW * 0.52, viewH * 0.52) + 46);
    let x = player.x + Math.cos(angle) * halfDiag;
    let y = player.y + Math.sin(angle) * halfDiag;

    let baseHp = 26;
    let speed = 82;
    let radius = 12;
    let damage = 11;
    let xpValue = 4;
    let color = '#ff2e7e';
    let kbResist = 1;

    if (type === 'tank') {
      baseHp = 96;
      speed = 46;
      radius = 19;
      damage = 19;
      xpValue = 10;
      color = '#ff9f1c';
      kbResist = 0.28;
    } else if (type === 'shooter') {
      baseHp = 48;
      speed = 68;
      radius = 13.5;
      damage = 13;
      xpValue = 7;
      color = '#c06cff';
      kbResist = 0.72;
    } else if (type === 'charger') {
      baseHp = 58;
      speed = 76;
      radius = 14;
      damage = 18;
      xpValue = 8;
      color = '#9dff1a';
      kbResist = 0.45;
    } else if (type === 'boss') {
      bossCount += 1;
      baseHp = options.isSectorBoss
        ? (1650 + (activeSector.index - 1) * 750)
        : (1450 + (bossCount - 1) * 850);
      speed = 58;
      radius = 31;
      damage = 24;
      xpValue = 45;
      color = options.isSectorBoss ? (activeSector.accent || '#ff2957') : '#ff2957';
      kbResist = 0.08;
      x = player.x + (Math.random() - 0.5) * 70;
      y = player.y - viewH * 0.46;
    }

    const maxHp = Math.round(baseHp * hpScale);
    const lang = getActiveLang();
    const bossName = type === 'boss'
      ? (options.isSectorBoss
        ? (lang === 'en' ? (activeSector.bossNameEn || activeSector.bossName) : activeSector.bossName)
        : ((lang === 'en' ? 'ALPHA CORE MK-' : 'NÚCLEO ALFA MK-') + bossCount))
      : '';
    let shieldNodes = null;
    if (type === 'boss') {
      const nodeHp = Math.max(120, Math.round(maxHp * 0.14));
      shieldNodes = [0, 1, 2, 3].map(function (idx) {
        return {
          angleOffset: (idx / 4) * Math.PI * 2,
          hp: nodeHp,
          maxHp: nodeHp,
          flash: 0
        };
      });
    }
    enemies.push({
      id: nextEnemyId++,
      type: type,
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      kx: 0,
      ky: 0,
      radius: radius,
      hp: maxHp,
      maxHp: maxHp,
      speed: speed * speedScale,
      damage: damage,
      xpValue: xpValue,
      color: color,
      kbResist: kbResist,
      hitFlash: 0,
      orbHitCd: 0,
      contactCd: 0,
      freezeTimer: 0,
      dead: false,
      seed: Math.random() * Math.PI * 2,
      flankSign: Math.random() < 0.5 ? 1 : -1,
      angle: angle + Math.PI,
      aiState: 'move',
      aiTimer: 1.4 + Math.random() * 1.4,
      aimAngle: 0,
      bossTier: type === 'boss' ? bossCount : 0,
      bossPhase: 1,
      bossPatternToggle: 0,
      bossIntroTimer: type === 'boss' ? 1.6 : 0,
      bossTargetOffsetY: type === 'boss' ? (-viewH * 0.24) : 0,
      isSectorBoss: Boolean(options.isSectorBoss),
      bossName: bossName,
      bossMesh: type === 'boss' ? ((options.isSectorBoss && activeSector && activeSector.bossMesh) || 'octahedron') : null,
      shieldAngle: 0,
      shieldNodes: shieldNodes,
      shieldRipples: type === 'boss' ? [] : null
    });

    if (type === 'boss') {
      SoundFX.bossWarn();
      Haptics.boss();
      addShake(0.45);
      spawnShockwave(x, y, 110, color, 0.45, 4);
      showAlert((lang === 'en' ? 'WARNING: ' : '¡ALERTA: ') + bossName + '!', 2.6);
    }
  }

  function countActiveTelegraphs() {
    let n = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].aiState === 'telegraph') n++;
    }
    return n;
  }

  function grantUltimateEnergy(amount) {
    if (gameState !== 'playing' || amount <= 0) return;
    const res = Logic.addUltimateEnergy(ultimateState, amount, stats.ultimateChargeRate);
    ultimateState = res.state;
    if (res.chargesGained > 0) {
      SoundFX.chargeReady(ultimateState.charges);
      const col = ultimateState.charges >= 3 ? '#ff9e2c' : (ultimateState.charges === 2 ? '#c06cff' : '#22e8ff');
      const msg = ultimateState.charges >= 3 ? 'ULTIMATE MÁX!' : ('+1 CARGA (' + ultimateState.charges + '/3)');
      spawnFloatText(player.x, player.y - 28, msg, col, true);
      spawnShockwave(player.x, player.y, 44 + ultimateState.charges * 10, col, 0.28, 2.2);
    }
  }

  function buildLightningPath(x1, y1, x2, y2) {
    const pts = [{ x: x1, y: y1 }];
    const segs = 5;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (Math.random() - 0.5) * Math.min(36, len * 0.22);
      pts.push({
        x: x1 + dx * t + nx * jitter,
        y: y1 + dy * t + ny * jitter
      });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  function checkOverloadPlanetsNear(cx, cy, reach) {
    for (let i = 0; i < visiblePlanets.length; i++) {
      const pl = visiblePlanets[i];
      if (planetOverloads[pl.id]) continue;
      const d = Math.hypot(cx - pl.x, cy - pl.y);
      if (d <= pl.auraRadius + (reach || 0)) {
        triggerPlanetOverload(pl);
      }
    }
  }

  function activateUltimate(skillId) {
    if (gameState !== 'playing') return false;
    const consumed = Logic.consumeUltimateCharge(ultimateState, skillId);
    if (!consumed.activated) return false;
    if (!joystick.active && joystick.cruiseTimer > 0) {
      joystick.cruiseTimer = Math.max(joystick.cruiseTimer, 0.36);
    }

    ultimateState = consumed.state;
    ultActivations += 1;
    Haptics.ultimate();
    triggerFxChroma(0.45, 0.038);
    const skill = consumed.skill;
    const power = stats.ultimatePower || 1;

    // Detonating an Ultimate inside/near a planet aura triggers 8s Planetary Overload!
    checkOverloadPlanetsNear(player.x, player.y, skillId === 'nova' ? skill.radius * 0.45 : 32);

    if (skillId === 'nova') {
      SoundFX.ultNova();
      addShake(0.58);
      hitstopTimer = Math.max(hitstopTimer, 0.045);
      spawnShockwave(player.x, player.y, skill.radius, '#22e8ff', 0.42, 5.5);
      spawnShockwave(player.x, player.y, skill.radius * 0.72, '#ffffff', 0.3, 3.2);
      spawnBurst(player.x, player.y, '#22e8ff', 28, 95, 290, 2.2, 5.2, 0.44);
      spawnBurst(player.x, player.y, '#ecffff', 14, 60, 210, 1.8, 3.6, 0.36);
      showAlert(getActiveLang() === 'en' ? 'NOVA PULSE!' : '¡PULSO NOVA!', 1.4);

      const clearR = skill.radius + 18;
      const clearRSq = clearR * clearR;
      for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const b = enemyBullets[i];
        const bdx = b.x - player.x;
        const bdy = b.y - player.y;
        if (bdx * bdx + bdy * bdy <= clearRSq) {
          spawnBurst(b.x, b.y, '#22e8ff', 3, 25, 80, 1.4, 2.4, 0.18);
          enemyBullets.splice(i, 1);
        }
      }

      const novaDmg = Math.round((skill.baseDamage + stats.damage * skill.damageScale) * power);
      const rSq = skill.radius * skill.radius;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rSq + e.radius * e.radius) {
          const d = Math.sqrt(dSq) || 1;
          damageEnemy(e, novaDmg, dx / d, dy / d, 260, false, true, 'ult_nova');
        }
      }
      for (let i = 0; i < asteroids.length; i++) {
        const ast = asteroids[i];
        if (ast.hp <= 0) continue;
        if (Math.hypot(ast.x - player.x, ast.y - player.y) <= skill.radius + ast.radius) {
          damageAsteroid(ast, novaDmg);
        }
      }
    } else if (skillId === 'storm') {
      SoundFX.ultStorm();
      addShake(0.62);
      hitstopTimer = Math.max(hitstopTimer, 0.04);
      spawnShockwave(player.x, player.y, 82, '#c06cff', 0.32, 3.5);
      showAlert(getActiveLang() === 'en' ? 'LIGHTNING STORM!' : '¡TORMENTA DE RAYOS!', 1.5);

      const targets = Logic.selectStormTargets(player, enemies, skill.radius, skill.maxTargets);
      const stormDmg = Math.round((skill.baseDamage + stats.damage * skill.damageScale) * power);

      if (targets.length > 0) {
        let prevX = player.x;
        let prevY = player.y;
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          if (t.dead) continue;
          const startX = i === 0 ? player.x : (i % 2 === 0 ? player.x : prevX);
          const startY = i === 0 ? player.y : (i % 2 === 0 ? player.y : prevY);
          activeLightningArcs.push({
            points: buildLightningPath(startX, startY, t.x, t.y),
            life: 0.44,
            maxLife: 0.44,
            color: '#c06cff'
          });
          spawnShockwave(t.x, t.y, 44, '#e5b8ff', 0.28, 2.8);
          spawnBurst(t.x, t.y, '#c06cff', 12, 65, 195, 2, 4, 0.32);
          const dx = t.x - player.x;
          const dy = t.y - player.y;
          const d = Math.hypot(dx, dy) || 1;
          damageEnemy(t, stormDmg, dx / d, dy / d, 165, false, true, 'ult_storm');
          prevX = t.x;
          prevY = t.y;
        }
      } else {
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
          const tx = player.x + Math.cos(ang) * 145;
          const ty = player.y + Math.sin(ang) * 145;
          activeLightningArcs.push({
            points: buildLightningPath(player.x, player.y, tx, ty),
            life: 0.38,
            maxLife: 0.38,
            color: '#c06cff'
          });
          spawnBurst(tx, ty, '#c06cff', 8, 45, 140, 1.8, 3.4, 0.28);
        }
      }
    } else if (skillId === 'beam') {
      SoundFX.ultSolar();
      addShake(0.7);
      hitstopTimer = Math.max(hitstopTimer, 0.05);
      activeSolarBeam.active = true;
      activeSolarBeam.timer = skill.duration;
      activeSolarBeam.maxDuration = skill.duration;
      activeSolarBeam.tickTimer = 0;
      activeSolarBeam.length = skill.length;
      activeSolarBeam.halfWidth = skill.halfWidth;
      const beamTarget = lockedTarget || Logic.findPriorityTarget(player, enemies, skill.length);
      activeSolarBeam.angle = beamTarget
        ? Math.atan2(beamTarget.y - player.y, beamTarget.x - player.x)
        : player.angle;
      spawnShockwave(player.x, player.y, 96, '#ff9e2c', 0.38, 4.5);
      spawnBurst(player.x, player.y, '#ff9e2c', 22, 70, 230, 2.2, 4.6, 0.38);
      showAlert(getActiveLang() === 'en' ? 'SOLAR BEAM ACTIVE!' : '¡RAYO SOLAR ACTIVADO!', 1.8);
    }

    syncHudDOM(true);
    return true;
  }

  function damageEnemy(enemy, rawBaseDmg, knockDirX, knockDirY, knockForce, isSplash, fromUltimate, sourceKey, suppressProcs) {
    if (enemy.dead) return;
    if (enemy.type === 'boss' && (enemy.bossIntroTimer > 0 || !isOnScreen(enemy.x, enemy.y, 0.52, 0.50))) {
      return;
    }
    const res = Logic.computeHitDamage(rawBaseDmg, stats.critChance, stats.critMultiplier);
    let dmg = isSplash ? Math.max(1, Math.round(res.damage * 0.38)) : res.damage;

    if (enemy.type === 'boss' && enemy.shieldNodes) {
      let aliveNode = null;
      for (let sn = 0; sn < enemy.shieldNodes.length; sn++) {
        if (enemy.shieldNodes[sn].hp > 0) {
          aliveNode = enemy.shieldNodes[sn];
          break;
        }
      }
      if (aliveNode) {
        if (enemy.shieldRipples && enemy.shieldRipples.length < 6) {
          enemy.shieldRipples.push({
            angle: Math.atan2(-knockDirY || 0, -knockDirX || 0),
            life: 0.42,
            maxLife: 0.42,
            color: res.isCrit ? '#ffd166' : '#7ef0ff'
          });
        }
        if (sourceKey !== 'main') {
          const shieldDmg = Math.max(1, Math.round(dmg * 0.50));
          aliveNode.hp -= shieldDmg;
          aliveNode.flash = 0.1;
          if (aliveNode.hp <= 0) {
            const sAng = (enemy.shieldAngle || 0) + aliveNode.angleOffset;
            const sRad = enemy.radius + 17;
            const sx = enemy.x + Math.cos(sAng) * sRad;
            const sy = enemy.y + Math.sin(sAng) * sRad;
            SoundFX.shieldBreak(worldToPan(sx));
            SoundFX.explosion(worldToPan(sx), true);
            Haptics.crit();
            addShake(0.32);
            triggerFxChroma(0.45, 0.045);
            if (fracturePool) fracturePool.spawn(sx, sy, 14, '#7ef0ff', 6, sAng, true);
            grantUltimateEnergy(30);
            spawnShockwave(sx, sy, 48, '#ffd166', 0.28, 3.0);
            spawnBurst(sx, sy, '#ffd166', 14, 55, 175, 2, 3.8, 0.34);
            spawnFloatText(sx, sy - 10, getActiveLang() === 'en' ? 'SHIELD BROKEN!' : '¡ESCUDO ROTO!', '#ffd166', true);
          }
        }
        dmg = Math.max(1, Math.round(dmg * 0.35));
      }
    }

    enemy.hp -= dmg;
    enemy.hitFlash = 0.065;

    const dmgSrc = sourceKey || (fromUltimate ? 'ult_nova' : (isSplash ? 'blast' : 'main'));
    damageLog[dmgSrc] = (damageLog[dmgSrc] || 0) + dmg;

    const kb = knockForce * enemy.kbResist * (fromUltimate ? 1 : 0.68);
    enemy.kx += knockDirX * kb;
    enemy.ky += knockDirY * kb;

    if (!isSplash && !fromUltimate) {
      grantUltimateEnergy(2.2);
    }

    spawnFloatText(
      enemy.x,
      enemy.y - enemy.radius,
      res.isCrit && !isSplash ? dmg + '!' : String(dmg),
      fromUltimate ? '#ffd166' : (res.isCrit && !isSplash ? '#ffd166' : '#f1f7ff'),
      (res.isCrit && !isSplash) || Boolean(fromUltimate)
    );

    // Biome-differentiated impact VFX sparks (cryo ice, thermal embers, gravity violet, ion emerald)
    const bioPlanet = activePlanetState && activePlanetState.primaryPlanet;
    const biomeSparkColor = bioPlanet
      ? (bioPlanet.type === 'cryo' ? '#9bf5ff' : (bioPlanet.type === 'thermal' ? '#ff8b3d' : (bioPlanet.type === 'ion' ? '#4cffba' : '#cfa8ff')))
      : null;

    if (res.isCrit && !isSplash) {
      SoundFX.crit(worldToPan(enemy.x));
      Haptics.crit();
      addShake(0.18);
      hitstopTimer = Math.max(hitstopTimer, 0.022);
      spawnBurst(enemy.x, enemy.y, '#ffd166', 7, 50, 150, 1.8, 3.6, 0.25);
      if (biomeSparkColor) spawnBurst(enemy.x, enemy.y, biomeSparkColor, 4, 40, 130, 1.5, 2.8, 0.24);
    } else if (!isSplash) {
      SoundFX.hit(worldToPan(enemy.x));
      spawnBurst(enemy.x, enemy.y, biomeSparkColor || enemy.color, 4, 40, 110, 1.5, 2.8, 0.18);
    }

    // Splash explosion from Núcleo Explosivo upgrade
    if (!isSplash && !fromUltimate && !suppressProcs && stats.explosionRadius > 0) {
      spawnShockwave(enemy.x, enemy.y, stats.explosionRadius, '#ffaa22', 0.22, 2.5);
      spawnBurst(enemy.x, enemy.y, '#ffaa22', 8, 55, 165, 2, 3.8, 0.26);
      if (res.isCrit) SoundFX.explosion(worldToPan(enemy.x), false);
      const rSq = stats.explosionRadius * stats.explosionRadius;
      for (let j = 0; j < enemies.length; j++) {
        const other = enemies[j];
        if (other === enemy || other.dead) continue;
        const sdx = other.x - enemy.x;
        const sdy = other.y - enemy.y;
        const dSq = sdx * sdx + sdy * sdy;
        if (dSq <= rSq) {
          const sd = Math.sqrt(dSq) || 1;
          damageEnemy(other, rawBaseDmg, sdx / sd, sdy / sd, 90, true, false, 'blast', true);
        }
      }
    }

    // Golden Evolution: Vórtice Singularidad opens a mini black hole pulling & crushing enemies
    if (!isSplash && !fromUltimate && !suppressProcs && stats.evoSingularity && singularities.length < 2 && ((res.isCrit && Math.random() < 0.25) || Math.random() < 0.08)) {
      singularities.push({
        x: enemy.x,
        y: enemy.y,
        radius: 76,
        life: 2.2,
        maxLife: 2.2,
        tickCd: 0.42
      });
      spawnShockwave(enemy.x, enemy.y, 64, '#c06cff', 0.26, 2.8);
    }

    // Golden Evolution: Lluvia de Racimo spawns 3 radial fragmenting sub-munitions
    if (!isSplash && !fromUltimate && !suppressProcs && stats.evoClusterRain && clusterBombs.length < 24) {
      for (let c = 0; c < 3; c++) {
        const cAng = (c / 3) * Math.PI * 2 + Math.random() * 0.45;
        const spd = 120 + Math.random() * 65;
        clusterBombs.push({
          x: enemy.x,
          y: enemy.y,
          vx: Math.cos(cAng) * spd,
          vy: Math.sin(cAng) * spd,
          life: 0.26 + Math.random() * 0.1,
          damage: Math.round(stats.damage * 0.45),
          radius: 44
        });
      }
    }

    if (enemy.hp <= 0) {
      killEnemy(enemy, fromUltimate);
    }
  }

  function killEnemy(enemy, fromUltimate) {
    if (enemy.dead) return;
    enemy.dead = true;
    kills += 1;

    // Combo & Overdrive kill streak escalation
    const cRes = Logic.registerComboKill(comboState);
    comboState = cRes.state;
    if (cRes.triggeredOverdrive) {
      overdriveActivations += 1;
      SoundFX.overload();
      Haptics.ultimate();
      addShake(0.35);
      spawnShockwave(player.x, player.y, 130, '#ffd166', 0.4, 4.2);
      spawnBurst(player.x, player.y, '#ffd166', 22, 70, 220, 2.2, 4.6, 0.42);
      const lang = getActiveLang();
      showAlert(
        lang === 'en'
          ? ('OVERDRIVE x' + comboState.multiplier + '! +25% FIRE RATE')
          : ('¡OVERDRIVE x' + comboState.multiplier + '! +25% CADENCIA'),
        2.2
      );
    }

    const baseCharge = enemy.type === 'boss'
      ? 90
      : (enemy.type === 'tank' ? 30 : (enemy.type === 'swarmer' ? 14 : 20));
    grantUltimateEnergy(fromUltimate ? baseCharge * 0.25 : baseCharge);

    // Planetary Overload buildup: killing enemies inside any planet aura charges 8s Overload!
    for (let pIdx = 0; pIdx < visiblePlanets.length; pIdx++) {
      const pl = visiblePlanets[pIdx];
      if (planetOverloads[pl.id]) continue;
      if (Math.hypot(enemy.x - pl.x, enemy.y - pl.y) <= pl.auraRadius + enemy.radius) {
        planetKillCounts[pl.id] = (planetKillCounts[pl.id] || 0) + (enemy.type === 'boss' ? 3 : 1);
        if (planetKillCounts[pl.id] >= Logic.PLANET_OVERLOAD_KILLS) {
          triggerPlanetOverload(pl);
        }
      }
    }

    const isHeavy = enemy.type === 'boss' || enemy.type === 'tank';
    if (enemy.type === 'boss') {
      bossesKilledThisRun += 1;
      SoundFX.explosion(worldToPan(enemy.x), true);
      Haptics.boss();
      addShake(0.75);
      triggerFxChroma(0.65, 0.055);
      hitstopTimer = Math.max(hitstopTimer, 0.065);
      spawnShockwave(enemy.x, enemy.y, 130, '#ffd166', 0.42, 4);
      spawnBurst(enemy.x, enemy.y, '#ff2957', 28, 70, 260, 2.5, 5.5, 0.5);
      spawnBurst(enemy.x, enemy.y, '#ffd166', 18, 50, 200, 2, 4.2, 0.45);
      showAlert(getActiveLang() === 'en' ? 'BOSS DEFEATED! +CHEST' : '¡JEFE ELIMINADO! +COFRE', 2.2);
    } else if (isHeavy) {
      SoundFX.explosion(worldToPan(enemy.x), true);
      addShake(0.32);
      hitstopTimer = Math.max(hitstopTimer, 0.032);
      spawnShockwave(enemy.x, enemy.y, 58, enemy.color, 0.26, 2.5);
      spawnBurst(enemy.x, enemy.y, enemy.color, 16, 55, 185, 2, 4.2, 0.36);
    } else {
      addShake(0.08);
      spawnBurst(enemy.x, enemy.y, enemy.color, 10, 45, 145, 1.8, 3.4, 0.28);
    }

    if (fracturePool) {
      fracturePool.spawn(
        enemy.x,
        enemy.y,
        enemy.radius,
        enemy.type === 'boss' ? '#ffd166' : enemy.color,
        enemy.type === 'boss' ? 14 : (isHeavy ? 7 : 4),
        enemy.angle,
        isHeavy
      );
    }

    koFragments.push({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
      angle: enemy.angle,
      type: enemy.type,
      color: enemy.color,
      life: 0.24,
      maxLife: 0.24
    });

    const comboXpBonus = 1 + (comboState.multiplier - 1) * 0.03;
    if (enemy.type === 'boss') {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
        const d = 14 + Math.random() * 24;
        spawnGem(enemy.x + Math.cos(ang) * d, enemy.y + Math.sin(ang) * d, Math.round(8 * comboXpBonus), '#ffd166', 7);
      }
      if (!stats.noHealActive) {
        pickups.push({ x: enemy.x - 16, y: enemy.y, kind: 'heal', amount: 35, life: 22 });
      }

      if ((activeMode === 'campaign' || activeMode === 'defense') && enemy.isSectorBoss && gameState === 'playing') {
        triggerVictorySequence();
      } else {
        pickups.push({ x: enemy.x + 14, y: enemy.y, kind: 'chest', life: 28 });
      }
    } else {
      const gemColor = enemy.xpValue >= 10 ? '#ffd166' : (enemy.xpValue >= 7 ? '#38ff8c' : '#00f5d4');
      const gemSize = enemy.xpValue >= 10 ? 6.5 : (enemy.xpValue >= 7 ? 5.5 : 4.5);
      spawnGem(enemy.x, enemy.y, Math.max(1, Math.round(enemy.xpValue * comboXpBonus)), gemColor, gemSize);

      if (enemy.type === 'tank' && !stats.noHealActive && player.hp < stats.maxHp * 0.75 && Math.random() < 0.16) {
        pickups.push({ x: enemy.x + 12, y: enemy.y - 6, kind: 'heal', amount: 22, life: 18 });
      }
    }
  }

  function spawnGem(x, y, value, color, size) {
    if (gems.length > 160) {
      gems[0].value += value;
      gems[0].size = Math.min(8, gems[0].size + 0.4);
      return;
    }
    gems.push({
      x: x,
      y: y,
      vx: (Math.random() - 0.5) * 42,
      vy: (Math.random() - 0.5) * 42,
      value: value,
      color: color,
      size: size,
      magnetized: false,
      pulse: Math.random() * Math.PI * 2
    });
  }

  function firePlayerWeapon(target) {
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    player.angle = baseAngle;
    player.recoil = 1;
    const ship = getEquippedShip();

    // Golden Evolution: Cañón Hiper-Haz fires piercing golden-cyan continuous rail beams
    if (stats.evoHyperBeam) {
      const beamLen = Math.min(295, stats.range + 30);
      const beamHalfW = 14;
      const dirX = Math.cos(baseAngle);
      const dirY = Math.sin(baseAngle);
      hyperBeams.push({
        x: player.x + dirX * 14,
        y: player.y + dirY * 14,
        angle: baseAngle,
        length: beamLen,
        halfWidth: beamHalfW,
        life: 0.16,
        maxLife: 0.16
      });
      let hyperProcUsed = false;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead || !isOnScreen(e.x, e.y, 0.50, 0.48)) continue;
        if (Logic.isPointOnBeam(player, baseAngle, beamLen, beamHalfW, e, e.radius)) {
          damageEnemy(e, Math.round(stats.damage * 0.85), dirX, dirY, 75, false, false, 'evo_hyper_beam', hyperProcUsed);
          hyperProcUsed = true;
        }
      }
      for (let a = 0; a < asteroids.length; a++) {
        const ast = asteroids[a];
        if (ast.hp <= 0) continue;
        if (Logic.isPointOnBeam(player, baseAngle, beamLen, beamHalfW, ast, ast.radius)) {
          damageAsteroid(ast, stats.damage);
        }
      }
      SoundFX.shoot(worldToPan(player.x), { hyperBeam: true, overdrive: comboState.overdriveTimer > 0 });
      spawnBurst(player.x + dirX * 16, player.y + dirY * 16, '#ffd166', 5, 55, 130, 1.6, 3.0, 0.16);
      return;
    }

    const count = stats.projectileCount;
    const spread = stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : ((i / (count - 1)) - 0.5) * spread;
      const ang = baseAngle + offset;
      const muzzleDist = player.radius + 6;
      projectiles.push({
        x: player.x + Math.cos(ang) * muzzleDist,
        y: player.y + Math.sin(ang) * muzzleDist,
        vx: Math.cos(ang) * stats.projectileSpeed,
        vy: Math.sin(ang) * stats.projectileSpeed,
        angle: ang,
        radius: stats.evoClusterRain ? 5.6 : 4.5,
        damage: stats.damage,
        pierceLeft: stats.pierceCount || 0,
        hitIds: {},
        color: stats.evoClusterRain ? '#ffd166' : ship.primaryColor,
        life: (stats.range + 90) / stats.projectileSpeed,
        trail: []
      });
    }

    SoundFX.shoot(worldToPan(player.x), { hyperBeam: false, overdrive: comboState.overdriveTimer > 0 });
    spawnBurst(
      player.x + Math.cos(baseAngle) * 16,
      player.y + Math.sin(baseAngle) * 16,
      stats.evoClusterRain ? '#ffd166' : ship.primaryColor,
      3,
      45,
      105,
      1.4,
      2.6,
      0.14
    );
  }

  function damagePlayer(amount) {
    if (player.invulnTimer > 0 || dashState.activeTimer > 0 || gameState !== 'playing') return;

    // Golden Evolution: Cryo-Aegis frost shield blocks 1 full hit & freezes nearby attackers!
    if (stats.evoCryoAegis && cryoAegis.ready) {
      cryoAegis.ready = false;
      cryoAegis.cd = 11.0;
      player.invulnTimer = 0.65;
      SoundFX.shieldBreak(0);
      Haptics.overload();
      addShake(0.32);
      spawnShockwave(player.x, player.y, 165, '#7ef0ff', 0.38, 4.2);
      spawnBurst(player.x, player.y, '#9bf5ff', 22, 70, 230, 2, 4.4, 0.42);
      spawnFloatText(player.x, player.y - 24, getActiveLang() === 'en' ? 'CRYO AEGIS!' : '¡ESCUDO CRIO!', '#7ef0ff', true);
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d <= 165 + e.radius) {
          e.freezeTimer = Math.max(e.freezeTimer || 0, 2.6);
          damageEnemy(e, Math.round(stats.damage * 1.4), dx / d, dy / d, 190, false, false, 'evo_cryo_aegis');
        }
      }
      return;
    }

    // Orbital Empire Shielding Tech Orbital Shield Buffer absorbs damage before HP
    if (player.shield > 0) {
      const absorbed = Math.min(player.shield, amount);
      player.shield = Math.max(0, player.shield - absorbed);
      amount -= absorbed;
      spawnShockwave(player.x, player.y, 44, '#60a5fa', 0.25, 2.5);
      spawnBurst(player.x, player.y, '#60a5fa', 10, 50, 150, 1.8, 3.2, 0.25);
      if (amount <= 0) {
        player.invulnTimer = 0.45;
        if (player.shield <= 0) SoundFX.shieldBreak(0);
        else SoundFX.shieldHit(0);
        Haptics.crit();
        spawnFloatText(player.x, player.y - 22, '-' + Math.round(absorbed) + (getActiveLang() === 'en' ? ' SHIELD' : ' ESCUDO'), '#60a5fa', true);
        return;
      }
      SoundFX.shieldBreak(0);
    }

    comboState = Logic.resetComboOnDamage(comboState);
    player.hp = Math.max(0, player.hp - amount);
    player.invulnTimer = 0.55;
    player.hitFlash = 0.16;
    SoundFX.playerHurt();
    Haptics.hurt();
    addShake(0.55);
    triggerFxChroma(0.75, 0.032);
    hitstopTimer = Math.max(hitstopTimer, 0.045);
    spawnFloatText(player.x, player.y - 22, '-' + Math.round(amount), '#ff3b5c', true);
    spawnBurst(player.x, player.y, '#ff3b5c', 14, 65, 195, 2, 4, 0.34);

    if (player.hp <= 0) {
      triggerDefeatSequence();
    }
  }

  /* =====================================================================
   * 10. SIMULATION STEP (CLAMPED dt + HITSTOP)
   * =================================================================== */
  function stepSimulation(rawDt) {
    const dt = Math.min(rawDt, 0.05);

    // Always decay camera shake & particles in real time (even during hitstop)
    if (camera.shakeTrauma > 0) {
      camera.shakeTrauma = Math.max(0, camera.shakeTrauma - dt * 2.4);
      const mag = camera.shakeTrauma * camera.shakeTrauma * 11;
      camera.shakeX = (Math.random() * 2 - 1) * mag;
      camera.shakeY = (Math.random() * 2 - 1) * mag;
    } else {
      camera.shakeX = 0;
      camera.shakeY = 0;
    }

    if (alertTimer > 0) {
      alertTimer -= dt;
      if (alertTimer <= 0) {
        alertBannerEl.classList.remove('visible');
      }
    }

    // Update pooled visual particles, shockwaves, float texts & KO ghosts
    const hasGravityOrSing = visiblePlanets.length > 0 || singularities.length > 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (hasGravityOrSing) {
        for (let gp = 0; gp < visiblePlanets.length; gp++) {
          const pl = visiblePlanets[gp];
          if (pl.type !== 'gravity') continue;
          const gdx = pl.x - p.x;
          const gdy = pl.y - p.y;
          const gdSq = gdx * gdx + gdy * gdy;
          const gr = pl.auraRadius || 120;
          if (gdSq > 36 && gdSq < gr * gr) {
            const gd = Math.sqrt(gdSq);
            p.vx += (gdx / gd) * 210 * dt;
            p.vy += (gdy / gd) * 210 * dt;
          }
        }
        for (let sg = 0; sg < singularities.length; sg++) {
          const sv = singularities[sg];
          const sdx = sv.x - p.x;
          const sdy = sv.y - p.y;
          const sdSq = sdx * sdx + sdy * sdy;
          const sr = (sv.radius || 76) * 1.5;
          if (sdSq > 16 && sdSq < sr * sr) {
            const sd = Math.sqrt(sdSq);
            p.vx += ((sdx / sd) * 380 - (sdy / sd) * 180) * dt;
            p.vy += ((sdy / sd) * 380 + (sdx / sd) * 180) * dt;
          }
        }
      }
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (fxChroma > 0) {
      fxChroma = Math.max(0, fxChroma - dt * 2.8);
    }
    if (camera.zoom && Math.abs(camera.zoom - 1) > 0.0005) {
      camera.zoom += (1 - camera.zoom) * (1 - Math.exp(-8.5 * dt));
    } else {
      camera.zoom = 1;
    }
    for (let i = fxRipples.length - 1; i >= 0; i--) {
      const rp = fxRipples[i];
      rp.life -= dt;
      if (rp.life <= 0) {
        fxRipples.splice(i, 1);
        continue;
      }
      const prog = 1 - rp.life / rp.maxLife;
      rp.r = 8 + (rp.maxR - 8) * (1 - Math.pow(1 - prog, 2.6));
    }
    if (fracturePool) {
      fracturePool.update(dt, visiblePlanets, singularities);
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      const r = shockwaves[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.r = 6 + (r.maxR - 6) * (1 - Math.pow(1 - prog, 3));
    }

    for (let i = 0; i < MAX_FLOAT_TEXTS; i++) {
      const ft = floatTexts[i];
      if (!ft.active) continue;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.92, dt * 60);
    }

    for (let i = koFragments.length - 1; i >= 0; i--) {
      koFragments[i].life -= dt;
      if (koFragments[i].life <= 0) koFragments.splice(i, 1);
    }

    for (let i = activeLightningArcs.length - 1; i >= 0; i--) {
      activeLightningArcs[i].life -= dt;
      if (activeLightningArcs[i].life <= 0) activeLightningArcs.splice(i, 1);
    }

    for (let i = dashGhosts.length - 1; i >= 0; i--) {
      dashGhosts[i].life -= dt;
      if (dashGhosts[i].life <= 0) dashGhosts.splice(i, 1);
    }

    for (let i = hyperBeams.length - 1; i >= 0; i--) {
      hyperBeams[i].life -= dt;
      if (hyperBeams[i].life <= 0) hyperBeams.splice(i, 1);
    }

    if (slowMoFlash > 0) {
      slowMoFlash = Math.max(0, slowMoFlash - dt * 3.4);
    }

    // Handle Title attract animation
    if (gameState === 'title') {
      elapsedTime += dt;
      player.orbAngle += dt * 1.4;
      if (!orbit3D.dragging) {
        orbit3D.yaw += dt * 0.42;
      }
      if (hangar3D.open && !hangar3D.dragging) {
        hangar3D.yaw += dt * 0.65;
      }
      for (let i = 0; i < attractSwarm.length; i++) {
        attractSwarm[i].angle += attractSwarm[i].speed * dt;
      }
      if (spaceGrid) {
        spaceGrid.update(dt, elapsedTime * 14 + titleParallax.x, -elapsedTime * 20 + titleParallax.y, viewW, viewH, [], SoundFX.getBeatPulse() * 0.45);
      }
      ambUpdateTimer -= dt;
      if (ambUpdateTimer <= 0) {
        ambUpdateTimer = 0.12;
        syncAmbienceNow('title');
      }
      return;
    }

    // Handle Defeat/Victory brief beat before modal
    if (gameState === 'dying') {
      dyingTimer -= dt;
      if (dyingTimer <= 0) {
        finalizeGameOver();
      }
      return;
    }

    if (gameState !== 'playing') return;

    if (joystick.cruiseTimer > 0) {
      joystick.cruiseTimer = Math.max(0, joystick.cruiseTimer - dt);
    }

    // Sim-level hitstop freeze (visuals & shake still updated above)
    if (hitstopTimer > 0) {
      hitstopTimer -= dt;
      return;
    }

    // Perfect Dodge 0.25s micro slow-mo dilation
    let simDt = dt;
    if (slowMoTimer > 0) {
      slowMoTimer = Math.max(0, slowMoTimer - dt);
      simDt = dt * 0.28;
    }

    elapsedTime += simDt;
    comboState = Logic.stepComboState(comboState, simDt);
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.overdrive = comboState.overdriveTimer > 0 ? '1' : '0';
    }
    if (spaceGrid) {
      const gridWells = [];
      for (let gp = 0; gp < visiblePlanets.length; gp++) {
        const pl = visiblePlanets[gp];
        gridWells.push({
          x: pl.x,
          y: pl.y,
          radius: pl.auraRadius || 120,
          strength: pl.type === 'gravity' ? 680 : 280
        });
      }
      for (let sg = 0; sg < singularities.length; sg++) {
        const sv = singularities[sg];
        gridWells.push({ x: sv.x, y: sv.y, radius: (sv.radius || 76) * 1.4, strength: 880 });
      }
      spaceGrid.update(simDt, camera.x, camera.y, viewW, viewH, gridWells, SoundFX.getBeatPulse());
    }

    // Anti-camping lock-on strike: forces active movement & dodging after 18s if standing still
    if (elapsedTime > 18) {
      if (Math.hypot(player.vx, player.vy) < 32 && dashState.activeTimer <= 0) {
        playerStillTimer += simDt;
        if (playerStillTimer >= 2.4) {
          playerStillTimer = 0.8;
          SoundFX.enemyTelegraph(worldToPan(player.x));
          meteors.push({
            x: player.x,
            y: player.y,
            radius: 52,
            timer: 0.95,
            maxTimer: 0.95,
            damage: 24,
            isStrike: true
          });
        }
      } else {
        playerStillTimer = Math.max(0, playerStillTimer - simDt * 2.2);
      }
    }

    // Cryo-Aegis frost shield recharge
    if (stats.evoCryoAegis && !cryoAegis.ready) {
      cryoAegis.cd -= simDt;
      if (cryoAegis.cd <= 0) {
        cryoAegis.ready = true;
        cryoAegis.cd = 0;
        spawnShockwave(player.x, player.y, 44, '#7ef0ff', 0.25, 2.2);
      }
    }

    // Optional 1-Hand Smart Assist (auto-dash perpendicular to bullets & optimal Ultimates)
    if (metaState.oneHandAssist) {
      oneHandAssistCd = Math.max(0, oneHandAssistCd - dt);
      if (oneHandAssistCd <= 0) {
        const assist = Logic.evaluateOneHandAssist(
          player,
          enemyBullets,
          enemies,
          dashState.cooldown <= 0 && dashState.activeTimer <= 0,
          ultimateState
        );
        if (assist.shouldDash) {
          if (triggerDash(assist.dashDirX, assist.dashDirY)) {
            oneHandAssistCd = 0.45;
          }
        } else if (assist.triggerUltId) {
          if (activateUltimate(assist.triggerUltId)) {
            oneHandAssistCd = 1.1;
          }
        }
      }
    }

    // Player regeneration & ghost HP bar trailing
    if (!stats.noHealActive && player.hp < stats.maxHp && player.hp > 0) {
      player.hp = Math.min(stats.maxHp, player.hp + stats.hpRegen * simDt);
    }
    if (player.ghostHp > player.hp) {
      player.ghostHp = Math.max(player.hp, player.ghostHp - stats.maxHp * 0.42 * simDt);
    } else {
      player.ghostHp = player.hp;
    }

    if (player.invulnTimer > 0) player.invulnTimer -= dt;
    if (player.hitFlash > 0) player.hitFlash -= dt;
    if (player.recoil > 0) player.recoil = Math.max(0, player.recoil - dt * 8);

    // Dash cooldown, i-frames, HDR ghost trail & Perfect Dodge graze check
    if (dashState.cooldown > 0) dashState.cooldown = Math.max(0, dashState.cooldown - dt);
    if (dashState.perfectWindow > 0) {
      dashState.perfectWindow = Math.max(0, dashState.perfectWindow - dt);
      if (!dashState.perfectTriggered) {
        const hazards = [];
        for (let b = 0; b < enemyBullets.length; b++) hazards.push(enemyBullets[b]);
        for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
          const en = enemies[eIdx];
          if (!en.dead) hazards.push(en);
        }
        const dodgeRes = Logic.checkPerfectDodge(player, player.radius, hazards, 28);
        if (dodgeRes.triggered) {
          dashState.perfectTriggered = true;
          perfectDodgeCount += 1;
          slowMoTimer = dodgeRes.slowMoDuration || 0.25;
          slowMoFlash = 1.0;
          const ultGain = stats.perfectDodgeUltGain || 75;
          grantUltimateEnergy(ultGain);
          SoundFX.perfectDodge();
          Haptics.perfectDodge();
          addShake(0.3);
          triggerFxChroma(0.45, 0.045);
          spawnShockwave(player.x, player.y, 76, '#ffd166', 0.34, 3.6);
          spawnBurst(player.x, player.y, '#ffd166', 18, 60, 200, 2, 4.2, 0.36);
          spawnFloatText(player.x, player.y - 28, getActiveLang() === 'en' ? 'PERFECT DODGE! +25% ULT' : '¡ROCE PERFECTO! +25% ULT', '#ffd166', true);
        }
      }
    }

    // Query nearby deterministic planets (biased by sector/daily dominant type)
    visiblePlanets = Logic.getPlanetsNear(
      camera.x,
      camera.y,
      Math.max(viewW, viewH) * 0.95 + 180,
      worldSeed,
      runDominantPlanet
    );
    activePlanetState = Logic.evaluatePlanetEffects(player, visiblePlanets, elapsedTime);

    // Player movement with Dash burst or snappy acceleration + planetary gravity slow/pull
    if (dashState.activeTimer > 0) {
      dashState.activeTimer = Math.max(0, dashState.activeTimer - dt);
      const dashSpd = stats.moveSpeed * 3.15;
      player.vx = dashState.dirX * dashSpd;
      player.vy = dashState.dirY * dashSpd;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      dashState.ghostTimer -= dt;
      if (dashState.ghostTimer <= 0) {
        dashState.ghostTimer = 0.026;
        dashGhosts.push({
          x: player.x,
          y: player.y,
          angle: player.angle,
          life: 0.24,
          maxLife: 0.24,
          color: getEquippedShip().primaryColor
        });
      }
    } else {
      const move = getMoveInputVector();
      const effectiveMoveSpeed = stats.moveSpeed * activePlanetState.speedMultiplier;
      const targetVx = move.x * effectiveMoveSpeed + activePlanetState.pullX;
      const targetVy = move.y * effectiveMoveSpeed + activePlanetState.pullY;
      const accel = 1 - Math.exp(-16 * simDt);
      player.vx += (targetVx - player.vx) * accel;
      player.vy += (targetVy - player.vy) * accel;
      player.x += player.vx * simDt;
      player.y += player.vy * simDt;
    }
    Logic.resolvePlanetCollision(player, visiblePlanets);
    ambUpdateTimer -= dt;
    if (ambUpdateTimer <= 0) {
      ambUpdateTimer = 0.09;
      syncAmbienceNow();
    }

    // Honda Gravitatoria (Gravity Slingshot risk->reward rim maneuver)
    const sling = Logic.evaluateGravitySlingshot(
      player,
      player,
      visiblePlanets,
      slingshotCooldowns,
      elapsedTime,
      stats.slingshotBoostMult || 1
    );
    if (sling.triggered) {
      if (sling.planetId) slingshotCooldowns[sling.planetId] = elapsedTime;
      player.vx += sling.boostVx;
      player.vy += sling.boostVy;
      slingshotCount += 1;
      grantUltimateEnergy(sling.ultEnergyGain);
      SoundFX.slingshot();
      Haptics.slingshot();
      addShake(0.22);
      spawnShockwave(player.x, player.y, 58, '#c9a6ff', 0.28, 3.0);
      spawnBurst(player.x, player.y, '#c9a6ff', 14, 55, 190, 1.8, 3.6, 0.3);
      spawnFloatText(player.x, player.y - 24, (getActiveLang() === 'en' ? 'SLINGSHOT! +' : '¡HONDA! +') + sling.ultEnergyGain + ' ULT', '#d8b8ff', true);
    }

    // Diegetic first-run micro-tutorial (once per player, non-blocking)
    if (alertTimer <= 0 && metaState.ftueFlags) {
      if (!metaState.ftueFlags.planet && activePlanetState && activePlanetState.primaryPlanet) {
        metaState.ftueFlags.planet = true;
        showAlert(t('ftue_planet'), 3.4);
        saveMetaState(false);
      } else if (!metaState.ftueFlags.ult && ultimateState.charges >= 1) {
        metaState.ftueFlags.ult = true;
        showAlert(t('ftue_ult'), 3.4);
        saveMetaState(false);
      } else if (!metaState.ftueFlags.dash && enemyBullets.length > 0) {
        metaState.ftueFlags.dash = true;
        showAlert(t('ftue_dash'), 3.4);
        saveMetaState(false);
      }
    }

    // Tick 8s Planetary Overloads (Volcanic flares, Glacial freeze, Ionic EMP, Gravity crush)
    const overloadIds = Object.keys(planetOverloads);
    for (let oi = 0; oi < overloadIds.length; oi++) {
      const oid = overloadIds[oi];
      const ov = planetOverloads[oid];
      ov.timer -= simDt;
      if (ov.timer <= 0) {
        delete planetOverloads[oid];
        continue;
      }
      ov.tickCd -= simDt;
      if (ov.tickCd <= 0) {
        const pl = ov.planet;
        const reach = pl.auraRadius * 1.42;
        if (pl.type === 'thermal') {
          ov.tickCd = 0.72;
          spawnShockwave(pl.x, pl.y, reach, '#ff7b29', 0.36, 3.8);
          spawnBurst(pl.x, pl.y, '#ffd166', 14, 80, 230, 2, 4.4, 0.38);
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead) continue;
            const dx = e.x - pl.x;
            const dy = e.y - pl.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d <= reach + e.radius) {
              damageEnemy(e, Math.round(32 + stats.damage * 1.1), dx / d, dy / d, 130, false, true, 'planets');
            }
          }
        } else if (pl.type === 'cryo') {
          ov.tickCd = 0.95;
          spawnShockwave(pl.x, pl.y, reach, '#5ce8ff', 0.36, 3.4);
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead) continue;
            if (Math.hypot(e.x - pl.x, e.y - pl.y) <= reach + e.radius) {
              e.freezeTimer = Math.max(e.freezeTimer || 0, 3.0);
              damageEnemy(e, Math.round(20 + stats.damage * 0.7), 0, 0, 30, false, true, 'planets');
            }
          }
        } else if (pl.type === 'ion') {
          ov.tickCd = 0.65;
          const zTargets = Logic.selectStormTargets(pl, enemies, reach * 1.08, 4);
          let prevX = pl.x;
          let prevY = pl.y;
          for (let z = 0; z < zTargets.length; z++) {
            const t = zTargets[z];
            if (t.dead) continue;
            activeLightningArcs.push({
              points: buildLightningPath(prevX, prevY, t.x, t.y),
              life: 0.34,
              maxLife: 0.34,
              color: '#2ef2a6'
            });
            damageEnemy(t, Math.round(34 + stats.damage * 1.15), 0, 0, 80, false, true, 'planets');
            prevX = t.x;
            prevY = t.y;
          }
        } else {
          // Gravity singularity crush wave
          ov.tickCd = 0.85;
          spawnShockwave(pl.x, pl.y, reach, '#c06cff', 0.36, 3.6);
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead) continue;
            const dx = pl.x - e.x;
            const dy = pl.y - e.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d <= reach + e.radius) {
              damageEnemy(e, Math.round(28 + stats.damage * 0.95), dx / d, dy / d, 180, false, true, 'planets');
            }
          }
        }
      }
    }

    // Planetary environmental hazards (extreme thermal heat & inner ion EMP pulse)
    if (thermalSoundCd > 0) thermalSoundCd -= simDt;
    if (ionPulseCd > 0) ionPulseCd -= simDt;
    if (activePlanetState.playerDps > 0 && player.hp > 0 && dashState.activeTimer <= 0) {
      const burnDmg = activePlanetState.playerDps * simDt;
      player.hp = Math.max(0, player.hp - burnDmg);
      thermalFloatAccum += burnDmg;
      if (Math.random() < simDt * 14) {
        spawnParticle(
          player.x + (Math.random() - 0.5) * 18,
          player.y + (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 35,
          -35 - Math.random() * 45,
          2.4,
          '#ff8f33',
          0.36,
          0.92
        );
      }
      if (thermalFloatAccum >= 5) {
        const shown = Math.round(thermalFloatAccum);
        thermalFloatAccum -= shown;
        spawnFloatText(player.x, player.y - 20, '-' + shown + (getActiveLang() === 'en' ? ' HEAT' : ' CALOR'), '#ff8f33', false);
        player.hitFlash = Math.max(player.hitFlash, 0.08);
        if (thermalSoundCd <= 0) {
          SoundFX.thermalTick();
          thermalSoundCd = 0.55;
        }
      }
      if (player.hp <= 0) {
        triggerDefeatSequence();
        return;
      }
    } else {
      thermalFloatAccum = 0;
    }

    if (activePlanetState.ionPulseHit && ionPulseCd <= 0 && dashState.activeTimer <= 0) {
      ionPulseCd = 1.6;
      SoundFX.ionSurge();
      spawnShockwave(player.x, player.y, 46, '#2ef2a6', 0.24, 2.2);
      damagePlayer(activePlanetState.ionPulseDamage);
      if (gameState !== 'playing') return;
    }

    if (!lockedTarget && (Math.abs(player.vx) > 8 || Math.abs(player.vy) > 8)) {
      player.angle = Math.atan2(player.vy, player.vx);
    }

    // Smooth aerodynamic banking roll as ship strafes/turns relative to nose heading
    const lateralSpeed = -player.vx * Math.sin(player.angle) + player.vy * Math.cos(player.angle);
    const targetBank = Math.max(-0.46, Math.min(0.46, lateralSpeed / Math.max(120, stats.moveSpeed) * 0.44));
    player.bankRoll += (targetBank - player.bankRoll) * (1 - Math.exp(-10 * dt));

    // Dynamic player ribbon trail
    trailTimer += simDt;
    if (trailTimer >= 0.018) {
      trailTimer = 0;
      for (let i = TRAIL_LEN - 1; i > 0; i--) {
        playerTrail[i].x = playerTrail[i - 1].x;
        playerTrail[i].y = playerTrail[i - 1].y;
        playerTrail[i].valid = playerTrail[i - 1].valid;
      }
      playerTrail[0].x = player.x;
      playerTrail[0].y = player.y;
      playerTrail[0].valid = true;
    }

    // Smooth camera follow with subtle look-ahead
    const lookX = player.vx * 0.14;
    const lookY = player.vy * 0.14;
    const camSmooth = 1 - Math.exp(-9.5 * dt);
    camera.x += (player.x + lookX - camera.x) * camSmooth;
    camera.y += (player.y + lookY - camera.y) * camSmooth;

    // Maintain destructible asteroids around arena (cover + energy/explosive chains)
    asteroidSpawnTimer -= simDt;
    if (asteroidSpawnTimer <= 0 && asteroids.length < 7) {
      asteroidSpawnTimer = 2.6;
      const aAng = Math.random() * Math.PI * 2;
      const aDist = 240 + Math.random() * 140;
      const ax = player.x + Math.cos(aAng) * aDist;
      const ay = player.y + Math.sin(aAng) * aDist;
      let overlapsPlanet = false;
      for (let p = 0; p < visiblePlanets.length; p++) {
        if (Math.hypot(ax - visiblePlanets[p].x, ay - visiblePlanets[p].y) < visiblePlanets[p].coreRadius + 36) {
          overlapsPlanet = true;
          break;
        }
      }
      if (!overlapsPlanet) {
        spawnAsteroidAt(ax, ay, Math.random() < 0.36);
      }
    }
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const ast = asteroids[i];
      if (ast.hp <= 0 || Math.hypot(ast.x - player.x, ast.y - player.y) > 680) {
        asteroids.splice(i, 1);
        continue;
      }
      ast.rotation += ast.rotSpeed * simDt;
      if (ast.hitFlash > 0) ast.hitFlash -= dt;
      // Soft physical collision with player
      const adx = player.x - ast.x;
      const ady = player.y - ast.y;
      const adist = Math.hypot(adx, ady) || 0.001;
      const minA = ast.radius + player.radius;
      if (adist < minA) {
        player.x = ast.x + (adx / adist) * minA;
        player.y = ast.y + (ady / adist) * minA;
      }
    }

    // Wave director & Boss spawning (scaled by active Risk Modifiers!)
    const waveProfile = Logic.getWaveProfile(elapsedTime);
    const sectorHpMult = activeMode === 'campaign' ? (activeSector.hpMult || 1) : 1;
    const maxEnemiesRisk = Math.round(waveProfile.maxEnemies * (activeRiskMods ? activeRiskMods.enemyCountMult : 1));
    const spawnIntervalRisk = waveProfile.spawnInterval / (activeRiskMods ? activeRiskMods.spawnRateMult : 1);
    if (waveProfile.waveNumber > currentWave) {
      currentWave = waveProfile.waveNumber;
      showAlert((getActiveLang() === 'en' ? 'WAVE ' : 'OLEADA ') + currentWave, 2.0);
    }

    spawnTimer -= simDt;
    if (spawnTimer <= 0 && enemies.length < maxEnemiesRisk) {
      spawnTimer = spawnIntervalRisk;
      const batch = currentWave >= 3 && Math.random() < 0.35 ? 2 : 1;
      for (let b = 0; b < batch; b++) {
        const archetype = Logic.pickEnemyArchetype(waveProfile.weights, runRng);
        spawnEnemyAtEdge(archetype, waveProfile.hpScale * sectorHpMult, waveProfile.speedScale);
      }
    }

    if (activeMode === 'campaign' || activeMode === 'defense') {
      if (!sectorBossSpawned && elapsedTime >= nextBossTime) {
        sectorBossSpawned = true;
        spawnEnemyAtEdge('boss', waveProfile.hpScale * sectorHpMult, waveProfile.speedScale, undefined, { isSectorBoss: true });
      }
    } else if (elapsedTime >= nextBossTime) {
      nextBossTime += 60;
      spawnEnemyAtEdge('boss', waveProfile.hpScale, waveProfile.speedScale);
    }

    // Surprise Wave Events (~90s cadence, first at 48s)
    if (!activeWaveEvent && elapsedTime >= nextWaveEventTime) {
      nextWaveEventTime = elapsedTime + 90;
      const evDef = Logic.pickWaveEvent(waveEventCount++, runRng);
      activeWaveEvent = {
        id: evDef.id,
        name: evDef.name,
        nameEn: evDef.nameEn || evDef.name,
        color: evDef.color,
        timer: evDef.duration,
        meteorCd: 0.4,
        beacon: null
      };
      const evDispName = getActiveLang() === 'en' ? activeWaveEvent.nameEn : activeWaveEvent.name;
      showAlert((getActiveLang() === 'en' ? 'EVENT: ' : 'EVENTO: ') + evDispName.toUpperCase(), 2.6);
      Haptics.boss();

      if (evDef.id === 'ring_ambush') {
        spawnShockwave(player.x, player.y, 220, '#ff2e7e', 0.45, 3.5);
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2;
          spawnEnemyAtEdge('swarmer', waveProfile.hpScale * sectorHpMult, waveProfile.speedScale * 1.08, ang, { spawnDist: 215 });
        }
      } else if (evDef.id === 'supply_beacon') {
        const bAng = Math.random() * Math.PI * 2;
        const bx = player.x + Math.cos(bAng) * 135;
        const by = player.y + Math.sin(bAng) * 135;
        activeWaveEvent.beacon = {
          x: bx,
          y: by,
          radius: 56,
          hold: 0,
          req: 6.0
        };
      }
    }

    if (activeWaveEvent) {
      activeWaveEvent.timer -= simDt;
      if (activeWaveEvent.id === 'meteor_shower') {
        activeWaveEvent.meteorCd -= simDt;
        if (activeWaveEvent.meteorCd <= 0) {
          activeWaveEvent.meteorCd = 0.92;
          const mAng = Math.random() * Math.PI * 2;
          const mDist = 45 + Math.random() * 175;
          meteors.push({
            x: player.x + Math.cos(mAng) * mDist,
            y: player.y + Math.sin(mAng) * mDist,
            radius: 44,
            timer: 1.05,
            maxTimer: 1.05
          });
        }
      } else if (activeWaveEvent.id === 'supply_beacon' && activeWaveEvent.beacon) {
        const bc = activeWaveEvent.beacon;
        const inside = Math.hypot(player.x - bc.x, player.y - bc.y) <= bc.radius + player.radius * 0.4;
        if (inside) {
          bc.hold += simDt;
          if (bc.hold >= bc.req) {
            activeWaveEvent = null;
            SoundFX.victory();
            Haptics.overload();
            if (!stats.noHealActive) {
              player.hp = Math.min(stats.maxHp, player.hp + 25);
            }
            metaState.credits += 25;
            saveMetaState();
            spawnShockwave(bc.x, bc.y, 120, '#ffd166', 0.42, 4.5);
            spawnBurst(bc.x, bc.y, '#ffd166', 24, 65, 220, 2.2, 4.6, 0.45);
            spawnFloatText(bc.x, bc.y - 18, getActiveLang() === 'en' ? '+25 CR · UPGRADE!' : '+25 CR · ¡MEJORA!', '#ffd166', true);
            openLevelUpDraft(true);
            return;
          }
        }
      }
      if (activeWaveEvent && activeWaveEvent.timer <= 0) {
        activeWaveEvent = null;
      }
    }

    // Update falling meteors from Meteor Shower event
    for (let m = meteors.length - 1; m >= 0; m--) {
      const mt = meteors[m];
      mt.timer -= simDt;
      if (mt.timer <= 0) {
        SoundFX.explosion(worldToPan(mt.x), true);
        addShake(0.28);
        spawnShockwave(mt.x, mt.y, mt.radius, '#ff7b29', 0.3, 3.2);
        spawnBurst(mt.x, mt.y, '#ff7b29', 14, 45, 165, 2, 4, 0.34);
        if (Math.hypot(player.x - mt.x, player.y - mt.y) <= mt.radius + player.radius * 0.5) {
          damagePlayer(mt.damage || 18);
          if (gameState !== 'playing') return;
        }
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          if (Math.hypot(e.x - mt.x, e.y - mt.y) <= mt.radius + e.radius) {
            damageEnemy(e, Math.round(45 + stats.damage * 1.4), 0, 0, 120, false, false, 'blast');
          }
        }
        spawnGem(mt.x, mt.y, 4, '#ffd166', 5.5);
        meteors.splice(m, 1);
      }
    }

    // Smart Priority Auto-Fire (boosted inside Ion Storm planets AND during Golden Overdrive!)
    const targetPool = getTargetableEnemies();
    lockedTarget = Logic.findPriorityTarget(player, targetPool, stats.range);
    player.fireCooldown -= simDt;
    const overdriveFireMult = comboState.overdriveTimer > 0 ? 1.25 : 1.0;
    if (lockedTarget && player.fireCooldown <= 0) {
      firePlayerWeapon(lockedTarget);
      player.fireCooldown = 1 / (stats.fireRate * activePlanetState.fireRateMultiplier * overdriveFireMult);
    }

    // Autonomous Escort Drone (orbits ship, fires targeting lasers & sweeps nearby XP crystals!)
    if (stats.droneLevel > 0) {
      droneState.angle += simDt * 2.15;
      const targetDx = player.x + Math.cos(droneState.angle) * 44;
      const targetDy = player.y + Math.sin(droneState.angle) * 44;
      droneState.x += (targetDx - droneState.x) * (1 - Math.exp(-10 * simDt));
      droneState.y += (targetDy - droneState.y) * (1 - Math.exp(-10 * simDt));
      if (droneState.laser) {
        droneState.laser.life -= simDt;
        if (droneState.laser.life <= 0) droneState.laser = null;
      }
      // Drone pulls nearby gems toward player
      for (let gi = 0; gi < gems.length; gi++) {
        const gm = gems[gi];
        if (!gm.magnetized && Math.hypot(gm.x - droneState.x, gm.y - droneState.y) <= 52) {
          gm.magnetized = true;
        }
      }
      droneState.fireCd -= simDt;
      if (droneState.fireCd <= 0) {
        const dTarget = Logic.findPriorityTarget(droneState, targetPool, 185);
        if (dTarget) {
          const isCryoDrone = Boolean(stats.evoCryoAegis);
          const dRate = (stats.droneFireRate || 1.3) * (isCryoDrone ? 1.35 : 1);
          droneState.fireCd = 1 / dRate;
          const ddx = dTarget.x - droneState.x;
          const ddy = dTarget.y - droneState.y;
          const dd = Math.hypot(ddx, ddy) || 1;
          const dDmg = Math.round((stats.droneDamage || 16) * (isCryoDrone ? 1.3 : 1));
          damageEnemy(dTarget, dDmg, ddx / dd, ddy / dd, 70, false, false, isCryoDrone ? 'evo_cryo_aegis' : 'drone');
          if (isCryoDrone && !dTarget.dead) {
            dTarget.freezeTimer = Math.max(dTarget.freezeTimer || 0, 1.1);
          }
          droneState.laser = {
            x1: droneState.x,
            y1: droneState.y,
            x2: dTarget.x,
            y2: dTarget.y,
            color: isCryoDrone ? '#7ef0ff' : '#38bdf8',
            life: 0.14,
            maxLife: 0.14
          };
        }
      }
    }

    // Orbital Empire Allied Fleet Escort Wingmen (Light Fighters & Cruisers orbiting and firing at foes)
    for (let wi = 0; wi < escortWingmen.length; wi++) {
      const wm = escortWingmen[wi];
      const isCruiser = wm.kind === 'cruiser';
      wm.angle += simDt * (isCruiser ? 1.15 : 1.85);
      const tx = player.x + Math.cos(wm.angle) * wm.orbitR;
      const ty = player.y + Math.sin(wm.angle) * wm.orbitR;
      wm.x += (tx - wm.x) * (1 - Math.exp(-8 * simDt));
      wm.y += (ty - wm.y) * (1 - Math.exp(-8 * simDt));
      if (wm.laser) {
        wm.laser.life -= simDt;
        if (wm.laser.life <= 0) wm.laser = null;
      }
      wm.fireCd -= simDt;
      if (wm.fireCd <= 0) {
        const wTarget = Logic.findPriorityTarget(wm, targetPool, isCruiser ? 215 : 175);
        if (wTarget) {
          wm.fireCd = isCruiser ? 1.85 : 1.15;
          const wdx = wTarget.x - wm.x;
          const wdy = wTarget.y - wm.y;
          const wd = Math.hypot(wdx, wdy) || 1;
          wm.heading = Math.atan2(wdy, wdx);
          const wDmg = Math.round((isCruiser ? 22 : 8) * (1 + (stats.damage / 20) * 0.22));
          damageEnemy(wTarget, wDmg, wdx / wd, wdy / wd, isCruiser ? 115 : 45, false, false, 'fleet');
          wm.laser = {
            x1: wm.x,
            y1: wm.y,
            x2: wTarget.x,
            y2: wTarget.y,
            color: isCruiser ? '#ffd166' : '#60a5fa',
            width: isCruiser ? 4.4 : 2.6,
            life: 0.14,
            maxLife: 0.14
          };
        } else {
          wm.heading = wm.angle + Math.PI * 0.5;
        }
      }
    }

    // Orbital Empire Colony Defense Mode: Shield Dome regen + Light Laser & Gauss Cannon turrets
    if (colonyState.active) {
      if (colonyState.hitCooldown > 0) colonyState.hitCooldown -= simDt;
      if (colonyState.hitFlash > 0) colonyState.hitFlash -= simDt;
      if (colonyState.regenDelay > 0) {
        colonyState.regenDelay -= simDt;
      } else if (colonyState.shield < colonyState.maxShield) {
        colonyState.shield = Math.min(colonyState.maxShield, colonyState.shield + 14 * simDt);
      }
      for (let cl = colonyLasers.length - 1; cl >= 0; cl--) {
        colonyLasers[cl].life -= simDt;
        if (colonyLasers[cl].life <= 0) colonyLasers.splice(cl, 1);
      }
      for (let ti = 0; ti < colonyState.turrets.length; ti++) {
        const tur = colonyState.turrets[ti];
        tur.angle += simDt * 0.25;
        const tx = colonyState.x + Math.cos(tur.angle) * (colonyState.radius + 9);
        const ty = colonyState.y + Math.sin(tur.angle) * (colonyState.radius + 9);
        tur.fireCd -= simDt;
        if (tur.fireCd <= 0) {
          const isGauss = tur.kind === 'gauss_cannon';
          const target = Logic.findPriorityTarget({ x: tx, y: ty }, enemies, isGauss ? 340 : 240);
          if (target) {
            tur.fireCd = isGauss ? 1.45 : 0.62;
            const tdx = target.x - tx;
            const tdy = target.y - ty;
            const td = Math.hypot(tdx, tdy) || 1;
            tur.aim = Math.atan2(tdy, tdx);
            const tDmg = isGauss ? 54 : 16;
            damageEnemy(target, tDmg, tdx / td, tdy / td, isGauss ? 155 : 55, false, false, 'defenses');
            colonyLasers.push({
              x1: tx,
              y1: ty,
              x2: target.x,
              y2: target.y,
              color: isGauss ? '#f472b6' : '#38ff9c',
              width: isGauss ? 5.2 : 2.8,
              life: 0.16,
              maxLife: 0.16
            });
          }
        }
      }
    }

    // Golden Evolution: Singularity Vortices (pull enemies & deal crushing damage)
    for (let si = singularities.length - 1; si >= 0; si--) {
      const sv = singularities[si];
      sv.life -= simDt;
      if (sv.life <= 0) {
        singularities.splice(si, 1);
        continue;
      }
      sv.tickCd -= simDt;
      const doTick = sv.tickCd <= 0;
      if (doTick) sv.tickCd = 0.42;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead) continue;
        const dx = sv.x - e.x;
        const dy = sv.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d <= sv.radius + e.radius) {
          const pull = (e.type === 'boss' ? 24 : 120) * simDt;
          e.x += (dx / d) * pull;
          e.y += (dy / d) * pull;
          if (doTick) {
            damageEnemy(e, Math.round(stats.damage * 0.42), dx / d, dy / d, 30, true, false, 'evo_singularity', true);
          }
        }
      }
    }

    // Active Ultimate: Sweeping Orbital Solar Beam
    if (activeSolarBeam.active) {
      activeSolarBeam.timer -= simDt;
      if (activeSolarBeam.timer <= 0) {
        activeSolarBeam.active = false;
        if (ultBtnMap.beam) ultBtnMap.beam.classList.remove('firing');
      } else {
        const beamSkill = Logic.ULTIMATE_CATALOG.beam;
        const targetForBeam = (lockedTarget && isOnScreen(lockedTarget.x, lockedTarget.y, 0.50, 0.48))
          ? lockedTarget
          : Logic.findPriorityTarget(player, targetPool, activeSolarBeam.length);
        if (targetForBeam) {
          const desired = Math.atan2(targetForBeam.y - player.y, targetForBeam.x - player.x);
          let diff = desired - activeSolarBeam.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          activeSolarBeam.angle += Math.max(-3.6 * simDt, Math.min(3.6 * simDt, diff));
        } else {
          activeSolarBeam.angle += 1.2 * simDt;
        }
        player.angle = activeSolarBeam.angle;

        for (let bIdx = enemyBullets.length - 1; bIdx >= 0; bIdx--) {
          const b = enemyBullets[bIdx];
          if (Logic.isPointOnBeam(player, activeSolarBeam.angle, activeSolarBeam.length, activeSolarBeam.halfWidth + 4, b, b.radius)) {
            spawnBurst(b.x, b.y, '#ff9e2c', 3, 25, 80, 1.4, 2.4, 0.16);
            enemyBullets.splice(bIdx, 1);
          }
        }

        if (Math.random() < simDt * 26) {
          const along = 28 + Math.random() * (activeSolarBeam.length - 40);
          const bx = player.x + Math.cos(activeSolarBeam.angle) * along;
          const by = player.y + Math.sin(activeSolarBeam.angle) * along;
          spawnParticle(bx, by, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, 2.4, '#ffd166', 0.22, 0.9);
        }

        activeSolarBeam.tickTimer -= simDt;
        if (activeSolarBeam.tickTimer <= 0) {
          activeSolarBeam.tickTimer = beamSkill.tickInterval;
          addShake(0.08);
          const tickDmg = Math.round((beamSkill.baseTickDamage + stats.damage * beamSkill.damageScale) * (stats.ultimatePower || 1));
          const dirX = Math.cos(activeSolarBeam.angle);
          const dirY = Math.sin(activeSolarBeam.angle);
          for (let j = 0; j < enemies.length; j++) {
            const e = enemies[j];
            if (e.dead) continue;
            if (Logic.isPointOnBeam(player, activeSolarBeam.angle, activeSolarBeam.length, activeSolarBeam.halfWidth, e, e.radius)) {
              damageEnemy(e, tickDmg, dirX, dirY, 65, false, true, 'ult_beam');
              spawnBurst(e.x, e.y, '#ff9e2c', 4, 40, 120, 1.8, 3.2, 0.2);
            }
          }
          for (let a = 0; a < asteroids.length; a++) {
            const ast = asteroids[a];
            if (ast.hp <= 0) continue;
            if (Logic.isPointOnBeam(player, activeSolarBeam.angle, activeSolarBeam.length, activeSolarBeam.halfWidth, ast, ast.radius)) {
              damageAsteroid(ast, tickDmg);
            }
          }
        }
      }
    }

    // Orbital Defensive Orbs + Golden Evolution Anillo Tesla electric ring
    if (stats.orbCount > 0) {
      player.orbAngle += stats.orbSpeed * simDt;
      for (let k = 0; k < stats.orbCount; k++) {
        const ang = player.orbAngle + (k / stats.orbCount) * Math.PI * 2;
        const ox = player.x + Math.cos(ang) * stats.orbRadius;
        const oy = player.y + Math.sin(ang) * stats.orbRadius;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead || e.orbHitCd > 0) continue;
          const dx = e.x - ox;
          const dy = e.y - oy;
          const hitR = e.radius + 9;
          if (dx * dx + dy * dy <= hitR * hitR) {
            const dist = Math.hypot(dx, dy) || 1;
            e.orbHitCd = 0.38;
            damageEnemy(e, stats.orbDamage, dx / dist, dy / dist, 90, false, false, 'orbitals');
          }
        }
      }
      if (stats.evoTeslaRing && stats.orbCount >= 2) {
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead || e.orbHitCd > 0) continue;
          const dToP = Math.hypot(e.x - player.x, e.y - player.y);
          if (Math.abs(dToP - stats.orbRadius) <= e.radius + 13) {
            e.orbHitCd = 0.34;
            const nx = dToP > 0.1 ? (e.x - player.x) / dToP : 1;
            const ny = dToP > 0.1 ? (e.y - player.y) / dToP : 0;
            activeLightningArcs.push({
              points: buildLightningPath(player.x + nx * stats.orbRadius, player.y + ny * stats.orbRadius, e.x, e.y),
              life: 0.18,
              maxLife: 0.18,
              color: '#ffd166'
            });
            damageEnemy(e, Math.round(stats.orbDamage * 0.85), nx, ny, 90, false, false, 'evo_tesla_ring');
          }
        }
      }
    }

    // Golden Evolution: Lluvia de Racimo sub-munitions
    for (let i = clusterBombs.length - 1; i >= 0; i--) {
      const cb = clusterBombs[i];
      cb.x += cb.vx * simDt;
      cb.y += cb.vy * simDt;
      cb.vx *= Math.pow(0.9, simDt * 60);
      cb.vy *= Math.pow(0.9, simDt * 60);
      cb.life -= simDt;
      if (cb.life <= 0) {
        spawnShockwave(cb.x, cb.y, cb.radius, '#ffd166', 0.2, 2.2);
        spawnBurst(cb.x, cb.y, '#ff9e2c', 6, 40, 125, 1.6, 3.0, 0.22);
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead) continue;
          const dx = e.x - cb.x;
          const dy = e.y - cb.y;
          const d = Math.hypot(dx, dy);
          if (d <= cb.radius + e.radius) {
            damageEnemy(e, cb.damage, d > 0.1 ? dx / d : 1, d > 0.1 ? dy / d : 0, 75, true, false, 'evo_cluster_rain');
          }
        }
        clusterBombs.splice(i, 1);
      }
    }

    // Player Projectiles (enemies + boss destructible shield segments + destructible asteroids + pierce support)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      if (pr.trail) {
        pr.trail.unshift(pr.x, pr.y);
        if (pr.trail.length > 10) pr.trail.length = 10;
      }
      pr.x += pr.vx * simDt;
      pr.y += pr.vy * simDt;
      pr.life -= simDt;
      if (pr.life <= 0) {
        projectiles.splice(i, 1);
        continue;
      }
      let removeProj = false;

      for (let a = 0; a < asteroids.length; a++) {
        const ast = asteroids[a];
        if (ast.hp <= 0) continue;
        const adx = ast.x - pr.x;
        const ady = ast.y - pr.y;
        const ar = ast.radius + pr.radius;
        if (adx * adx + ady * ady <= ar * ar) {
          damageAsteroid(ast, pr.damage);
          removeProj = true;
          break;
        }
      }
      if (removeProj) {
        projectiles.splice(i, 1);
        continue;
      }

      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead || (pr.hitIds && pr.hitIds[e.id])) continue;

        // Boss destructible orbiting shield segments absorb shots before breaking!
        if (e.type === 'boss' && e.shieldNodes) {
          let hitShield = false;
          const orbitR = e.radius + 17;
          for (let sn = 0; sn < e.shieldNodes.length; sn++) {
            const node = e.shieldNodes[sn];
            if (node.hp <= 0) continue;
            const na = (e.shieldAngle || 0) + node.angleOffset;
            const nx = e.x + Math.cos(na) * orbitR;
            const ny = e.y + Math.sin(na) * orbitR;
            const sdx = nx - pr.x;
            const sdy = ny - pr.y;
            const sr = 12 + pr.radius;
            if (sdx * sdx + sdy * sdy <= sr * sr) {
              node.hp -= pr.damage;
              node.flash = 0.1;
              damageLog.main = (damageLog.main || 0) + pr.damage;
              SoundFX.shieldHit(worldToPan(nx));
              if (e.shieldRipples && e.shieldRipples.length < 6) {
                e.shieldRipples.push({
                  angle: na,
                  life: 0.42,
                  maxLife: 0.42,
                  color: '#7ef0ff'
                });
              }
              spawnBurst(nx, ny, '#7ef0ff', 5, 45, 130, 1.5, 2.8, 0.2);
              if (node.hp <= 0) {
                SoundFX.shieldBreak(worldToPan(nx));
                SoundFX.explosion(worldToPan(nx), true);
                Haptics.crit();
                addShake(0.32);
                triggerFxChroma(0.45, 0.045);
                if (fracturePool) fracturePool.spawn(nx, ny, 14, '#7ef0ff', 6, na, true);
                grantUltimateEnergy(30);
                spawnShockwave(nx, ny, 48, '#ffd166', 0.28, 3.0);
                spawnBurst(nx, ny, '#ffd166', 14, 55, 175, 2, 3.8, 0.34);
                spawnFloatText(nx, ny - 10, getActiveLang() === 'en' ? 'SHIELD BROKEN!' : '¡ESCUDO ROTO!', '#ffd166', true);
              }
              hitShield = true;
              removeProj = true;
              break;
            }
          }
          if (hitShield) break;
        }

        const dx = e.x - pr.x;
        const dy = e.y - pr.y;
        const r = e.radius + pr.radius;
        if (dx * dx + dy * dy <= r * r) {
          const spd = Math.hypot(pr.vx, pr.vy) || 1;
          damageEnemy(e, pr.damage, pr.vx / spd, pr.vy / spd, 115, false, false, 'main');
          if (pr.pierceLeft > 0) {
            pr.pierceLeft -= 1;
            if (pr.hitIds) pr.hitIds[e.id] = true;
          } else {
            removeProj = true;
            break;
          }
        }
      }
      if (removeProj) projectiles.splice(i, 1);
    }

    // Enemy AI, 2-Phase Sector Boss Bullet-Hell, Freeze & Soft Separation
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) {
        enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.orbHitCd > 0) e.orbHitCd -= simDt;
      if (e.contactCd > 0) e.contactCd -= simDt;
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - simDt);
      if (e.type === 'boss' && e.shieldNodes) {
        e.shieldAngle = (e.shieldAngle || 0) + simDt * (e.bossPhase === 2 ? 1.45 : 0.92);
        for (let sn = 0; sn < e.shieldNodes.length; sn++) {
          if (e.shieldNodes[sn].flash > 0) e.shieldNodes[sn].flash -= dt;
        }
        if (e.shieldRipples && e.shieldRipples.length > 0) {
          for (let sr = e.shieldRipples.length - 1; sr >= 0; sr--) {
            e.shieldRipples[sr].life -= dt;
            if (e.shieldRipples[sr].life <= 0) e.shieldRipples.splice(sr, 1);
          }
        }
      }

      if (e.type === 'boss' && e.bossIntroTimer > 0) {
        e.bossIntroTimer = Math.max(0, e.bossIntroTimer - simDt);
        const destX = player.x;
        const destY = player.y + (e.bossTargetOffsetY || -viewH * 0.24);
        const gLerp = 1 - Math.exp(-3.4 * simDt);
        e.x += (destX - e.x) * gLerp;
        e.y += (destY - e.y) * gLerp;
        e.angle = Math.atan2(player.y - e.y, player.x - e.x);
        continue;
      }

      const dxToP = player.x - e.x;
      const dyToP = player.y - e.y;
      const distToP = Math.hypot(dxToP, dyToP) || 1;

      // Boss Phase 2 transition at 50% HP
      if (e.type === 'boss' && e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
        e.bossPhase = 2;
        SoundFX.bossWarn();
        Haptics.boss();
        addShake(0.6);
        spawnShockwave(e.x, e.y, 130, '#ffd166', 0.42, 4.5);
        spawnBurst(e.x, e.y, '#ff2957', 22, 65, 220, 2.2, 4.8, 0.42);
        const isEnP2 = getActiveLang() === 'en';
        showAlert((isEnP2 ? '' : '¡') + (e.bossName || (isEnP2 ? 'BOSS' : 'JEFE')) + (isEnP2 ? ' · PHASE 2!' : ' · FASE 2!'), 2.5);
      }

      if (e.freezeTimer <= 0) {
        if (e.type === 'shooter') {
          e.aiTimer -= simDt;
          if (e.aiState === 'move' && e.aiTimer <= 0 && distToP < 310 && countActiveTelegraphs() < 6) {
            e.aiState = 'telegraph';
            e.aiTimer = 0.50;
            e.aimAngle = Math.atan2(dyToP, dxToP);
            SoundFX.enemyTelegraph(worldToPan(e.x));
          } else if (e.aiState === 'telegraph') {
            e.aimAngle = Math.atan2(dyToP, dxToP);
            if (e.aiTimer <= 0) {
              const shooterAngles = currentWave >= 4 ? [e.aimAngle - 0.14, e.aimAngle + 0.14] : [e.aimAngle];
              for (let sa = 0; sa < shooterAngles.length; sa++) {
                const sAng = shooterAngles[sa];
                enemyBullets.push({
                  x: e.x + Math.cos(sAng) * 14,
                  y: e.y + Math.sin(sAng) * 14,
                  vx: Math.cos(sAng) * 225,
                  vy: Math.sin(sAng) * 225,
                  radius: 5.5,
                  damage: e.damage,
                  color: '#d988ff',
                  life: 2.6
                });
              }
              e.aiState = 'move';
              e.aiTimer = 1.55 + Math.random() * 0.65;
            }
          }
        } else if (e.type === 'charger') {
          e.aiTimer -= simDt;
          if (e.aiState === 'move' && e.aiTimer <= 0 && distToP < 250 && distToP > 55 && countActiveTelegraphs() < 6) {
            e.aiState = 'telegraph';
            e.aiTimer = 0.42;
            e.aimAngle = Math.atan2(dyToP, dxToP);
            SoundFX.enemyTelegraph(worldToPan(e.x));
          } else if (e.aiState === 'telegraph' && e.aiTimer <= 0) {
            e.aiState = 'dash';
            e.aiTimer = 0.48;
            spawnBurst(e.x, e.y, '#9dff1a', 6, 35, 95, 1.8, 3.2, 0.22);
          } else if (e.aiState === 'dash' && e.aiTimer <= 0) {
            e.aiState = 'recover';
            e.aiTimer = 0.45;
          } else if (e.aiState === 'recover' && e.aiTimer <= 0) {
            e.aiState = 'move';
            e.aiTimer = 1.2 + Math.random() * 0.55;
          }
        } else if (e.type === 'boss') {
          e.aiTimer -= simDt;
          if (e.aiState === 'move' && e.aiTimer <= 0) {
            e.aiState = 'telegraph';
            e.aiTimer = e.bossPhase === 2 ? 0.46 : 0.58;
            e.aimAngle = Math.atan2(dyToP, dxToP);
            SoundFX.enemyTelegraph(worldToPan(e.x));
          } else if (e.aiState === 'telegraph' && e.aiTimer <= 0) {
            e.bossPatternToggle = (e.bossPatternToggle || 0) + 1;
            if (e.bossPhase === 2 && e.bossPatternToggle % 2 === 0) {
              // Phase 2 readable 5-bolt aimed spread + counter-spiral 8-ring
              for (let f = -2; f <= 2; f++) {
                const ang = e.aimAngle + f * 0.19;
                enemyBullets.push({
                  x: e.x + Math.cos(ang) * 28,
                  y: e.y + Math.sin(ang) * 28,
                  vx: Math.cos(ang) * 235,
                  vy: Math.sin(ang) * 235,
                  radius: 6.2,
                  damage: 16,
                  color: '#ffd166',
                  life: 3.1
                });
              }
              for (let b = 0; b < 8; b++) {
                const ang = e.aimAngle + (b / 8) * Math.PI * 2 + 0.24;
                enemyBullets.push({
                  x: e.x + Math.cos(ang) * 26,
                  y: e.y + Math.sin(ang) * 26,
                  vx: Math.cos(ang) * 185,
                  vy: Math.sin(ang) * 185,
                  radius: 6.5,
                  damage: 16,
                  color: '#ff527b',
                  life: 3.2
                });
              }
            } else {
              const bolts = e.bossPhase === 2 ? 12 : 8;
              const ringSpd = e.bossPhase === 2 ? 210 : 205;
              for (let b = 0; b < bolts; b++) {
                const ang = e.aimAngle + (b / bolts) * Math.PI * 2;
                enemyBullets.push({
                  x: e.x + Math.cos(ang) * 26,
                  y: e.y + Math.sin(ang) * 26,
                  vx: Math.cos(ang) * ringSpd,
                  vy: Math.sin(ang) * ringSpd,
                  radius: 6.5,
                  damage: 16,
                  color: e.bossPhase === 2 ? '#ff9e2c' : '#ff527b',
                  life: 3.0
                });
              }
              if (e.bossPhase === 1) {
                for (let f = -1; f <= 1; f++) {
                  const ang = e.aimAngle + f * 0.18;
                  enemyBullets.push({
                    x: e.x + Math.cos(ang) * 28,
                    y: e.y + Math.sin(ang) * 28,
                    vx: Math.cos(ang) * 215,
                    vy: Math.sin(ang) * 215,
                    radius: 6.2,
                    damage: 16,
                    color: '#ffd166',
                    life: 3.0
                  });
                }
              }
            }
            spawnShockwave(e.x, e.y, e.bossPhase === 2 ? 86 : 72, e.bossPhase === 2 ? '#ffd166' : '#ff2957', 0.28, 3.2);
            e.aiState = 'move';
            e.aiTimer = e.bossPhase === 2 ? 1.55 : 2.1;
          }
        }
      }

      // In Colony Defense mode, enemies march toward the Orbital Colony unless player intercepts nearby
      const steerTarget = (colonyState.active && distToP > 115) ? colonyState : player;
      const steer = Logic.computeEnemySteering(e, steerTarget, elapsedTime);
      const ePlanet = Logic.evaluatePlanetEffects(e, visiblePlanets, elapsedTime);
      const freezeMult = e.freezeTimer > 0 ? 0.16 : 1;
      e.vx = steer.vx * ePlanet.enemySpeedMultiplier * freezeMult + ePlanet.pullX * 0.65;
      e.vy = steer.vy * ePlanet.enemySpeedMultiplier * freezeMult + ePlanet.pullY * 0.65;
      e.planetSlow = ePlanet.enemySpeedMultiplier < 0.85 || e.freezeTimer > 0;
      e.planetBurn = ePlanet.enemyDps > 0;

      if (ePlanet.enemyDps > 0) {
        e.hp -= ePlanet.enemyDps * simDt;
        if (Math.random() < simDt * 5) {
          spawnParticle(e.x, e.y, (Math.random() - 0.5) * 30, -35, 1.8, '#ff7b29', 0.25, 0.9);
        }
        if (e.hp <= 0) {
          killEnemy(e);
          continue;
        }
      }

      const kbDamp = Math.pow(0.82, simDt * 60);
      e.kx *= kbDamp;
      e.ky *= kbDamp;

      e.x += (e.vx + e.kx) * simDt;
      e.y += (e.vy + e.ky) * simDt;
      Logic.resolvePlanetCollision(e, visiblePlanets);

      // Soft asteroid collision for enemies
      for (let a = 0; a < asteroids.length; a++) {
        const ast = asteroids[a];
        const adx = e.x - ast.x;
        const ady = e.y - ast.y;
        const adist = Math.hypot(adx, ady) || 0.001;
        const minA = ast.radius + e.radius;
        if (adist < minA) {
          e.x = ast.x + (adx / adist) * minA;
          e.y = ast.y + (ady / adist) * minA;
        }
      }

      if (Math.abs(e.vx) > 2 || Math.abs(e.vy) > 2) {
        e.angle = Math.atan2(e.vy, e.vx);
      }

      if (distToP > 640 && e.type !== 'boss') {
        const wrapAng = Math.atan2(-dyToP, -dxToP) + (Math.random() - 0.5) * 0.8;
        const ringR = Math.hypot(viewW * 0.52, viewH * 0.52) + 38;
        e.x = player.x + Math.cos(wrapAng) * ringR;
        e.y = player.y + Math.sin(wrapAng) * ringR;
      }

      // Colony Defense Core collision & Shield Dome absorption
      if (colonyState.active && !e.dead) {
        const cdx = e.x - colonyState.x;
        const cdy = e.y - colonyState.y;
        const cdist = Math.hypot(cdx, cdy) || 0.001;
        const minCol = colonyState.radius + e.radius;
        if (cdist < minCol) {
          const cpx = cdx / cdist;
          const cpy = cdy / cdist;
          e.x = colonyState.x + cpx * minCol;
          e.y = colonyState.y + cpy * minCol;
          e.kx += cpx * 130;
          e.ky += cpy * 130;
          if (colonyState.hitCooldown <= 0) {
            colonyState.hitCooldown = 0.45;
            colonyState.regenDelay = 4.0;
            colonyState.hitFlash = 0.18;
            let cDmg = e.type === 'boss' ? 36 : (e.type === 'tank' ? 22 : 12);
            if (colonyState.shield > 0) {
              const abs = Math.min(colonyState.shield, cDmg);
              colonyState.shield -= abs;
              cDmg -= abs;
              spawnShockwave(colonyState.x, colonyState.y, colonyState.radius + 14, '#60a5fa', 0.25, 3);
            }
            if (cDmg > 0) {
              colonyState.hp = Math.max(0, colonyState.hp - cDmg);
              addShake(0.35);
              SoundFX.playerHurt();
              spawnFloatText(colonyState.x, colonyState.y - colonyState.radius - 10, '-' + cDmg, '#ff3b5c', true);
            }
            if (colonyState.hp <= 0) {
              triggerDefeatSequence();
            }
          }
        }
      }

      const minDist = e.radius + player.radius - 2;
      if (distToP < minDist) {
        const pushX = -dxToP / distToP;
        const pushY = -dyToP / distToP;
        e.x += pushX * (minDist - distToP) * 0.55;
        e.y += pushY * (minDist - distToP) * 0.55;
        if (e.contactCd <= 0 && dashState.activeTimer <= 0) {
          damagePlayer(e.damage);
          e.contactCd = 0.55;
        }
      }
    }

    // Light O(n^2) enemy-enemy soft separation
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minSep = a.radius + b.radius + 2;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0.01 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const overlap = (minSep - d) * 0.32;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }

    // Enemy Projectiles (blocked by destructible asteroids & avoided during Dash i-frames)
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.x += b.vx * simDt;
      b.y += b.vy * simDt;
      b.life -= simDt;
      if (b.life <= 0) {
        enemyBullets.splice(i, 1);
        continue;
      }

      let blockedByAsteroid = false;
      for (let a = 0; a < asteroids.length; a++) {
        const ast = asteroids[a];
        if (ast.hp <= 0) continue;
        const adx = b.x - ast.x;
        const ady = b.y - ast.y;
        const ar = ast.radius + b.radius;
        if (adx * adx + ady * ady <= ar * ar) {
          damageAsteroid(ast, 10);
          spawnBurst(b.x, b.y, b.color, 4, 25, 85, 1.4, 2.4, 0.16);
          blockedByAsteroid = true;
          break;
        }
      }
      if (blockedByAsteroid) {
        enemyBullets.splice(i, 1);
        continue;
      }

      const dx = b.x - player.x;
      const dy = b.y - player.y;
      const r = b.radius + player.radius - 2;
      if (dx * dx + dy * dy <= r * r && dashState.activeTimer <= 0) {
        damagePlayer(b.damage);
        enemyBullets.splice(i, 1);
      }
    }

    // Magnetic XP Crystals (boosted inside Ion Storm planets)
    const effMagnet = stats.magnetRadius * activePlanetState.magnetMultiplier;
    const magSq = effMagnet * effMagnet;
    for (let i = gems.length - 1; i >= 0; i--) {
      const g = gems[i];
      g.pulse += simDt * 5.2;
      g.vx *= Math.pow(0.88, simDt * 60);
      g.vy *= Math.pow(0.88, simDt * 60);
      const dx = player.x - g.x;
      const dy = player.y - g.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < magSq) g.magnetized = true;

      if (g.magnetized) {
        const d = Math.sqrt(dSq) || 1;
        const pull = 390 + (1 - Math.min(1, d / effMagnet)) * 220;
        g.x += (dx / d) * pull * simDt;
        g.y += (dy / d) * pull * simDt;
      } else {
        g.x += g.vx * simDt;
        g.y += g.vy * simDt;
      }

      if (dSq <= (player.radius + 10) * (player.radius + 10)) {
        player.xp += g.value;
        grantUltimateEnergy(4);
        gems.splice(i, 1);
        SoundFX.gem(worldToPan(player.x));
        Haptics.gem();
        spawnBurst(player.x, player.y, g.color, 3, 25, 70, 1.4, 2.5, 0.16);
        if (player.xp >= player.xpNeeded) {
          player.xp -= player.xpNeeded;
          player.level += 1;
          player.xpNeeded = Logic.xpForLevel(player.level);
          syncHudDOM(true);
          openLevelUpDraft(false);
          return;
        }
      }
    }

    // Nano-Heal & Golden Orbital Chest Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.life -= simDt;
      if (pk.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      const dx = player.x - pk.x;
      const dy = player.y - pk.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < Math.min(72, stats.magnetRadius * 0.55)) {
        pk.x += (dx / d) * 280 * simDt;
        pk.y += (dy / d) * 280 * simDt;
      }
      if (d <= player.radius + (pk.kind === 'chest' ? 15 : 12)) {
        pickups.splice(i, 1);
        if (pk.kind === 'chest') {
          openChestRoulette(false);
          return;
        }
        if (stats.noHealActive) {
          grantUltimateEnergy(14);
          spawnFloatText(player.x, player.y - 18, '+14 ULT', '#22e8ff', true);
        } else {
          const healed = Math.min(stats.maxHp - player.hp, pk.amount);
          player.hp = Math.min(stats.maxHp, player.hp + pk.amount);
          SoundFX.heal();
          Haptics.gem();
          spawnFloatText(player.x, player.y - 18, '+' + Math.round(healed || pk.amount) + ' HP', '#22e58b', true);
          spawnBurst(player.x, player.y, '#22e58b', 10, 40, 120, 2, 3.6, 0.28);
        }
      }
    }

    syncHudDOM(false);
  }

  /* =====================================================================
   * 11. DIRECT DOM HUD UPDATES (ZERO LAYOUT THRASHING)
   * =================================================================== */
  function syncHudDOM(force) {
    const xpRatio = Math.max(0, Math.min(1, player.xp / (player.xpNeeded || 1)));
    xpFillEl.style.transform = 'scaleX(' + xpRatio.toFixed(4) + ')';

    const hpRatio = Math.max(0, Math.min(1, player.hp / stats.maxHp));
    const ghostRatio = Math.max(0, Math.min(1, player.ghostHp / stats.maxHp));
    hpFillEl.style.transform = 'scaleX(' + hpRatio.toFixed(4) + ')';
    hpGhostEl.style.transform = 'scaleX(' + ghostRatio.toFixed(4) + ')';
    hpFillEl.classList.toggle('low', hpRatio <= 0.3);

    const secInt = Math.floor(elapsedTime);
    if (force || secInt !== hudThrottleTime) {
      hudThrottleTime = secInt;
      hudTimeEl.textContent = Logic.formatTime(elapsedTime);
      xpProgressbarEl.setAttribute('aria-valuenow', String(Math.round(xpRatio * 100)));
    }
    if (force || kills !== lastRenderedKills) {
      lastRenderedKills = kills;
      hudKillsEl.textContent = String(kills);
    }
    if (force || player.level !== lastRenderedLevel) {
      lastRenderedLevel = player.level;
      hudLevelEl.textContent = String(player.level);
    }
    const hpInt = Math.ceil(player.hp);
    if (force || hpInt !== lastRenderedHp || stats.maxHp !== lastRenderedMaxHp) {
      lastRenderedHp = hpInt;
      lastRenderedMaxHp = stats.maxHp;
      hudHpEl.textContent = hpInt + '/' + stats.maxHp;
    }
    if (force || currentWave !== lastRenderedWave) {
      lastRenderedWave = currentWave;
      const isEnWave = getActiveLang() === 'en';
      if (activeMode === 'campaign') {
        hudWaveEl.textContent = 'S' + activeSector.index + (isEnWave ? ' · W' : ' · OL ') + currentWave;
      } else if (activeMode === 'defense') {
        hudWaveEl.textContent = (isEnWave ? 'COLONY · W' : 'COLONIA · OL ') + Math.min(5, currentWave) + '/5';
      } else if (activeMode === 'daily') {
        hudWaveEl.textContent = (isEnWave ? 'DAILY · W' : 'DIARIO · OL ') + currentWave;
      } else {
        hudWaveEl.textContent = (isEnWave ? 'WAVE ' : 'OLEADA ') + currentWave;
      }
    }

    // Sync Colony Defense Core HUD
    if (colonyHudEl && colonyState.active) {
      const isEnCol = getActiveLang() === 'en';
      const hpPct = Math.max(0, Math.min(100, Math.round((colonyState.hp / Math.max(1, colonyState.maxHp)) * 100)));
      const shPct = colonyState.maxShield > 0
        ? Math.max(0, Math.min(100, Math.round((colonyState.shield / colonyState.maxShield) * 100)))
        : 0;
      if (colonyHudTitleEl) colonyHudTitleEl.textContent = isEnCol ? 'ORBITAL COLONY [1:1:0]' : 'COLONIA ORBITAL [1:1:0]';
      if (colonyHudValEl) colonyHudValEl.textContent = hpPct + '% HP' + (colonyState.maxShield > 0 ? (' · ' + Math.round(colonyState.shield) + ' SH') : '');
      if (colonyHpFillEl) colonyHpFillEl.style.width = hpPct + '%';
      if (colonyShieldFillEl) colonyShieldFillEl.style.width = shPct + '%';
    }

    // Tactile Dash Button cooldown indicator
    if (btnDash) {
      const dashCdMax = stats.dashCooldown || 2.8;
      const dashReady = dashState.cooldown <= 0.01;
      btnDash.classList.toggle('cooling', !dashReady);
      if (dashCdFillEl) {
        const ratio = dashReady ? 0 : Math.min(1, dashState.cooldown / dashCdMax);
        dashCdFillEl.style.transform = 'scaleX(' + ratio.toFixed(3) + ')';
      }
      if (dashBtnLabelEl) {
        dashBtnLabelEl.textContent = dashReady ? 'DASH' : (dashState.cooldown.toFixed(1) + 's');
      }
    }

    // Combo & Overdrive HUD Badge
    if (comboHudEl) {
      const isOd = comboState.overdriveTimer > 0;
      const showCombo = comboState.count >= 2 || isOd;
      comboHudEl.classList.toggle('hidden', !showCombo);
      if (showCombo) {
        comboHudEl.classList.toggle('overdrive', isOd);
        if (comboMultValEl) comboMultValEl.textContent = 'x' + comboState.multiplier;
        if (comboLabelEl) comboLabelEl.textContent = isOd ? 'OVERDRIVE' : 'COMBO';
        if (comboCountValEl) comboCountValEl.textContent = isOd ? (comboState.overdriveTimer.toFixed(1) + 's') : String(comboState.count);
        if (comboBarFillEl) {
          const barPct = isOd
            ? Math.max(0, Math.min(100, (comboState.overdriveTimer / 6.0) * 100))
            : Math.max(0, Math.min(100, (comboState.timer / 3.4) * 100));
          comboBarFillEl.style.width = barPct.toFixed(1) + '%';
        }
      }
    }

    // Surprise Wave Event HUD strip
    const isEnHud = getActiveLang() === 'en';
    if (eventHudEl) {
      if (activeWaveEvent) {
        eventHudEl.classList.remove('hidden');
        eventHudEl.style.borderColor = activeWaveEvent.color + '99';
        eventHudNameEl.textContent = isEnHud ? (activeWaveEvent.nameEn || activeWaveEvent.name) : activeWaveEvent.name;
        if (activeWaveEvent.id === 'supply_beacon' && activeWaveEvent.beacon) {
          const rem = Math.max(0, activeWaveEvent.beacon.req - activeWaveEvent.beacon.hold);
          eventHudDetailEl.textContent = (isEnHud ? 'HOLD ' : 'RESISTE ') + rem.toFixed(1) + 's';
        } else {
          eventHudDetailEl.textContent = Math.ceil(activeWaveEvent.timer) + 's';
        }
      } else {
        eventHudEl.classList.add('hidden');
      }
    }

    // Planetary consequence contextual HUD bar
    const primaryP = activePlanetState.primaryPlanet;
    const pid = primaryP ? primaryP.id : '';
    if (force || pid !== lastRenderedPlanetId) {
      lastRenderedPlanetId = pid;
      if (primaryP) {
        planetZoneHudEl.classList.remove('hidden');
        planetZoneHudEl.style.borderColor = primaryP.accent + '99';
        planetZoneNameEl.textContent = isEnHud ? (primaryP.hudTitleEn || primaryP.hudTitle) : primaryP.hudTitle;
        planetZoneEffectEl.textContent = planetOverloads[primaryP.id]
          ? (isEnHud ? 'OVERLOAD ACTIVE!' : '¡SOBRECARGA ACTIVA!')
          : (isEnHud ? (primaryP.hudEffectEn || primaryP.hudEffect) : primaryP.hudEffect);
        planetZoneEffectEl.style.color = planetOverloads[primaryP.id] ? '#ffd166' : primaryP.accent;
      } else {
        planetZoneHudEl.classList.add('hidden');
      }
    }

    // Ultimate Charge Bar & 3-Tier Ability Button States
    const energyInt = Math.floor(ultimateState.energy);
    if (force || energyInt !== lastRenderedUltEnergyInt || ultimateState.charges !== lastRenderedUltCharges) {
      lastRenderedUltEnergyInt = energyInt;
      lastRenderedUltCharges = ultimateState.charges;
      ultChargeTextEl.textContent = ultimateState.charges + '/' + ultimateState.maxCharges + (isEnHud ? ' CHARGES' : ' CARGAS');
      ultProgressbarEl.setAttribute('aria-valuenow', String(energyInt));

      for (let s = 0; s < 3; s++) {
        const segEnergy = Math.max(0, Math.min(Logic.ULTIMATE_ENERGY_PER_CHARGE, ultimateState.energy - s * Logic.ULTIMATE_ENERGY_PER_CHARGE));
        const ratio = segEnergy / Logic.ULTIMATE_ENERGY_PER_CHARGE;
        ultSegFillEls[s].style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
        ultSegEls[s].classList.toggle('filled', ratio >= 0.999);
      }

      const ultIds = ['nova', 'storm', 'beam'];
      for (let u = 0; u < ultIds.length; u++) {
        const id = ultIds[u];
        const btn = ultBtnMap[id];
        if (!btn) continue;
        const ready = Logic.canActivateUltimate(ultimateState, id);
        btn.disabled = !ready;
        btn.classList.toggle('ready', ready);
        btn.classList.toggle('firing', id === 'beam' && activeSolarBeam.active);
      }
    }

    // Boss bar visibility & adaptive rhythmic music excitement sync
    let activeBoss = null;
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].type === 'boss' && !enemies[i].dead) {
        activeBoss = enemies[i];
        break;
      }
    }
    if (gameState === 'playing') {
      SoundFX.updateMusicProfile(Logic.computeMusicIntensity({
        wave: currentWave,
        enemyCount: enemies.length,
        bossActive: Boolean(activeBoss),
        hpRatio: hpRatio,
        solarBeamActive: activeSolarBeam.active,
        overdriveActive: comboState.overdriveTimer > 0
      }));
    }
    if (activeBoss) {
      bossHudEl.classList.remove('hidden');
      const pct = Math.max(0, Math.min(1, activeBoss.hp / activeBoss.maxHp));
      bossBarFillEl.style.transform = 'scaleX(' + pct.toFixed(4) + ')';
      const baseName = activeBoss.bossName || ((isEnHud ? 'ALPHA CORE MK-' : 'NÚCLEO ALFA MK-') + activeBoss.bossTier);
      bossNameEl.textContent = baseName + (activeBoss.bossPhase === 2 ? (isEnHud ? ' · PHASE 2' : ' · FASE 2') : '');
      bossHpPctEl.textContent = Math.ceil(pct * 100) + '%';
    } else {
      bossHudEl.classList.add('hidden');
    }
  }

  /* =====================================================================
   * 12. HIGH-CONTRAST NEON CANVAS RENDERER
   * =================================================================== */
  function drawPolygon(x, y, radius, sides, rotation) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (i / sides) * Math.PI * 2;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function getActiveBiome() {
    if (activeMode === 'daily') return Logic.SECTOR_BIOMES.daily;
    if (activeMode === 'infinite') return Logic.SECTOR_BIOMES.infinite;
    const idx = activeSector ? activeSector.index : 1;
    return Logic.SECTOR_BIOMES[idx] || Logic.SECTOR_BIOMES[1];
  }

  function renderGrid(camX, camY) {
    const biome = getActiveBiome();
    const gpuOn = Boolean(fxCompositor && fxCompositor.isActive());
    const beatPulse = SoundFX.getBeatPulse();

    if (gpuOn) {
      // Transparent backing so the WebGPU / WebGL2 procedural nebula shines cleanly behind the arena
      ctx.clearRect(0, 0, viewW, viewH);
    } else {
      // Sector-specific deep cosmic backdrop (Canvas 2D fallback)
      ctx.fillStyle = biome.bg;
      ctx.fillRect(0, 0, viewW, viewH);

      const neb1X = (((-camX * 0.08 + 90) % (viewW + 300)) + (viewW + 300)) % (viewW + 300) - 150;
      const neb1Y = (((-camY * 0.08 + 160) % (viewH + 300)) + (viewH + 300)) % (viewH + 300) - 150;
      const nGrad1 = ctx.createRadialGradient(neb1X, neb1Y, 12, neb1X, neb1Y, 210);
      nGrad1.addColorStop(0, biome.nebA);
      nGrad1.addColorStop(0.55, biome.nebA.replace(/[\d.]+\)$/, '0.045)'));
      nGrad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nGrad1;
      ctx.fillRect(neb1X - 210, neb1Y - 210, 420, 420);

      const neb2X = (((-camX * 0.055 + 310) % (viewW + 320)) + (viewW + 320)) % (viewW + 320) - 160;
      const neb2Y = (((-camY * 0.055 + 540) % (viewH + 320)) + (viewH + 320)) % (viewH + 320) - 160;
      const nGrad2 = ctx.createRadialGradient(neb2X, neb2Y, 10, neb2X, neb2Y, 220);
      nGrad2.addColorStop(0, biome.nebB);
      nGrad2.addColorStop(0.55, biome.nebB.replace(/[\d.]+\)$/, '0.04)'));
      nGrad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nGrad2;
      ctx.fillRect(neb2X - 220, neb2Y - 220, 440, 440);
    }

    // Multi-layer parallax twinkling starfield + warp-speed star streaks on Dash/Overdrive
    const isWarp = gameState === 'playing' && (dashState.activeTimer > 0 || comboState.overdriveTimer > 0);
    const warpX = isWarp ? -player.vx * 0.028 : 0;
    const warpY = isWarp ? -player.vy * 0.028 : 0;
    for (let i = 0; i < STAR_COUNT; i++) {
      const st = starfield[i];
      const layer = i % 9 === 0 ? 0.58 : st.layer;
      const sx = (((st.x - camX * layer) % viewW) + viewW) % viewW;
      const sy = (((st.y - camY * layer) % viewH) + viewH) % viewH;
      const tw = 0.36 + 0.5 * Math.sin(elapsedTime * 1.9 + st.twinkle);
      ctx.globalAlpha = layer > 0.5 ? tw * 0.52 : tw;
      if (isWarp && layer > 0.25 && (Math.abs(warpX) + Math.abs(warpY) > 1.5)) {
        ctx.strokeStyle = st.color;
        ctx.lineWidth = Math.max(0.8, st.size * 0.72);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + warpX * layer * 1.6, sy + warpY * layer * 1.6);
        ctx.stroke();
      } else {
        ctx.fillStyle = st.color;
        ctx.beginPath();
        ctx.arc(sx, sy, st.size, 0, Math.PI * 2);
        ctx.fill();
        if (i % 13 === 0 && tw > 0.65) {
          ctx.globalAlpha = (tw - 0.55) * 0.55;
          ctx.fillRect(sx - st.size * 2.2, sy - 0.4, st.size * 4.4, 0.8);
          ctx.fillRect(sx - 0.4, sy - st.size * 2.2, 0.8, st.size * 4.4);
        }
      }
    }
    ctx.globalAlpha = 1;

    if (spaceGrid) {
      spaceGrid.render(ctx, camX, camY, viewW, viewH, biome, beatPulse);
      return;
    }

    // Fallback static tactical coordinate grid
    const spacing = 64;
    const offsetX = ((-camX % spacing) + spacing) % spacing;
    const offsetY = ((-camY % spacing) + spacing) % spacing;

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = biome.gridMinor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < viewW; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewH);
    }
    for (let y = offsetY; y < viewH; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(viewW, y);
    }
    ctx.stroke();

    const major = spacing * 2;
    const mOffX = ((-camX % major) + major) % major;
    const mOffY = ((-camY % major) + major) % major;
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = biome.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = mOffX; x < viewW; x += major) {
      for (let y = mOffY; y < viewH; y += major) {
        ctx.moveTo(x - 3.5, y);
        ctx.lineTo(x + 3.5, y);
        ctx.moveTo(x, y - 3.5);
        ctx.lineTo(x, y + 3.5);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  const planetSpriteCache = new Map();

  function makePlanetRand(seedVal) {
    let s = Math.floor((seedVal || 1) * 100000) | 0;
    if (s === 0) s = 9187;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return (s >>> 0) / 4294967296;
    };
  }

  function drawPlanetRingsHalf(oc, p, cr, isFront, rand) {
    oc.save();
    oc.rotate(p.tilt);
    const startA = isFront ? 0 : Math.PI;
    const endA = isFront ? Math.PI : Math.PI * 2;
    const isCryo = p.type === 'cryo';

    // Soft outer gossamer dust halo
    oc.strokeStyle = p.accent;
    oc.globalAlpha = isFront ? 0.24 : 0.14;
    oc.lineWidth = cr * 0.34;
    oc.beginPath();
    oc.ellipse(0, 0, cr * 1.84, cr * 0.45, 0, startA, endA);
    oc.stroke();

    // Main inner translucent Saturnian band
    oc.strokeStyle = isCryo ? '#7ef0ff' : '#9c6bff';
    oc.globalAlpha = isFront ? 0.56 : 0.32;
    oc.lineWidth = cr * 0.17;
    oc.beginPath();
    oc.ellipse(0, 0, cr * 1.56, cr * 0.38, 0, startA, endA);
    oc.stroke();

    // Bright sunlit mid-ring separated by Cassini gap
    oc.strokeStyle = p.rimColor;
    oc.globalAlpha = isFront ? 0.72 : 0.36;
    oc.lineWidth = cr * 0.1;
    oc.beginPath();
    oc.ellipse(0, 0, cr * 1.88, cr * 0.46, 0, startA, endA);
    oc.stroke();

    // Crisp outer hairline ringlet
    oc.strokeStyle = '#ffffff';
    oc.globalAlpha = isFront ? 0.48 : 0.24;
    oc.lineWidth = 1.25;
    oc.beginPath();
    oc.ellipse(0, 0, cr * 2.08, cr * 0.51, 0, startA, endA);
    oc.stroke();

    // Sparkling ice / dust glints embedded along the ring arc
    const glintCount = 16;
    oc.fillStyle = '#ffffff';
    for (let i = 0; i < glintCount; i++) {
      const a = startA + rand() * Math.PI;
      const ringScale = 1.44 + rand() * 0.68;
      const gx = Math.cos(a) * cr * ringScale;
      const gy = Math.sin(a) * cr * (ringScale * 0.245);
      oc.globalAlpha = (isFront ? 0.52 : 0.26) * (0.5 + rand() * 0.5);
      oc.beginPath();
      oc.arc(gx, gy, 0.7 + rand() * 1.15, 0, Math.PI * 2);
      oc.fill();
    }

    // Planetary nightside shadow cast across ONLY the back half of the rings (clipped via source-atop)
    if (!isFront) {
      oc.save();
      oc.globalCompositeOperation = 'source-atop';
      const shGrad = oc.createLinearGradient(cr * 0.15, -cr * 0.2, cr * 1.45, -cr * 0.32);
      shGrad.addColorStop(0, 'rgba(2, 4, 12, 0.82)');
      shGrad.addColorStop(0.65, 'rgba(2, 4, 12, 0.55)');
      shGrad.addColorStop(1, 'rgba(2, 4, 12, 0)');
      oc.globalAlpha = 1;
      oc.fillStyle = shGrad;
      oc.beginPath();
      oc.moveTo(cr * 0.05, -cr * 0.04);
      oc.lineTo(cr * 2.25, -cr * 0.65);
      oc.lineTo(cr * 2.25, cr * 0.18);
      oc.closePath();
      oc.fill();
      oc.restore();
    }
    oc.restore();
  }

  function getPlanetSprite(p) {
    const key = (p.id || (p.type + '_' + p.coreRadius)) + '_hq3';
    const cached = planetSpriteCache.get(key);
    if (cached) return cached;

    if (planetSpriteCache.size > 24) {
      planetSpriteCache.clear();
    }

    const cr = p.coreRadius;
    const pad = Math.ceil(cr * 2.45);
    const size = pad * 2;
    const ss = 2.5;
    const off = document.createElement('canvas');
    off.width = Math.round(size * ss);
    off.height = Math.round(size * ss);
    const oc = off.getContext('2d');
    oc.scale(ss, ss);
    oc.translate(pad, pad);

    const rand = makePlanetRand((p.phase || 0.7) + cr * 13.7 + p.type.length * 31);

    // 1. Back half of multi-band planetary rings
    if (p.hasRings) {
      drawPlanetRingsHalf(oc, p, cr, false, rand);
    }

    // 2. Layered Atmospheric Scattering Halo (soft outer corona + tight limb glow)
    const outerHalo = oc.createRadialGradient(-cr * 0.14, -cr * 0.14, cr * 0.84, 0, 0, cr * 1.5);
    outerHalo.addColorStop(0, p.accent + '7a');
    outerHalo.addColorStop(0.42, p.accent + '2e');
    outerHalo.addColorStop(1, p.accent + '00');
    oc.fillStyle = outerHalo;
    oc.beginPath();
    oc.arc(0, 0, cr * 1.5, 0, Math.PI * 2);
    oc.fill();

    // 3. Clipped 3D Planetary Sphere + Bespoke Procedural Geology
    oc.save();
    oc.beginPath();
    oc.arc(0, 0, cr, 0, Math.PI * 2);
    oc.clip();

    // Base multi-stop illuminated sphere gradient (sun at upper-left)
    const bodyGrad = oc.createRadialGradient(-cr * 0.36, -cr * 0.36, cr * 0.08, 0, 0, cr * 1.15);
    if (p.type === 'gravity') {
      bodyGrad.addColorStop(0, '#c29eff');
      bodyGrad.addColorStop(0.26, '#7044e6');
      bodyGrad.addColorStop(0.62, '#2d1866');
      bodyGrad.addColorStop(1, '#08061a');
    } else if (p.type === 'thermal') {
      bodyGrad.addColorStop(0, '#963119');
      bodyGrad.addColorStop(0.38, '#4f150e');
      bodyGrad.addColorStop(0.75, '#21090b');
      bodyGrad.addColorStop(1, '#090306');
    } else if (p.type === 'cryo') {
      bodyGrad.addColorStop(0, '#e8feff');
      bodyGrad.addColorStop(0.32, '#62d9f2');
      bodyGrad.addColorStop(0.68, '#1a5a82');
      bodyGrad.addColorStop(1, '#07172b');
    } else {
      bodyGrad.addColorStop(0, '#8affd4');
      bodyGrad.addColorStop(0.3, '#1db589');
      bodyGrad.addColorStop(0.66, '#0d4742');
      bodyGrad.addColorStop(1, '#05151b');
    }
    oc.fillStyle = bodyGrad;
    oc.fillRect(-cr, -cr, cr * 2, cr * 2);

    // Bespoke surface layers rotated along planet axial tilt
    oc.save();
    oc.rotate(p.tilt * 0.72);

    if (p.type === 'gravity') {
      // Flowing sinusoidal gas-giant cloud belts
      const belts = [
        { y: -0.74, h: 0.2, col: '#b78eff', a: 0.35 },
        { y: -0.46, h: 0.22, col: '#4a23a8', a: 0.52 },
        { y: -0.18, h: 0.16, col: '#dfcbff', a: 0.28 },
        { y: 0.04, h: 0.24, col: '#7c3aed', a: 0.48 },
        { y: 0.34, h: 0.19, col: '#31146b', a: 0.56 },
        { y: 0.62, h: 0.2, col: '#9d6dff', a: 0.34 }
      ];
      for (let b = 0; b < belts.length; b++) {
        const bl = belts[b];
        const y0 = bl.y * cr;
        const hh = bl.h * cr;
        const amp = (0.045 + (b % 2) * 0.03) * cr;
        oc.fillStyle = bl.col;
        oc.globalAlpha = bl.a;
        oc.beginPath();
        oc.moveTo(-cr * 1.25, y0);
        oc.bezierCurveTo(-cr * 0.45, y0 - amp, cr * 0.45, y0 + amp, cr * 1.25, y0);
        oc.lineTo(cr * 1.25, y0 + hh);
        oc.bezierCurveTo(cr * 0.45, y0 + hh + amp, -cr * 0.45, y0 + hh - amp, -cr * 1.25, y0 + hh);
        oc.closePath();
        oc.fill();
      }

      // Iconic Great Anticyclonic Vortex / Storm Eye
      const vx = -cr * 0.22;
      const vy = cr * 0.12;
      oc.globalAlpha = 0.68;
      oc.fillStyle = '#e4c9ff';
      oc.beginPath();
      oc.ellipse(vx, vy, cr * 0.27, cr * 0.145, -0.1, 0, Math.PI * 2);
      oc.fill();
      oc.globalAlpha = 0.85;
      oc.fillStyle = '#5b21b6';
      oc.beginPath();
      oc.ellipse(vx, vy, cr * 0.18, cr * 0.09, -0.1, 0, Math.PI * 2);
      oc.fill();
      oc.strokeStyle = '#f5e8ff';
      oc.globalAlpha = 0.72;
      oc.lineWidth = 1.1;
      oc.beginPath();
      oc.ellipse(vx - cr * 0.02, vy - cr * 0.01, cr * 0.11, cr * 0.052, -0.1, 0, Math.PI * 1.6);
      oc.stroke();
    } else if (p.type === 'thermal') {
      // Charred obsidian basalt plates & shaded craters
      for (let c = 0; c < 6; c++) {
        const cx = (rand() - 0.5) * cr * 1.3;
        const cy = (rand() - 0.5) * cr * 1.3;
        const rr = cr * (0.12 + rand() * 0.15);
        oc.globalAlpha = 0.45;
        oc.fillStyle = '#120506';
        oc.beginPath();
        oc.arc(cx, cy, rr, 0, Math.PI * 2);
        oc.fill();
        oc.strokeStyle = 'rgba(255, 130, 56, 0.35)';
        oc.lineWidth = 1.2;
        oc.beginPath();
        oc.arc(cx - rr * 0.1, cy - rr * 0.1, rr * 0.92, -Math.PI * 0.9, -Math.PI * 0.1);
        oc.stroke();
      }
    } else if (p.type === 'cryo') {
      // Frosted polar ice caps
      oc.fillStyle = '#e8ffff';
      oc.globalAlpha = 0.68;
      oc.beginPath();
      oc.ellipse(0, -cr * 0.84, cr * 0.72, cr * 0.34, 0, 0, Math.PI * 2);
      oc.fill();
      oc.globalAlpha = 0.42;
      oc.beginPath();
      oc.ellipse(0, cr * 0.88, cr * 0.65, cr * 0.28, 0, 0, Math.PI * 2);
      oc.fill();

      // Europa-style tectonic ice fissures & crystalline ridges
      const fissures = [
        [-0.95, -0.25, -0.18, -0.05, 0.52, -0.42, 0.98, -0.15],
        [-0.88, 0.28, -0.08, 0.08, 0.44, 0.34, 0.95, 0.12],
        [-0.45, -0.78, -0.14, -0.05, 0.16, 0.45, 0.42, 0.82],
        [0.36, -0.72, 0.18, -0.12, -0.26, 0.38, -0.58, 0.76]
      ];
      for (let f = 0; f < fissures.length; f++) {
        const pts = fissures[f];
        oc.strokeStyle = '#0d3f63';
        oc.globalAlpha = 0.65;
        oc.lineWidth = 2.6;
        oc.beginPath();
        oc.moveTo(pts[0] * cr, pts[1] * cr);
        oc.lineTo(pts[2] * cr, pts[3] * cr);
        oc.lineTo(pts[4] * cr, pts[5] * cr);
        oc.lineTo(pts[6] * cr, pts[7] * cr);
        oc.stroke();

        oc.strokeStyle = '#d9fbff';
        oc.globalAlpha = 0.78;
        oc.lineWidth = 1.05;
        oc.stroke();
      }

      // Specular ice crystal glints on sunlit surface
      oc.fillStyle = '#ffffff';
      for (let g = 0; g < 7; g++) {
        const gx = -cr * 0.62 + rand() * cr * 0.9;
        const gy = -cr * 0.58 + rand() * cr * 0.85;
        oc.globalAlpha = 0.45 + rand() * 0.4;
        oc.beginPath();
        oc.arc(gx, gy, 1.1 + rand() * 1.4, 0, Math.PI * 2);
        oc.fill();
      }
    } else {
      // Ion world: swirling emerald-teal storm currents + polar auroras
      for (let b = 0; b < 4; b++) {
        const yy = (-0.52 + b * 0.34) * cr;
        oc.strokeStyle = b % 2 === 0 ? '#1de09f' : '#0c6b58';
        oc.globalAlpha = 0.42;
        oc.lineWidth = cr * 0.15;
        oc.beginPath();
        oc.moveTo(-cr * 1.15, yy);
        oc.bezierCurveTo(-cr * 0.3, yy - cr * 0.16, cr * 0.3, yy + cr * 0.16, cr * 1.15, yy);
        oc.stroke();
      }
    }
    oc.restore();

    // 4. Feathered Spherical Shadow Terminator (strictly contained concentric gradient so lit hemisphere shines)
    const shadowGrad = oc.createRadialGradient(-cr * 0.42, -cr * 0.42, cr * 0.34, -cr * 0.14, -cr * 0.14, cr * 1.24);
    shadowGrad.addColorStop(0, 'rgba(3, 5, 14, 0)');
    shadowGrad.addColorStop(0.56, 'rgba(3, 5, 14, 0.08)');
    shadowGrad.addColorStop(0.80, 'rgba(3, 5, 14, 0.52)');
    shadowGrad.addColorStop(1, 'rgba(2, 3, 10, 0.86)');
    oc.globalAlpha = 1;
    oc.fillStyle = shadowGrad;
    oc.fillRect(-cr, -cr, cr * 2, cr * 2);

    // 5. Self-Luminous Nightside Features (drawn OVER terminator so lava & auroras glow naturally!)
    oc.save();
    oc.rotate(p.tilt * 0.72);
    if (p.type === 'thermal') {
      const cracks = [
        [[-0.84, -0.22], [-0.52, -0.10], [-0.26, -0.04], [0.02, -0.22], [0.28, -0.18], [0.68, -0.04]],
        [[-0.48, 0.58], [-0.20, 0.32], [-0.04, 0.16], [0.22, 0.28], [0.46, 0.36], [0.78, 0.20]],
        [[-0.22, -0.74], [-0.28, -0.38], [-0.26, -0.04], [-0.14, 0.12], [-0.04, 0.16], [-0.18, 0.48], [-0.10, 0.76]],
        [[0.02, -0.22], [0.24, 0.02], [0.42, 0.12], [0.22, 0.28]],
        [[-0.64, 0.18], [-0.36, 0.12], [-0.14, 0.12]]
      ];
      oc.lineCap = 'round';
      oc.lineJoin = 'round';
      for (let k = 0; k < cracks.length; k++) {
        const pts = cracks[k];
        oc.beginPath();
        oc.moveTo(pts[0][0] * cr, pts[0][1] * cr);
        for (let idx = 1; idx < pts.length; idx++) {
          oc.lineTo(pts[idx][0] * cr, pts[idx][1] * cr);
        }
        oc.strokeStyle = 'rgba(255, 56, 16, 0.36)';
        oc.lineWidth = Math.max(2.6, cr * 0.115);
        oc.stroke();
        oc.strokeStyle = '#ff8424';
        oc.lineWidth = Math.max(1.2, cr * 0.048);
        oc.stroke();
        oc.strokeStyle = '#fff5bd';
        oc.lineWidth = Math.max(0.55, cr * 0.02);
        oc.stroke();
      }

      // Glowing volcanic calderas at fracture junctions
      const calderas = [[-0.26, -0.04, 0.105], [0.22, 0.28, 0.085], [0.02, -0.22, 0.07]];
      for (let m = 0; m < calderas.length; m++) {
        const cal = calderas[m];
        const cg = oc.createRadialGradient(cal[0] * cr, cal[1] * cr, 0.4, cal[0] * cr, cal[1] * cr, cal[2] * cr * 2.1);
        cg.addColorStop(0, '#fff7c2');
        cg.addColorStop(0.36, '#ff7b29');
        cg.addColorStop(1, 'rgba(255, 60, 15, 0)');
        oc.fillStyle = cg;
        oc.beginPath();
        oc.arc(cal[0] * cr, cal[1] * cr, cal[2] * cr * 2.1, 0, Math.PI * 2);
        oc.fill();
      }
    } else if (p.type === 'ion') {
      // Bioluminescent polar aurora ribbons + storm discharges
      oc.lineCap = 'round';
      const auroras = [
        [-0.78, -0.44, -0.1, -0.68, 0.64, -0.36],
        [-0.68, 0.48, 0.06, 0.68, 0.72, 0.38],
        [-0.86, 0.02, -0.18, -0.16, 0.78, 0.14]
      ];
      for (let a = 0; a < auroras.length; a++) {
        const arPts = auroras[a];
        oc.beginPath();
        oc.moveTo(arPts[0] * cr, arPts[1] * cr);
        oc.quadraticCurveTo(arPts[2] * cr, arPts[3] * cr, arPts[4] * cr, arPts[5] * cr);
        oc.strokeStyle = 'rgba(46, 242, 166, 0.34)';
        oc.lineWidth = Math.max(3.0, cr * 0.14);
        oc.stroke();
        oc.strokeStyle = '#52ffbe';
        oc.lineWidth = Math.max(1.1, cr * 0.048);
        oc.stroke();
        oc.strokeStyle = '#dcfff2';
        oc.lineWidth = Math.max(0.55, cr * 0.02);
        oc.stroke();
      }
    }
    oc.restore();

    // 6. Inner Atmospheric Fresnel Limb Glow + Sunlit Specular Rim
    const innerLimb = oc.createRadialGradient(0, 0, cr * 0.72, 0, 0, cr);
    innerLimb.addColorStop(0, 'rgba(255, 255, 255, 0)');
    innerLimb.addColorStop(0.78, p.accent + '22');
    innerLimb.addColorStop(1, p.rimColor + 'aa');
    oc.fillStyle = innerLimb;
    oc.fillRect(-cr, -cr, cr * 2, cr * 2);

    oc.restore(); // End clipped sphere

    // Crisp upper-left sunlit rim crescent & subtle opposite bounce rim
    oc.lineCap = 'round';
    oc.strokeStyle = p.rimColor;
    oc.globalAlpha = 0.92;
    oc.lineWidth = 2.1;
    oc.beginPath();
    oc.arc(0, 0, cr - 0.4, -Math.PI * 0.96, -Math.PI * 0.08);
    oc.stroke();

    oc.strokeStyle = p.accent;
    oc.globalAlpha = 0.24;
    oc.lineWidth = 1.2;
    oc.beginPath();
    oc.arc(0, 0, cr, Math.PI * 0.12, Math.PI * 0.85);
    oc.stroke();

    // 7. Front half of multi-band planetary rings
    if (p.hasRings) {
      drawPlanetRingsHalf(oc, p, cr, true, rand);
    }

    const entry = { canvas: off, pad: pad, size: size };
    planetSpriteCache.set(key, entry);
    return entry;
  }

  function renderOrbitingMoon(p, cr, isFront) {
    if (cr < 30) return;
    const speed = p.hasRings ? 0.55 : 0.72;
    const mAng = elapsedTime * speed + p.phase * 2.1;
    const sinA = Math.sin(mAng);
    if ((isFront && sinA < 0) || (!isFront && sinA >= 0)) return;

    const orbitRx = cr * (p.hasRings ? 2.24 : 1.56);
    const orbitRy = cr * (p.hasRings ? 0.58 : 0.44);
    const lx = Math.cos(mAng) * orbitRx;
    const ly = sinA * orbitRy;
    const cosT = Math.cos(p.tilt);
    const sinT = Math.sin(p.tilt);
    const mx = lx * cosT - ly * sinT;
    const my = lx * sinT + ly * cosT;
    const mr = cr >= 40 ? 4.8 : 3.7;

    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = p.rimColor;
    ctx.globalAlpha = isFront ? 0.95 : 0.6;
    ctx.beginPath();
    ctx.arc(0, 0, mr, 0, Math.PI * 2);
    ctx.fill();

    // Tiny crescent shadow on moonlet
    ctx.fillStyle = '#060916';
    ctx.globalAlpha = isFront ? 0.62 : 0.5;
    ctx.beginPath();
    ctx.arc(mr * 0.35, mr * 0.32, mr * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderPlanet(p, showLabel) {
    const cr = p.coreRadius;
    const ar = p.auraRadius;
    const beat = SoundFX.getBeatPulse();
    const ov = planetOverloads[p.id];
    const rgb = hexToRgb(ov ? '#ffd166' : p.accent);

    ctx.save();
    ctx.translate(p.x, p.y);

    // 1. Pure Feathered Volumetric Atmospheric Field (ZERO boundary lines, dots, or rings)
    if (ar > cr + 8) {
      const breath = 1 + beat * 0.035 + Math.sin(elapsedTime * 1.25 + p.phase) * 0.02;
      const fieldR = ar * breath;
      // Primary smooth exponential-falloff atmosphere (strong near planet corona, vanishing invisibly into space)
      const aGrad = ctx.createRadialGradient(0, 0, cr * 0.85, 0, 0, fieldR);
      const innerAlpha = ov ? 0.34 : (0.24 + beat * 0.05);
      const midAlpha = ov ? 0.16 : (0.105 + beat * 0.025);
      const outerAlpha = ov ? 0.055 : (0.032 + beat * 0.01);
      aGrad.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + innerAlpha.toFixed(3) + ')');
      aGrad.addColorStop(0.32, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + midAlpha.toFixed(3) + ')');
      aGrad.addColorStop(0.68, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + outerAlpha.toFixed(3) + ')');
      aGrad.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ', 0)');

      ctx.fillStyle = aGrad;
      ctx.beginPath();
      ctx.arc(0, 0, fieldR, 0, Math.PI * 2);
      ctx.fill();

      // Soft secondary breathing nebula cloud (pure radial mist, no stroked circles)
      const waveProg = ((elapsedTime * 0.32 + p.phase) % 1);
      const waveFade = Math.sin(waveProg * Math.PI);
      const swellR = p.type === 'gravity'
        ? ar * (0.94 - waveProg * 0.42)
        : cr + (ar - cr) * (0.35 + waveProg * 0.62);
      const wGrad = ctx.createRadialGradient(0, 0, cr * 0.9, 0, 0, swellR);
      wGrad.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + (waveFade * 0.11).toFixed(3) + ')');
      wGrad.addColorStop(0.6, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + (waveFade * 0.045).toFixed(3) + ')');
      wGrad.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ', 0)');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.arc(0, 0, swellR, 0, Math.PI * 2);
      ctx.fill();

      // Organic atmospheric particles drifting smoothly inside the field (no perimeter arcs or lines)
      const moteCount = 10;
      for (let m = 0; m < moteCount; m++) {
        const seed = m * 1.618 + p.phase * 2.3;
        const prog = (elapsedTime * (p.type === 'thermal' ? 0.30 : 0.21) + seed * 0.37) % 1;
        const mFade = Math.sin(prog * Math.PI);
        if (p.type === 'gravity') {
          // Soft spiraling stardust motes pulled smoothly toward the gravity well
          const mr = ar * 0.92 - prog * (ar * 0.92 - cr * 1.15);
          const ma = seed * 2.4 + prog * 2.1 + elapsedTime * 0.24;
          const mx = Math.cos(ma) * mr;
          const my = Math.sin(ma) * mr;
          const mx2 = Math.cos(ma - 0.12) * Math.min(ar * 0.94, mr + 7);
          const my2 = Math.sin(ma - 0.12) * Math.min(ar * 0.94, mr + 7);
          ctx.strokeStyle = 'rgba(218, 185, 255,' + (mFade * 0.4).toFixed(3) + ')';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(mx2, my2);
          ctx.lineTo(mx, my);
          ctx.stroke();
        } else if (p.type === 'thermal') {
          // Glowing volcanic embers radiating gently outward
          const mr = cr * 1.08 + prog * (ar * 0.88 - cr * 1.08);
          const ma = seed * 3.1 + Math.sin(elapsedTime * 1.5 + m) * 0.24;
          const mx = Math.cos(ma) * mr;
          const my = Math.sin(ma) * mr;
          ctx.fillStyle = m % 2 === 0
            ? 'rgba(255, 214, 112,' + (mFade * 0.50).toFixed(3) + ')'
            : 'rgba(255, 112, 48,' + (mFade * 0.44).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(mx, my, 1.1 + mFade * 1.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'cryo') {
          // Drifting diamond ice sparkles
          const mr = cr * 1.14 + ((m + 0.5) / moteCount) * (ar * 0.78 - cr);
          const ma = seed * 2.2 + elapsedTime * (0.12 + (m % 3) * 0.045);
          const mx = Math.cos(ma) * mr;
          const my = Math.sin(ma) * mr;
          const gl = 0.20 + 0.30 * Math.sin(elapsedTime * 2.6 + seed * 4);
          ctx.fillStyle = 'rgba(205, 248, 255,' + gl.toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(mx, my - 2.4);
          ctx.lineTo(mx + 1.6, my);
          ctx.lineTo(mx, my + 2.4);
          ctx.lineTo(mx - 1.6, my);
          ctx.closePath();
          ctx.fill();
        } else {
          // Soft ionized emerald plasma fireflies drifting organically
          const mr = cr * 1.16 + ((m + 0.35) / moteCount) * (ar * 0.74 - cr);
          const ma = seed * 2.7 - elapsedTime * (0.16 + (m % 3) * 0.05);
          const mx = Math.cos(ma) * mr + Math.sin(elapsedTime * 2.2 + m) * 4;
          const my = Math.sin(ma) * mr + Math.cos(elapsedTime * 1.9 + m) * 4;
          const fg = getGlowSprite('#72ffd0', 0.58);
          if (fg) {
            ctx.save();
            ctx.globalAlpha = mFade;
            ctx.drawImage(fg, mx - 5.5, my - 5.5, 11, 11);
            ctx.restore();
          }
        }
      }

      // Ion EMP pre-surge luminous mist buildup (pure volumetric bloom, zero circles)
      if (p.type === 'ion') {
        const cycle = (elapsedTime + p.phase) % 2.4;
        if (cycle > 1.75) {
          const charge = (cycle - 1.75) / 0.65;
          const iGrad = ctx.createRadialGradient(0, 0, cr * 0.9, 0, 0, cr + (ar - cr) * 0.72);
          iGrad.addColorStop(0, 'rgba(166, 255, 223,' + (0.16 + charge * 0.28).toFixed(3) + ')');
          iGrad.addColorStop(0.65, 'rgba(46, 242, 166,' + (0.06 + charge * 0.14).toFixed(3) + ')');
          iGrad.addColorStop(1, 'rgba(46, 242, 166, 0)');
          ctx.fillStyle = iGrad;
          ctx.beginPath();
          ctx.arc(0, 0, cr + (ar - cr) * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // 2a. Orbiting moonlet (back half of orbit)
    renderOrbitingMoon(p, cr, false);

    // 2b. Single-blit pre-rendered high-craft planet sphere + rings
    const sprite = getPlanetSprite(p);
    ctx.drawImage(sprite.canvas, -sprite.pad, -sprite.pad, sprite.size, sprite.size);

    // 2c. Orbiting moonlet (front half of orbit)
    renderOrbitingMoon(p, cr, true);

    // 3. Sleek Planetary Overload Timer Arc & Subtle Atmospheric Label
    if (ov && ar > cr + 8) {
      const pct = Math.max(0, Math.min(1, ov.timer / ov.max));
      ctx.save();
      ctx.rotate(-Math.PI / 2);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.86)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, cr + 10, 0, Math.PI * 2 * pct);
      ctx.stroke();
      ctx.restore();

      const ovLabel = (getActiveLang() === 'en' ? 'OVERLOAD ' : 'SOBRECARGA ') + ov.timer.toFixed(1) + 's';
      ctx.globalAlpha = 0.94;
      ctx.font = '800 9.5px "SF Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.92)';
      ctx.strokeText(ovLabel, 0, -cr - 18);
      ctx.fillStyle = '#ffd166';
      ctx.fillText(ovLabel, 0, -cr - 18);
    } else if (ar > cr + 8) {
      const reqKills = Logic.PLANET_OVERLOAD_KILLS || 3;
      const kCount = Math.max(0, Math.min(reqKills, planetKillCounts[p.id] || 0));
      const pDist = Math.hypot(player.x - p.x, player.y - p.y);
      if (kCount > 0 || pDist <= ar + 42) {
        const arcStep = (Math.PI * 2) / reqKills;
        const gap = 0.24;
        ctx.save();
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let pi = 0; pi < reqKills; pi++) {
          const a0 = -Math.PI / 2 + pi * arcStep + gap * 0.5;
          const a1 = -Math.PI / 2 + (pi + 1) * arcStep - gap * 0.5;
          ctx.strokeStyle = pi < kCount ? '#ffd166' : 'rgba(255, 255, 255, 0.24)';
          ctx.beginPath();
          ctx.arc(0, 0, cr + 10, a0, a1);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (kCount > 0) {
        const pipText = '⚡ ' + kCount + '/' + reqKills;
        ctx.globalAlpha = 0.92;
        ctx.font = '800 9px "SF Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(5, 8, 18, 0.9)';
        ctx.strokeText(pipText, 0, -cr - 16);
        ctx.fillStyle = '#ffd166';
        ctx.fillText(pipText, 0, -cr - 16);
      }
    }

    if (showLabel && ar > cr + 8) {
      const pTag = getActiveLang() === 'en' ? (p.tagEn || p.tag) : p.tag;
      ctx.globalAlpha = 0.72;
      ctx.font = '700 8.5px "SF Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.82)';
      ctx.strokeText(pTag, 0, cr + 20);
      ctx.fillStyle = ov ? '#ffd166' : p.rimColor;
      ctx.fillText(pTag, 0, cr + 20);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function renderEnemyShape(e, scaleMult) {
    const s = scaleMult || 1;
    const r = e.radius * s;
    const isFlash = e.hitFlash > 0;
    const strokeCol = isFlash ? '#ffffff' : e.color;
    const fillCol = isFlash ? '#ffffff' : '#0b1222';

    ctx.save();
    ctx.translate(e.x, e.y);

    // Soft ambient underglow so enemy hulls pop crisply against dark space (cached sprite)
    if (!isFlash && s === 1) {
      const gRad = r * (e.type === 'boss' ? 1.75 : 1.55);
      const glowSprite = getGlowSprite(e.color, 0.26);
      if (glowSprite) {
        ctx.drawImage(glowSprite, -gRad, -gRad, gRad * 2, gRad * 2);
      }
    }

    if (e.type === 'boss' && e.bossIntroTimer > 0 && s === 1) {
      const introProg = 1 - Math.min(1, e.bossIntroTimer / 1.6);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.85)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r + 14 + (1 - introProg) * 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 232, 255, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * introProg);
      ctx.stroke();
      ctx.restore();
    }

    // Telegraph visual indicators (aim laser or blast ring) before heavy attacks
    if (e.aiState === 'telegraph') {
      if (e.type === 'shooter' || e.type === 'charger') {
        ctx.save();
        ctx.rotate(e.aimAngle);
        const tGrad = ctx.createLinearGradient(r + 4, 0, e.type === 'charger' ? 190 : 250, 0);
        tGrad.addColorStop(0, e.type === 'charger' ? 'rgba(157, 255, 26, 0.82)' : 'rgba(217, 136, 255, 0.82)');
        tGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = tGrad;
        ctx.lineWidth = e.type === 'charger' ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.moveTo(r + 4, 0);
        ctx.lineTo(e.type === 'charger' ? 190 : 250, 0);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'boss') {
        const pulse = 1 - Math.max(0, e.aiTimer / 0.65);
        ctx.strokeStyle = 'rgba(255, 41, 87, 0.72)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, r + 10 + pulse * 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.rotate(e.angle);
    ctx.lineWidth = e.type === 'boss' ? 2.8 : 2.0;
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = isFlash ? fillCol : getEnemyHullGrad(r);

    if (e.type === 'swarmer') {
      // Sleek dart chevron with bright thruster ember
      ctx.beginPath();
      ctx.moveTo(r * 1.28, 0);
      ctx.lineTo(-r * 0.9, -r * 0.85);
      ctx.lineTo(-r * 0.42, 0);
      ctx.lineTo(-r * 0.9, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!isFlash) {
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(r * 0.16, 0, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 0.22, 0, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.type === 'tank') {
      // Heavy armored hexagon with metallic inner plate & molten core
      drawPolygon(0, 0, r, 6, 0);
      ctx.fill();
      ctx.stroke();
      if (!isFlash) {
        ctx.strokeStyle = 'rgba(255, 170, 34, 0.55)';
        ctx.lineWidth = 1.6;
        drawPolygon(0, 0, r * 0.58, 6, Math.PI / 6);
        ctx.stroke();
        ctx.fillStyle = '#ffaa22';
        ctx.beginPath();
        ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5cc';
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.type === 'shooter') {
      // Elongated diamond prism with plasma emitter eye
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(0, -r * 0.85);
      ctx.lineTo(-r * 1.1, 0);
      ctx.lineTo(0, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!isFlash) {
        ctx.fillStyle = e.aiState === 'telegraph' ? '#ffffff' : '#d988ff';
        ctx.beginPath();
        ctx.arc(0, 0, e.aiState === 'telegraph' ? 5.2 : 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.type === 'charger') {
      // Twin-prong lance with glowing thruster core
      ctx.beginPath();
      ctx.moveTo(r * 1.35, 0);
      ctx.lineTo(-r * 0.65, -r * 0.95);
      ctx.lineTo(-r * 0.95, -r * 0.35);
      ctx.lineTo(-r * 0.5, 0);
      ctx.lineTo(-r * 0.95, r * 0.35);
      ctx.lineTo(-r * 0.65, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!isFlash) {
        ctx.fillStyle = '#b9ff66';
        ctx.beginPath();
        ctx.arc(r * 0.1, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 3D Faceted Perspective-Projected Spinning Sector Boss Polyhedron
      const bossYaw = elapsedTime * (e.bossPhase === 2 ? 1.55 : 0.92);
      const bossPitch = 0.48 + Math.sin(elapsedTime * 1.1) * 0.25;
      const cy = Math.cos(bossYaw);
      const sy = Math.sin(bossYaw);
      const cp = Math.cos(bossPitch);
      const sp = Math.sin(bossPitch);
      const meshKind = e.bossMesh || 'octahedron';
      const stretchZ = meshKind === 'spire' ? 1.45 : (meshKind === 'prism' ? 1.2 : 1.0);
      const ringSides = meshKind === 'icosa' ? 6 : (meshKind === 'pyramids' ? 5 : 4);
      const bVerts = [[0, 0, stretchZ], [0, 0, -stretchZ]];
      for (let vi = 0; vi < ringSides; vi++) {
        const a = (vi / ringSides) * Math.PI * 2;
        bVerts.push([Math.cos(a) * 1.05, Math.sin(a) * 1.05, (vi % 2 === 0 ? 0.14 : -0.14)]);
      }
      const proj = bVerts.map(function (v) {
        const x1 = v[0] * cy + v[2] * sy;
        const y1 = v[1];
        const z1 = -v[0] * sy + v[2] * cy;
        const y2 = y1 * cp - z1 * sp;
        const z2 = y1 * sp + z1 * cp;
        const persp = 3.5 / (4.1 - z2);
        return { x: x1 * r * persp, y: y2 * r * persp, z: z2 };
      });
      const bFaces = [];
      for (let fi = 0; fi < ringSides; fi++) {
        const next = 2 + ((fi + 1) % ringSides);
        const cur = 2 + fi;
        bFaces.push({ idx: [0, cur, next], top: true });
        bFaces.push({ idx: [1, next, cur], top: false });
      }
      bFaces.sort(function (a, b) {
        const za = (proj[a.idx[0]].z + proj[a.idx[1]].z + proj[a.idx[2]].z) / 3;
        const zb = (proj[b.idx[0]].z + proj[b.idx[1]].z + proj[b.idx[2]].z) / 3;
        return za - zb;
      });
      const bRgb = hexToRgb(e.color || '#ff2957');
      for (let fi = 0; fi < bFaces.length; fi++) {
        const f = bFaces[fi];
        const zAvg = (proj[f.idx[0]].z + proj[f.idx[1]].z + proj[f.idx[2]].z) / 3;
        const shade = Math.max(0.28, Math.min(1, 0.56 + zAvg * 0.42));
        ctx.beginPath();
        ctx.moveTo(proj[f.idx[0]].x, proj[f.idx[0]].y);
        ctx.lineTo(proj[f.idx[1]].x, proj[f.idx[1]].y);
        ctx.lineTo(proj[f.idx[2]].x, proj[f.idx[2]].y);
        ctx.closePath();
        if (isFlash) {
          ctx.fillStyle = '#ffffff';
        } else {
          const fr = Math.min(255, Math.round(14 + bRgb.r * 0.34 * shade + (e.bossPhase === 2 ? 32 : 0)));
          const fg = Math.min(255, Math.round(16 + bRgb.g * 0.24 * shade));
          const fb = Math.min(255, Math.round(28 + bRgb.b * 0.32 * shade));
          ctx.fillStyle = 'rgb(' + fr + ',' + fg + ',' + fb + ')';
        }
        ctx.fill();
        ctx.strokeStyle = isFlash ? '#ffffff' : (e.bossPhase === 2 ? '#ffd166' : e.color);
        ctx.lineWidth = e.bossPhase === 2 ? 1.85 : 1.5;
        ctx.stroke();
      }
      if (!isFlash) {
        ctx.fillStyle = e.bossPhase === 2 ? '#ffd166' : '#ff2957';
        ctx.beginPath();
        ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Orbiting Destructible Hexagonal Shield Dome & Localized Impact Ripples around 3D Boss
    if (e.type === 'boss' && e.shieldNodes && !e.dead && s === 1) {
      const orbitR = e.radius + 17;
      let aliveNodes = 0;
      for (let sn = 0; sn < e.shieldNodes.length; sn++) {
        if (e.shieldNodes[sn].hp > 0) aliveNodes++;
      }
      if (aliveNodes > 0) {
        ctx.save();
        ctx.strokeStyle = e.bossPhase === 2 ? 'rgba(255, 209, 102, 0.30)' : 'rgba(126, 240, 255, 0.28)';
        ctx.fillStyle = e.bossPhase === 2 ? 'rgba(255, 209, 102, 0.05)' : 'rgba(56, 224, 255, 0.06)';
        ctx.lineWidth = 1.4;
        drawPolygon(e.x, e.y, orbitR - 2, 6, e.shieldAngle || 0);
        ctx.fill();
        ctx.stroke();
        if (e.shieldRipples && e.shieldRipples.length > 0) {
          for (let sr = 0; sr < e.shieldRipples.length; sr++) {
            const rpl = e.shieldRipples[sr];
            const rpPct = 1 - Math.max(0, rpl.life / rpl.maxLife);
            const ra = Math.max(0, rpl.life / rpl.maxLife);
            const hitX = e.x + Math.cos(rpl.angle) * (orbitR - 3);
            const hitY = e.y + Math.sin(rpl.angle) * (orbitR - 3);
            ctx.globalAlpha = ra * 0.85;
            ctx.strokeStyle = rpl.color || '#7ef0ff';
            ctx.lineWidth = 1.8 * ra;
            drawPolygon(hitX, hitY, 5 + rpPct * 17, 6, rpl.angle + rpPct);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      for (let sn = 0; sn < e.shieldNodes.length; sn++) {
        const node = e.shieldNodes[sn];
        if (node.hp <= 0) continue;
        const na = (e.shieldAngle || 0) + node.angleOffset;
        const nx = e.x + Math.cos(na) * orbitR;
        const ny = e.y + Math.sin(na) * orbitR;
        const hpPct = Math.max(0.25, node.hp / (node.maxHp || 1));
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(na + Math.PI / 2);
        ctx.fillStyle = node.flash > 0 ? '#ffffff' : 'rgba(56, 224, 255, ' + (0.28 + hpPct * 0.34).toFixed(2) + ')';
        ctx.strokeStyle = node.flash > 0 ? '#ffffff' : (e.bossPhase === 2 ? '#ffd166' : '#7ef0ff');
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-11, -3.5);
        ctx.lineTo(11, -3.5);
        ctx.lineTo(13.5, 0);
        ctx.lineTo(11, 3.5);
        ctx.lineTo(-11, 3.5);
        ctx.lineTo(-13.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Soft glowing planetary burn / cryo freeze mist on affected enemies (no dashed circles)
    if ((e.planetBurn || e.planetSlow) && !e.dead && s === 1) {
      const stCol = e.planetBurn ? 'rgba(255, 130, 44,' : 'rgba(92, 232, 255,';
      const stGrad = ctx.createRadialGradient(e.x, e.y, e.radius * 0.7, e.x, e.y, e.radius + 7);
      stGrad.addColorStop(0, stCol + ' 0)');
      stGrad.addColorStop(0.65, stCol + ' 0.36)');
      stGrad.addColorStop(1, stCol + ' 0)');
      ctx.fillStyle = stGrad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Compact HP bar above damaged non-boss heavies
    if (e.type !== 'boss' && e.hp < e.maxHp && !e.dead && s === 1) {
      const bw = e.radius * 1.9;
      const bh = 3.5;
      const bx = e.x - bw * 0.5;
      const by = e.y - e.radius - 9;
      ctx.fillStyle = 'rgba(6, 10, 20, 0.85)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = e.color;
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);
    }
  }

  function renderPlayerCore(px, py, angle, hitFlash, recoil, orbAngle, orbCount, orbRadius) {
    const ship = getEquippedShip();
    const shipColor = ship.primaryColor || '#22e8ff';
    const auraP = gameState === 'playing' ? activePlanetState.primaryPlanet : null;
    const isDashing = dashState.activeTimer > 0;

    // Clean open-space silhouette (crystal magnetic pull streaks convey attraction organically)

    // Orbiting defensive orbs (+ Golden Evolution Anillo Tesla electric arcs, smooth orbital energy track)
    if (orbCount > 0) {
      const isTesla = gameState === 'playing' && Boolean(stats.evoTeslaRing);
      ctx.strokeStyle = isTesla ? 'rgba(255, 209, 102, 0.42)' : 'rgba(192, 108, 255, 0.16)';
      ctx.lineWidth = isTesla ? 2.0 : 1.2;
      ctx.beginPath();
      ctx.arc(px, py, orbRadius, 0, Math.PI * 2);
      ctx.stroke();

      const orbPositions = [];
      for (let k = 0; k < orbCount; k++) {
        const a = orbAngle + (k / orbCount) * Math.PI * 2;
        const ox = px + Math.cos(a) * orbRadius;
        const oy = py + Math.sin(a) * orbRadius;
        orbPositions.push({ x: ox, y: oy });
      }

      if (isTesla && orbPositions.length >= 2) {
        ctx.save();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.1;
        for (let k = 0; k < orbPositions.length; k++) {
          const p1 = orbPositions[k];
          const p2 = orbPositions[(k + 1) % orbPositions.length];
          const mx = (p1.x + p2.x) * 0.5 + (Math.sin(elapsedTime * 28 + k * 2.1) * 7);
          const my = (p1.y + p2.y) * 0.5 + (Math.cos(elapsedTime * 31 + k * 1.7) * 7);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(mx, my);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      for (let k = 0; k < orbPositions.length; k++) {
        const ox = orbPositions[k].x;
        const oy = orbPositions[k].y;
        const oRgb = hexToRgb(isTesla ? '#ffd166' : '#c06cff');
        const oGrad = ctx.createRadialGradient(ox, oy, 2, ox, oy, isTesla ? 14 : 12);
        oGrad.addColorStop(0, 'rgba(' + oRgb.r + ',' + oRgb.g + ',' + oRgb.b + ', 0.48)');
        oGrad.addColorStop(1, 'rgba(' + oRgb.r + ',' + oRgb.g + ',' + oRgb.b + ', 0)');
        ctx.fillStyle = oGrad;
        ctx.beginPath();
        ctx.arc(ox, oy, isTesla ? 14 : 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isTesla ? '#fff5cc' : '#f0d6ff';
        ctx.strokeStyle = isTesla ? '#ffd166' : '#c06cff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ox, oy, 5.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Unified 3D Combat Spacecraft (identical model to Hangar & Title Orbit!)
    ctx.save();
    ctx.translate(px, py);

    // Soft volumetric engine/shield glow beneath the 3D ship (golden during Overdrive!)
    const isOverdrive = gameState === 'playing' && comboState.overdriveTimer > 0;
    const glowCol = isDashing || isOverdrive ? '#ffd166' : (auraP ? auraP.accent : shipColor);
    const gRgb = hexToRgb(glowCol);
    const shipGlow = ctx.createRadialGradient(0, 0, 4, 0, 0, isOverdrive ? 38 : (auraP ? 32 : 26));
    shipGlow.addColorStop(0, 'rgba(' + gRgb.r + ',' + gRgb.g + ',' + gRgb.b + ', ' + (isOverdrive ? '0.42' : '0.28') + ')');
    shipGlow.addColorStop(0.6, 'rgba(' + gRgb.r + ',' + gRgb.g + ',' + gRgb.b + ', 0.10)');
    shipGlow.addColorStop(1, 'rgba(' + gRgb.r + ',' + gRgb.g + ',' + gRgb.b + ', 0)');
    ctx.fillStyle = shipGlow;
    ctx.beginPath();
    ctx.arc(0, 0, isOverdrive ? 38 : (auraP ? 32 : 26), 0, Math.PI * 2);
    ctx.fill();

    // Cryo-Aegis translucent frost hexagonal barrier with crystalline lattice
    if (gameState === 'playing' && stats.evoCryoAegis && cryoAegis.ready) {
      ctx.save();
      ctx.rotate(elapsedTime * 0.7);
      ctx.fillStyle = 'rgba(126, 240, 255, 0.11)';
      ctx.strokeStyle = 'rgba(155, 245, 255, 0.82)';
      ctx.lineWidth = 2.0;
      drawPolygon(0, 0, 27, 6, 0);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      for (let fc = 0; fc < 3; fc++) {
        const fa = (fc / 3) * Math.PI;
        ctx.moveTo(Math.cos(fa) * -26, Math.sin(fa) * -26);
        ctx.lineTo(Math.cos(fa) * 26, Math.sin(fa) * 26);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Diegetic Tactical Ship Arcs (Dash recharge on bottom-left, active planet zone on bottom-right)
    if (gameState === 'playing') {
      const totalDashCd = Math.max(0.4, (stats.dashCooldown || 2.35) * (stats.dashCooldownMult || 1));
      const dashPct = dashState.cooldown <= 0 ? 1 : Math.max(0, 1 - dashState.cooldown / totalDashCd);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(148, 175, 215, 0.22)';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, 21.5, Math.PI * 0.62, Math.PI * 0.96);
      ctx.stroke();
      ctx.strokeStyle = dashPct >= 0.99 ? '#22e8ff' : '#60a5fa';
      ctx.globalAlpha = dashPct >= 0.99 ? 0.9 : 0.72;
      ctx.beginPath();
      ctx.arc(0, 0, 21.5, Math.PI * 0.96 - Math.PI * 0.34 * dashPct, Math.PI * 0.96);
      ctx.stroke();

      if (auraP) {
        ctx.globalAlpha = 0.78;
        ctx.strokeStyle = auraP.accent || '#ff9e2c';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.arc(0, 0, 21.5, Math.PI * 0.04, Math.PI * 0.38);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Diegetic ultimate charge arcs around ship (1-3 ready segments)
    if (gameState === 'playing' && ultimateState.charges > 0) {
      const segColors = ['#22e8ff', '#c06cff', '#ff9e2c'];
      const segSpan = (Math.PI * 2) / 3;
      ctx.save();
      ctx.rotate(-Math.PI / 2);
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      for (let c = 0; c < ultimateState.charges; c++) {
        const a0 = c * segSpan + 0.26;
        const a1 = (c + 1) * segSpan - 0.26;
        ctx.strokeStyle = segColors[c] || '#ff9e2c';
        ctx.beginPath();
        ctx.arc(0, 0, 24.5, a0, a1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Orient 3D spacecraft nose cleanly along player.angle with recoil squash & live banking roll
    ctx.rotate(angle - Math.PI / 2);
    const sx = 1 + recoil * 0.08;
    const sy = 1 - recoil * 0.1;
    ctx.scale(sx, sy);

    // Crisp muzzle flash flare at nose when firing
    if (recoil > 0.35 && gameState === 'playing') {
      const mAlpha = (recoil - 0.35) / 0.65;
      const mGrad = ctx.createRadialGradient(0, 20, 1, 0, 22, 11 * mAlpha + 3);
      mGrad.addColorStop(0, 'rgba(255, 255, 255,' + (0.9 * mAlpha).toFixed(3) + ')');
      mGrad.addColorStop(0.45, 'rgba(' + gRgb.r + ',' + gRgb.g + ',' + gRgb.b + ',' + (0.6 * mAlpha).toFixed(3) + ')');
      mGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(0, 22, 11 * mAlpha + 3, 0, Math.PI * 2);
      ctx.fill();
    }

    render3DShip(
      ctx,
      0,
      0,
      16.6,
      0,
      Math.PI / 2 - (isDashing ? 0.32 : 0.18),
      player.bankRoll || 0,
      ship,
      elapsedTime,
      {
        hitFlash: hitFlash > 0,
        dashing: isDashing,
        overdrive: isOverdrive,
        biomeTint: auraP ? auraP.accent : null,
        ionBoost: Boolean(auraP && auraP.type === 'ion'),
        topDown: true
      }
    );

    ctx.restore();
  }

  // Real-time 3D perspective-projected faceted spacecraft renderer (zero external deps)
  function getShip3DMesh(meshType) {
    if (meshType === 'needle') {
      return {
        verts: [
          [0, 0, 1.65],       // 0 nose
          [-0.28, 0.16, 0.2], // 1 top-left fuselage
          [0.28, 0.16, 0.2],  // 2 top-right fuselage
          [0, 0.34, -0.35],   // 3 dorsal canopy ridge
          [-0.36, -0.14, -0.75], // 4 bot-left rear
          [0.36, -0.14, -0.75],  // 5 bot-right rear
          [-1.12, -0.06, -0.58], // 6 left swept wingtip
          [1.12, -0.06, -0.58],  // 7 right swept wingtip
          [0, -0.22, 0.1],    // 8 belly keel
          [0, 0.44, -0.95]    // 9 tail fin
        ],
        faces: [
          { idx: [0, 2, 1], kind: 'canopy' },
          { idx: [1, 2, 3], kind: 'canopy' },
          { idx: [0, 1, 8], kind: 'hull' },
          { idx: [0, 8, 2], kind: 'hull' },
          { idx: [1, 3, 4], kind: 'hull' },
          { idx: [2, 5, 3], kind: 'hull' },
          { idx: [1, 6, 4], kind: 'wing' },
          { idx: [2, 5, 7], kind: 'wing' },
          { idx: [0, 6, 1], kind: 'wing' },
          { idx: [0, 2, 7], kind: 'wing' },
          { idx: [3, 9, 4], kind: 'fin' },
          { idx: [3, 5, 9], kind: 'fin' },
          { idx: [4, 5, 8], kind: 'belly' }
        ]
      };
    }
    if (meshType === 'heavy') {
      return {
        verts: [
          [0, 0.04, 1.3],     // 0 blunt armored prow
          [-0.48, 0.24, 0.55],// 1 front-left shoulder
          [0.48, 0.24, 0.55], // 2 front-right shoulder
          [-0.62, 0.3, -0.75],// 3 rear-left armor
          [0.62, 0.3, -0.75], // 4 rear-right armor
          [-1.18, 0.02, -0.35],// 5 left gun pod
          [1.18, 0.02, -0.35], // 6 right gun pod
          [-0.46, -0.26, -0.75],// 7 belly-left
          [0.46, -0.26, -0.75], // 8 belly-right
          [0, -0.28, 0.65]    // 9 belly prow
        ],
        faces: [
          { idx: [0, 2, 1], kind: 'canopy' },
          { idx: [1, 2, 4, 3], kind: 'hull' },
          { idx: [1, 3, 5], kind: 'wing' },
          { idx: [2, 6, 4], kind: 'wing' },
          { idx: [0, 1, 5], kind: 'wing' },
          { idx: [0, 6, 2], kind: 'wing' },
          { idx: [0, 9, 1], kind: 'belly' },
          { idx: [0, 2, 9], kind: 'belly' },
          { idx: [3, 4, 8, 7], kind: 'fin' },
          { idx: [7, 8, 9], kind: 'belly' },
          { idx: [5, 3, 7], kind: 'hull' },
          { idx: [6, 8, 4], kind: 'hull' }
        ]
      };
    }
    if (meshType === 'wings') {
      return {
        verts: [
          [0, 0.02, 1.52],    // 0 needle nose
          [-0.32, 0.22, 0.25],// 1 cockpit left
          [0.32, 0.22, 0.25], // 2 cockpit right
          [0, 0.38, -0.35],   // 3 spine crest
          [-1.45, 0.22, -0.62],// 4 left valkyrie wingtip
          [1.45, 0.22, -0.62], // 5 right valkyrie wingtip
          [-0.52, -0.18, -0.82],// 6 rear-left
          [0.52, -0.18, -0.82], // 7 rear-right
          [0, -0.22, 0.25]    // 8 belly
        ],
        faces: [
          { idx: [0, 2, 1], kind: 'canopy' },
          { idx: [1, 2, 3], kind: 'canopy' },
          { idx: [0, 1, 4], kind: 'wing' },
          { idx: [0, 5, 2], kind: 'wing' },
          { idx: [1, 3, 6], kind: 'hull' },
          { idx: [2, 7, 3], kind: 'hull' },
          { idx: [1, 6, 4], kind: 'wing' },
          { idx: [2, 5, 7], kind: 'wing' },
          { idx: [0, 8, 1], kind: 'belly' },
          { idx: [0, 2, 8], kind: 'belly' },
          { idx: [6, 7, 3], kind: 'fin' }
        ]
      };
    }
    // Default: Vanguard MK-I 'delta'
    return {
      verts: [
        [0, 0.02, 1.48],    // 0 nose
        [-0.34, 0.22, 0.28],// 1 cockpit L
        [0.34, 0.22, 0.28], // 2 cockpit R
        [0, 0.36, -0.4],    // 3 spine
        [-1.25, -0.04, -0.68],// 4 left delta wing
        [1.25, -0.04, -0.68], // 5 right delta wing
        [-0.42, -0.18, -0.78],// 6 rear L
        [0.42, -0.18, -0.78], // 7 rear R
        [0, -0.24, 0.2]     // 8 keel
      ],
      faces: [
        { idx: [0, 2, 1], kind: 'canopy' },
        { idx: [1, 2, 3], kind: 'canopy' },
        { idx: [0, 1, 4], kind: 'wing' },
        { idx: [0, 5, 2], kind: 'wing' },
        { idx: [1, 3, 6], kind: 'hull' },
        { idx: [2, 7, 3], kind: 'hull' },
        { idx: [4, 1, 6], kind: 'wing' },
        { idx: [5, 7, 2], kind: 'wing' },
        { idx: [0, 8, 1], kind: 'belly' },
        { idx: [0, 2, 8], kind: 'belly' },
        { idx: [6, 3, 7], kind: 'fin' }
      ]
    };
  }

  const rgbCache = Object.create(null);
  const glowSpriteCache = new Map();
  const enemyHullGradCache = new Map();

  function hexToRgb(hex) {
    const raw = hex || '#22e8ff';
    if (rgbCache[raw]) return rgbCache[raw];
    const clean = raw.replace('#', '');
    const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
    const res = { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
    if (Object.keys(rgbCache).length > 128) {
      for (const k in rgbCache) delete rgbCache[k];
    }
    rgbCache[raw] = res;
    return res;
  }

  function getGlowSprite(color, alphaPeak) {
    const col = color || '#22e8ff';
    const a = typeof alphaPeak === 'number' ? Math.max(0.05, Math.min(1, alphaPeak)) : 0.26;
    const key = col + '_' + a.toFixed(2);
    const cached = glowSpriteCache.get(key);
    if (cached !== undefined) return cached;
    if (glowSpriteCache.size >= 64) {
      glowSpriteCache.clear();
    }
    const off = document.createElement('canvas');
    off.width = 64;
    off.height = 64;
    const gc = off.getContext('2d');
    if (!gc) {
      glowSpriteCache.set(key, null);
      return null;
    }
    const rgb = hexToRgb(col);
    const g = gc.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + a.toFixed(2) + ')');
    g.addColorStop(0.45, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + (a * 0.35).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
    gc.fillStyle = g;
    gc.fillRect(0, 0, 64, 64);
    glowSpriteCache.set(key, off);
    return off;
  }

  function getEnemyHullGrad(r) {
    const qr = Math.max(4, Math.round(r || 12));
    let cached = enemyHullGradCache.get(qr);
    if (cached) return cached;
    if (enemyHullGradCache.size >= 48) {
      enemyHullGradCache.clear();
    }
    cached = ctx.createLinearGradient(-qr, -qr * 0.8, qr, qr * 0.8);
    cached.addColorStop(0, '#182842');
    cached.addColorStop(1, '#08101f');
    enemyHullGradCache.set(qr, cached);
    return cached;
  }

  function render3DShip(tCtx, cx, cy, scale, yaw, pitch, roll, shipDef, timeSec, opts) {
    const cfg = opts || {};
    const mesh = getShip3DMesh(shipDef.meshType);
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cpitch = Math.cos(pitch);
    const spitch = Math.sin(pitch);
    const croll = Math.cos(roll);
    const sroll = Math.sin(roll);

    function projectPt(v) {
      // Roll around Z, Pitch around X, Yaw around Y
      const x1 = v[0] * croll - v[1] * sroll;
      const y1 = v[0] * sroll + v[1] * croll;
      const z1 = v[2];
      const x2 = x1 * cyaw + z1 * syaw;
      const y2 = y1;
      const z2 = -x1 * syaw + z1 * cyaw;
      const x3 = x2;
      const y3 = y2 * cpitch - z2 * spitch;
      const z3 = y2 * spitch + z2 * cpitch;
      const persp = 3.8 / (4.4 - z3);
      return {
        x: cx + x3 * scale * persp,
        y: cy - y3 * scale * persp,
        z: z3,
        vx: x3,
        vy: y3,
        vz: z3
      };
    }

    const pts = mesh.verts.map(projectPt);

    const priColor = cfg.hitFlash ? '#ff4f73' : (cfg.dashing ? '#ffd166' : (shipDef.primaryColor || '#22e8ff'));
    const secColor = shipDef.secondaryColor || '#1e3a8a';
    const engColor = cfg.dashing ? '#ffd166' : (cfg.ionBoost ? '#2ef2a6' : (shipDef.engineColor || priColor));
    const engRgb = hexToRgb(engColor);

    // Ghost afterimage mode (renders crisp silhouette of the exact equipped 3D ship)
    if (cfg.ghostAlpha) {
      tCtx.save();
      tCtx.globalAlpha = cfg.ghostAlpha;
      tCtx.strokeStyle = cfg.ghostColor || priColor;
      tCtx.lineWidth = 1.6;
      tCtx.lineJoin = 'round';
      for (let i = 0; i < mesh.faces.length; i++) {
        const f = mesh.faces[i];
        if (f.kind === 'belly') continue;
        tCtx.beginPath();
        for (let k = 0; k < f.idx.length; k++) {
          const p = pts[f.idx[k]];
          if (k === 0) tCtx.moveTo(p.x, p.y);
          else tCtx.lineTo(p.x, p.y);
        }
        tCtx.closePath();
        tCtx.stroke();
      }
      tCtx.restore();
      return;
    }

    // Dual-stage luminous 3D plasma thruster plume + engine glow
    const thrustPulse = 0.88 + Math.sin(timeSec * 22) * 0.22;
    const dashBoost = cfg.dashing ? 0.72 : 0;
    const engineBase = projectPt([0, 0, -0.76]);
    const engineTip = projectPt([0, 0, -1.55 - thrustPulse * 0.36 - dashBoost]);
    tCtx.save();
    const engHalo = tCtx.createRadialGradient(engineBase.x, engineBase.y, 1, engineBase.x, engineBase.y, Math.max(8, scale * 0.55));
    engHalo.addColorStop(0, 'rgba(' + engRgb.r + ',' + engRgb.g + ',' + engRgb.b + ', 0.65)');
    engHalo.addColorStop(1, 'rgba(' + engRgb.r + ',' + engRgb.g + ',' + engRgb.b + ', 0)');
    tCtx.fillStyle = engHalo;
    tCtx.beginPath();
    tCtx.arc(engineBase.x, engineBase.y, Math.max(8, scale * 0.55), 0, Math.PI * 2);
    tCtx.fill();

    const thGrad = tCtx.createLinearGradient(engineBase.x, engineBase.y, engineTip.x, engineTip.y);
    thGrad.addColorStop(0, '#ffffff');
    thGrad.addColorStop(0.32, engColor);
    thGrad.addColorStop(1, 'rgba(' + engRgb.r + ',' + engRgb.g + ',' + engRgb.b + ', 0)');
    tCtx.strokeStyle = thGrad;
    tCtx.lineWidth = Math.max(3.6, scale * (cfg.dashing ? 0.34 : 0.24) * thrustPulse);
    tCtx.lineCap = 'round';
    tCtx.beginPath();
    tCtx.moveTo(engineBase.x, engineBase.y);
    tCtx.lineTo(engineTip.x, engineTip.y);
    tCtx.stroke();

    // Incandescent white-hot inner plasma core
    tCtx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    tCtx.lineWidth = Math.max(1.6, scale * 0.1 * thrustPulse);
    tCtx.beginPath();
    tCtx.moveTo(engineBase.x, engineBase.y);
    tCtx.lineTo((engineBase.x + engineTip.x) * 0.5, (engineBase.y + engineTip.y) * 0.5);
    tCtx.stroke();
    tCtx.restore();

    // Depth-sort faces (Painter's algorithm) with directional Lambertian + rim specular shading
    const priRgb = hexToRgb(priColor);
    const secRgb = hexToRgb(secColor);
    const tintRgb = cfg.biomeTint ? hexToRgb(cfg.biomeTint) : null;
    const lightX = -0.44;
    const lightY = cfg.topDown ? 0.35 : 0.68;
    const lightZ = cfg.topDown ? 0.82 : 0.6;

    const drawList = [];
    for (let i = 0; i < mesh.faces.length; i++) {
      const f = mesh.faces[i];
      const p0 = pts[f.idx[0]];
      const p1 = pts[f.idx[1]];
      const p2 = pts[f.idx[2]];
      let zAvg = 0;
      for (let k = 0; k < f.idx.length; k++) zAvg += pts[f.idx[k]].z;
      zAvg /= f.idx.length;

      const ux = p1.vx - p0.vx;
      const uy = p1.vy - p0.vy;
      const uz = p1.vz - p0.vz;
      const wx = p2.vx - p0.vx;
      const wy = p2.vy - p0.vy;
      const wz = p2.vz - p0.vz;
      let nx = uy * wz - uz * wy;
      let ny = uz * wx - ux * wz;
      let nz = ux * wy - uy * wx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      const ndotl = Math.abs(nx * lightX + ny * lightY + nz * lightZ);

      drawList.push({ f: f, z: zAvg, shade: 0.30 + ndotl * 0.70, spec: Math.pow(ndotl, 3) });
    }
    drawList.sort(function (a, b) { return a.z - b.z; });

    tCtx.save();
    tCtx.lineJoin = 'round';
    for (let i = 0; i < drawList.length; i++) {
      const item = drawList[i];
      const f = item.f;
      const s = item.shade;
      const sp = item.spec;
      tCtx.beginPath();
      for (let k = 0; k < f.idx.length; k++) {
        const p = pts[f.idx[k]];
        if (k === 0) tCtx.moveTo(p.x, p.y);
        else tCtx.lineTo(p.x, p.y);
      }
      tCtx.closePath();

      if (cfg.hitFlash) {
        tCtx.fillStyle = f.kind === 'canopy' ? '#ffffff' : '#ff7b98';
      } else if (f.kind === 'canopy') {
        const cR = Math.min(255, Math.round(155 + priRgb.r * 0.44 + sp * 50));
        const cG = Math.min(255, Math.round(188 + priRgb.g * 0.34 + sp * 45));
        const cB = Math.min(255, Math.round(210 + priRgb.b * 0.25 + sp * 40));
        tCtx.fillStyle = 'rgba(' + cR + ',' + cG + ',' + cB + ', 0.95)';
      } else if (f.kind === 'wing') {
        const tr = tintRgb ? tintRgb.r * 0.14 : 0;
        const tg = tintRgb ? tintRgb.g * 0.14 : 0;
        const tb = tintRgb ? tintRgb.b * 0.14 : 0;
        const r = Math.min(255, Math.round(16 + secRgb.r * 0.28 * s + priRgb.r * 0.26 * s + sp * 28 + tr));
        const g = Math.min(255, Math.round(24 + secRgb.g * 0.28 * s + priRgb.g * 0.26 * s + sp * 28 + tg));
        const b = Math.min(255, Math.round(42 + secRgb.b * 0.30 * s + priRgb.b * 0.26 * s + sp * 32 + tb));
        tCtx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      } else {
        const tr = tintRgb ? tintRgb.r * 0.12 : 0;
        const tg = tintRgb ? tintRgb.g * 0.12 : 0;
        const tb = tintRgb ? tintRgb.b * 0.12 : 0;
        const r = Math.min(255, Math.round(12 + secRgb.r * 0.20 * s + priRgb.r * 0.20 * s + sp * 24 + tr));
        const g = Math.min(255, Math.round(18 + secRgb.g * 0.20 * s + priRgb.g * 0.20 * s + sp * 24 + tg));
        const b = Math.min(255, Math.round(32 + secRgb.b * 0.24 * s + priRgb.b * 0.20 * s + sp * 28 + tb));
        tCtx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      }
      tCtx.fill();
      tCtx.strokeStyle = cfg.hitFlash ? '#ffffff' : (cfg.overdrive ? '#ffd166' : priColor);
      tCtx.lineWidth = cfg.topDown ? (f.kind === 'canopy' ? 1.25 : 1.05) : (f.kind === 'canopy' ? 1.6 : 1.25);
      tCtx.globalAlpha = f.kind === 'canopy' ? 0.96 : 0.84;
      tCtx.stroke();
      tCtx.globalAlpha = 1;
    }

    // Sleek aerospace wingtip navigation lights with soft luminous halo (unified in Hangar, Title & Combat)
    if (!cfg.hitFlash) {
      const tipIndices = shipDef.meshType === 'needle' ? [6, 7] : (shipDef.meshType === 'heavy' ? [5, 6] : [4, 5]);
      const tipR = Math.min(2.6, Math.max(1.3, scale * 0.048));
      const haloR = tipR * 3.1;
      const blink = 0.62 + 0.38 * Math.sin(timeSec * 8);
      for (let ti = 0; ti < tipIndices.length; ti++) {
        const tp = pts[tipIndices[ti]];
        if (!tp) continue;
        const bGrad = tCtx.createRadialGradient(tp.x, tp.y, 0.3, tp.x, tp.y, haloR);
        bGrad.addColorStop(0, 'rgba(' + engRgb.r + ',' + engRgb.g + ',' + engRgb.b + ',' + (0.65 * blink).toFixed(3) + ')');
        bGrad.addColorStop(1, 'rgba(' + engRgb.r + ',' + engRgb.g + ',' + engRgb.b + ', 0)');
        tCtx.fillStyle = bGrad;
        tCtx.beginPath();
        tCtx.arc(tp.x, tp.y, haloR, 0, Math.PI * 2);
        tCtx.fill();

        tCtx.fillStyle = '#ffffff';
        tCtx.globalAlpha = 0.85 * blink;
        tCtx.beginPath();
        tCtx.arc(tp.x, tp.y, tipR * 0.65, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.globalAlpha = 1;
      }
    }
    tCtx.restore();
  }

  function renderHangarPreview() {
    if (!hangar3D.open || hangar3D.tab !== 'ships' || !hangarCtx || !hangarCanvas) return;
    const rect = hangarViewportEl.getBoundingClientRect();
    const w = Math.max(220, Math.round(rect.width));
    const h = Math.max(150, Math.round(rect.height));
    const hdpr = Math.min(window.devicePixelRatio || 1, 2);
    if (hangarCanvas.width !== Math.round(w * hdpr) || hangarCanvas.height !== Math.round(h * hdpr)) {
      hangarCanvas.width = Math.round(w * hdpr);
      hangarCanvas.height = Math.round(h * hdpr);
    }
    hangarCtx.save();
    hangarCtx.scale(hdpr, hdpr);

    // Deep cosmic hangar backdrop
    const bg = hangarCtx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#071124');
    bg.addColorStop(1, '#040814');
    hangarCtx.fillStyle = bg;
    hangarCtx.fillRect(0, 0, w, h);

    // Deterministic naturally scattered cosmic starfield
    for (let i = 0; i < 32; i++) {
      const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const h2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const rx = h1 - Math.floor(h1);
      const ry = h2 - Math.floor(h2);
      const sx = ((rx * w + elapsedTime * (2.5 + (i % 3) * 1.4)) % w);
      const sy = ry * h * 0.74;
      const sz = i % 5 === 0 ? 1.8 : 1.2;
      hangarCtx.fillStyle = i % 4 === 0 ? 'rgba(160, 235, 255, 0.55)' : 'rgba(220, 238, 255, 0.38)';
      hangarCtx.fillRect(sx, sy, sz, sz);
    }

    const rawShipDef = Logic.SHIP_CATALOG[hangar3D.previewShipIndex] || Logic.SHIP_CATALOG[0];
    const shipDef = Logic.getEffectiveShipPalette(rawShipDef, metaState.selectedSkin);
    const sColor = shipDef.primaryColor || '#22e8ff';

    // Rotating orbital horizon curve at bottom of Hangar viewport
    const pY = h + 74;
    const pR = 114;
    const pGrad = hangarCtx.createRadialGradient(w * 0.38, pY - pR * 0.55, 12, w * 0.5, pY, pR);
    pGrad.addColorStop(0, sColor + '55');
    pGrad.addColorStop(0.55, '#122244');
    pGrad.addColorStop(1, '#050914');
    hangarCtx.fillStyle = pGrad;
    hangarCtx.beginPath();
    hangarCtx.arc(w * 0.5, pY, pR, 0, Math.PI * 2);
    hangarCtx.fill();
    hangarCtx.strokeStyle = sColor + '88';
    hangarCtx.lineWidth = 2;
    hangarCtx.beginPath();
    hangarCtx.arc(w * 0.5, pY, pR, Math.PI * 1.15, Math.PI * 1.85);
    hangarCtx.stroke();

    // Holographic pedestal ring
    hangarCtx.strokeStyle = sColor + '44';
    hangarCtx.lineWidth = 1.4;
    hangarCtx.beginPath();
    hangarCtx.ellipse(w * 0.5, h * 0.74, 72, 16, 0, 0, Math.PI * 2);
    hangarCtx.stroke();

    // Interactive 3D spacecraft
    const bobY = Math.sin(elapsedTime * 2.4) * 4.5;
    render3DShip(
      hangarCtx,
      w * 0.5,
      h * 0.46 + bobY,
      Math.min(w, h) * 0.28,
      hangar3D.yaw,
      hangar3D.pitch,
      Math.sin(elapsedTime * 1.3) * 0.14,
      shipDef,
      elapsedTime
    );

    hangarCtx.restore();
  }

  const fxLightsBuf = [];
  const fxOccBuf = [];
  const fxWellsBuf = [];
  const fxRipplesPayload = [];
  for (let i = 0; i < 16; i++) fxLightsBuf.push({ sx: 0, sy: 0, radius: 90, intensity: 0, r: 0, g: 0, b: 0 });
  for (let i = 0; i < 10; i++) fxOccBuf.push({ sx: 0, sy: 0, radius: 28 });
  for (let i = 0; i < 6; i++) fxWellsBuf.push({ sx: 0, sy: 0, radius: 120, strength: 0.7, isSingularity: false });
  for (let i = 0; i < 6; i++) fxRipplesPayload.push({ sx: 0, sy: 0, radius: 40, strength: 0.7 });
  const fxFramePayload = {
    time: 0,
    camX: 0,
    camY: 0,
    viewW: 390,
    viewH: 693,
    beatPulse: 0,
    combatIntensity: 0,
    heatIntensity: 0,
    chromaAmount: 0,
    overdrive: 0,
    bgColor: [0.02, 0.03, 0.08],
    nebColorA: [0.1, 0.45, 0.72],
    nebColorB: [0.55, 0.14, 0.65],
    lights: fxLightsBuf,
    lightCount: 0,
    occluders: fxOccBuf,
    occluderCount: 0,
    wells: fxWellsBuf,
    wellCount: 0,
    ripples: fxRipplesPayload,
    rippleCount: 0
  };

  function submitGpuFrame(isTitle, camX, camY, zoomVal, titleHeroPlanet) {
    if (!fxCompositor || !fxCompositor.isActive() || !FX) return;
    const z = zoomVal || 1;
    const biome = getActiveBiome();
    fxFramePayload.time = elapsedTime;
    fxFramePayload.camX = camX;
    fxFramePayload.camY = camY;
    fxFramePayload.viewW = viewW;
    fxFramePayload.viewH = viewH;
    fxFramePayload.beatPulse = SoundFX.getBeatPulse();
    fxFramePayload.combatIntensity = isTitle ? 0.25 : Math.min(1, enemies.length / 45);
    fxFramePayload.heatIntensity = !isTitle && activePlanetState && activePlanetState.playerDps > 0 ? 1.0 : 0;
    fxFramePayload.chromaAmount = Math.min(1, fxChroma + (!isTitle && comboState.overdriveTimer > 0 ? 0.16 : 0));
    fxFramePayload.overdrive = !isTitle && comboState.overdriveTimer > 0 ? 1 : 0;
    fxFramePayload.bgColor = FX.parseCssColor(biome.bg);
    fxFramePayload.nebColorA = FX.parseCssColor(biome.nebA);
    fxFramePayload.nebColorB = FX.parseCssColor(biome.nebB);

    let lc = 0;
    let oc = 0;
    let wc = 0;
    let rc = 0;
    const addLight = function (sx, sy, radius, intensity, colStr) {
      if (lc >= 16) return;
      const rgb = FX.parseCssColor(colStr);
      const item = fxLightsBuf[lc++];
      item.sx = sx;
      item.sy = sy;
      item.radius = radius;
      item.intensity = intensity;
      item.r = rgb[0];
      item.g = rgb[1];
      item.b = rgb[2];
    };
    const toSx = function (wx) { return viewW * 0.5 + (wx - camX) * z; };
    const toSy = function (wy) { return viewH * 0.5 + (wy - camY) * z; };

    if (isTitle) {
      const ship = getEquippedShip();
      addLight(viewW * 0.5 + titleParallax.x * 0.35, viewH * 0.43 + titleParallax.y * 0.28, 220, 1.15, ship.primaryColor || '#22e8ff');
      if (titleHeroPlanet) {
        const occ = fxOccBuf[oc++];
        occ.sx = titleHeroPlanet.x;
        occ.sy = titleHeroPlanet.y;
        occ.radius = titleHeroPlanet.coreRadius * 0.96;
        const wl = fxWellsBuf[wc++];
        wl.sx = titleHeroPlanet.x;
        wl.sy = titleHeroPlanet.y;
        wl.radius = titleHeroPlanet.coreRadius * 1.9;
        wl.strength = 0.62;
        wl.isSingularity = false;
        addLight(titleHeroPlanet.x - 36, titleHeroPlanet.y - 42, 260, 0.72, titleHeroPlanet.accent || '#9d7dff');
      }
      for (let i = 0; i < 4 && i < attractSwarm.length; i++) {
        const s = attractSwarm[i];
        const sx = viewW * 0.5 + titleParallax.x * 0.35 + Math.cos(s.angle) * (s.dist + 18);
        const sy = viewH * 0.43 + titleParallax.y * 0.28 + Math.sin(s.angle) * s.dist * 0.55;
        addLight(sx, sy, 90, 0.45, s.color);
      }
    } else {
      const ship = getEquippedShip();
      const isOd = comboState.overdriveTimer > 0;
      addLight(toSx(player.x), toSy(player.y), isOd ? 235 : 175, isOd ? 1.35 : 0.95, isOd || dashState.activeTimer > 0 ? '#ffd166' : (ship.primaryColor || '#22e8ff'));

      if (activeSolarBeam.active) {
        for (let sb = 1; sb <= 3; sb++) {
          const d = (sb / 3.2) * activeSolarBeam.length;
          addLight(
            toSx(player.x + Math.cos(activeSolarBeam.angle) * d),
            toSy(player.y + Math.sin(activeSolarBeam.angle) * d),
            210,
            1.15,
            '#ff9e2c'
          );
        }
      }

      for (let hi = 0; hi < hyperBeams.length && hi < 2; hi++) {
        const hb = hyperBeams[hi];
        const mid = hb.length * 0.5;
        addLight(toSx(hb.x + Math.cos(hb.angle) * mid), toSy(hb.y + Math.sin(hb.angle) * mid), 195, 0.9, '#ffd166');
      }

      for (let bi = 0; bi < enemies.length; bi++) {
        const e = enemies[bi];
        if (e.dead || e.type !== 'boss') continue;
        addLight(toSx(e.x), toSy(e.y), 215, e.bossPhase === 2 ? 1.25 : 0.9, e.bossPhase === 2 ? '#ffd166' : (e.color || '#ff2957'));
        break;
      }

      for (let si = 0; si < singularities.length && si < 2; si++) {
        const sv = singularities[si];
        const sx = toSx(sv.x);
        const sy = toSy(sv.y);
        addLight(sx, sy, 165, 1.05, '#c06cff');
        if (wc < 6) {
          const wl = fxWellsBuf[wc++];
          wl.sx = sx;
          wl.sy = sy;
          wl.radius = (sv.radius || 76) * 1.45 * z;
          wl.strength = 0.95;
          wl.isSingularity = true;
        }
      }

      for (let pi = 0; pi < visiblePlanets.length; pi++) {
        const pl = visiblePlanets[pi];
        const px = toSx(pl.x);
        const py = toSy(pl.y);
        if (Math.abs(px - viewW * 0.5) > viewW * 0.95 || Math.abs(py - viewH * 0.5) > viewH * 0.95) continue;
        if (oc < 10) {
          const occ = fxOccBuf[oc++];
          occ.sx = px;
          occ.sy = py;
          occ.radius = pl.coreRadius * 0.95 * z;
        }
        if (wc < 6 && (pl.type === 'gravity' || (planetOverloads[pl.id] && planetOverloads[pl.id].timer > 0))) {
          const wl = fxWellsBuf[wc++];
          wl.sx = px;
          wl.sy = py;
          wl.radius = (pl.auraRadius || 125) * 1.15 * z;
          wl.strength = pl.type === 'gravity' ? 0.85 : 0.55;
          wl.isSingularity = false;
        }
        if (pl.type === 'thermal' || pl.type === 'ion' || (planetOverloads[pl.id] && planetOverloads[pl.id].timer > 0)) {
          addLight(px, py, (pl.auraRadius || 120) * 1.35 * z, 0.78, pl.accent || '#ff7b29');
        }
      }

      for (let ai = 0; ai < asteroids.length && oc < 10; ai++) {
        const ast = asteroids[ai];
        const ax = toSx(ast.x);
        const ay = toSy(ast.y);
        if (ax < -40 || ax > viewW + 40 || ay < -40 || ay > viewH + 40) continue;
        const occ = fxOccBuf[oc++];
        occ.sx = ax;
        occ.sy = ay;
        occ.radius = ast.radius * 0.88 * z;
      }

      for (let ri = 0; ri < MAX_RINGS && lc < 16; ri++) {
        const sw = shockwaves[ri];
        if (!sw.active) continue;
        const a = Math.max(0, sw.life / sw.maxLife);
        addLight(toSx(sw.x), toSy(sw.y), Math.max(90, sw.r * 1.5), a * 1.05, sw.color);
      }

      for (let prIdx = 0; prIdx < projectiles.length && lc < 16; prIdx++) {
        const pr = projectiles[prIdx];
        addLight(toSx(pr.x), toSy(pr.y), 75, 0.42, pr.color || '#22e8ff');
      }

      for (let rpl = 0; rpl < fxRipples.length && rc < 6; rpl++) {
        const rp = fxRipples[rpl];
        const item = fxRipplesPayload[rc++];
        item.sx = toSx(rp.x);
        item.sy = toSy(rp.y);
        item.radius = rp.r * z;
        item.strength = Math.max(0, (rp.life / rp.maxLife) * rp.strength);
      }
    }

    fxFramePayload.lightCount = lc;
    fxFramePayload.occluderCount = oc;
    fxFramePayload.wellCount = wc;
    fxFramePayload.rippleCount = rc;
    fxCompositor.renderFrame(fxFramePayload);
  }

  function renderTitleBackdrop() {
    const driftX = elapsedTime * 14 + titleParallax.x;
    const driftY = -elapsedTime * 20 + titleParallax.y;
    renderGrid(driftX, driftY);

    // Large rotating hero planet below the orbiting 3D ship (tinted by active sector!)
    const heroType = activeMode === 'campaign'
      ? (activeSector.dominantPlanet === 'mixed' ? 'gravity' : activeSector.dominantPlanet)
      : (activeMode === 'daily' ? dailyChallengeInfo.dominantPlanet : 'gravity');
    const heroMeta = (Logic.PLANET_ARCHETYPES && Logic.PLANET_ARCHETYPES[heroType]) || Logic.PLANET_ARCHETYPES.gravity;
    const titleHeroPlanet = {
      id: 'title_orbit_hero_' + heroType,
      type: heroType,
      accent: heroMeta.accent,
      coreColor: heroMeta.coreColor,
      bandColor: heroMeta.bandColor,
      rimColor: heroMeta.rimColor,
      hasRings: heroType === 'gravity' || heroType === 'cryo',
      x: viewW * 0.5 + titleParallax.x * 0.18,
      y: viewH * 0.64 + titleParallax.y * 0.18,
      coreRadius: 84,
      auraRadius: 84,
      tilt: -0.26 + Math.sin(elapsedTime * 0.18) * 0.04,
      phase: elapsedTime * 0.25
    };
    renderPlanet(titleHeroPlanet, false);

    const cx = viewW * 0.5 + titleParallax.x * 0.35;
    const cy = viewH * 0.43 + titleParallax.y * 0.28;

    // Smooth translucent orbital halo around the hero planet (no dashed lines)
    ctx.save();
    ctx.strokeStyle = heroMeta.accent + '28';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(viewW * 0.5, viewH * 0.56, 138, 46, -0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Orbiting ambient swarm units in outer rim
    for (let i = 0; i < attractSwarm.length; i++) {
      const s = attractSwarm[i];
      const sx = cx + Math.cos(s.angle) * (s.dist + 18);
      const sy = cy + Math.sin(s.angle) * s.dist * 0.55;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(s.angle + (s.speed > 0 ? Math.PI / 2 : -Math.PI / 2));
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.size, 0);
      ctx.lineTo(-s.size * 0.8, -s.size * 0.7);
      ctx.lineTo(-s.size * 0.4, 0);
      ctx.lineTo(-s.size * 0.8, s.size * 0.7);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Equipped 3D ship in live interactive orbit above the planet!
    const equippedShip = getEquippedShip();
    const bob = Math.sin(elapsedTime * 2.1) * 5.5;
    const bankRoll = Math.sin(elapsedTime * 1.15) * 0.18;
    render3DShip(ctx, cx, cy + bob, 44, orbit3D.yaw, orbit3D.pitch, bankRoll, equippedShip, elapsedTime);
    submitGpuFrame(true, driftX, driftY, 1, titleHeroPlanet);
  }

  function renderWorld() {
    ctx.save();
    ctx.scale(dpr * worldScale, dpr * worldScale);

    if (gameState === 'title') {
      renderTitleBackdrop();
      ctx.restore();
      return;
    }

    const camX = camera.x + camera.shakeX;
    const camY = camera.y + camera.shakeY;
    const camZoom = camera.zoom || 1;

    renderGrid(camX, camY);

    // World space transform with tactical micro-zoom
    ctx.save();
    ctx.translate(viewW * 0.5, viewH * 0.5);
    if (camZoom !== 1) ctx.scale(camZoom, camZoom);
    ctx.translate(-camX, -camY);

    // 0. Procedural Planetary Bodies & Atmospheric Consequence Zones (viewport-culled)
    const cullHalfW = viewW * 0.55;
    const cullHalfH = viewH * 0.55;
    for (let i = 0; i < visiblePlanets.length; i++) {
      const pl = visiblePlanets[i];
      if (Math.abs(pl.x - camX) > cullHalfW + pl.auraRadius || Math.abs(pl.y - camY) > cullHalfH + pl.auraRadius) {
        continue;
      }
      renderPlanet(pl, true);
    }

    // 0b. Surprise Event: Supply Beacon Capture Ring (hold 6s for Cofre de Evolución)
    if (activeWaveEvent && activeWaveEvent.beacon) {
      const bc = activeWaveEvent.beacon;
      const pct = Math.max(0, Math.min(1, bc.hold / bc.req));
      ctx.save();
      ctx.translate(bc.x, bc.y);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.11)';
      ctx.beginPath();
      ctx.arc(0, 0, bc.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, bc.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (pct > 0.01) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, bc.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.stroke();
      }
      ctx.font = '800 9.5px "SF Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd166';
      ctx.fillText((getActiveLang() === 'en' ? 'BEACON ' : 'BALIZA ') + Math.max(0, bc.req - bc.hold).toFixed(1) + 's', 0, -bc.radius - 10);
      ctx.restore();
    }

    // 0c. Surprise Event: Meteor Shower Impact Zones & Anti-Camping Lock-On Strikes
    for (let m = 0; m < meteors.length; m++) {
      const mt = meteors[m];
      const prog = 1 - Math.max(0, mt.timer / mt.maxTimer);
      ctx.save();
      ctx.translate(mt.x, mt.y);
      if (mt.isStrike) {
        ctx.fillStyle = 'rgba(255, 41, 87, ' + (0.14 + prog * 0.26).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(0, 0, mt.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff2957';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, mt.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(5, mt.radius * (1 - prog)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = '900 9px "SF Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ff8aa4';
        ctx.fillText(getActiveLang() === 'en' ? 'LOCK' : 'FIJADO', 0, -mt.radius - 10);
      } else {
        ctx.fillStyle = 'rgba(255, 90, 38, ' + (0.12 + prog * 0.22).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(0, 0, mt.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff7b29';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, mt.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(4, mt.radius * (1 - prog)), 0, Math.PI * 2);
        ctx.stroke();
        // Falling comet streak converging into center
        const drop = (1 - prog) * 140;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(drop * 0.4, -drop, 6 + prog * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 0d. Destructible Cover Asteroids (3D-lit faceted space rocks + mineral/magma veins)
    for (let a = 0; a < asteroids.length; a++) {
      const ast = asteroids[a];
      if (Math.abs(ast.x - camX) > cullHalfW + 40 || Math.abs(ast.y - camY) > cullHalfH + 40) continue;
      ctx.save();
      ctx.translate(ast.x, ast.y);
      ctx.rotate(ast.rotation);

      // Soft magma ambient glow for explosive asteroids (cached sprite)
      if (ast.isExplosive && ast.hitFlash <= 0) {
        const agSprite = getGlowSprite('#ff7626', 0.24);
        if (agSprite) {
          const gRadAst = ast.radius * 1.55;
          ctx.drawImage(agSprite, -gRadAst, -gRadAst, gRadAst * 2, gRadAst * 2);
        }
      }

      // Compute 2D hull vertices
      const pts2 = [];
      for (let v = 0; v < ast.verts.length; v++) {
        const pt = ast.verts[v];
        pts2.push({ x: Math.cos(pt.a) * pt.r, y: Math.sin(pt.a) * pt.r, a: pt.a });
      }

      if (ast.hitFlash > 0) {
        ctx.beginPath();
        for (let v = 0; v < pts2.length; v++) {
          if (v === 0) ctx.moveTo(pts2[v].x, pts2[v].y);
          else ctx.lineTo(pts2[v].x, pts2[v].y);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        // True multi-faceted 3D rock triangles lit from top-left (-0.7, -0.7)
        const apexX = -ast.radius * 0.16;
        const apexY = -ast.radius * 0.14;
        for (let v = 0; v < pts2.length; v++) {
          const p1 = pts2[v];
          const p2 = pts2[(v + 1) % pts2.length];
          const midA = Math.atan2((p1.y + p2.y) * 0.5, (p1.x + p2.x) * 0.5);
          // Directional sunlight factor in [0..1] (brightest toward top-left -2.35 rad)
          const sun = 0.5 + 0.5 * Math.cos(midA + 2.35);
          if (ast.isExplosive) {
            const rr = Math.round(24 + sun * 52);
            const gg = Math.round(12 + sun * 24);
            const bb = Math.round(16 + sun * 18);
            ctx.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
          } else {
            const rr = Math.round(14 + sun * 38);
            const gg = Math.round(22 + sun * 50);
            const bb = Math.round(38 + sun * 64);
            ctx.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
          }
          ctx.beginPath();
          ctx.moveTo(apexX, apexY);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.closePath();
          ctx.fill();

          // Crisp sunlit specular rim ONLY on sun-facing outer edges
          if (sun > 0.56) {
            ctx.strokeStyle = ast.isExplosive
              ? 'rgba(255, 162, 86,' + ((sun - 0.5) * 1.4).toFixed(2) + ')'
              : 'rgba(155, 206, 255,' + ((sun - 0.5) * 1.15).toFixed(2) + ')';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }

        // Recessed shaded impact craters with subtle sunlit rim
        ctx.fillStyle = 'rgba(4, 8, 16, 0.45)';
        ctx.beginPath();
        ctx.ellipse(ast.radius * 0.22, ast.radius * 0.16, ast.radius * 0.19, ast.radius * 0.13, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-ast.radius * 0.28, ast.radius * 0.24, ast.radius * 0.11, ast.radius * 0.08, -0.3, 0, Math.PI * 2);
        ctx.fill();

        // Glowing magma fissure veins on explosive or damaged asteroids
        const dmgRatio = 1 - Math.max(0, ast.hp / ast.maxHp);
        if (ast.isExplosive || dmgRatio > 0.2) {
          const vAlpha = ast.isExplosive ? (0.58 + dmgRatio * 0.35) : (dmgRatio * 0.72);
          ctx.strokeStyle = ast.isExplosive
            ? 'rgba(255, 185, 76,' + vAlpha.toFixed(2) + ')'
            : 'rgba(110, 224, 255,' + vAlpha.toFixed(2) + ')';
          ctx.lineWidth = ast.isExplosive ? 1.5 : 1.15;
          ctx.beginPath();
          ctx.moveTo(apexX, apexY);
          ctx.lineTo(pts2[0].x * 0.65, pts2[0].y * 0.65);
          ctx.moveTo(apexX, apexY);
          ctx.lineTo(pts2[Math.floor(pts2.length * 0.45)].x * 0.62, pts2[Math.floor(pts2.length * 0.45)].y * 0.62);
          ctx.stroke();
        }
      }
      ctx.restore();
      if (ast.hp < ast.maxHp) {
        const bw = ast.radius * 1.7;
        ctx.fillStyle = 'rgba(5, 8, 18, 0.85)';
        ctx.fillRect(ast.x - bw * 0.5, ast.y - ast.radius - 8, bw, 3.2);
        ctx.fillStyle = ast.isExplosive ? '#ff7b29' : '#7dd3fc';
        ctx.fillRect(ast.x - bw * 0.5, ast.y - ast.radius - 8, bw * Math.max(0, ast.hp / ast.maxHp), 3.2);
      }
    }

    // 1. Shimmering Faceted XP Crystals + Magnetic Pull Streak
    for (let i = 0; i < gems.length; i++) {
      const g = gems[i];
      const pulse = 1 + Math.sin(g.pulse) * 0.14;
      const sz = g.size * pulse;

      // Subtle magnetic pull streak toward player when magnetized (fast 2-segment stroke)
      if (g.magnetized) {
        const tx = g.x + (player.x - g.x) * 0.28;
        const ty = g.y + (player.y - g.y) * 0.28;
        const mx = g.x + (player.x - g.x) * 0.14;
        const my = g.y + (player.y - g.y) * 0.14;
        ctx.lineCap = 'round';
        ctx.strokeStyle = g.color + '44';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.strokeStyle = g.color + 'bb';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(g.x, g.y);
        ctx.stroke();
      }

      // Soft crystal glow
      ctx.fillStyle = g.color + '30';
      ctx.beginPath();
      ctx.arc(g.x, g.y, sz * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // Main crystal diamond
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - sz * 1.3);
      ctx.lineTo(g.x + sz * 0.92, g.y);
      ctx.lineTo(g.x, g.y + sz * 1.3);
      ctx.lineTo(g.x - sz * 0.92, g.y);
      ctx.closePath();
      ctx.fill();

      // Lit upper crystal facet
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - sz * 1.3);
      ctx.lineTo(g.x + sz * 0.45, g.y - sz * 0.15);
      ctx.lineTo(g.x, g.y + sz * 0.1);
      ctx.lineTo(g.x - sz * 0.65, g.y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(g.x, g.y - sz * 0.18, sz * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Nano-Heal & Golden Chest Pickups
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      const p = 1 + Math.sin(elapsedTime * 6) * 0.12;
      ctx.save();
      ctx.translate(pk.x, pk.y);
      ctx.scale(p, p);
      if (pk.kind === 'chest') {
        const cGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
        cGrad.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
        cGrad.addColorStop(1, 'rgba(255, 209, 102, 0)');
        ctx.fillStyle = cGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#47280a';
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.roundRect(-9.5, -7.5, 19, 15, 3.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(-9.5, -1.5, 19, 2.5);
        ctx.fillStyle = '#fff9d6';
        ctx.fillRect(-2.2, -3.2, 4.4, 5.2);
      } else {
        ctx.fillStyle = 'rgba(34, 229, 139, 0.2)';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#22e58b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#e8fff2';
        ctx.fillRect(-1.6, -4.8, 3.2, 9.6);
        ctx.fillRect(-4.8, -1.6, 9.6, 3.2);
      }
      ctx.restore();
    }

    // 2b. Golden Evolution: Singularity Vortices
    for (let si = 0; si < singularities.length; si++) {
      const sv = singularities[si];
      const fade = Math.min(1, sv.life / 0.45);
      ctx.save();
      ctx.translate(sv.x, sv.y);
      ctx.globalAlpha = fade;
      const sg = ctx.createRadialGradient(0, 0, 6, 0, 0, sv.radius);
      sg.addColorStop(0, 'rgba(18, 6, 36, 0.92)');
      sg.addColorStop(0.28, 'rgba(192, 108, 255, 0.42)');
      sg.addColorStop(0.65, 'rgba(255, 209, 102, 0.14)');
      sg.addColorStop(1, 'rgba(192, 108, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, sv.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(elapsedTime * 4.5);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.72)';
      ctx.lineWidth = 2;
      for (let ar = 0; ar < 3; ar++) {
        const a0 = (ar / 3) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, 22 + ar * 10, a0, a0 + 1.3);
        ctx.stroke();
      }
      ctx.fillStyle = '#070212';
      ctx.strokeStyle = '#e5b8ff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2c. Autonomous Escort Drone & Targeting Laser
    if (stats.droneLevel > 0 && gameState !== 'dying' && gameState !== 'gameover') {
      if (droneState.laser) {
        const dl = droneState.laser;
        const la = Math.max(0, dl.life / dl.maxLife);
        ctx.save();
        ctx.globalAlpha = la * 0.45;
        ctx.strokeStyle = dl.color;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(dl.x1, dl.y1);
        ctx.lineTo(dl.x2, dl.y2);
        ctx.stroke();
        ctx.globalAlpha = la * 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
      const dCol = stats.evoCryoAegis ? '#7ef0ff' : '#38bdf8';
      ctx.save();
      ctx.translate(droneState.x, droneState.y);
      ctx.rotate(elapsedTime * 2.2);
      ctx.fillStyle = '#0c1c34';
      ctx.strokeStyle = dCol;
      ctx.lineWidth = 1.8;
      drawPolygon(0, 0, 7.5, 4, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2d. Orbital Empire Allied Fleet Escort Wingmen (Light Fighters & Heavy Cruisers)
    if (escortWingmen.length > 0 && gameState !== 'dying' && gameState !== 'gameover') {
      for (let wi = 0; wi < escortWingmen.length; wi++) {
        const wm = escortWingmen[wi];
        const isCr = wm.kind === 'cruiser';
        if (wm.laser) {
          const wl = wm.laser;
          const la = Math.max(0, wl.life / wl.maxLife);
          ctx.save();
          ctx.globalAlpha = la * 0.48;
          ctx.strokeStyle = wl.color;
          ctx.lineWidth = wl.width * 1.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(wl.x1, wl.y1);
          ctx.lineTo(wl.x2, wl.y2);
          ctx.stroke();
          ctx.globalAlpha = la * 0.95;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = wl.width * 0.5;
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.translate(wm.x, wm.y);
        ctx.rotate(wm.heading);
        ctx.fillStyle = isCr ? '#182442' : '#0c233c';
        ctx.strokeStyle = isCr ? '#ffd166' : '#60a5fa';
        ctx.lineWidth = isCr ? 2.0 : 1.5;
        ctx.beginPath();
        if (isCr) {
          ctx.moveTo(11, 0);
          ctx.lineTo(-4, -8);
          ctx.lineTo(-9, -5);
          ctx.lineTo(-6, 0);
          ctx.lineTo(-9, 5);
          ctx.lineTo(-4, 8);
        } else {
          ctx.moveTo(8, 0);
          ctx.lineTo(-5, -5.5);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-5, 5.5);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isCr ? '#ff9e2c' : '#38e8ff';
        ctx.beginPath();
        ctx.arc(-5, 0, isCr ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2e. Orbital Empire Orbital Colony Core, Shield Dome & Defense Turrets (Colony Defense Mode)
    if (colonyState.active && gameState !== 'gameover') {
      ctx.save();
      ctx.translate(colonyState.x, colonyState.y);

      // Soft planetary glow
      const colGrad = ctx.createRadialGradient(-10, -12, 6, 0, 0, colonyState.radius);
      colGrad.addColorStop(0, '#38f8d4');
      colGrad.addColorStop(0.55, '#0f3c5c');
      colGrad.addColorStop(1, '#071426');
      ctx.fillStyle = colonyState.hitFlash > 0 ? '#ff6b81' : colGrad;
      ctx.beginPath();
      ctx.arc(0, 0, colonyState.radius, 0, Math.PI * 2);
      ctx.fill();

      // Orbital tech ring
      ctx.strokeStyle = 'rgba(56, 255, 156, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, colonyState.radius + 9, 0, Math.PI * 2);
      ctx.stroke();

      // Shield Dome Barrier
      if (colonyState.shield > 0) {
        const shAlpha = 0.25 + 0.25 * Math.min(1, colonyState.shield / Math.max(1, colonyState.maxShield));
        ctx.strokeStyle = 'rgba(96, 165, 250, ' + (shAlpha + 0.35).toFixed(2) + ')';
        ctx.fillStyle = 'rgba(96, 165, 250, ' + (shAlpha * 0.35).toFixed(2) + ')';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, colonyState.radius + 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Mounted Light Lasers & Gauss Cannons
      for (let ti = 0; ti < colonyState.turrets.length; ti++) {
        const tur = colonyState.turrets[ti];
        const isG = tur.kind === 'gauss_cannon';
        const tx = Math.cos(tur.angle) * (colonyState.radius + 9);
        const ty = Math.sin(tur.angle) * (colonyState.radius + 9);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(tur.aim);
        ctx.fillStyle = isG ? '#f472b6' : '#38ff9c';
        ctx.fillRect(0, isG ? -2.2 : -1.3, isG ? 10 : 7, isG ? 4.4 : 2.6);
        ctx.beginPath();
        ctx.arc(0, 0, isG ? 4.8 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0e1d36';
        ctx.fill();
        ctx.strokeStyle = isG ? '#f472b6' : '#38ff9c';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // Active Colony Turret Beams
      for (let cl = 0; cl < colonyLasers.length; cl++) {
        const lb = colonyLasers[cl];
        const la = Math.max(0, lb.life / lb.maxLife);
        ctx.save();
        ctx.globalAlpha = la * 0.5;
        ctx.strokeStyle = lb.color;
        ctx.lineWidth = lb.width * 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lb.x1, lb.y1);
        ctx.lineTo(lb.x2, lb.y2);
        ctx.stroke();
        ctx.globalAlpha = la * 0.96;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = lb.width * 0.45;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player Orbital Shield Tech aura ring
    if (player.shield > 0 && gameState === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 9 + Math.sin(elapsedTime * 5) * 1.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Shockwave Rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = shockwaves[i];
      if (!r.active) continue;
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * alpha;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3b. Active Ultimate VFX: Sweeping Orbital Solar Beam
    if (activeSolarBeam.active && gameState !== 'dying' && gameState !== 'gameover') {
      const beamFade = Math.min(1, activeSolarBeam.timer / 0.35);
      const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 34);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(activeSolarBeam.angle);
      ctx.lineCap = 'round';

      // Outer solar corona
      ctx.globalAlpha = 0.28 * beamFade;
      ctx.strokeStyle = '#ff7b29';
      ctx.lineWidth = (activeSolarBeam.halfWidth * 1.95) + pulse * 6;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(activeSolarBeam.length, 0);
      ctx.stroke();

      // Mid plasma stream
      ctx.globalAlpha = 0.72 * beamFade;
      ctx.strokeStyle = '#ff3385';
      ctx.lineWidth = activeSolarBeam.halfWidth * 0.96 + pulse * 3;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(activeSolarBeam.length, 0);
      ctx.stroke();

      // Incandescent core
      ctx.globalAlpha = 0.96 * beamFade;
      ctx.strokeStyle = '#fff5cc';
      ctx.lineWidth = 9 + pulse * 3.5;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(activeSolarBeam.length - 6, 0);
      ctx.stroke();

      // Origin muzzle flare
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(16, 0, 12 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3c. Active Ultimate VFX: Chain Lightning Storm Arcs
    for (let i = 0; i < activeLightningArcs.length; i++) {
      const arc = activeLightningArcs[i];
      const a = Math.max(0, arc.life / arc.maxLife);
      const pts = arc.points;
      if (!pts || pts.length < 2) continue;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      ctx.globalAlpha = a * 0.52;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 7.5 * a;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p].x, pts[p].y);
      ctx.stroke();

      ctx.globalAlpha = a * 0.96;
      ctx.strokeStyle = '#f8f0ff';
      ctx.lineWidth = 2.4 * a;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Dynamic Ship-Matched Engine Ribbon Trail (smooth tapered plasma wake)
    if (gameState !== 'dying' && gameState !== 'gameover') {
      const trailShip = getEquippedShip();
      const trailRgb = hexToRgb(dashState.activeTimer > 0 ? '#ffd166' : (trailShip.engineColor || trailShip.primaryColor || '#22e8ff'));
      ctx.lineCap = 'round';
      for (let i = TRAIL_LEN - 1; i > 0; i--) {
        if (!playerTrail[i].valid || !playerTrail[i - 1].valid) continue;
        const t = 1 - i / TRAIL_LEN;
        ctx.strokeStyle = 'rgba(' + trailRgb.r + ',' + trailRgb.g + ',' + trailRgb.b + ',' + (t * 0.38).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1.2, t * 8.2);
        ctx.beginPath();
        ctx.moveTo(playerTrail[i].x, playerTrail[i].y);
        ctx.lineTo(playerTrail[i - 1].x, playerTrail[i - 1].y);
        ctx.stroke();

        // Crisp bright inner core along newest trail segments
        if (i < 8) {
          ctx.strokeStyle = 'rgba(255, 255, 255,' + (t * 0.34).toFixed(3) + ')';
          ctx.lineWidth = Math.max(0.8, t * 2.6);
          ctx.beginPath();
          ctx.moveTo(playerTrail[i].x, playerTrail[i].y);
          ctx.lineTo(playerTrail[i - 1].x, playerTrail[i - 1].y);
          ctx.stroke();
        }
      }
    }

    // 5. KO Dissolve Ghosts + Geometric Hull Fracture Shards
    for (let i = 0; i < koFragments.length; i++) {
      const k = koFragments[i];
      const a = Math.max(0, k.life / k.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.7;
      renderEnemyShape(k, 1 + (1 - a) * 0.55);
      ctx.restore();
    }
    if (fracturePool) {
      fracturePool.render(ctx);
    }

    // 6. Active Enemies
    for (let i = 0; i < enemies.length; i++) {
      renderEnemyShape(enemies[i], 1);
    }

    // Priority Lock-On Reticle
    if (lockedTarget && !lockedTarget.dead && gameState === 'playing') {
      ctx.save();
      ctx.translate(lockedTarget.x, lockedTarget.y);
      ctx.rotate(elapsedTime * 3.2);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
      ctx.lineWidth = 1.6;
      const rr = lockedTarget.radius + 7;
      for (let c = 0; c < 4; c++) {
        const a = c * (Math.PI / 2);
        ctx.beginPath();
        ctx.arc(0, 0, rr, a - 0.25, a + 0.25);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Player Core + Diegetic Under-Ship HP Strip
    if (gameState !== 'dying' && gameState !== 'gameover') {
      const blink = player.invulnTimer > 0 && Math.floor(elapsedTime * 22) % 2 === 0;
      if (!blink) {
        renderPlayerCore(player.x, player.y, player.angle, player.hitFlash, player.recoil, player.orbAngle, stats.orbCount, stats.orbRadius);
      } else {
        ctx.save();
        ctx.globalAlpha = 0.45;
        renderPlayerCore(player.x, player.y, player.angle, player.hitFlash, player.recoil, player.orbAngle, stats.orbCount, stats.orbRadius);
        ctx.restore();
      }

      // Subtle diegetic health bar under ship when hurt
      if (player.hp < stats.maxHp) {
        const bw = 34;
        const bx = player.x - bw * 0.5;
        const by = player.y + 23;
        ctx.fillStyle = 'rgba(6, 10, 20, 0.86)';
        ctx.fillRect(bx, by, bw, 4);
        ctx.fillStyle = 'rgba(255, 200, 100, 0.75)';
        ctx.fillRect(bx, by, bw * Math.max(0, player.ghostHp / stats.maxHp), 4);
        ctx.fillStyle = player.hp / stats.maxHp <= 0.3 ? '#ff3b5c' : '#22e58b';
        ctx.fillRect(bx, by, bw * Math.max(0, player.hp / stats.maxHp), 4);
      }
    }

    // 7a. Dash HDR Chromatic Afterimage Ghosts (exact 3D silhouette of equipped ship!)
    const ghostShip = getEquippedShip();
    for (let i = 0; i < dashGhosts.length; i++) {
      const gh = dashGhosts[i];
      const a = Math.max(0, gh.life / gh.maxLife);
      ctx.save();
      ctx.translate(gh.x, gh.y);
      ctx.rotate(gh.angle - Math.PI / 2);
      render3DShip(ctx, -1.5, -1.5, 14.8, 0, Math.PI / 2 - 0.18, 0, ghostShip, elapsedTime, {
        ghostAlpha: a * 0.36,
        ghostColor: '#ff2e7e'
      });
      render3DShip(ctx, 1.5, 1.5, 14.8, 0, Math.PI / 2 - 0.18, 0, ghostShip, elapsedTime, {
        ghostAlpha: a * 0.48,
        ghostColor: gh.color || ghostShip.primaryColor
      });
      ctx.restore();
    }

    // 7b. Golden Evolution: Cañón Hiper-Haz Piercing Rail Beams
    for (let i = 0; i < hyperBeams.length; i++) {
      const hb = hyperBeams[i];
      const a = Math.max(0, hb.life / hb.maxLife);
      ctx.save();
      ctx.translate(hb.x, hb.y);
      ctx.rotate(hb.angle);
      ctx.lineCap = 'round';
      ctx.globalAlpha = a * 0.4;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = hb.halfWidth * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(hb.length, 0);
      ctx.stroke();
      ctx.globalAlpha = a * 0.95;
      ctx.strokeStyle = '#fff9e0';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(hb.length, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 7c. Golden Evolution: Lluvia de Racimo Armed Sub-Munitions
    for (let i = 0; i < clusterBombs.length; i++) {
      const cb = clusterBombs[i];
      ctx.fillStyle = '#ff7b29';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cb.x, cb.y, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 8. Player Plasma Projectiles (tapered plasma ribbons + dual-layer HDR cores)
    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      const pCol = pr.color || '#22e8ff';
      if (pr.trail && pr.trail.length >= 2) {
        const ptsCount = pr.trail.length >> 1;
        ctx.save();
        ctx.lineCap = 'round';
        let prevX = pr.x;
        let prevY = pr.y;
        for (let tIdx = 0; tIdx < ptsCount; tIdx++) {
          const tx = pr.trail[tIdx * 2];
          const ty = pr.trail[tIdx * 2 + 1];
          const tAlpha = (1 - tIdx / ptsCount) * 0.42;
          ctx.globalAlpha = tAlpha;
          ctx.strokeStyle = pCol;
          ctx.lineWidth = Math.max(1.2, (1 - tIdx / ptsCount) * 5.2);
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          prevX = tx;
          prevY = ty;
        }
        ctx.restore();
      }
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.angle);
      ctx.fillStyle = pCol + '42';
      ctx.beginPath();
      ctx.roundRect(-11, -4.6, 22, 9.2, 4.6);
      ctx.fill();
      ctx.fillStyle = pCol;
      ctx.beginPath();
      ctx.roundRect(-8, -2.5, 16, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-3, -1.2, 9, 2.4, 1.2);
      ctx.fill();
      ctx.restore();
    }

    // 9. Enemy Projectiles (High-contrast outlined orbs)
    for (let i = 0; i < enemyBullets.length; i++) {
      const b = enemyBullets[i];
      ctx.fillStyle = b.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 10. Pooled Particles (with subtle luminous outer halo on hot sparks)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      const pr = p.size * (0.45 + alpha * 0.55);
      if (pr > 1.8) {
        ctx.globalAlpha = alpha * 0.25;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 11. Floating Damage Numbers
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < MAX_FLOAT_TEXTS; i++) {
      const ft = floatTexts[i];
      if (!ft.active) continue;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
      ctx.globalAlpha = alpha;
      ctx.font = ft.crit
        ? '800 14px "SF Mono", Consolas, monospace'
        : '700 11.5px "SF Mono", Consolas, monospace';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4, 7, 15, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // End world space

    // 11b. Off-Screen Directional Arrows (Supply Beacon, Boss, Overloaded/Gravity Planet)
    if (gameState === 'playing') {
      const drawEdgeArrow = function (worldX, worldY, color, label) {
        const sx = (worldX - camX) * camZoom + viewW * 0.5;
        const sy = (worldY - camY) * camZoom + viewH * 0.5;
        const padX = 22;
        const padTop = 94;
        const padBot = 132;
        if (sx >= padX && sx <= viewW - padX && sy >= padTop && sy <= viewH - padBot) return;
        const cx = viewW * 0.5;
        const cy = viewH * 0.5;
        const dx = sx - cx;
        const dy = sy - cy;
        const ang = Math.atan2(dy, dx);
        const halfW = viewW * 0.5 - padX;
        const topH = cy - padTop;
        const botH = (viewH - padBot) - cy;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const tx = Math.abs(cosA) > 0.001 ? halfW / Math.abs(cosA) : 9999;
        const ty = sinA < -0.001 ? topH / Math.abs(sinA) : (sinA > 0.001 ? botH / sinA : 9999);
        const dist = Math.min(tx, ty);
        const ax = cx + cosA * dist;
        const ay = cy + sinA * dist;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = color;
        ctx.strokeStyle = '#050812';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.font = '800 9px "SF Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lx = Math.max(36, Math.min(viewW - 36, ax - cosA * 18));
        const ly = Math.max(padTop + 10, Math.min(viewH - padBot - 10, ay - sinA * 14));
        ctx.fillStyle = 'rgba(5, 8, 18, 0.8)';
        ctx.fillRect(lx - 26, ly - 7, 52, 13);
        ctx.fillStyle = color;
        ctx.fillText(label, lx, ly);
        ctx.restore();
      };

      if (activeWaveEvent && activeWaveEvent.beacon) {
        drawEdgeArrow(activeWaveEvent.beacon.x, activeWaveEvent.beacon.y, '#ffd166', t('arrow_beacon'));
      }
      for (let bi = 0; bi < enemies.length; bi++) {
        if (!enemies[bi].dead && enemies[bi].type === 'boss') {
          drawEdgeArrow(enemies[bi].x, enemies[bi].y, '#ff3b5c', t('arrow_boss'));
          break;
        }
      }
      let poiPlanet = null;
      let poiDist = Infinity;
      let poiOver = false;
      for (let pi = 0; pi < visiblePlanets.length; pi++) {
        const p = visiblePlanets[pi];
        const isOver = Boolean(planetOverloads[p.id] && planetOverloads[p.id].timer > 0);
        if (!isOver && p.type !== 'gravity') continue;
        const d = Math.hypot(p.x - player.x, p.y - player.y);
        if ((isOver && !poiOver) || (isOver === poiOver && d < poiDist)) {
          poiPlanet = p;
          poiDist = d;
          poiOver = isOver;
        }
      }
      if (poiPlanet) {
        drawEdgeArrow(
          poiPlanet.x,
          poiPlanet.y,
          poiOver ? '#ffd166' : '#b580ff',
          poiOver ? t('arrow_overload') : t('arrow_gravity')
        );
      }
    }

    // 12. Low-HP Peripheral Danger Vignette (Screen Space)
    if (gameState === 'playing' && player.hp / stats.maxHp <= 0.32) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 7);
      const vGrad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.5,
        viewW * 0.25,
        viewW * 0.5,
        viewH * 0.5,
        viewH * 0.62
      );
      vGrad.addColorStop(0, 'rgba(255, 30, 70, 0)');
      vGrad.addColorStop(1, 'rgba(255, 30, 70, ' + (0.22 + pulse * 0.16).toFixed(3) + ')');
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 12b. Perfect Dodge Slow-Mo Golden-Cyan Radial Flash & Thermal Heat Shimmer
    if (slowMoFlash > 0.01) {
      const smGrad = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, viewW * 0.18, viewW * 0.5, viewH * 0.5, viewH * 0.65);
      smGrad.addColorStop(0, 'rgba(255, 209, 102, 0)');
      smGrad.addColorStop(1, 'rgba(255, 209, 102, ' + (slowMoFlash * 0.32).toFixed(3) + ')');
      ctx.fillStyle = smGrad;
      ctx.fillRect(0, 0, viewW, viewH);
    }
    if (gameState === 'playing' && activePlanetState && activePlanetState.playerDps > 0) {
      const hPulse = 0.5 + 0.5 * Math.sin(elapsedTime * 9.5);
      const hGrad = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, viewW * 0.28, viewW * 0.5, viewH * 0.5, viewH * 0.64);
      hGrad.addColorStop(0, 'rgba(255, 110, 30, 0)');
      hGrad.addColorStop(1, 'rgba(255, 110, 30, ' + (0.14 + hPulse * 0.12).toFixed(3) + ')');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 13. Floating Virtual Thumb Joystick (Screen Space)
    if (joystick.active && gameState === 'playing') {
      ctx.save();
      // Outer base ring
      ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(joystick.originX, joystick.originY, joystick.maxRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Vector guide line
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(joystick.originX, joystick.originY);
      ctx.lineTo(joystick.curX, joystick.curY);
      ctx.stroke();

      // Thumb knob
      ctx.fillStyle = 'rgba(0, 240, 255, 0.32)';
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(joystick.curX, joystick.curY, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    submitGpuFrame(false, camX, camY, camZoom, null);
  }

  /* =====================================================================
   * 13. MAIN ANIMATION LOOP & AUTOSTART QUERY SUPPORT
   * =================================================================== */
  let lastFrameTime = performance.now();

  function loop(now) {
    if (ytSystemPaused) {
      rafId = null;
      return;
    }
    const rawDt = Math.max(0, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    stepSimulation(rawDt);
    renderWorld();
    YTPlayables.notifyFirstFrame();
    renderHangarPreview();
    rafId = requestAnimationFrame(loop);
  }

  const isLocalDevHost = typeof window !== 'undefined' && window.location &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (isLocalDevHost) {
    // Expose read-only inspection hook for local automated verification without debug UI
    window.__NEON_SWARM_INSPECT__ = function () {
      let bossShieldNodesAlive = 0;
      for (let bi = 0; bi < enemies.length; bi++) {
        if (enemies[bi].type === 'boss' && !enemies[bi].dead && enemies[bi].shieldNodes) {
          for (let sn = 0; sn < enemies[bi].shieldNodes.length; sn++) {
            if (enemies[bi].shieldNodes[sn].hp > 0) bossShieldNodesAlive++;
          }
        }
      }
      return {
        state: gameState,
        mode: activeMode,
        sectorIndex: activeSector ? activeSector.index : 1,
        biomeId: getActiveBiome().id,
        credits: metaState.credits,
        selectedShip: metaState.selectedShip,
        selectedSkin: metaState.selectedSkin || 'default',
        unlockedSkins: metaState.unlockedSkins || ['default'],
        riskModifiers: metaState.riskModifiers || [],
        riskCreditMultiplier: activeRiskMods ? activeRiskMods.creditMultiplier : 1,
        oneHandAssist: Boolean(metaState.oneHandAssist),
        hapticsEnabled: metaState.hapticsEnabled,
        language: getActiveLang(),
        missions: metaState.missions,
        ytPlayables: YTPlayables.getStatus(),
        hangarOpen: hangar3D.open,
        empireOpen: empireModal.open,
        empireTab: empireModal.tab,
        empireTutorialOpen: empireModal.tutorialOpen,
        empireTutorialStep: empireModal.tutorialStep,
        empireTutorialDone: Boolean(metaState.ftueFlags && metaState.ftueFlags.empireTutorial),
        dailyOpen: dailyModalOpen,
        rouletteOpen: rouletteState.open,
        empireResources: metaState.empire ? Object.assign({}, metaState.empire.resources) : null,
        escortCount: escortWingmen.length,
        colonyActive: colonyState.active,
        colonyHp: colonyState.hp,
        colonyShield: colonyState.shield,
        colonyTurretCount: colonyState.turrets.length,
        playerShield: player.shield || 0,
        elapsedTime: elapsedTime,
        kills: kills,
        wave: currentWave,
        level: player.level,
        xp: player.xp,
        xpNeeded: player.xpNeeded,
        hp: player.hp,
        maxHp: stats.maxHp,
        playerX: player.x,
        playerY: player.y,
        enemyCount: enemies.length,
        gemCount: gems.length,
        asteroidCount: asteroids.length,
        asteroidsDestroyed: asteroidsDestroyed,
        orbCount: stats.orbCount,
        droneLevel: stats.droneLevel || 0,
        cryoAegisReady: Boolean(stats.evoCryoAegis && cryoAegis.ready),
        singularityCount: singularities.length,
        bossShieldNodesAlive: bossShieldNodesAlive,
        combo: comboState.count,
        comboMultiplier: comboState.multiplier,
        maxCombo: comboState.maxCombo || 0,
        overdriveActive: comboState.overdriveTimer > 0,
        overdriveActivations: overdriveActivations,
        damageLog: Object.assign({}, damageLog),
        projectileCount: stats.projectileCount,
        visiblePlanetCount: visiblePlanets.length,
        activePlanetType: activePlanetState.primaryPlanet ? activePlanetState.primaryPlanet.type : null,
        speedMultiplier: activePlanetState.speedMultiplier,
        playerDps: activePlanetState.playerDps,
        ultimateEnergy: ultimateState.energy,
        ultimateCharges: ultimateState.charges,
        ultActivations: ultActivations,
        solarBeamActive: activeSolarBeam.active,
        lightningCount: activeLightningArcs.length,
        dashCooldown: dashState.cooldown,
        dashCount: dashCount,
        perfectDodgeCount: perfectDodgeCount,
        slingshotCount: slingshotCount,
        planetOverloadCount: planetOverloadCount,
        evolutions: Object.keys(ownedEvolutions),
        activeEvent: activeWaveEvent ? activeWaveEvent.id : null,
        music: SoundFX.getMusicInfo(),
        muted: SoundFX.isMuted(),
        fxBackend: fxCompositor ? fxCompositor.getStatus().backend : 'canvas2d',
        fxQuality: fxCompositor ? fxCompositor.getStatus().quality : 'classic',
        fxEffectiveTier: fxCompositor ? fxCompositor.getStatus().effectiveTier : 'classic',
        fxP3: fxCompositor ? fxCompositor.getStatus().p3 : false
      };
    };
  }

  updateMuteIcons();
  YTPlayables.bindLifecycle();
  syncMetaUI();

  if (isLocalDevHost) {
    // Support ?autostart=1 for local instant play / verification
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        startNewRun(false);
      }
    } catch (_e) {}
  }

  rafId = requestAnimationFrame(loop);
})();
