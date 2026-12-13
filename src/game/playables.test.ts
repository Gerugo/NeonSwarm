import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');

function createMockElement(tagName = 'div') {
  const attrs: Record<string, string> = {};
  const listeners: Record<string, Array<(e: unknown) => void>> = {};
  const classSet = new Set<string>();
  const mockCtx = new Proxy(
    {
      canvas: {width: 390, height: 693},
      measureText: () => ({width: 24}),
      createLinearGradient: () => ({addColorStop: () => {}}),
      createRadialGradient: () => ({addColorStop: () => {}}),
      createPattern: () => ({}),
    },
    {
      get(target, prop) {
        if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
        return () => {};
      },
    }
  );
  const el: Record<string, unknown> = {
    tagName: tagName.toUpperCase(),
    textContent: '',
    innerHTML: '',
    value: '',
    disabled: false,
    width: 390,
    height: 693,
    style: {},
    dataset: {},
    children: [],
    classList: {
      add: (...cls: string[]) => cls.forEach((c) => classSet.add(c)),
      remove: (...cls: string[]) => cls.forEach((c) => classSet.delete(c)),
      toggle: (c: string, force?: boolean) => {
        if (force === undefined) {
          if (classSet.has(c)) classSet.delete(c);
          else classSet.add(c);
        } else if (force) {
          classSet.add(c);
        } else {
          classSet.delete(c);
        }
      },
      contains: (c: string) => classSet.has(c),
    },
    setAttribute: (k: string, v: string) => {
      attrs[k] = String(v);
    },
    getAttribute: (k: string) => attrs[k] ?? null,
    addEventListener: (ev: string, fn: (e: unknown) => void) => {
      listeners[ev] = listeners[ev] || [];
      listeners[ev].push(fn);
    },
    _trigger: (ev: string, eventObj: unknown) => {
      for (const fn of listeners[ev] || []) {
        fn(eventObj);
      }
    },
    removeEventListener: () => {},
    appendChild: (child: unknown) => {
      (el.children as unknown[]).push(child);
      return child;
    },
    querySelector: () => createMockElement('span'),
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({left: 0, top: 0, width: 390, height: 693, right: 390, bottom: 693}),
    getContext: () => mockCtx,
    setPointerCapture: () => {},
    blur: () => {},
    focus: () => {},
  };
  return el;
}

test('dist/ build satisfies YouTube Playables structure, CSP, URLs, copy, and size limits', () => {
  assert.ok(fs.existsSync(distDir), 'Expected dist/ directory to exist (run npm run build first)');
  const distFiles = fs.readdirSync(distDir);
  assert.deepEqual(
    distFiles.slice().sort(),
    ['engine.js', 'fx.js', 'index.html', 'logic.js', 'styles.css'],
    'dist/ should contain only the 5 clean flat bundle files'
  );

  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scriptTags.length >= 4, 'Expected YouTube SDK script plus logic.js, fx.js, and engine.js');
  assert.match(
    scriptTags[0][1],
    /src=["']https:\/\/www\.youtube\.com\/game_api\/v1["']/i,
    'First <script> tag MUST load https://www.youtube.com/game_api/v1'
  );

  // Verify local asset references are relative
  const linkTags = [...html.matchAll(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
  for (const [, href] of linkTags) {
    assert.ok(href.startsWith('./'), `Expected relative stylesheet href, got: ${href}`);
  }
  for (const [, attrs] of scriptTags.slice(1)) {
    const srcMatch = attrs.match(/src=["']([^"']+)["']/i);
    assert.ok(srcMatch, 'All game <script> tags should load external relative bundles');
    assert.ok(srcMatch[1].startsWith('./'), `Expected relative script src, got: ${srcMatch[1]}`);
  }

  let totalBytes = 0;
  for (const fileName of distFiles) {
    const fullPath = path.join(distDir, fileName);
    const stat = fs.statSync(fullPath);
    totalBytes += stat.size;
    assert.ok(
      stat.size < 512 * 1024,
      `${fileName} (${stat.size} bytes) must stay below 512 KiB individual file recommendation`
    );

    const content = fs.readFileSync(fullPath, 'utf8');
    const urls = content.match(/https?:\/\/[^\s"'`)<>]+/gi) || [];
    for (const url of urls) {
      const allowed =
        url.startsWith('https://www.youtube.com/game_api/v1') ||
        url.startsWith('http://www.w3.org/2000/svg');
      assert.ok(allowed, `Disallowed external URL found in ${fileName}: ${url}`);
    }

    assert.equal(/ogame/i.test(content), false, `Trademark "OGame" found in ${fileName}`);
    assert.equal(/aistudio/i.test(content), false, `"aistudio" reference found in ${fileName}`);
    assert.equal(/image_04b66f59|image_0ee2faf9/i.test(content), false, `Screenshot ref found in ${fileName}`);
    assert.equal(/GEMINI_API_KEY/i.test(content), false, `GEMINI_API_KEY ref found in ${fileName}`);
  }

  assert.ok(totalBytes < 15 * 1024 * 1024, `Total bundle size ${totalBytes} exceeds 15 MiB limit`);
});

test('src/game/engine.js contains fixes for 1-Hand Assist, Escape modal, Cloud guard, and localStorage isolation', () => {
  const engineSrc = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');
  assert.equal(engineSrc.includes('assist.ultimateToUse'), false, 'Buggy assist.ultimateToUse must be removed');
  assert.ok(engineSrc.includes('assist.triggerUltId'), 'Expected assist.triggerUltId to be wired');
  assert.ok(engineSrc.includes("code === 'Escape' && empireModal.open"), 'Escape should close empireModal');
  assert.ok(engineSrc.includes('if (IN_YT_PLAYABLES) return null;'), 'localStorage read must be disabled in YT');
  assert.ok(engineSrc.includes('if (IN_YT_PLAYABLES) return;'), 'localStorage write must be disabled in YT');
  assert.ok(engineSrc.includes('!cloudCanWrite'), 'saveCloud must guard against writes before loadData settles');
  assert.ok(engineSrc.includes('setSystemPaused(true)'), 'onPause must freeze SoundFX cleanly');
  assert.equal(engineSrc.includes("'planet_overload'"), false, 'Unmapped planet_overload key must not be used');
  assert.ok(engineSrc.includes('bindInstantActionButton(btnDash'), 'Dash must bind instant pointerdown casting for mobile multi-touch');
  assert.ok(engineSrc.includes('bindInstantActionButton(ultBtnMap[ultId]'), 'Ultimates must bind instant pointerdown casting for mobile multi-touch');
  assert.ok(engineSrc.includes('sfxBus') && engineSrc.includes('setMusicVolume') && engineSrc.includes('setSfxVolume'), 'SoundFX must expose independent music & SFX volume buses');
  assert.ok(engineSrc.includes('glowSpriteCache'), 'Renderer must cache offscreen glow sprites to avoid per-frame gradient allocations');
  assert.ok(engineSrc.includes('bossIntroTimer'), 'Boss spawn must guarantee dramatic visible arrival intro');
  assert.ok(engineSrc.includes('isOnScreen'), 'Auto-targeting and boss damage must require enemies to be on screen');
  assert.ok(engineSrc.includes('playerStillTimer'), 'Anti-camping lock-on strike must pressure stationary players');
  assert.equal(engineSrc.includes("enemy.type === 'tank' && Math.random() < 0.08"), false, 'Regular tanks must not spawn free chest pickups');
  assert.ok(engineSrc.includes('NeonSwarmFX'), 'Engine must integrate NeonSwarmFX compositor, space grid, and fracture pool');
  assert.ok(engineSrc.includes('shieldRipples'), 'Engine must render localized Boss hexagonal shield ripples');
  assert.ok(engineSrc.includes('gfxQuality'), 'Engine must expose persisted graphics quality setting');
  assert.ok(engineSrc.includes('createConvolver'), 'Engine SoundFX must support synthesized procedural space reverb');
  assert.ok(engineSrc.includes('updateAmbience'), 'Engine SoundFX must drive continuous multi-layer space ambience');
  assert.ok(engineSrc.includes('shieldHit'), 'Engine SoundFX must synthesize shield impact audio');
  assert.ok(engineSrc.includes('shieldBreak'), 'Engine SoundFX must synthesize shield shatter audio');
  assert.ok(engineSrc.includes('worldToPan'), 'Engine must pan spatial audio cleanly to stereo field');

  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/game/styles.css'), 'utf8');
  assert.ok(cssSrc.includes('@starting-style'), 'CSS must use @starting-style modal entry transitions');
  assert.ok(cssSrc.includes('transition-behavior: allow-discrete'), 'CSS must use separate transition-behavior: allow-discrete');
  assert.ok(cssSrc.includes('in oklab'), 'CSS must use perceptual oklab interpolation for gradients and mixes');
  assert.ok(cssSrc.includes('prefers-reduced-motion: reduce'), 'CSS must respect reduced-motion preferences');

  const logicCode = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const logicBox: {globalThis?: Record<string, unknown>; NeonSwarmLogic?: {buildDamageReport: (log: Record<string, number>, lang: string) => Array<{id: string; label: string}>}} = {};
  logicBox.globalThis = logicBox;
  vm.runInNewContext(logicCode, logicBox);
  const buildDamageReport = logicBox.NeonSwarmLogic!.buildDamageReport;

  const esPlanets = buildDamageReport({planets: 100}, 'es');
  const enPlanets = buildDamageReport({planets: 100}, 'en');
  assert.equal(esPlanets[0].label, 'Sobrecarga Planetaria');
  assert.equal(enPlanets[0].label, 'Planet Overload');

  // Verify every literal damage source key used in engine.js maps to a localized label
  const literalSources = [...engineSrc.matchAll(/damageEnemy\([^;]+?,\s*'([a-z0-9_]+)'(?:\s*,|\))/g)].map((m) => m[1]);
  assert.ok(literalSources.length > 0);
  for (const key of new Set(literalSources)) {
    const [rowEs] = buildDamageReport({[key]: 100}, 'es');
    const [rowEn] = buildDamageReport({[key]: 100}, 'en');
    assert.notEqual(rowEs.label, key, `Missing ES damage label for key: ${key}`);
    assert.notEqual(rowEn.label, key, `Missing EN damage label for key: ${key}`);
  }
});

test('YTPlayables SDK lifecycle honors firstFrameReady < gameReady, pause freeze, and error resilience', async () => {
  const logicCode = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const fxCode = fs.readFileSync(path.join(rootDir, 'src/game/fx.js'), 'utf8');
  const engineCode = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');

  const events: string[] = [];
  const hooks: {
    onPause: (() => void) | null;
    onResume: (() => void) | null;
    onAudio: ((enabled: boolean) => void) | null;
    resolveLoad: ((val: string) => void) | null;
  } = {
    onPause: null,
    onResume: null,
    onAudio: null,
    resolveLoad: null,
  };
  let localStorageTouched = false;

  let nextRafId = 1;
  const rafQueue = new Map<number, (ts: number) => void>();
  let nextTimerId = 1;
  const timers = new Map<number, () => void>();
  let audioSuspended = false;

  const elementMap = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!elementMap.has(id)) elementMap.set(id, createMockElement(id.includes('canvas') ? 'canvas' : 'div'));
    return elementMap.get(id)!;
  };

  class MockAudioContext {
    sampleRate = 44100;
    currentTime = 0;
    state = 'running';
    destination = {};
    createDynamicsCompressor() {
      return {threshold: {value: 0}, knee: {value: 0}, ratio: {value: 0}, attack: {value: 0}, release: {value: 0}, connect: () => {}};
    }
    createGain() {
      return {gain: {value: 0, setValueAtTime: () => {}, setTargetAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, connect: () => {}};
    }
    createBiquadFilter() {
      return {type: 'lowpass', frequency: {value: 0, setValueAtTime: () => {}, setTargetAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, Q: {value: 0}, connect: () => {}};
    }
    createBuffer() {
      return {getChannelData: () => new Float32Array(100)};
    }
    createBufferSource() {
      return {buffer: null, connect: () => {}, start: () => {}, stop: () => {}};
    }
    createOscillator() {
      return {type: 'sine', frequency: {setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, connect: () => {}, start: () => {}, stop: () => {}};
    }
    suspend() {
      this.state = 'suspended';
      audioSuspended = true;
      return Promise.resolve();
    }
    resume() {
      this.state = 'running';
      audioSuspended = false;
      return Promise.resolve();
    }
  }

  const sandbox: Record<string, unknown> = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Promise,
    TextEncoder,
    URLSearchParams,
    Error,
    navigator: {language: 'es-ES'},
    performance: {now: () => 1000},
    localStorage: {
      getItem: () => {
        localStorageTouched = true;
        return null;
      },
      setItem: () => {
        localStorageTouched = true;
      },
    },
    AudioContext: MockAudioContext,
    document: {
      hidden: false,
      documentElement: {lang: 'es'},
      body: createMockElement('body'),
      activeElement: null,
      getElementById: (id: string) => getEl(id),
      querySelector: () => createMockElement('div'),
      querySelectorAll: () => [],
      createElement: (tag: string) => createMockElement(tag),
      addEventListener: () => {},
    },
    ytgame: {
      IN_PLAYABLES_ENV: true,
      game: {
        firstFrameReady: () => events.push('firstFrameReady'),
        gameReady: () => events.push('gameReady'),
        loadData: () =>
          new Promise<string>((res) => {
            hooks.resolveLoad = res;
          }),
        saveData: () => Promise.reject(new Error('Simulated save rejection')),
      },
      engagement: {
        sendScore: () => Promise.reject(new Error('Simulated score rejection')),
      },
      system: {
        isAudioEnabled: () => true,
        onAudioEnabledChange: (cb: (enabled: boolean) => void) => {
          hooks.onAudio = cb;
        },
        onPause: (cb: () => void) => {
          hooks.onPause = cb;
        },
        onResume: (cb: () => void) => {
          hooks.onResume = cb;
        },
        getLanguage: () => Promise.reject(new Error('Simulated language error')),
      },
    },
    requestAnimationFrame: (cb: (ts: number) => void) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      rafQueue.delete(id);
    },
    setTimeout: (fn: () => void) => {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
    setInterval: (fn: () => void) => {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearInterval: (id: number) => {
      timers.delete(id);
    },
    addEventListener: () => {},
    matchMedia: () => ({matches: false}),
    location: {hostname: 'www.youtube.com', search: ''},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(logicCode, sandbox);
  vm.runInNewContext(fxCode, sandbox);
  vm.runInNewContext(engineCode, sandbox);

  // Debug hook should NOT be exposed off localhost/127.0.0.1
  assert.equal(sandbox.__NEON_SWARM_INSPECT__, undefined, 'Inspect hook must not be exposed on production host');
  assert.equal(localStorageTouched, false, 'localStorage must not be touched when IN_PLAYABLES_ENV=true');

  // Simulate first rendered animation frame BEFORE loadData resolves
  assert.equal(rafQueue.size, 1, 'Initial RAF should be queued');
  const [firstId, firstCb] = [...rafQueue.entries()][0];
  rafQueue.delete(firstId);
  firstCb(1016);

  assert.deepEqual(events, ['firstFrameReady'], 'firstFrameReady must fire on frame 1 while waiting for loadData');

  // Now resolve loadData() and flush microtasks
  assert.ok(hooks.resolveLoad, 'loadData should have been called');
  hooks.resolveLoad('');
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  assert.deepEqual(events, ['firstFrameReady', 'gameReady'], 'gameReady must fire strictly after firstFrameReady');

  // Verify pause stops RAF queue & resume restarts it
  assert.ok(hooks.onPause && hooks.onResume && hooks.onAudio, 'System callbacks should be registered');
  assert.equal(rafQueue.size, 1);
  hooks.onPause();
  assert.equal(rafQueue.size, 0, 'onPause must cancel pending RAF loop');
  hooks.onResume();
  assert.equal(rafQueue.size, 1, 'onResume must restart RAF loop');

  // Verify audio state change does not throw and suspends/resumes cleanly
  hooks.onAudio(false);
  assert.equal(audioSuspended, false); // ctx wasn't created yet without user gesture, no error thrown
  hooks.onAudio(true);
});

test('Standalone / itch.io mode defaults to muted yet lets player toggle HUD and Title audio freely', () => {
  const logicCode = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const fxCode = fs.readFileSync(path.join(rootDir, 'src/game/fx.js'), 'utf8');
  const engineCode = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');

  const elementMap = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!elementMap.has(id)) elementMap.set(id, createMockElement(id.includes('canvas') ? 'canvas' : 'div'));
    return elementMap.get(id)!;
  };

  const audioHooks: {onAudio: ((enabled: boolean) => void) | null} = {onAudio: null};
  let rafId = 1;
  const rafQueue = new Map<number, (ts: number) => void>();
  let nowMs = 1000;
  let oscCount = 0;
  let bufSrcCount = 0;

  class MockAudioContext {
    sampleRate = 44100;
    currentTime = 0;
    state = 'running';
    destination = {};
    createDynamicsCompressor() {
      return {threshold: {value: 0}, knee: {value: 0}, ratio: {value: 0}, attack: {value: 0}, release: {value: 0}, connect: () => {}};
    }
    createGain() {
      return {gain: {value: 0, setValueAtTime: () => {}, setTargetAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, connect: () => {}};
    }
    createBiquadFilter() {
      return {type: 'lowpass', frequency: {value: 0, setValueAtTime: () => {}, setTargetAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, Q: {value: 0}, connect: () => {}};
    }
    createBuffer() {
      return {getChannelData: () => new Float32Array(100)};
    }
    createBufferSource() {
      bufSrcCount++;
      return {buffer: null, loop: false, connect: () => {}, start: () => {}, stop: () => {}};
    }
    createOscillator() {
      oscCount++;
      return {type: 'sine', frequency: {value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}}, detune: {value: 0}, connect: () => {}, start: () => {}, stop: () => {}};
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
  }

  let localStorageRead = false;
  const bodyEl = createMockElement('body');
  const sandbox: Record<string, unknown> = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Promise,
    TextEncoder,
    URLSearchParams,
    Error,
    navigator: {language: 'es-ES'},
    performance: {now: () => nowMs},
    localStorage: {
      getItem: () => {
        localStorageRead = true;
        return null;
      },
      setItem: () => {},
    },
    AudioContext: MockAudioContext,
    document: {
      hidden: false,
      referrer: 'https://gerugo.itch.io/neon-swarm-survivor',
      documentElement: {lang: 'es'},
      body: bodyEl,
      activeElement: null,
      getElementById: (id: string) => getEl(id),
      querySelector: () => createMockElement('div'),
      querySelectorAll: () => [],
      createElement: (tag: string) => createMockElement(tag),
      addEventListener: () => {},
    },
    ytgame: {
      IN_PLAYABLES_ENV: true,
      system: {
        isAudioEnabled: () => false,
        onAudioEnabledChange: (cb: (enabled: boolean) => void) => {
          audioHooks.onAudio = cb;
        },
        onPause: () => {},
        onResume: () => {},
        getLanguage: () => Promise.resolve('es'),
      },
    },
    requestAnimationFrame: (cb: (ts: number) => void) => {
      const id = rafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => rafQueue.delete(id),
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    matchMedia: () => ({matches: false}),
    parent: {},
    location: {
      hostname: 'html-classic.itch.zone',
      ancestorOrigins: ['https://gerugo.itch.io'],
      search: '',
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(logicCode, sandbox);
  vm.runInNewContext(fxCode, sandbox);
  vm.runInNewContext(engineCode, sandbox);

  const bodyClassList = bodyEl.classList as {contains: (c: string) => boolean};
  assert.equal(bodyClassList.contains('yt-env'), false, 'itch.io iframe must not apply yt-env 44px top padding');
  assert.equal(localStorageRead, true, 'itch.io iframe must retain localStorage persistence');

  const btnMuteHud = getEl('btn-mute-hud') as {getAttribute: (k: string) => string; _trigger: (ev: string, e: unknown) => void};
  const btnMuteTitle = getEl('btn-mute-title') as {getAttribute: (k: string) => string; _trigger: (ev: string, e: unknown) => void};
  const btnOpt = getEl('btn-toggle-sound-opt') as {getAttribute: (k: string) => string};

  assert.equal(btnMuteHud.getAttribute('aria-pressed'), 'true', 'Standalone / itch.io must default to muted');
  assert.equal(btnMuteTitle.getAttribute('aria-pressed'), 'true');
  assert.equal(btnOpt.getAttribute('aria-pressed'), 'false');

  // Even if YT stub fires a mute signal, standalone player remains free to unmute
  if (audioHooks.onAudio) audioHooks.onAudio(false);

  btnMuteHud._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnMuteHud});
  assert.equal(btnMuteHud.getAttribute('aria-pressed'), 'false', 'HUD mute button must unmute on itch.io');
  assert.equal(btnMuteTitle.getAttribute('aria-pressed'), 'false');
  assert.equal(btnOpt.getAttribute('aria-pressed'), 'true');

  nowMs += 500;
  btnMuteHud._trigger('pointerdown', {
    pointerType: 'touch',
    button: 0,
    stopPropagation: () => {},
    preventDefault: () => {},
    currentTarget: btnMuteHud,
  });
  assert.equal(btnMuteHud.getAttribute('aria-pressed'), 'true', 'HUD mute pointerdown must re-mute cleanly');

  btnMuteTitle._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnMuteTitle});
  assert.equal(btnMuteHud.getAttribute('aria-pressed'), 'false', 'Title mute button must unmute cleanly');

  const btnPlay = getEl('btn-play') as {_trigger: (ev: string, e?: unknown) => void};
  btnPlay._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnPlay});
  for (let frame = 0; frame < 3; frame++) {
    nowMs += 100;
    const entry = [...rafQueue.entries()][0];
    if (!entry) break;
    rafQueue.delete(entry[0]);
    entry[1](nowMs);
  }
  assert.ok(oscCount > 0, 'Ambient drone oscillators must initialize cleanly in MockAudioContext');
  assert.ok(bufSrcCount > 0, 'Ambient noise/FX buffer sources must initialize cleanly in MockAudioContext');
});

test('YouTube Playables Test Suite iframe on external host is recognized as YT environment', () => {
  const logicCode = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const fxCode = fs.readFileSync(path.join(rootDir, 'src/game/fx.js'), 'utf8');
  const engineCode = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');

  const events: string[] = [];
  const elementMap = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!elementMap.has(id)) elementMap.set(id, createMockElement(id.includes('canvas') ? 'canvas' : 'div'));
    return elementMap.get(id)!;
  };
  const bodyEl = createMockElement('body');
  const rafQueue = new Map<number, (ts: number) => void>();
  let nextRaf = 1;

  const sandbox: Record<string, unknown> = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Promise,
    TextEncoder,
    URLSearchParams,
    Error,
    navigator: {language: 'en-US'},
    performance: {now: () => 1000},
    localStorage: {getItem: () => null, setItem: () => {}},
    document: {
      hidden: false,
      referrer: 'https://developers.google.com/youtube/gaming/playables/test_suite',
      documentElement: {lang: 'en'},
      body: bodyEl,
      activeElement: null,
      getElementById: (id: string) => getEl(id),
      querySelector: () => createMockElement('div'),
      querySelectorAll: () => [],
      createElement: (tag: string) => createMockElement(tag),
      addEventListener: () => {},
    },
    ytgame: {
      IN_PLAYABLES_ENV: true,
      game: {
        firstFrameReady: () => events.push('firstFrameReady'),
        gameReady: () => events.push('gameReady'),
        loadData: () => Promise.resolve(''),
        saveData: () => Promise.resolve(),
      },
      system: {
        isAudioEnabled: () => true,
        onAudioEnabledChange: () => {},
        onPause: () => {},
        onResume: () => {},
        getLanguage: () => Promise.resolve('en'),
      },
    },
    requestAnimationFrame: (cb: (ts: number) => void) => {
      const id = nextRaf++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => rafQueue.delete(id),
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    matchMedia: () => ({matches: false}),
    parent: {},
    location: {
      hostname: 'gerugo.github.io',
      ancestorOrigins: ['https://developers.google.com'],
      search: '',
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(logicCode, sandbox);
  vm.runInNewContext(fxCode, sandbox);
  vm.runInNewContext(engineCode, sandbox);

  const bodyClassList = bodyEl.classList as {contains: (c: string) => boolean};
  assert.equal(bodyClassList.contains('yt-env'), true, 'Test Suite parent must activate YouTube Playables mode');
  const firstCb = [...rafQueue.values()][0];
  firstCb(1016);
  assert.equal(events[0], 'firstFrameReady');
});

test('Full Web Audio reverb, stereo delay, and continuous ambience beds run cleanly', () => {
  const logicCode = fs.readFileSync(path.join(rootDir, 'src/game/logic.js'), 'utf8');
  const fxCode = fs.readFileSync(path.join(rootDir, 'src/game/fx.js'), 'utf8');
  const engineCode = fs.readFileSync(path.join(rootDir, 'src/game/engine.js'), 'utf8');

  const elementMap = new Map<string, Record<string, unknown>>();
  const getEl = (id: string) => {
    if (!elementMap.has(id)) elementMap.set(id, createMockElement(id.includes('canvas') ? 'canvas' : 'div'));
    return elementMap.get(id)!;
  };
  const bodyEl = createMockElement('body');
  const rafQueue = new Map<number, (ts: number) => void>();
  let nextRaf = 1;
  let nowMs = 1000;

  let convolverCount = 0;
  let delayCount = 0;
  let pannerCount = 0;
  let oscCount = 0;
  let bufSrcCount = 0;

  const makeParam = () => ({
    value: 0,
    setValueAtTime: () => {},
    setTargetAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
  });

  class FullMockAudioContext {
    sampleRate = 44100;
    currentTime = 0;
    state = 'running';
    destination = {};
    createDynamicsCompressor() {
      return {threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect: () => {}};
    }
    createGain() {
      return {gain: makeParam(), connect: () => {}};
    }
    createBiquadFilter() {
      return {type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect: () => {}};
    }
    createConvolver() {
      convolverCount++;
      return {buffer: null, normalize: true, connect: () => {}};
    }
    createDelay() {
      delayCount++;
      return {delayTime: makeParam(), connect: () => {}};
    }
    createStereoPanner() {
      pannerCount++;
      return {pan: makeParam(), connect: () => {}};
    }
    createBuffer(channels: number, length: number) {
      return {
        getChannelData: () => new Float32Array(Math.min(length || 100, 132300)),
      };
    }
    createBufferSource() {
      bufSrcCount++;
      return {buffer: null, loop: false, connect: () => {}, start: () => {}, stop: () => {}};
    }
    createOscillator() {
      oscCount++;
      return {type: 'sine', frequency: makeParam(), detune: makeParam(), connect: () => {}, start: () => {}, stop: () => {}};
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
  }

  const sandbox: Record<string, unknown> = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Promise,
    TextEncoder,
    URLSearchParams,
    Error,
    navigator: {language: 'en-US'},
    performance: {now: () => nowMs},
    localStorage: {getItem: () => null, setItem: () => {}},
    AudioContext: FullMockAudioContext,
    document: {
      hidden: false,
      referrer: 'https://gerugo.itch.io/neon-swarm-survivor',
      documentElement: {lang: 'en'},
      body: bodyEl,
      activeElement: null,
      getElementById: (id: string) => getEl(id),
      querySelector: () => createMockElement('div'),
      querySelectorAll: () => [],
      createElement: (tag: string) => createMockElement(tag),
      addEventListener: () => {},
    },
    requestAnimationFrame: (cb: (ts: number) => void) => {
      const id = nextRaf++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => rafQueue.delete(id),
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    matchMedia: () => ({matches: false}),
    location: {
      hostname: 'html-classic.itch.zone',
      search: '',
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(logicCode, sandbox);
  vm.runInNewContext(fxCode, sandbox);
  vm.runInNewContext(engineCode, sandbox);

  const btnMuteTitle = getEl('btn-mute-title') as {getAttribute: (k: string) => string; _trigger: (ev: string, e: unknown) => void};
  btnMuteTitle._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnMuteTitle});
  assert.equal(btnMuteTitle.getAttribute('aria-pressed'), 'false');

  const btnPlay = getEl('btn-play') as {_trigger: (ev: string, e?: unknown) => void};
  btnPlay._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnPlay});

  for (let step = 0; step < 5; step++) {
    nowMs += 110;
    const entry = [...rafQueue.entries()][0];
    if (!entry) break;
    rafQueue.delete(entry[0]);
    entry[1](nowMs);
  }

  const btnPause = getEl('btn-pause') as {_trigger: (ev: string, e?: unknown) => void};
  btnPause._trigger('click', {stopPropagation: () => {}, preventDefault: () => {}, currentTarget: btnPause});

  assert.equal(convolverCount, 1, 'SoundFX must build exactly one shared procedural space reverb convolver');
  assert.ok(delayCount >= 2, 'SoundFX must build stereo ping-pong delay network');
  assert.ok(pannerCount >= 2, 'SoundFX must build stereo panners for delay/spatial routing');
  assert.ok(oscCount >= 4, 'Continuous ambience + SFX must drive harmonic drone and thruster oscillators');
  assert.ok(bufSrcCount >= 3, 'Continuous ambience + combat SFX must drive cosmic wind and noise layers');
});
