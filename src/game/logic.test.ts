import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface PlayerStats {
  maxHp: number;
  hpRegen: number;
  moveSpeed: number;
  fireRate: number;
  damage: number;
  range: number;
  projectileSpeed: number;
  projectileCount: number;
  spreadAngle: number;
  magnetRadius: number;
  orbCount: number;
  orbRadius: number;
  orbDamage: number;
  orbSpeed: number;
  explosionRadius: number;
  critChance: number;
  critMultiplier: number;
  ultimateChargeRate: number;
  ultimatePower: number;
  dashCooldown?: number;
  pierceCount?: number;
  slingshotBoostMult?: number;
  rerollsLeft?: number;
  droneLevel?: number;
  droneDamage?: number;
  droneFireRate?: number;
  noHealActive?: boolean;
  evoTeslaRing?: boolean;
  evoClusterRain?: boolean;
  evoHyperBeam?: boolean;
  evoSingularity?: boolean;
  evoCryoAegis?: boolean;
}

interface UpgradeChoice {
  id: string;
  name: string;
  currentLevel: number;
  nextLevel: number;
  maxLevel: number;
  description: string;
  isEvolution?: boolean;
}

interface MetaState {
  credits: number;
  selectedShip: string;
  unlockedShips: string[];
  selectedSkin?: string;
  unlockedSkins?: string[];
  riskModifiers?: string[];
  oneHandAssist?: boolean;
  careerStats?: { totalSlingshots: number; totalOverloads: number; totalDodges: number; bestCombo: number };
  upgrades: { armor: number; magnet: number; reroll: number };
  unlockedSectorIndex: number;
  clearedSectors: number[];
  selectedMode: 'campaign' | 'infinite' | 'daily';
  selectedSectorIndex: number;
  hapticsEnabled: boolean;
  musicVolume?: number;
  sfxVolume?: number;
  runHistory?: Array<{
    ts: number;
    mode: string;
    sectorIndex: number;
    victory: boolean;
    shipId: string;
    time: number;
    kills: number;
    level: number;
    wave: number;
    score: number;
    topWeapons: string[];
  }>;
  language?: string;
  gfxQuality?: string;
  dailyScores: Record<string, unknown>;
  missions?: Array<{ id: string; progress: number }>;
  ftueFlags?: { planet: boolean; ult: boolean; dash: boolean; empireTutorial?: boolean };
}

interface NeonSwarmLogicApi {
  STORAGE_KEY: string;
  META_STORAGE_KEY: string;
  UPGRADE_CATALOG: Array<{ id: string; maxLevel: number }>;
  EVOLUTION_CATALOG: Array<{ id: string; name: string; requires: [string, string]; minLevel: number }>;
  SHIP_CATALOG: Array<{ id: string; name: string; cost: number; meshType: string }>;
  META_UPGRADES: Array<{ id: string; maxRank: number; costs: number[] }>;
  SECTOR_CATALOG: Array<{ index: number; id: string; name: string; dominantPlanet: string; bossName: string; bossTime: number }>;
  WAVE_EVENTS: Array<{ id: string; name: string; duration: number }>;
  PLANET_OVERLOAD_KILLS: number;
  PLANET_OVERLOAD_DURATION: number;
  createInitialPlayerStats(): PlayerStats;
  xpForLevel(level: number): number;
  getAvailableEvolutions(
    upgradeLevels: Record<string, number>,
    ownedEvolutions?: Record<string, boolean>
  ): Array<{ id: string; name: string; isEvolution?: boolean }>;
  getUpgradeImpactPreview(
    upgradeId: string,
    stats: PlayerStats,
    upgradeLevels: Record<string, number>,
    lang?: string
  ): { deltaLabel: string; roleTag: string; roleKind: string; callout: string };
  rollUpgradeChoices(
    upgradeLevels: Record<string, number>,
    rng?: () => number,
    ownedEvolutions?: Record<string, boolean>
  ): UpgradeChoice[];
  applyUpgrade(
    stats: PlayerStats,
    upgradeLevels: Record<string, number>,
    upgradeId: string,
    ownedEvolutions?: Record<string, boolean>
  ): {
    stats: PlayerStats;
    upgradeLevels: Record<string, number>;
    ownedEvolutions: Record<string, boolean>;
    healAmount: number;
    shieldGain?: number;
    ultEnergyGain?: number;
  };
  getWaveProfile(elapsedSec: number): {
    waveNumber: number;
    spawnInterval: number;
    maxEnemies: number;
    hpScale: number;
    speedScale: number;
    weights: { swarmer: number; tank: number; shooter: number; charger: number };
  };
  pickEnemyArchetype(
    weights: { swarmer: number; tank: number; shooter: number; charger: number },
    rng?: () => number
  ): string;
  findPriorityTarget(
    player: { x: number; y: number },
    enemies: Array<{ id: number; x: number; y: number; hp: number; dead?: boolean; type: string; aiState?: string }>,
    range: number
  ): { id: number } | null;
  computeHitDamage(
    baseDamage: number,
    critChance: number,
    critMultiplier: number,
    rng?: () => number
  ): { damage: number; isCrit: boolean };
  computeEnemySteering(
    enemy: {
      x: number;
      y: number;
      type: string;
      speed: number;
      seed: number;
      flankSign: number;
      aiState: string;
      aimAngle: number;
    },
    player: { x: number; y: number },
    timeSec: number
  ): { vx: number; vy: number };
  getPlanetsNear(
    cx: number,
    cy: number,
    searchRadius?: number,
    worldSeed?: number
  ): Array<{
    id: string;
    type: 'gravity' | 'thermal' | 'cryo' | 'ion';
    x: number;
    y: number;
    coreRadius: number;
    auraRadius: number;
    phase: number;
  }>;
  evaluatePlanetEffects(
    pos: { x: number; y: number },
    planets: Array<{
      id: string;
      type: 'gravity' | 'thermal' | 'cryo' | 'ion';
      x: number;
      y: number;
      coreRadius: number;
      auraRadius: number;
      phase: number;
    }>,
    elapsedSec?: number
  ): {
    speedMultiplier: number;
    enemySpeedMultiplier: number;
    fireRateMultiplier: number;
    magnetMultiplier: number;
    pullX: number;
    pullY: number;
    playerDps: number;
    enemyDps: number;
    ionPulseHit: boolean;
    ionPulseDamage: number;
    activeTypes: string[];
    primaryPlanet: { id: string; type: string } | null;
  };
  resolvePlanetCollision(
    entity: { x: number; y: number; radius?: number },
    planets: Array<{ x: number; y: number; coreRadius: number }>
  ): boolean;
  ULTIMATE_ENERGY_PER_CHARGE: number;
  ULTIMATE_MAX_CHARGES: number;
  ULTIMATE_CATALOG: Record<string, { id: string; chargeCost: number }>;
  createInitialUltimateState(): { energy: number; charges: number; maxCharges: number; maxEnergy: number };
  addUltimateEnergy(
    ultState: { energy: number; charges: number; maxCharges: number; maxEnergy: number },
    rawGain: number,
    chargeRateMult?: number
  ): { state: { energy: number; charges: number; maxCharges: number; maxEnergy: number }; chargesGained: number };
  canActivateUltimate(
    ultState: { energy: number; charges: number; maxCharges: number; maxEnergy: number },
    skillId: string
  ): boolean;
  consumeUltimateCharge(
    ultState: { energy: number; charges: number; maxCharges: number; maxEnergy: number },
    skillId: string
  ): {
    activated: boolean;
    state: { energy: number; charges: number; maxCharges: number; maxEnergy: number };
    skill: { id: string; chargeCost: number } | null;
  };
  selectStormTargets(
    origin: { x: number; y: number },
    enemies: Array<{ id: number; x: number; y: number; hp: number; dead?: boolean; type: string }>,
    radius: number,
    maxTargets: number
  ): Array<{ id: number }>;
  isPointOnBeam(
    origin: { x: number; y: number },
    angle: number,
    length: number,
    halfWidth: number,
    target: { x: number; y: number },
    targetRadius?: number
  ): boolean;
  computeMusicIntensity(ctxState: {
    wave?: number;
    enemyCount?: number;
    bossActive?: boolean;
    solarBeamActive?: boolean;
    hpRatio?: number;
  }): {
    level: number;
    bpm: number;
    filterCutoff: number;
    activeLayers: {
      kick: boolean;
      bass: boolean;
      hat: boolean;
      snare: boolean;
      arp: boolean;
      lead: boolean;
    };
  };
  getMusicStepData(
    stepIndex: number,
    barIndex: number,
    intensityLevel: number
  ): {
    step: number;
    bar: number;
    kick: boolean;
    snare: boolean;
    hat: boolean;
    openHat: boolean;
    bassHz: number;
    bassAccent: boolean;
    arpHz: number;
    leadHz: number;
  };
  formatTime(totalSeconds: number): string;
  parseBestRecord(raw: string | null): { bestTime: number; bestKills: number; bestLevel: number };
  mergeBestRecord(
    prev: { bestTime: number; bestKills: number; bestLevel: number },
    run: { time: number; kills: number; level: number }
  ): { record: { bestTime: number; bestKills: number; bestLevel: number }; isNewBest: boolean };
  evaluateGravitySlingshot(
    playerPos: { x: number; y: number },
    playerVel: { vx: number; vy: number },
    planets: Array<{ id: string; type: string; x: number; y: number; coreRadius: number; auraRadius: number }>,
    cooldownMap: Record<string, number>,
    nowSec: number,
    boostMult?: number
  ): { triggered: boolean; planetId: string | null; boostVx: number; boostVy: number; ultEnergyGain: number };
  checkPerfectDodge(
    playerPos: { x: number; y: number },
    playerRadius: number,
    hazards: Array<{ id?: number; x: number; y: number; radius?: number; grazed?: boolean; dead?: boolean }>,
    grazeMargin?: number
  ): { triggered: boolean; hazardId: number | null; slowMoDuration: number };
  createSeededRng(seed: number): () => number;
  getDailyChallengeInfo(dateOverride?: Date): { dateKey: string; seed: number; code: string; dominantPlanet: string };
  computeDailyScore(timeSec: number, kills: number, level: number): number;
  buildDailyLeaderboard(
    dateKey: string,
    playerEntry?: { score: number; time: number; kills: number; level: number } | null
  ): Array<{ rank: number; name: string; score: number; isPlayer: boolean }>;
  pickWaveEvent(eventCount: number, rng?: () => number): { id: string; name: string; duration: number };
  createDefaultMetaState(): MetaState;
  parseMetaState(raw: string | null): MetaState;
  recordRunHistory(meta: MetaState, entry: Record<string, unknown>): MetaState;
  getBuildSummary(
    upgradeLevels: Record<string, number>,
    ownedEvolutions: Record<string, boolean>,
    lang?: string
  ): {
    upgrades: Array<{ id: string; name: string; color: string; icon: string; level: number; maxLevel: number }>;
    evolutions: Array<{ id: string; name: string; color: string; icon: string; description: string }>;
  };
  getEvolutionCodex(
    upgradeLevels: Record<string, number>,
    ownedEvolutions: Record<string, boolean>,
    lang?: string
  ): Array<{
    id: string;
    name: string;
    color: string;
    icon: string;
    description: string;
    owned: boolean;
    ready: boolean;
    minLevel: number;
    requirements: Array<{ id: string; name: string; color: string; current: number; required: number; met: boolean }>;
  }>;
  applyMetaToStats(baseStats: PlayerStats, meta: MetaState): PlayerStats;
  calculateRunCredits(runInfo: {
    kills?: number;
    time?: number;
    bossesKilled?: number;
    victory?: boolean;
    sectorCreditBonus?: number;
    mode?: string;
    maxCombo?: number;
    overdriveActivations?: number;
    riskCreditMultiplier?: number;
  }): number;
  buyMetaUpgrade(meta: MetaState, upgradeId: string): { ok: boolean; meta: MetaState; cost?: number };
  unlockShip(meta: MetaState, shipId: string): { ok: boolean; meta: MetaState; cost?: number; equippedOnly?: boolean };
  SKIN_CATALOG: Array<{ id: string; nameEs: string; nameEn: string; primaryColor: string | null }>;
  RISK_MODIFIERS: Array<{ id: string; nameEs: string; nameEn: string; creditBonus: number }>;
  SECTOR_BIOMES: Record<string | number, { id: string; bg: string; nebA: string; nebB: string; gridMinor: string; gridMajor: string }>;
  MISSION_CATALOG: Array<{ id: string; metric: string; target: number; reward: number; titleEs: string; titleEn: string }>;
  normalizeLanguage(rawLang: string | null | undefined): 'es' | 'en';
  normalizeGfxQuality(rawQuality?: unknown): 'auto' | 'ultra' | 'high' | 'classic';
  ensureActiveMissions(meta?: { missions?: Array<{ id: string; progress: number }> }): Array<{ id: string; progress: number }>;
  applyRunToMissions(
    meta: MetaState,
    telemetry: Record<string, number>
  ): {
    meta: MetaState & { missions: Array<{ id: string; progress: number }> };
    completed: Array<{ id: string; reward: number; titleEs: string; titleEn: string }>;
    bonusCredits: number;
  };
  getUpgradeSynergyHint(
    upgradeId: string,
    upgradeLevels: Record<string, number>,
    ownedEvolutions: Record<string, boolean>,
    lang?: string
  ): {
    evolutionId: string;
    evolutionName: string;
    partnerId: string;
    partnerName: string;
    partnerReady: boolean;
    pairWillBeReady: boolean;
    text: string;
  } | null;
  createInitialComboState(): {
    count: number;
    timer: number;
    maxTimer: number;
    multiplier: number;
    overdriveTimer: number;
    maxOverdrive: number;
    noDamageStreak: number;
    maxCombo: number;
    overdriveActivations: number;
  };
  registerComboKill(comboState: ReturnType<NeonSwarmLogicApi['createInitialComboState']>): {
    state: ReturnType<NeonSwarmLogicApi['createInitialComboState']>;
    triggeredOverdrive: boolean;
    multiplierChanged: boolean;
  };
  stepComboState(
    comboState: ReturnType<NeonSwarmLogicApi['createInitialComboState']>,
    dt: number
  ): ReturnType<NeonSwarmLogicApi['createInitialComboState']>;
  resetComboOnDamage(
    comboState: ReturnType<NeonSwarmLogicApi['createInitialComboState']>
  ): ReturnType<NeonSwarmLogicApi['createInitialComboState']>;
  rollChestRoulette(
    upgradeLevels: Record<string, number>,
    ownedEvolutions?: Record<string, boolean>,
    rng?: () => number,
    lang?: string
  ): { count: number; tier: 'single' | 'triple' | 'jackpot'; rewards: UpgradeChoice[] };
  evaluateRiskModifiers(activeIds: string[]): {
    ids: string[];
    creditMultiplier: number;
    enemyCountMult: number;
    spawnRateMult: number;
    maxHpMult: number;
    damageMult: number;
    noHeal: boolean;
  };
  getEffectiveShipPalette(
    shipDef: { primaryColor: string; secondaryColor: string; engineColor: string },
    skinId?: string
  ): { primaryColor: string; secondaryColor: string; engineColor: string };
  evaluateSkinUnlocks(
    meta: MetaState,
    telemetry: Record<string, number | boolean>
  ): { meta: MetaState; newlyUnlocked: Array<{ id: string; nameEs: string; nameEn: string }> };
  buildDamageReport(
    damageLog: Record<string, number>,
    lang?: string
  ): Array<{ id: string; label: string; color: string; damage: number; pct: number }>;
  evaluateOneHandAssist(
    playerPos: { x: number; y: number },
    enemyBullets: Array<{ x: number; y: number; vx: number; vy: number }>,
    enemies: Array<{ x: number; y: number; type?: string; dead?: boolean }>,
    dashReady: boolean,
    ultState: { charges: number }
  ): { shouldDash: boolean; dashDirX: number; dashDirY: number; triggerUltId: string | null };
  mergeCloudSave(
    localEnvelope: Record<string, unknown>,
    cloudEnvelope: Record<string, unknown>
  ): {
    v: number;
    updatedAt: number;
    best: { bestTime: number; bestKills: number; bestLevel: number };
    meta: MetaState & { language?: string; ftueFlags?: { planet: boolean; ult: boolean; dash: boolean }; empire?: Record<string, unknown> };
  };
  EMPIRE_BUILDINGS: Array<{ id: string; maxLv: number }>;
  EMPIRE_RESEARCH: Array<{ id: string; maxLv: number }>;
  EMPIRE_FLEET: Array<{ id: string; power: number }>;
  EMPIRE_DEFENSES: Array<{ id: string; maxQty: number }>;
  EMPIRE_GALAXY_PLANETS: Array<{ sectorIndex: number; coord: string }>;
  EMPIRE_TUTORIAL_STEPS: Array<{ id: string; tab: string; titleEs: string; titleEn: string; bodyEs: string; bodyEn: string; tipEs: string; tipEn: string }>;
  createDefaultEmpireState(nowMs?: number): {
    resources: { metal: number; crystal: number; deuterium: number };
    buildings: Record<string, number>;
    research: Record<string, number>;
    fleet: Record<string, number>;
    defenses: Record<string, number>;
    expeditions: Array<{ id: string; startedAt: number; endsAt: number; durationSec: number; ships: Record<string, number>; fleetPower: number }>;
    spiedSectors: number[];
    debrisFields: Record<number, { metal: number; crystal: number }>;
    lastTickAt: number;
    defenseClears: number;
  };
  getEmpireEnergy(empire: unknown): { produced: number; consumed: number; net: number; factor: number };
  getEmpireProductionRates(empire: unknown): { metalPerMin: number; crystalPerMin: number; deutPerMin: number; energy: { factor: number }; storageCap: { metal: number; crystal: number; deuterium: number } };
  tickEmpireProduction(empire: unknown, nowMs: number): { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']>; gained: { metal: number; crystal: number; deuterium: number }; elapsedSec: number };
  checkResearchPrereqs(empire: unknown, techId: string): { met: boolean; missing: Array<{ id: string; need: number; cur: number }> };
  upgradeEmpireBuilding(meta: unknown, buildingId: string): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; reason?: string; newLevel?: number };
  upgradeEmpireResearch(meta: unknown, techId: string): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; reason?: string; newLevel?: number };
  buildEmpireShip(meta: unknown, shipId: string, qty?: number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; reason?: string; newCount?: number };
  buildEmpireDefense(meta: unknown, defenseId: string, qty?: number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; reason?: string; newCount?: number };
  getAvailableFleet(empire: unknown): Record<string, number>;
  launchEmpireExpedition(meta: unknown, durationSec: number, nowMs: number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; reason?: string; expedition?: { id: string; endsAt: number } };
  claimEmpireExpedition(meta: unknown, expId: string, nowMs: number, rng?: () => number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; outcome?: { type: string; reward: { metal: number; crystal: number; deuterium: number; credits: number; bonusShip: string | null } } };
  spyGalaxySector(meta: unknown, sectorIndex: number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; alreadySpied?: boolean; reason?: string };
  recycleGalaxyDebris(meta: unknown, sectorIndex: number): { ok: boolean; meta: MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> }; gained?: { metal: number; crystal: number }; reason?: string };
  addCombatDebris(meta: unknown, sectorIndex: number, metalAmt: number, crystalAmt: number): MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  calculateRunEmpireLoot(runInfo: Record<string, unknown>, empire: unknown): { metal: number; crystal: number; deuterium: number; debrisMetal: number; debrisCrystal: number };
}

function loadLogicModule(): NeonSwarmLogicApi {
  const logicPath = path.resolve(process.cwd(), 'src/game/logic.js');
  const code = fs.readFileSync(logicPath, 'utf8');
  const sandbox: { globalThis?: Record<string, unknown>; NeonSwarmLogic?: NeonSwarmLogicApi } = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  assert.ok(sandbox.NeonSwarmLogic, 'Expected NeonSwarmLogic to be attached to globalThis');
  return sandbox.NeonSwarmLogic;
}

const Logic = loadLogicModule();

test('xpForLevel scales monotonically with deliberate, non-spammy pacing', () => {
  const lv1 = Logic.xpForLevel(1);
  const lv2 = Logic.xpForLevel(2);
  const lv5 = Logic.xpForLevel(5);
  assert.equal(lv1, 42);
  assert.ok(lv2 >= 100 && lv2 > lv1);
  assert.ok(lv5 >= 450 && lv5 > lv2);
});

test('rollUpgradeChoices returns 3 distinct available upgrades and respects maxLevel', () => {
  const choices = Logic.rollUpgradeChoices({}, () => 0.42);
  assert.equal(choices.length, 3);
  const ids = new Set(choices.map((c) => c.id));
  assert.equal(ids.size, 3);

  // Max out every catalog upgrade and verify fallback overclock cards still produce 3 choices
  const allMax: Record<string, number> = {};
  for (const item of Logic.UPGRADE_CATALOG) {
    allMax[item.id] = item.maxLevel;
  }
  const maxedChoices = Logic.rollUpgradeChoices(allMax, () => 0.5);
  assert.equal(maxedChoices.length, 3);
  assert.equal(maxedChoices[0].id, 'overclock_bonus');
});

test('applyUpgrade mutates cloned stats accurately for all roguelite categories', () => {
  let stats = Logic.createInitialPlayerStats();
  let levels: Record<string, number> = {};

  // Orbitals first level spawns 2 orbs
  let res = Logic.applyUpgrade(stats, levels, 'orbitals');
  assert.equal(res.stats.orbCount, 2);
  assert.equal(res.upgradeLevels.orbitals, 1);

  // Multishot adds extra projectile and widens spread
  res = Logic.applyUpgrade(res.stats, res.upgradeLevels, 'multishot');
  assert.equal(res.stats.projectileCount, 2);
  assert.ok(res.stats.spreadAngle > stats.spreadAngle);

  // Blast/Crit enables explosion radius and increases crit chance
  res = Logic.applyUpgrade(res.stats, res.upgradeLevels, 'blast_crit');
  assert.equal(res.stats.explosionRadius, 46);
  assert.ok(res.stats.critChance > stats.critChance);

  // Mobility + Magnet boosts speed, magnet radius, AND reduces Dash cooldown
  const prevMagnet = res.stats.magnetRadius;
  const prevSpeed = res.stats.moveSpeed;
  const prevDashCd = res.stats.dashCooldown || 2.35;
  res = Logic.applyUpgrade(res.stats, res.upgradeLevels, 'mobility_magnet');
  assert.ok(res.stats.magnetRadius > prevMagnet);
  assert.ok(res.stats.moveSpeed > prevSpeed);
  assert.ok((res.stats.dashCooldown || 2.35) < prevDashCd);

  // Hull regen grants +45 max HP, positive heal amount, and +30 Orbital Shield
  res = Logic.applyUpgrade(res.stats, res.upgradeLevels, 'hull_regen');
  assert.equal(res.stats.maxHp, 145);
  assert.ok(res.healAmount > 0);
  assert.equal(res.shieldGain, 30);
});

test('getWaveProfile escalates difficulty and unlocks enemy archetypes over time', () => {
  const early = Logic.getWaveProfile(5);
  const mid = Logic.getWaveProfile(30);
  const late = Logic.getWaveProfile(75);

  assert.equal(early.waveNumber, 1);
  assert.equal(early.weights.shooter, 0);
  assert.equal(early.weights.charger, 0);

  assert.ok(mid.weights.shooter > 0, 'Shooters should unlock by 30s');
  assert.equal(mid.weights.charger, 0, 'Chargers should not spawn before 40s');

  assert.ok(late.weights.charger > 0, 'Chargers should unlock after 40s');
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(late.maxEnemies > early.maxEnemies);
  assert.ok(late.hpScale > early.hpScale);
});

test('findPriorityTarget ignores out-of-range and dead foes and prioritizes immediate threats', () => {
  const player = { x: 0, y: 0 };
  const enemies = [
    { id: 1, x: 400, y: 0, hp: 20, type: 'swarmer' }, // out of range
    { id: 2, x: 50, y: 0, hp: 0, dead: true, type: 'swarmer' }, // dead
    { id: 3, x: 110, y: 0, hp: 30, type: 'tank' },
    { id: 4, x: 118, y: 0, hp: 30, type: 'charger', aiState: 'telegraph' } // slightly farther, telegraphing
  ];
  const target = Logic.findPriorityTarget(player, enemies, 250);
  assert.ok(target);
  assert.equal(target.id, 4);
});

test('computeEnemySteering implements genuinely distinct enemy movement policies', () => {
  const player = { x: 0, y: 0 };

  // Tank moves directly along axis toward player
  const tankVel = Logic.computeEnemySteering(
    { x: 100, y: 0, type: 'tank', speed: 50, seed: 0, flankSign: 1, aiState: 'move', aimAngle: 0 },
    player,
    1.0
  );
  assert.ok(tankVel.vx < -49 && Math.abs(tankVel.vy) < 0.01);

  // Swarmer introduces perpendicular flanking weave
  const swarmVel = Logic.computeEnemySteering(
    { x: 120, y: 0, type: 'swarmer', speed: 80, seed: 0.5, flankSign: 1, aiState: 'move', aimAngle: 0 },
    player,
    0.5
  );
  assert.ok(Math.abs(swarmVel.vy) > 5, 'Swarmer should have non-zero lateral flank component');

  // Shooter retreats when too close (< 135px)
  const shooterClose = Logic.computeEnemySteering(
    { x: 80, y: 0, type: 'shooter', speed: 70, seed: 0, flankSign: 1, aiState: 'move', aimAngle: 0 },
    player,
    1.0
  );
  assert.ok(shooterClose.vx > 0, 'Shooter should back away when player is too close');

  // Charger stops during telegraph and surges during dash
  const chargerTele = Logic.computeEnemySteering(
    { x: 100, y: 0, type: 'charger', speed: 75, seed: 0, flankSign: 1, aiState: 'telegraph', aimAngle: Math.PI },
    player,
    1.0
  );
  assert.equal(chargerTele.vx, 0);
  assert.equal(chargerTele.vy, 0);

  const chargerDash = Logic.computeEnemySteering(
    { x: 100, y: 0, type: 'charger', speed: 75, seed: 0, flankSign: 1, aiState: 'dash', aimAngle: Math.PI },
    player,
    1.0
  );
  assert.ok(chargerDash.vx < -200, 'Charger dash should exceed 2.5x normal speed');
});

test('computeHitDamage applies crit multiplier accurately', () => {
  const nonCrit = Logic.computeHitDamage(20, 0.25, 2.0, () => 0.5);
  assert.equal(nonCrit.isCrit, false);
  assert.equal(nonCrit.damage, 20);

  const crit = Logic.computeHitDamage(20, 0.25, 2.0, () => 0.05);
  assert.equal(crit.isCrit, true);
  assert.ok(crit.damage >= 35);
});

test('formatTime and localStorage best record parsing/merging work reliably', () => {
  assert.equal(Logic.formatTime(0), '00:00');
  assert.equal(Logic.formatTime(75), '01:15');
  assert.equal(Logic.formatTime(605), '10:05');

  assert.deepEqual({ ...Logic.parseBestRecord(null) }, { bestTime: 0, bestKills: 0, bestLevel: 1 });
  assert.deepEqual({ ...Logic.parseBestRecord('{bad-json') }, { bestTime: 0, bestKills: 0, bestLevel: 1 });

  const prev = Logic.parseBestRecord('{"bestTime":45,"bestKills":30,"bestLevel":4}');
  const better = Logic.mergeBestRecord(prev, { time: 62, kills: 48, level: 6 });
  assert.equal(better.isNewBest, true);
  assert.deepEqual({ ...better.record }, { bestTime: 62, bestKills: 48, bestLevel: 6 });

  const worse = Logic.mergeBestRecord(better.record, { time: 20, kills: 12, level: 2 });
  assert.equal(worse.isNewBest, false);
  assert.deepEqual({ ...worse.record }, { bestTime: 62, bestKills: 48, bestLevel: 6 });
});

test('getPlanetsNear spawns deterministic planets while keeping origin safe', () => {
  const planetsA = Logic.getPlanetsNear(0, 0, 620, 1337);
  const planetsB = Logic.getPlanetsNear(0, 0, 620, 1337);
  assert.ok(planetsA.length >= 2, 'Expected at least 2 planets discoverable near spawn');
  assert.equal(planetsA.length, planetsB.length);
  assert.equal(planetsA[0].id, planetsB[0].id);

  // Origin (0, 0) must remain outside every planet aura so player spawns safely
  for (const p of planetsA) {
    const dist = Math.hypot(p.x, p.y);
    assert.ok(dist > p.auraRadius, `Planet ${p.id} aura should not overlap spawn origin`);
  }

  // No two nearby planets should overlap cores
  for (let i = 0; i < planetsA.length; i++) {
    for (let j = i + 1; j < planetsA.length; j++) {
      const a = planetsA[i];
      const b = planetsA[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(d > a.coreRadius + b.coreRadius + 60, `Planets ${a.id} and ${b.id} are too close (${d})`);
    }
  }
});

test('evaluatePlanetEffects applies gravity, thermal heat, cryo slow, and ion storm rules accurately', () => {
  const gravityPlanet = { id: 'g1', type: 'gravity' as const, x: 200, y: 0, coreRadius: 38, auraRadius: 130, phase: 0 };
  const thermalPlanet = { id: 't1', type: 'thermal' as const, x: -200, y: 0, coreRadius: 40, auraRadius: 130, phase: 0 };
  const cryoPlanet = { id: 'c1', type: 'cryo' as const, x: 0, y: 300, coreRadius: 36, auraRadius: 124, phase: 0 };
  const ionPlanet = { id: 'i1', type: 'ion' as const, x: 0, y: -300, coreRadius: 34, auraRadius: 120, phase: 0 };
  const all = [gravityPlanet, thermalPlanet, cryoPlanet, ionPlanet];

  // Open space is neutral
  const open = Logic.evaluatePlanetEffects({ x: 0, y: 0 }, all, 1.0);
  assert.equal(open.speedMultiplier, 1);
  assert.equal(open.playerDps, 0);
  assert.equal(open.primaryPlanet, null);

  // Gravity slows player and pulls toward planet center (+X)
  const grav = Logic.evaluatePlanetEffects({ x: 110, y: 0 }, all, 1.0);
  assert.ok(grav.speedMultiplier < 0.7);
  assert.ok(grav.pullX > 30);
  assert.equal(grav.primaryPlanet?.type, 'gravity');

  // Thermal planet deals continuous burn damage to player and enemies
  const heat = Logic.evaluatePlanetEffects({ x: -120, y: 0 }, all, 1.0);
  assert.ok(heat.playerDps >= 9);
  assert.ok(heat.enemyDps >= 14);
  assert.equal(heat.primaryPlanet?.type, 'thermal');

  // Cryo heavily slows enemies
  const cryo = Logic.evaluatePlanetEffects({ x: 0, y: 220 }, all, 1.0);
  assert.ok(cryo.enemySpeedMultiplier < 0.6);
  assert.ok(cryo.speedMultiplier < 1);

  // Ion boosts fire rate & magnet and triggers periodic EMP pulse near core
  const ion = Logic.evaluatePlanetEffects({ x: 0, y: -255 }, all, 2.3);
  assert.ok(ion.fireRateMultiplier >= 1.25);
  assert.ok(ion.magnetMultiplier >= 1.3);
  assert.equal(ion.ionPulseHit, true);
});

test('resolvePlanetCollision pushes entities cleanly outside solid planet cores', () => {
  const planet = { x: 100, y: 0, coreRadius: 40 };
  const entity = { x: 115, y: 0, radius: 13 };
  const collided = Logic.resolvePlanetCollision(entity, [planet]);
  assert.equal(collided, true);
  assert.ok(Math.hypot(entity.x - planet.x, entity.y - planet.y) >= 54.9);
});

test('ultimate charge accumulator builds charges, clamps at 3, and gates 1/2/3-charge skills', () => {
  let ult = Logic.createInitialUltimateState();
  assert.equal(ult.energy, 0);
  assert.equal(ult.charges, 0);
  assert.equal(Logic.canActivateUltimate(ult, 'nova'), false);
  assert.equal(Logic.canActivateUltimate(ult, 'storm'), false);
  assert.equal(Logic.canActivateUltimate(ult, 'beam'), false);

  // Add 135 energy -> crosses 1 charge (nova unlocked, storm/beam locked)
  let gain = Logic.addUltimateEnergy(ult, 135, 1.0);
  ult = gain.state;
  assert.equal(gain.chargesGained, 1);
  assert.equal(ult.charges, 1);
  assert.equal(Logic.canActivateUltimate(ult, 'nova'), true);
  assert.equal(Logic.canActivateUltimate(ult, 'storm'), false);
  assert.equal(Logic.canActivateUltimate(ult, 'beam'), false);

  // Spending nova consumes 100 energy and keeps 35 overflow
  const spendNova = Logic.consumeUltimateCharge(ult, 'nova');
  assert.equal(spendNova.activated, true);
  assert.equal(spendNova.state.energy, 35);
  assert.equal(spendNova.state.charges, 0);

  // Attempting to spend storm with insufficient charges fails safely
  const failStorm = Logic.consumeUltimateCharge(spendNova.state, 'storm');
  assert.equal(failStorm.activated, false);
  assert.equal(failStorm.state.energy, 35);

  // Charge to full (300 clamped) with charge rate bonus -> all 3 skills unlocked
  gain = Logic.addUltimateEnergy(spendNova.state, 400, 1.3);
  ult = gain.state;
  assert.equal(ult.energy, 300);
  assert.equal(ult.charges, 3);
  assert.equal(gain.chargesGained, 3);
  assert.equal(Logic.canActivateUltimate(ult, 'beam'), true);

  // Spending storm deducts 2 charges leaving 1 charge intact
  const spendStorm = Logic.consumeUltimateCharge(ult, 'storm');
  assert.equal(spendStorm.activated, true);
  assert.equal(spendStorm.state.charges, 1);
  assert.equal(spendStorm.state.energy, 100);
});

test('selectStormTargets, isPointOnBeam, and ultimate_reactor upgrade work deterministically', () => {
  const origin = { x: 0, y: 0 };
  const enemies = [
    { id: 1, x: 500, y: 0, hp: 40, type: 'swarmer' }, // out of radius
    { id: 2, x: 120, y: 0, hp: 0, dead: true, type: 'swarmer' }, // dead
    { id: 3, x: 200, y: 0, hp: 500, type: 'boss' }, // boss prioritized
    { id: 4, x: 140, y: 0, hp: 40, type: 'swarmer' },
    { id: 5, x: 180, y: 10, hp: 80, type: 'tank' }
  ];

  const picked = Logic.selectStormTargets(origin, enemies, 345, 2);
  assert.equal(picked.length, 2);
  assert.equal(picked[0].id, 3, 'Boss within range should be prioritized first');

  // Beam along +X axis (angle 0) hits target ahead within halfWidth, misses target behind or far off-axis
  assert.equal(Logic.isPointOnBeam(origin, 0, 420, 26, { x: 180, y: 20 }, 12), true);
  assert.equal(Logic.isPointOnBeam(origin, 0, 420, 26, { x: 180, y: 90 }, 12), false);
  assert.equal(Logic.isPointOnBeam(origin, 0, 420, 26, { x: -80, y: 0 }, 12), false);

  // Reactor Ultimate upgrade scales charge rate and ultimate power
  const initStats = Logic.createInitialPlayerStats();
  const up = Logic.applyUpgrade(initStats, {}, 'ultimate_reactor');
  assert.ok(up.stats.ultimateChargeRate > initStats.ultimateChargeRate);
  assert.ok(up.stats.ultimatePower > initStats.ultimatePower);
});

test('computeMusicIntensity escalates BPM, filter cutoff, and layers with combat excitement', () => {
  const calm = Logic.computeMusicIntensity({ wave: 1, enemyCount: 3, bossActive: false, hpRatio: 1 });
  assert.equal(calm.level, 0);
  assert.equal(calm.bpm, 124);
  assert.equal(calm.activeLayers.kick, true);
  assert.equal(calm.activeLayers.snare, false);
  assert.equal(calm.activeLayers.arp, false);
  assert.equal(calm.activeLayers.lead, false);

  const mid = Logic.computeMusicIntensity({ wave: 2, enemyCount: 12, bossActive: false, hpRatio: 0.9 });
  assert.equal(mid.level, 1);
  assert.ok(mid.bpm > calm.bpm);
  assert.ok(mid.filterCutoff > calm.filterCutoff);
  assert.equal(mid.activeLayers.snare, true);
  assert.equal(mid.activeLayers.arp, true);
  assert.equal(mid.activeLayers.lead, false);

  const intense = Logic.computeMusicIntensity({ wave: 4, enemyCount: 24, bossActive: false, hpRatio: 0.3 });
  assert.equal(intense.level, 2);
  assert.ok(intense.bpm > mid.bpm);
  assert.equal(intense.activeLayers.lead, true);

  const boss = Logic.computeMusicIntensity({ wave: 3, enemyCount: 14, bossActive: true, hpRatio: 0.8 });
  assert.equal(boss.level, 3);
  assert.ok(boss.bpm >= 146);
  assert.ok(boss.filterCutoff > intense.filterCutoff);
  assert.equal(boss.activeLayers.lead, true);

  const solar = Logic.computeMusicIntensity({ wave: 1, enemyCount: 5, solarBeamActive: true, hpRatio: 1 });
  assert.equal(solar.level, 3);
});

test('getMusicStepData generates driving 4-on-the-floor rhythm and chord-tracked synth voices', () => {
  // Level 0: 4-on-the-floor kick, rolling bass, no snare or lead
  for (let step = 0; step < 16; step++) {
    const s = Logic.getMusicStepData(step, 0, 0);
    assert.equal(s.kick, step % 4 === 0);
    assert.equal(s.snare, false);
    assert.equal(s.arpHz, 0);
    assert.equal(s.leadHz, 0);
    assert.ok(s.bassHz > 40 && s.bassHz < 300);
  }

  // Level 1: snare hits on beats 2 & 4 (steps 4 & 12), arp active on even steps
  assert.equal(Logic.getMusicStepData(4, 1, 1).snare, true);
  assert.equal(Logic.getMusicStepData(12, 1, 1).snare, true);
  assert.equal(Logic.getMusicStepData(0, 1, 1).snare, false);
  assert.ok(Logic.getMusicStepData(0, 1, 1).arpHz > 100);

  // Level 2 & 3: syncopated kick, heroic lead melody active across all 4 chord bars
  assert.equal(Logic.getMusicStepData(14, 2, 2).kick, true);
  assert.equal(Logic.getMusicStepData(10, 3, 3).kick, true);
  for (let bar = 0; bar < 4; bar++) {
    const step0 = Logic.getMusicStepData(0, bar, 3);
    assert.ok(step0.leadHz > 200, `Bar ${bar} should emit a valid lead frequency`);
    assert.ok(step0.arpHz > 100, `Bar ${bar} should emit a valid arp frequency`);
  }
});

test('Golden Weapon Evolutions unlock when synergy pairs reach threshold and mutate stats', () => {
  // Below threshold (lv 2) -> no evolutions yet
  assert.equal(Logic.getAvailableEvolutions({ orbitals: 2, ultimate_reactor: 2 }, {}).length, 0);

  // Orbitals + Reactor at level 3 unlocks Anillo Tesla
  const teslaAvail = Logic.getAvailableEvolutions({ orbitals: 3, ultimate_reactor: 3 }, {});
  assert.equal(teslaAvail.length, 1);
  assert.equal(teslaAvail[0].id, 'evo_tesla_ring');

  // rollUpgradeChoices prioritizes available Golden Evolution as first card when ownedEvolutions is provided
  const rolled = Logic.rollUpgradeChoices({ orbitals: 3, ultimate_reactor: 3 }, () => 0.5, {});
  assert.equal(rolled.length, 3);
  assert.equal(rolled[0].id, 'evo_tesla_ring');
  assert.equal(rolled[0].isEvolution, true);

  // Apply all 3 evolutions and confirm flags & ownedEvolutions tracking
  let stats = Logic.createInitialPlayerStats();
  let owned: Record<string, boolean> = {};
  let res = Logic.applyUpgrade(stats, { orbitals: 3, ultimate_reactor: 3 }, 'evo_tesla_ring', owned);
  assert.equal(res.stats.evoTeslaRing, true);
  assert.equal(res.ownedEvolutions.evo_tesla_ring, true);
  assert.ok(res.healAmount > 0);

  res = Logic.applyUpgrade(res.stats, { multishot: 3, blast_crit: 3 }, 'evo_cluster_rain', res.ownedEvolutions);
  assert.equal(res.stats.evoClusterRain, true);

  res = Logic.applyUpgrade(res.stats, { fire_rate: 4, plasma_power: 4 }, 'evo_hyper_beam', res.ownedEvolutions);
  assert.equal(res.stats.evoHyperBeam, true);
  assert.equal(Logic.getAvailableEvolutions({ orbitals: 3, ultimate_reactor: 3 }, res.ownedEvolutions).length, 0);
});

test('evaluateGravitySlingshot and checkPerfectDodge reward orbital risk and close dodges', () => {
  const gravPlanet = { id: 'g_sling', type: 'gravity', x: 0, y: 0, coreRadius: 40, auraRadius: 140 };
  const cooldowns: Record<string, number> = {};

  // Tangential grazing motion along rim triggers slingshot boost & Ult charge
  const sling = Logic.evaluateGravitySlingshot({ x: 80, y: 0 }, { vx: 0, vy: 165 }, [gravPlanet], cooldowns, 5.0, 1.0);
  assert.equal(sling.triggered, true);
  assert.equal(sling.planetId, 'g_sling');
  assert.ok(sling.boostVy > 180, 'Tangential slingshot should accelerate along orbital tangent');
  assert.ok(sling.ultEnergyGain >= 20);

  // Cooldown prevents spamming immediately on next frame
  cooldowns[sling.planetId!] = 5.0;
  const blocked = Logic.evaluateGravitySlingshot({ x: 80, y: 0 }, { vx: 0, vy: 165 }, [gravPlanet], cooldowns, 5.5, 1.0);
  assert.equal(blocked.triggered, false);

  // Radial (non-tangential) velocity does not trigger slingshot
  const radial = Logic.evaluateGravitySlingshot({ x: 80, y: 0 }, { vx: -165, vy: 0 }, [gravPlanet], {}, 10.0, 1.0);
  assert.equal(radial.triggered, false);

  // Perfect Dodge detects close bullet graze and returns 0.25s slow-mo
  const dodgeHit = Logic.checkPerfectDodge({ x: 0, y: 0 }, 13, [{ id: 9, x: 32, y: 0, radius: 6 }], 26);
  assert.equal(dodgeHit.triggered, true);
  assert.equal(dodgeHit.slowMoDuration, 0.25);

  const dodgeMiss = Logic.checkPerfectDodge({ x: 0, y: 0 }, 13, [{ id: 10, x: 120, y: 0, radius: 6 }], 26);
  assert.equal(dodgeMiss.triggered, false);
});

test('Hangar 3D ships, Stellar Credits, and permanent meta-upgrades persist and apply cleanly', () => {
  const def = Logic.parseMetaState(null);
  assert.equal(def.selectedShip, 'vanguard');
  assert.equal(def.credits, 0);
  assert.equal(def.hapticsEnabled, true);
  assert.equal(Logic.SHIP_CATALOG.length, 4);

  const earned = Logic.calculateRunCredits({ kills: 60, time: 180, bossesKilled: 1, victory: true, sectorCreditBonus: 90, mode: 'campaign' });
  assert.ok(earned >= 250);

  // Unlocking ship fails when insufficient credits, succeeds when funded
  const failUnlock = Logic.unlockShip(def, 'spectre');
  assert.equal(failUnlock.ok, false);

  const funded = { ...def, credits: 500 };
  const okUnlock = Logic.unlockShip(funded, 'spectre');
  assert.equal(okUnlock.ok, true);
  assert.equal(okUnlock.meta.selectedShip, 'spectre');
  assert.ok(okUnlock.meta.unlockedShips.includes('spectre'));
  assert.ok(okUnlock.meta.credits < 500);

  // Buy permanent armor & reroll upgrades and verify stat mutations
  const armorBuy = Logic.buyMetaUpgrade(okUnlock.meta, 'armor');
  assert.equal(armorBuy.ok, true);
  assert.equal(armorBuy.meta.upgrades.armor, 1);

  const rerollBuy = Logic.buyMetaUpgrade(armorBuy.meta, 'reroll');
  assert.equal(rerollBuy.ok, true);
  assert.equal(rerollBuy.meta.upgrades.reroll, 1);

  const base = Logic.createInitialPlayerStats();
  const boosted = Logic.applyMetaToStats(base, rerollBuy.meta);
  assert.ok(boosted.maxHp > base.maxHp - 15, 'Armor rank should offset Spectre lighter hull');
  assert.equal(boosted.rerollsLeft, 2, '1 base tactical re-roll + 1 Hangar rank = 2');
  assert.ok(boosted.moveSpeed > base.moveSpeed, 'Spectre ship passive should boost move speed');
});

test('Campaign sectors, deterministic Daily Challenge seed/leaderboard, and wave events work reliably', () => {
  assert.equal(Logic.SECTOR_CATALOG.length, 5);
  assert.equal(Logic.SECTOR_CATALOG[0].index, 1);
  assert.equal(Logic.SECTOR_CATALOG[4].index, 5);

  const d1 = Logic.getDailyChallengeInfo(new Date('2026-12-07T10:00:00Z'));
  const d2 = Logic.getDailyChallengeInfo(new Date('2026-12-07T23:59:59Z'));
  const d3 = Logic.getDailyChallengeInfo(new Date('2026-12-08T01:00:00Z'));
  assert.equal(d1.seed, d2.seed, 'Same UTC day must share identical daily seed');
  assert.notEqual(d1.seed, d3.seed, 'Different UTC days should rotate seeds');

  // Seeded RNG produces identical streams
  const rngA = Logic.createSeededRng(d1.seed);
  const rngB = Logic.createSeededRng(d1.seed);
  assert.equal(rngA(), rngB());
  assert.equal(rngA(), rngB());

  // Daily leaderboard ranks player entry deterministically
  const lb = Logic.buildDailyLeaderboard(d1.dateKey, { score: 99999, time: 300, kills: 250, level: 12 });
  assert.equal(lb[0].isPlayer, true);
  assert.equal(lb[0].rank, 1);

  // First surprise wave event surfaces Supply Beacon reliably
  const firstEvent = Logic.pickWaveEvent(0, () => 0.1);
  assert.equal(firstEvent.id, 'supply_beacon');
});

test('getUpgradeSynergyHint reveals evolution pairings in ES/EN and flags ready pairs', () => {
  const hintEs = Logic.getUpgradeSynergyHint('orbitals', { orbitals: 0, ultimate_reactor: 1 }, {}, 'es');
  assert.ok(hintEs);
  assert.equal(hintEs.evolutionId, 'evo_tesla_ring');
  assert.equal(hintEs.pairWillBeReady, false);
  assert.ok(hintEs.text.includes('Anillo Tesla'));

  const readyEn = Logic.getUpgradeSynergyHint('orbitals', { orbitals: 2, ultimate_reactor: 3 }, {}, 'en');
  assert.ok(readyEn);
  assert.equal(readyEn.partnerReady, true);
  assert.equal(readyEn.pairWillBeReady, true);
  assert.ok(readyEn.text.includes('READY') && readyEn.text.includes('Tesla Ring'));

  // Disappears once available evolutions for that upgrade are owned
  assert.equal(
    Logic.getUpgradeSynergyHint('orbitals', { orbitals: 3, ultimate_reactor: 3 }, { evo_tesla_ring: true, evo_cryo_aegis: true }, 'es'),
    null
  );
  // Non-synergy upgrades return null
  assert.equal(Logic.getUpgradeSynergyHint('hull_regen', {}, {}, 'es'), null);
});

test('Quick Session Missions track progress, award bonus CR, and rotate fresh missions', () => {
  const def = Logic.parseMetaState(null);
  const active = Logic.ensureActiveMissions(def);
  assert.equal(active.length, 3);
  assert.equal(new Set(active.map((m) => m.id)).size, 3);

  // Partial progress persists; completed missions grant CR and rotate in fresh ones
  const run1 = Logic.applyRunToMissions(def, {
    slingshots: 2,
    asteroidsDestroyed: 2,
    planetOverloads: 1
  });
  assert.equal(run1.completed.length, 2);
  assert.equal(run1.bonusCredits, 90); // 40 (slingshot_2) + 50 (overload_1)
  assert.equal(run1.meta.credits, 90);
  assert.equal(run1.meta.missions.length, 3);
  assert.equal(new Set(run1.meta.missions.map((m) => m.id)).size, 3);
  const partialAst = run1.meta.missions.find((m) => m.id === 'asteroids_5');
  assert.ok(partialAst);
  assert.equal(partialAst.progress, 2);
});

test('mergeCloudSave merges local and YouTube Playables cloud data without losing progress', () => {
  const localEnv = {
    v: 3,
    updatedAt: 1000,
    best: { bestTime: 180, bestKills: 95, bestLevel: 8 },
    meta: {
      credits: 120,
      selectedShip: 'spectre',
      unlockedShips: ['vanguard', 'spectre'],
      upgrades: { armor: 2, magnet: 0, reroll: 1 },
      unlockedSectorIndex: 2,
      clearedSectors: ['sector_1'],
      dailyScores: { '2026-12-07': { score: 4200, time: 180, kills: 95, level: 8 } },
      ftueFlags: { planet: true, ult: false, dash: false }
    }
  };
  const cloudEnv = {
    v: 3,
    updatedAt: 2000,
    best: { bestTime: 140, bestKills: 130, bestLevel: 10 },
    meta: {
      credits: 260,
      selectedShip: 'aegis',
      unlockedShips: ['vanguard', 'aegis'],
      upgrades: { armor: 1, magnet: 3, reroll: 0 },
      unlockedSectorIndex: 4,
      clearedSectors: ['sector_1', 'sector_2', 'sector_3'],
      language: 'en',
      dailyScores: { '2026-12-07': { score: 5100, time: 200, kills: 130, level: 10 } },
      ftueFlags: { planet: false, ult: true, dash: true }
    }
  };

  const merged = Logic.mergeCloudSave(localEnv, cloudEnv);
  assert.equal(merged.best.bestTime, 180);
  assert.equal(merged.best.bestKills, 130);
  assert.equal(merged.best.bestLevel, 10);
  assert.equal(merged.meta.credits, 260);
  assert.ok(merged.meta.unlockedShips.includes('spectre'));
  assert.ok(merged.meta.unlockedShips.includes('aegis'));
  assert.equal(merged.meta.upgrades.armor, 2);
  assert.equal(merged.meta.upgrades.magnet, 3);
  assert.equal(merged.meta.upgrades.reroll, 1);
  assert.equal(merged.meta.unlockedSectorIndex, 4);
  assert.equal(merged.meta.clearedSectors.length, 3);
  assert.equal(merged.meta.language, 'en');
  assert.equal(merged.meta.ftueFlags?.planet, true);
  assert.equal(merged.meta.ftueFlags?.ult, true);
  assert.equal(merged.meta.ftueFlags?.dash, true);
});

test('SECTOR_BIOMES provides distinct palettes per sector and normalizeLanguage supports ES/EN', () => {
  const bgs = new Set([1, 2, 3, 4, 5].map((i) => Logic.SECTOR_BIOMES[i].bg));
  assert.equal(bgs.size, 5, 'Each of the 5 sectors should have a distinct cosmic background tint');
  assert.ok(Logic.SECTOR_BIOMES.infinite && Logic.SECTOR_BIOMES.daily);

  assert.equal(Logic.normalizeLanguage('en-US'), 'en');
  assert.equal(Logic.normalizeLanguage('en_GB'), 'en');
  assert.equal(Logic.normalizeLanguage('es-ES'), 'es');
  assert.equal(Logic.normalizeLanguage('fr-FR'), 'es');
  assert.equal(Logic.normalizeLanguage(null), 'es');
});

test('Combo & Overdrive streak scales multipliers, triggers Overdrive at 15 no-damage kills, and decays cleanly', () => {
  let combo = Logic.createInitialComboState();
  let odCount = 0;
  for (let i = 0; i < 15; i++) {
    const r = Logic.registerComboKill(combo);
    combo = r.state;
    if (r.triggeredOverdrive) odCount++;
  }
  assert.equal(combo.count, 15);
  assert.equal(combo.multiplier, 3);
  assert.equal(odCount, 1);
  assert.ok(combo.overdriveTimer > 5.0);

  // Damage halves combo count and resets no-damage streak
  const hit = Logic.resetComboOnDamage(combo);
  assert.equal(hit.count, 7);
  assert.equal(hit.noDamageStreak, 0);

  // Full decay resets count and multiplier
  const decayed = Logic.stepComboState(Logic.stepComboState(hit, 7.0), 4.0);
  assert.equal(decayed.count, 0);
  assert.equal(decayed.multiplier, 1);
});

test('Chest Roulette rolls 1/3/5 tiers deterministically and prioritizes ready Golden Evolutions', () => {
  const single = Logic.rollChestRoulette({}, {}, () => 0.2, 'es');
  assert.equal(single.count, 1);
  assert.equal(single.tier, 'single');
  assert.equal(single.rewards.length, 1);

  const triple = Logic.rollChestRoulette({ mobility_magnet: 3, blast_crit: 3 }, {}, () => 0.65, 'en');
  assert.equal(triple.count, 3);
  assert.equal(triple.tier, 'triple');
  assert.equal(triple.rewards[0].id, 'evo_singularity');
  assert.equal(triple.rewards[0].isEvolution, true);

  const jackpot = Logic.rollChestRoulette({}, {}, () => 0.94, 'es');
  assert.equal(jackpot.count, 5);
  assert.equal(jackpot.tier, 'jackpot');
  assert.equal(jackpot.rewards.length, 5);
});

test('Escort Drone upgrade and Singularity / Cryo-Aegis Golden Evolutions unlock and apply stats', () => {
  let stats = Logic.createInitialPlayerStats();
  const dr = Logic.applyUpgrade(stats, {}, 'escort_drone', {});
  assert.equal(dr.stats.droneLevel, 1);
  assert.ok((dr.stats.droneDamage || 0) >= 16);

  assert.equal(Logic.getAvailableEvolutions({ mobility_magnet: 2, blast_crit: 2 }, {}).length, 0);
  const singEvos = Logic.getAvailableEvolutions({ mobility_magnet: 3, blast_crit: 3 }, {});
  assert.ok(singEvos.some((e) => e.id === 'evo_singularity'));
  const appliedSing = Logic.applyUpgrade(dr.stats, { mobility_magnet: 3, blast_crit: 3 }, 'evo_singularity', {});
  assert.equal(appliedSing.stats.evoSingularity, true);

  const cryoEvos = Logic.getAvailableEvolutions({ escort_drone: 3, orbitals: 3 }, {});
  assert.ok(cryoEvos.some((e) => e.id === 'evo_cryo_aegis'));
  const appliedCryo = Logic.applyUpgrade(appliedSing.stats, { escort_drone: 3, orbitals: 3 }, 'evo_cryo_aegis', {});
  assert.equal(appliedCryo.stats.evoCryoAegis, true);
});

test('Risk Modifiers multiply Stellar Credits and adjust run stats accurately', () => {
  const rm = Logic.evaluateRiskModifiers(['swarm_surge', 'no_heal', 'glass_cannon']);
  assert.equal(rm.ids.length, 3);
  assert.equal(rm.creditMultiplier, 2.1);
  assert.equal(rm.noHeal, true);
  assert.ok(rm.enemyCountMult >= 1.4);
  assert.ok(rm.damageMult >= 1.3);

  const meta = Logic.parseMetaState(JSON.stringify({ riskModifiers: ['no_heal', 'glass_cannon'], selectedMode: 'campaign' }));
  const base = Logic.createInitialPlayerStats();
  const modStats = Logic.applyMetaToStats(base, meta);
  assert.equal(modStats.noHealActive, true);
  assert.equal(modStats.hpRegen, 0);
  assert.ok(modStats.maxHp < base.maxHp);
  assert.ok(modStats.damage > base.damage);

  const baseCr = Logic.calculateRunCredits({ kills: 40, time: 120, riskCreditMultiplier: 1 });
  const boostedCr = Logic.calculateRunCredits({ kills: 40, time: 120, riskCreditMultiplier: rm.creditMultiplier });
  assert.ok(boostedCr >= Math.round(baseCr * 2));
});

test('Unlockable Neon Skins grant achievements and override ship palette cleanly', () => {
  const def = Logic.parseMetaState(null);
  assert.deepEqual([...(def.unlockedSkins || [])], ['default']);

  const res = Logic.evaluateSkinUnlocks(def, {
    victory: true,
    overdriveActivations: 1,
    slingshots: 3,
    planetOverloads: 0,
    perfectDodges: 0,
    maxCombo: 22
  });
  assert.equal(res.newlyUnlocked.length, 3);
  assert.ok(res.meta.unlockedSkins?.includes('solar_gold'));
  assert.ok(res.meta.unlockedSkins?.includes('crimson_phantom'));
  assert.ok(res.meta.unlockedSkins?.includes('emerald_void'));

  const baseShip = { primaryColor: '#00f0ff', secondaryColor: '#38bdf8', engineColor: '#ff2e7e' };
  const goldShip = Logic.getEffectiveShipPalette(baseShip, 'solar_gold');
  assert.equal(goldShip.primaryColor, '#ffd166');
});

test('Weapon Damage Report sorts contributors with accurate percentages in ES and EN', () => {
  const reportEs = Logic.buildDamageReport({ main: 500, evo_tesla_ring: 1200, drone: 300 }, 'es');
  assert.equal(reportEs.length, 3);
  assert.equal(reportEs[0].id, 'evo_tesla_ring');
  assert.equal(reportEs[0].pct, 60);
  assert.equal(reportEs[0].label, 'Anillo Tesla');

  const reportEn = Logic.buildDamageReport({ main: 500, evo_tesla_ring: 1200, drone: 300 }, 'en');
  assert.equal(reportEn[0].label, 'Tesla Ring');
  assert.equal(reportEn[2].label, 'Escort Drone');
});

test('1-Hand Smart Assist auto-dashes perpendicular to imminent bullets and fires optimal Ultimates', () => {
  // Bullet moving straight right (+X) toward player at (0,0) from (-28, 0)
  const dodge = Logic.evaluateOneHandAssist({ x: 0, y: 0 }, [{ x: -28, y: 0, vx: 180, vy: 0 }], [], true, { charges: 0 });
  assert.equal(dodge.shouldDash, true);
  assert.ok(Math.abs(dodge.dashDirY) > 0.9, 'Should dash perpendicular to incoming bullet');

  // Surrounded by enemies with 2 charges -> triggers Storm
  const foes = Array.from({ length: 7 }, (_, i) => ({ x: 40 + i * 8, y: 20, type: 'swarmer' }));
  const ult = Logic.evaluateOneHandAssist({ x: 0, y: 0 }, [], foes, false, { charges: 2 });
  assert.equal(ult.triggerUltId, 'storm');
});

test('Orbital Empire mines, energy factor, and offline production tick accurately up to cap', () => {
  const t0 = 1_700_000_000_000;
  const emp = Logic.createDefaultEmpireState(t0);
  const energyOk = Logic.getEmpireEnergy(emp);
  assert.equal(energyOk.factor, 1);

  // Underpowering colony reduces production factor below 1
  const starved = Logic.createDefaultEmpireState(t0);
  starved.buildings.metal_mine = 5;
  starved.buildings.crystal_mine = 5;
  starved.buildings.solar_plant = 1;
  const energyLow = Logic.getEmpireEnergy(starved);
  assert.ok(energyLow.factor < 1 && energyLow.factor >= 0.35);

  // 10 minutes offline production yields Metal & Crystal
  const ticked = Logic.tickEmpireProduction(emp, t0 + 10 * 60 * 1000);
  assert.ok(ticked.gained.metal >= 150);
  assert.ok(ticked.gained.crystal >= 100);
  assert.equal(ticked.empire.resources.metal, emp.resources.metal + ticked.gained.metal);
});

test('Orbital Empire Research prerequisites enforce Lab levels and boost player combat stats', () => {
  let meta = Logic.createDefaultMetaState() as MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  meta.empire.resources = { metal: 1000, crystal: 800, deuterium: 400 };

  // Cannot research weapons_tech before building Research Lab lv 1
  const failRes = Logic.upgradeEmpireResearch(meta, 'weapons_tech');
  assert.equal(failRes.ok, false);
  assert.equal(failRes.reason, 'prereq');

  // Build Research Lab -> then research Weapons, Armor, Shields & Impulse Drive
  const labUp = Logic.upgradeEmpireBuilding(meta, 'research_lab');
  assert.equal(labUp.ok, true);
  meta = labUp.meta;

  const wUp = Logic.upgradeEmpireResearch(meta, 'weapons_tech');
  assert.equal(wUp.ok, true);
  meta = wUp.meta;

  const sUp = Logic.upgradeEmpireResearch(meta, 'shield_tech');
  assert.equal(sUp.ok, true);
  meta = sUp.meta;

  const baseStats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), Logic.createDefaultMetaState()) as PlayerStats & { startingShield?: number };
  const techStats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), meta) as PlayerStats & { startingShield?: number };
  assert.ok(techStats.damage > baseStats.damage);
  assert.equal(techStats.startingShield, 18);
});

test('Orbital Empire Fleet building and timed Expeditions reserve busy ships and award outcomes', () => {
  const t0 = 1_700_000_000_000;
  let meta = Logic.createDefaultMetaState() as MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  meta.empire.resources = { metal: 500, crystal: 300, deuterium: 100 };

  const built = Logic.buildEmpireShip(meta, 'cruiser', 1);
  assert.equal(built.ok, true);
  meta = built.meta;
  assert.equal(meta.empire.fleet.cruiser, 1);

  const launch = Logic.launchEmpireExpedition(meta, 60, t0);
  assert.equal(launch.ok, true);
  assert.ok(launch.expedition);
  meta = launch.meta;

  // Busy ships are deducted from available fleet while on expedition
  const avail = Logic.getAvailableFleet(meta.empire);
  assert.equal(avail.cruiser, 0);

  // Claiming before endsAt fails safely
  const earlyClaim = Logic.claimEmpireExpedition(meta, launch.expedition.id, t0 + 10_000, () => 0.1);
  assert.equal(earlyClaim.ok, false);

  // Claiming after endsAt succeeds and frees ships
  const doneClaim = Logic.claimEmpireExpedition(meta, launch.expedition.id, t0 + 65_000, () => 0.1);
  assert.equal(doneClaim.ok, true);
  assert.equal(doneClaim.outcome?.type, 'treasure');
  assert.ok((doneClaim.outcome?.reward.metal || 0) > 40);
  assert.equal(Logic.getAvailableFleet(doneClaim.meta.empire).cruiser, 1);
});

test('Orbital Empire Colony Defenses, Galaxy Spying intel bonus, and Debris Recycling work reliably', () => {
  let meta = Logic.createDefaultMetaState() as MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  meta.empire.resources = { metal: 600, crystal: 400, deuterium: 150 };

  // Build Gauss Cannon defense
  const defRes = Logic.buildEmpireDefense(meta, 'gauss_cannon', 1);
  assert.equal(defRes.ok, true);
  meta = defRes.meta;
  assert.equal(meta.empire.defenses.gauss_cannon, 1);

  // Spy Sector 1 consumes 1 espionage probe and grants +15% tactical damage
  const probesBefore = meta.empire.fleet.espionage_probe;
  const spyRes = Logic.spyGalaxySector(meta, 1);
  assert.equal(spyRes.ok, true);
  meta = spyRes.meta;
  assert.equal(meta.empire.fleet.espionage_probe, probesBefore - 1);
  assert.ok(meta.empire.spiedSectors.includes(1));

  const unspiedStats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), Logic.createDefaultMetaState());
  const spiedStats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), meta);
  assert.ok(spiedStats.damage > unspiedStats.damage);

  // Recycle starter debris field at Sector 1
  const recRes = Logic.recycleGalaxyDebris(meta, 1);
  assert.equal(recRes.ok, true);
  assert.ok((recRes.gained?.metal || 0) >= 45);
  assert.equal(recRes.meta.empire.debrisFields[1], undefined);
});

test('Orbital Empire Run Loot and Cloud Save merging preserve Empire progression', () => {
  const emp = Logic.createDefaultEmpireState();
  const loot = Logic.calculateRunEmpireLoot({
    mode: 'defense',
    sectorIndex: 2,
    kills: 45,
    asteroidsDestroyed: 4,
    bossesKilled: 1,
    planetOverloadCount: 2,
    slingshotCount: 1,
    level: 5,
    victory: true
  }, emp);
  assert.ok(loot.metal >= 100);
  assert.ok(loot.crystal >= 40);
  assert.ok(loot.deuterium >= 30);
  assert.ok(loot.debrisMetal > 0);

  const localMeta = Logic.createDefaultMetaState() as MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  const cloudMeta = Logic.createDefaultMetaState() as MetaState & { empire: ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']> };
  localMeta.empire.buildings.metal_mine = 4;
  cloudMeta.empire.research.weapons_tech = 3;
  cloudMeta.empire.fleet.cruiser = 2;
  const merged = Logic.mergeCloudSave({ updatedAt: 100, meta: localMeta }, { updatedAt: 200, meta: cloudMeta });
  const mEmp = merged.meta.empire as ReturnType<NeonSwarmLogicApi['createDefaultEmpireState']>;
  assert.equal(mEmp.buildings.metal_mine, 4);
  assert.equal(mEmp.research.weapons_tech, 3);
  assert.equal(mEmp.fleet.cruiser, 2);
});

test('High-impact compressed ranks and getUpgradeImpactPreview produce clear build spikes', () => {
  const stats = Logic.createInitialPlayerStats();
  const levels: Record<string, number> = {};

  // Preview for Lv 1 Multishot flags NEW SYSTEM / NUEVA ARMA and shows 1 -> 2
  const preMulti = Logic.getUpgradeImpactPreview('multishot', stats, levels, 'es');
  assert.equal(preMulti.roleKind, 'new');
  assert.ok(preMulti.deltaLabel.includes('1 -> 2'));

  // Multishot Lv 1 -> 2 -> 3 ramps cleanly 1 -> 2 -> 3 -> 4 projectiles
  let r = Logic.applyUpgrade(stats, levels, 'multishot');
  assert.equal(r.stats.projectileCount, 2);
  r = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'multishot');
  assert.equal(r.stats.projectileCount, 3);
  const preMaxMulti = Logic.getUpgradeImpactPreview('multishot', r.stats, r.upgradeLevels, 'en');
  assert.equal(preMaxMulti.roleKind, 'max');
  assert.ok(preMaxMulti.deltaLabel.includes('3 -> 4'));
  r = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'multishot');
  assert.equal(r.stats.projectileCount, 4);

  // Orbitals Lv 1 -> 2 -> 3 ramps cleanly 0 -> 2 -> 3 -> 4 orbs
  r = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'orbitals');
  assert.equal(r.stats.orbCount, 2);
  r = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'orbitals');
  assert.equal(r.stats.orbCount, 3);
  r = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'orbitals');
  assert.equal(r.stats.orbCount, 4);

  // Ultimate Reactor grants +30 instant Ult energy
  const ultRes = Logic.applyUpgrade(r.stats, r.upgradeLevels, 'ultimate_reactor');
  assert.equal(ultRes.ultEnergyGain, 30);
  assert.ok(ultRes.stats.ultimateChargeRate >= 1.2);

  // Verify magnetRadius and weapon range respect earned combat caps
  let capMeta = Logic.createDefaultMetaState();
  capMeta.upgrades.magnet = 5;
  let capStats = Logic.applyMetaToStats(Logic.createInitialPlayerStats(), capMeta);
  let capLevels: Record<string, number> = {};
  for (let i = 0; i < 3; i++) {
    const a = Logic.applyUpgrade(capStats, capLevels, 'mobility_magnet');
    capStats = a.stats;
    capLevels = a.upgradeLevels;
    const d = Logic.applyUpgrade(capStats, capLevels, 'escort_drone');
    capStats = d.stats;
    capLevels = d.upgradeLevels;
  }
  for (let i = 0; i < 4; i++) {
    const f = Logic.applyUpgrade(capStats, capLevels, 'fire_rate');
    capStats = f.stats;
    capLevels = f.upgradeLevels;
    const p = Logic.applyUpgrade(capStats, capLevels, 'plasma_power');
    capStats = p.stats;
    capLevels = p.upgradeLevels;
  }
  const evoBeam = Logic.applyUpgrade(capStats, capLevels, 'evo_hyper_beam', {});
  capStats = evoBeam.stats;
  assert.ok(capStats.magnetRadius <= 165, `Expected magnetRadius <= 165, got ${capStats.magnetRadius}`);
  assert.ok(capStats.range <= 285, `Expected range <= 285, got ${capStats.range}`);
});

test('Orbital Empire tutorial covers all 5 tabs in ES/EN and persists completion flag', () => {
  const steps = Logic.EMPIRE_TUTORIAL_STEPS;
  assert.equal(steps.length, 5);
  assert.deepEqual(
    Array.from(steps, (s) => s.tab),
    ['colony', 'research', 'fleet', 'defense', 'galaxy']
  );
  for (const s of steps) {
    assert.ok(s.titleEs.length > 5 && s.titleEn.length > 5);
    assert.ok(s.bodyEs.length > 20 && s.bodyEn.length > 20);
    assert.ok(s.tipEs.length > 10 && s.tipEn.length > 10);
  }

  const defMeta = Logic.createDefaultMetaState();
  assert.equal(defMeta.ftueFlags?.empireTutorial, false);

  const saved = Logic.parseMetaState(JSON.stringify({
    ...defMeta,
    ftueFlags: { planet: false, ult: false, dash: false, empireTutorial: true }
  }));
  assert.equal(saved.ftueFlags?.empireTutorial, true);

  const merged = Logic.mergeCloudSave(
    { updatedAt: 100, meta: defMeta },
    { updatedAt: 200, meta: saved }
  );
  assert.equal(merged.meta.ftueFlags?.empireTutorial, true);
});

test('Audio volume settings preserve 0%, clamp invalid values, and merge newest cloud preference', () => {
  const def = Logic.createDefaultMetaState();
  assert.equal(def.musicVolume, 0.75);
  assert.equal(def.sfxVolume, 0.85);

  const parsedZero = Logic.parseMetaState(JSON.stringify({ musicVolume: 0, sfxVolume: 1.8 }));
  assert.equal(parsedZero.musicVolume, 0, '0 volume must stay 0 rather than falling back to default');
  assert.equal(parsedZero.sfxVolume, 1, 'Volume above 1 must clamp to 1');

  const parsedNeg = Logic.parseMetaState(JSON.stringify({ musicVolume: -0.4, sfxVolume: 'bad' }));
  assert.equal(parsedNeg.musicVolume, 0);
  assert.equal(parsedNeg.sfxVolume, 0.85);

  const merged = Logic.mergeCloudSave(
    { updatedAt: 100, meta: { ...def, musicVolume: 0.9, sfxVolume: 0.9 } },
    { updatedAt: 250, meta: { ...def, musicVolume: 0, sfxVolume: 0.45 } }
  );
  assert.equal(merged.meta.musicVolume, 0);
  assert.equal(merged.meta.sfxVolume, 0.45);
});

test('recordRunHistory caps at 5 newest entries and mergeCloudSave deduplicates run histories', () => {
  let meta = Logic.createDefaultMetaState();
  for (let i = 1; i <= 7; i++) {
    meta = Logic.recordRunHistory(meta, {
      ts: i * 1000,
      mode: i % 2 === 0 ? 'defense' : 'campaign',
      sectorIndex: 2,
      victory: i === 7,
      shipId: 'spectre',
      time: 60 + i,
      kills: 20 * i,
      level: 4,
      wave: 3,
      score: 1000 * i,
      topWeapons: ['W1', 'W2', 'W3', 'W4']
    });
  }
  const hist = meta.runHistory || [];
  assert.equal(hist.length, 5);
  assert.equal(hist[0].ts, 7000);
  assert.equal(hist[0].victory, true);
  assert.equal(hist[0].topWeapons.length, 3, 'topWeapons should cap at 3 entries');
  assert.equal(hist[4].ts, 3000);

  const other = Logic.recordRunHistory(Logic.createDefaultMetaState(), {
    ts: 9000,
    mode: 'infinite',
    sectorIndex: 1,
    victory: false,
    shipId: 'aegis',
    time: 210,
    kills: 180,
    level: 9,
    wave: 8,
    score: 9500,
    topWeapons: ['Anillo Tesla']
  });
  // Include a duplicate of ts=7000 to verify deduplication
  const otherDup = Logic.recordRunHistory(other, hist[0]);
  const merged = Logic.mergeCloudSave({ updatedAt: 100, meta }, { updatedAt: 200, meta: otherDup });
  const mHist = merged.meta.runHistory || [];
  assert.equal(mHist.length, 5);
  assert.equal(mHist[0].ts, 9000);
  assert.equal(mHist.filter((h) => h.ts === 7000).length, 1);
});

test('getBuildSummary and getEvolutionCodex map upgrades, ready/owned states, and plasma_power synergy', () => {
  const levels = { fire_rate: 2, plasma_power: 2, orbitals: 1 };
  const owned = { evo_hyper_beam: true };

  const sumEs = Logic.getBuildSummary(levels, owned, 'es');
  assert.equal(sumEs.upgrades.length, 3);
  assert.equal(sumEs.evolutions.length, 1);
  assert.equal(sumEs.evolutions[0].id, 'evo_hyper_beam');

  const codexEn = Logic.getEvolutionCodex({ orbitals: 3, ultimate_reactor: 3, fire_rate: 3, plasma_power: 3 }, owned, 'en');
  assert.equal(codexEn.length, Logic.EVOLUTION_CATALOG.length);

  const tesla = codexEn.find((e) => e.id === 'evo_tesla_ring');
  assert.ok(tesla);
  assert.equal(tesla.owned, false);
  assert.equal(tesla.ready, true);
  assert.equal(tesla.requirements.every((r) => r.met), true);

  const hyper = codexEn.find((e) => e.id === 'evo_hyper_beam');
  assert.ok(hyper);
  assert.equal(hyper.owned, true);
  assert.equal(hyper.ready, false);
  const plasmaReq = hyper.requirements.find((r) => r.id === 'plasma_power');
  assert.ok(plasmaReq, 'damage_range requirement must map cleanly to plasma_power');
  assert.equal(plasmaReq.name, 'Plasma Overcharge');
  assert.equal(plasmaReq.current, 3);
  assert.equal(plasmaReq.met, true);
});

interface NeonSwarmFxApi {
  parseCssColor(col: string): [number, number, number];
  createSpaceTimeGrid(cols?: number, rows?: number): {
    ox: Float32Array;
    oy: Float32Array;
    applyImpulse(wx: number, wy: number, radius: number, force: number): void;
    update(dt: number, camX: number, camY: number, viewW: number, viewH: number, wells: Array<{ x: number; y: number; radius: number; strength: number }>, beat: number): void;
    reset(): void;
  };
  createFracturePool(maxShards?: number): {
    spawn(x: number, y: number, radius: number, color: string, count: number, baseAngle: number, isHeavy?: boolean): void;
    update(dt: number, wells: Array<{ x: number; y: number; auraRadius?: number }>, sings: Array<{ x: number; y: number; radius?: number }>): void;
    getActiveCount(): number;
    reset(): void;
  };
  createCompositor(hostEl: unknown, srcCanvas: unknown): {
    isActive(): boolean;
    getStatus(): { backend: string; quality: string; effectiveTier: string };
    setQuality(mode: string): void;
    renderFrame(frame: Record<string, unknown>): boolean;
  };
}

function loadFxModule(): NeonSwarmFxApi {
  const fxPath = path.resolve(process.cwd(), 'src/game/fx.js');
  const code = fs.readFileSync(fxPath, 'utf8');
  const sandbox: Record<string, unknown> = {
    Math,
    Float32Array,
    Map,
    Promise,
    Number,
    String,
    Boolean,
    Array,
    Object,
    isFinite,
    isNaN,
    parseInt
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox);
  assert.ok(sandbox.NeonSwarmFX, 'Expected NeonSwarmFX to be attached to globalThis');
  return sandbox.NeonSwarmFX as NeonSwarmFxApi;
}

test('Graphics quality settings normalize invalid inputs and merge newest cloud preference', () => {
  const def = Logic.createDefaultMetaState();
  assert.equal(def.gfxQuality, 'auto');
  assert.equal(Logic.normalizeGfxQuality('ultra'), 'ultra');
  assert.equal(Logic.normalizeGfxQuality('classic'), 'classic');
  assert.equal(Logic.normalizeGfxQuality('bogus'), 'auto');

  const parsedBad = Logic.parseMetaState(JSON.stringify({ gfxQuality: 'extreme' }));
  assert.equal(parsedBad.gfxQuality, 'auto');
  const parsedHigh = Logic.parseMetaState(JSON.stringify({ gfxQuality: 'high' }));
  assert.equal(parsedHigh.gfxQuality, 'high');

  const merged = Logic.mergeCloudSave(
    { updatedAt: 100, meta: { ...def, gfxQuality: 'high' } },
    { updatedAt: 250, meta: { ...def, gfxQuality: 'ultra' } }
  );
  assert.equal(merged.meta.gfxQuality, 'ultra');
});

test('NeonSwarmFX space-time grid, fracture pool, and compositor fallback stay finite and safe', () => {
  const FX = loadFxModule();
  const rgb = FX.parseCssColor('#22e8ff');
  assert.equal(rgb.length, 3);
  assert.ok(rgb[2] > 0.9);

  const grid = FX.createSpaceTimeGrid(9, 14);
  grid.applyImpulse(0, 0, 140, 260);
  grid.update(0.016, 0, 0, 390, 693, [{ x: 40, y: 20, radius: 140, strength: 680 }], 0.8);
  let nonZero = 0;
  for (let i = 0; i < grid.ox.length; i++) {
    assert.ok(Number.isFinite(grid.ox[i]) && Number.isFinite(grid.oy[i]));
    assert.ok(Math.abs(grid.ox[i]) <= 34.1 && Math.abs(grid.oy[i]) <= 34.1);
    if (Math.abs(grid.ox[i]) + Math.abs(grid.oy[i]) > 0.01) nonZero++;
  }
  assert.ok(nonZero > 0, 'Grid impulses/wells must deform elastic lattice');

  const fractures = FX.createFracturePool(32);
  fractures.spawn(50, 50, 16, '#ffd166', 6, 0, true);
  assert.equal(fractures.getActiveCount(), 6);
  fractures.update(0.016, [{ x: 0, y: 0, auraRadius: 150 }], [{ x: 10, y: 10, radius: 90 }]);
  assert.equal(fractures.getActiveCount(), 6);
  for (let t = 0; t < 20; t++) {
    fractures.update(0.05, [], []);
  }
  assert.equal(fractures.getActiveCount(), 0, 'Fractures must expire cleanly after maxLife');

  const comp = FX.createCompositor(null, null);
  assert.equal(comp.isActive(), false);
  assert.equal(comp.getStatus().backend, 'canvas2d');
  assert.equal(comp.renderFrame({}), false);
});







