(function (root) {
  'use strict';

  const STORAGE_KEY = 'neon_swarm_survivor_best_v1';

  const UPGRADE_CATALOG = [
    {
      id: 'fire_rate',
      name: 'Cadencia Turbo',
      nameEn: 'Turbo Cadence',
      color: '#00f0ff',
      maxLevel: 4,
      icon: 'bolt',
      describe: function (nextLv) {
        return nextLv === 4
          ? '+18% cadencia, +7% velocidad de bala y +1 perforación'
          : '+18% velocidad de disparo automático y +7% velocidad de proyectil';
      },
      describeEn: function (nextLv) {
        return nextLv === 4
          ? '+18% auto-fire rate, +7% bolt speed & +1 projectile pierce'
          : '+18% automatic fire rate & +7% projectile velocity';
      },
      apply: function (stats, nextLv) {
        stats.fireRate = Number((stats.fireRate * 1.18).toFixed(3));
        stats.projectileSpeed = Math.round(stats.projectileSpeed * 1.07);
        if (nextLv === 4) {
          stats.pierceCount = (stats.pierceCount || 0) + 1;
        }
      }
    },
    {
      id: 'multishot',
      name: 'Disparo Múltiple',
      nameEn: 'Multishot',
      color: '#38bdf8',
      maxLevel: 3,
      icon: 'spread',
      describe: function () {
        return '+1 proyectil por ráfaga con dispersión táctica';
      },
      describeEn: function () {
        return '+1 projectile per volley with tactical spread';
      },
      apply: function (stats) {
        stats.projectileCount += 1;
        stats.spreadAngle = Math.min(0.68, 0.14 + (stats.projectileCount - 1) * 0.088);
      }
    },
    {
      id: 'orbitals',
      name: 'Orbes Orbitales',
      nameEn: 'Orbital Orbs',
      color: '#c06cff',
      maxLevel: 3,
      icon: 'orbit',
      describe: function (nextLv) {
        if (nextLv === 1) return 'Invoca 2 orbes defensivos que pulverizan enemigos cercanos';
        if (nextLv === 2) return '+1 orbe orbital (3), +18% daño y rotación acelerada';
        return '+1 orbe orbital (4), +18% daño y órbita expandida';
      },
      describeEn: function (nextLv) {
        if (nextLv === 1) return 'Summons 2 defensive orbs that shred nearby enemies';
        if (nextLv === 2) return '+1 orbital orb (3), +18% orb damage & faster rotation';
        return '+1 orbital orb (4), +18% orb damage & expanded orbit ring';
      },
      apply: function (stats, nextLv) {
        stats.orbCount = nextLv === 1 ? 2 : stats.orbCount + 1;
        stats.orbDamage = Math.round(stats.orbDamage * (nextLv === 1 ? 1.1 : 1.18));
        stats.orbSpeed = Number((stats.orbSpeed * (nextLv === 1 ? 1 : 1.10)).toFixed(3));
        if (nextLv === 3) {
          stats.orbRadius = Math.round((stats.orbRadius || 56) + 10);
        }
      }
    },
    {
      id: 'blast_crit',
      name: 'Núcleo Explosivo',
      nameEn: 'Explosive Core',
      color: '#ffaa22',
      maxLevel: 3,
      icon: 'blast',
      describe: function (nextLv) {
        return nextLv === 1
          ? 'Impactos detonan en área (46px), +10% crítico y +0.15x daño crítico'
          : '+14px radio explosivo, +8% crítico y +0.15x daño crítico';
      },
      describeEn: function (nextLv) {
        return nextLv === 1
          ? 'Hits trigger a 46px blast wave, +10% crit & +0.15x crit damage'
          : '+14px blast radius, +8% crit & +0.15x crit damage';
      },
      apply: function (stats, nextLv) {
        stats.explosionRadius = nextLv === 1 ? 46 : stats.explosionRadius + 14;
        stats.critChance = Math.min(0.55, Number((stats.critChance + (nextLv === 1 ? 0.10 : 0.08)).toFixed(3)));
        stats.critMultiplier = Number((stats.critMultiplier + 0.15).toFixed(2));
      }
    },
    {
      id: 'mobility_magnet',
      name: 'Propulsores e Imán',
      nameEn: 'Thrusters & Magnet',
      color: '#8cff24',
      maxLevel: 3,
      icon: 'magnet',
      describe: function () { return '+14% velocidad, +22% imán y -14% recarga de Dash'; },
      describeEn: function () { return '+14% move speed, +22% crystal magnet & -14% Dash cooldown'; },
      apply: function (stats) {
        stats.moveSpeed = Math.round(stats.moveSpeed * 1.14);
        stats.magnetRadius = Math.min(160, Math.round(stats.magnetRadius * 1.22));
        stats.dashCooldown = Math.max(1.1, Number(((stats.dashCooldown || 2.35) * 0.86).toFixed(2)));
      }
    },
    {
      id: 'plasma_power',
      name: 'Sobrecarga Plasma',
      nameEn: 'Plasma Overcharge',
      color: '#ff2e7e',
      maxLevel: 4,
      icon: 'power',
      describe: function (nextLv) {
        return nextLv === 4
          ? '+22% daño de proyectil, +7% alcance y +1 perforación'
          : '+22% daño de proyectil y +7% alcance de fijación';
      },
      describeEn: function (nextLv) {
        return nextLv === 4
          ? '+22% projectile damage, +7% range & +1 pierce'
          : '+22% projectile damage and +7% targeting range';
      },
      apply: function (stats, nextLv) {
        stats.damage = Math.round(stats.damage * 1.22);
        stats.range = Math.min(280, Math.round(stats.range * 1.07));
        if (nextLv === 4) {
          stats.pierceCount = (stats.pierceCount || 0) + 1;
        }
      }
    },
    {
      id: 'hull_regen',
      name: 'Blindaje Nano',
      nameEn: 'Nano Armor',
      color: '#22e58b',
      maxLevel: 3,
      icon: 'shield',
      describe: function () { return '+45 HP máx, cura 35% HP, +1.2 HP/s y +30 Escudo Orbital'; },
      describeEn: function () { return '+45 max HP, heals 35% HP, +1.2 HP/s & +30 Orbital Shield'; },
      apply: function (stats) {
        stats.maxHp += 45;
        stats.hpRegen = Number((stats.hpRegen + 1.2).toFixed(2));
        return { healAmount: Math.round(stats.maxHp * 0.35), shieldGain: 30 };
      }
    },
    {
      id: 'ultimate_reactor',
      name: 'Reactor Ultimate',
      nameEn: 'Ultimate Reactor',
      color: '#ff9e2c',
      maxLevel: 3,
      icon: 'bolt',
      describe: function () { return '+24% carga y +22% daño Ultimate (+30% energía ya)'; },
      describeEn: function () { return '+24% charge rate, +22% Ultimate damage (+30% energy now)'; },
      apply: function (stats) {
        stats.ultimateChargeRate = Number((stats.ultimateChargeRate * 1.24).toFixed(3));
        stats.ultimatePower = Number((stats.ultimatePower * 1.22).toFixed(3));
        return { ultEnergyGain: 30 };
      }
    },
    {
      id: 'escort_drone',
      name: 'Dron Escolta',
      nameEn: 'Escort Drone',
      color: '#38f8d4',
      maxLevel: 3,
      icon: 'drone',
      describe: function (nextLv) {
        if (nextLv === 1) return 'Despliega un dron aliado 3D con láser táctico y recolector';
        if (nextLv === 2) return '+38% daño láser del dron y cadencia acelerada';
        return '+38% daño láser, cadencia rápida y +12% radio de imán';
      },
      describeEn: function (nextLv) {
        if (nextLv === 1) return 'Deploys a 3D ally drone with tactical laser & gem sweep';
        if (nextLv === 2) return '+38% drone laser damage & accelerated lock-on fire';
        return '+38% laser damage, rapid fire & +12% crystal magnet';
      },
      apply: function (stats, nextLv) {
        stats.droneLevel = nextLv;
        stats.droneDamage = nextLv === 1 ? 16 : Math.round(stats.droneDamage * 1.38);
        stats.droneFireRate = Number((1.3 + (nextLv - 1) * 0.4).toFixed(2));
        if (nextLv === 3) {
          stats.magnetRadius = Math.min(165, Math.round(stats.magnetRadius * 1.12));
        }
      }
    }
  ];

  const EVOLUTION_CATALOG = [
    {
      id: 'evo_tesla_ring',
      name: 'Anillo Tesla',
      nameEn: 'Tesla Ring',
      shortTag: 'EVOLUCIÓN DORADA',
      requires: ['orbitals', 'ultimate_reactor'],
      minLevel: 3,
      color: '#ffd166',
      icon: 'tesla',
      description: 'Arcos eléctricos constantes entre tus orbes orbitales (+1 orbe y +20% daño orbital)',
      descriptionEn: 'Constant lightning arcs between your orbital orbs (+1 orb & +20% orb damage)'
    },
    {
      id: 'evo_cluster_rain',
      name: 'Lluvia de Racimo',
      nameEn: 'Cluster Rain',
      shortTag: 'EVOLUCIÓN DORADA',
      requires: ['multishot', 'blast_crit'],
      minLevel: 3,
      color: '#ffd166',
      icon: 'cluster',
      description: 'Tus disparos se transforman en misiles dorados que fragmentan 3 micro-bombas explosivas',
      descriptionEn: 'Shots transform into golden missiles that split into 3 explosive micro-bombs'
    },
    {
      id: 'evo_hyper_beam',
      name: 'Cañón Hiper-Haz',
      nameEn: 'Hyper-Beam Cannon',
      shortTag: 'EVOLUCIÓN DORADA',
      requires: ['fire_rate', 'damage_range'],
      minLevel: 3,
      color: '#ffd166',
      icon: 'hyperbeam',
      description: 'Disparo principal convertido en rayo perforante continuo que atraviesa filas enemigas',
      descriptionEn: 'Primary weapon becomes a piercing rail beam that slices straight through enemy rows'
    },
    {
      id: 'evo_singularity',
      name: 'Vórtice Singularidad',
      nameEn: 'Singularity Vortex',
      shortTag: 'EVOLUCIÓN DORADA',
      requires: ['mobility_magnet', 'blast_crit'],
      minLevel: 3,
      color: '#d896ff',
      icon: 'singularity',
      description: 'Explosiones abren micro-agujeros negros que atraen y aplastan al enjambre cercano',
      descriptionEn: 'Blasts open mini black holes that pull in and crush nearby swarm enemies'
    },
    {
      id: 'evo_cryo_aegis',
      name: 'Escudo Criogénico',
      nameEn: 'Cryo-Aegis Drone',
      shortTag: 'EVOLUCIÓN DORADA',
      requires: ['escort_drone', 'orbitals'],
      minLevel: 3,
      color: '#7ef3ff',
      icon: 'cryoshield',
      description: 'Barrera glacial recargable que bloquea 1 golpe y congela atacantes + doble láser criogénico',
      descriptionEn: 'Recharging frost barrier blocks 1 hit & freezes attackers + twin cryo drone lasers'
    }
  ];

  function createInitialPlayerStats() {
    return {
      maxHp: 100,
      hpRegen: 0.4,
      moveSpeed: 158,
      fireRate: 2.15, // shots per second
      damage: 20,
      range: 210,
      projectileSpeed: 490,
      projectileCount: 1,
      spreadAngle: 0.14,
      magnetRadius: 72,
      orbCount: 0,
      orbRadius: 56,
      orbDamage: 18,
      orbSpeed: 3.0,
      droneLevel: 0,
      droneDamage: 16,
      droneFireRate: 1.3,
      explosionRadius: 0,
      critChance: 0.08,
      critMultiplier: 1.85,
      ultimateChargeRate: 1.0,
      ultimatePower: 1.0,
      dashCooldown: 2.35,
      perfectDodgeUltGain: 75,
      planetOverloadDuration: 8.0,
      slingshotBoostMult: 1.0,
      pierceCount: 0,
      evoTeslaRing: false,
      evoClusterRain: false,
      evoHyperBeam: false,
      evoSingularity: false,
      evoCryoAegis: false,
      rerollsLeft: 0,
      shipId: 'vanguard'
    };
  }

  function xpForLevel(level) {
    const lv = Math.max(1, Math.floor(level));
    return Math.round(42 + (lv - 1) * 48 + Math.pow(lv - 1, 1.82) * 24);
  }

  function getUpgradeReqLevel(levels, reqId) {
    if (reqId === 'damage_range' || reqId === 'plasma_power') {
      return Math.max(levels.damage_range || 0, levels.plasma_power || 0);
    }
    return levels[reqId] || 0;
  }

  function getAvailableEvolutions(upgradeLevels, ownedEvolutions) {
    const levels = upgradeLevels || {};
    const owned = ownedEvolutions || {};
    return EVOLUTION_CATALOG.filter(function (evo) {
      if (owned[evo.id]) return false;
      for (let i = 0; i < evo.requires.length; i++) {
        if (getUpgradeReqLevel(levels, evo.requires[i]) < evo.minLevel) return false;
      }
      return true;
    });
  }

  function rollUpgradeChoices(upgradeLevels, rng, ownedEvolutions, lang) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const isEn = lang === 'en';
    const picked = [];

    // If caller passes ownedEvolutions, prioritize 1 eligible Golden Evolution card!
    if (ownedEvolutions && typeof ownedEvolutions === 'object') {
      const readyEvos = getAvailableEvolutions(upgradeLevels, ownedEvolutions);
      if (readyEvos.length > 0) {
        const evo = readyEvos[Math.floor(rand() * readyEvos.length)];
        picked.push({
          id: evo.id,
          name: isEn ? (evo.nameEn || evo.name) : evo.name,
          color: evo.color,
          icon: evo.icon,
          currentLevel: 0,
          nextLevel: 1,
          maxLevel: 1,
          isEvolution: true,
          description: isEn ? (evo.descriptionEn || evo.description) : evo.description
        });
      }
    }

    const pool = UPGRADE_CATALOG.filter(function (u) {
      const cur = upgradeLevels[u.id] || 0;
      return cur < u.maxLevel;
    });

    const shuffled = pool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    const needed = Math.max(0, 3 - picked.length);
    for (let k = 0; k < Math.min(needed, shuffled.length); k++) {
      const u = shuffled[k];
      const cur = upgradeLevels[u.id] || 0;
      const next = cur + 1;
      picked.push({
        id: u.id,
        name: isEn ? (u.nameEn || u.name) : u.name,
        color: u.color,
        icon: u.icon,
        currentLevel: cur,
        nextLevel: next,
        maxLevel: u.maxLevel,
        isEvolution: false,
        description: isEn && u.describeEn ? u.describeEn(next) : u.describe(next)
      });
    }

    // Fallback overclock card if player maxed everything
    while (picked.length < 3) {
      picked.push({
        id: 'overclock_bonus',
        name: isEn ? 'Overclock Pulse' : 'Pulso Sobrecargado',
        color: '#ffd166',
        icon: 'power',
        currentLevel: 0,
        nextLevel: 1,
        maxLevel: 99,
        isEvolution: false,
        description: isEn ? '+15% total damage and restores 30% HP' : '+15% daño total y recupera 30% de salud'
      });
    }
    return picked;
  }

  function applyUpgrade(stats, upgradeLevels, upgradeId, ownedEvolutions) {
    const nextStats = Object.assign({}, stats);
    const nextLevels = Object.assign({}, upgradeLevels);
    const nextEvos = Object.assign({}, ownedEvolutions || {});
    let healAmount = 0;

    if (upgradeId === 'evo_tesla_ring') {
      nextEvos.evo_tesla_ring = true;
      nextStats.evoTeslaRing = true;
      nextStats.orbCount = Math.min(5, Math.max(3, (nextStats.orbCount || 0) + 1));
      nextStats.orbDamage = Math.round((nextStats.orbDamage || 18) * 1.20);
      nextStats.orbSpeed = Number(((nextStats.orbSpeed || 3.0) * 1.15).toFixed(2));
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: Math.round(nextStats.maxHp * 0.15) };
    }
    if (upgradeId === 'evo_cluster_rain') {
      nextEvos.evo_cluster_rain = true;
      nextStats.evoClusterRain = true;
      nextStats.explosionRadius = Math.min(86, Math.max(52, (nextStats.explosionRadius || 46) + 10));
      nextStats.damage = Math.round((nextStats.damage || 20) * 1.10);
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: Math.round(nextStats.maxHp * 0.15) };
    }
    if (upgradeId === 'evo_hyper_beam') {
      nextEvos.evo_hyper_beam = true;
      nextStats.evoHyperBeam = true;
      nextStats.range = Math.min(285, Math.round((nextStats.range || 210) * 1.12));
      nextStats.damage = Math.round((nextStats.damage || 20) * 1.12);
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: Math.round(nextStats.maxHp * 0.15) };
    }
    if (upgradeId === 'evo_singularity') {
      nextEvos.evo_singularity = true;
      nextStats.evoSingularity = true;
      nextStats.explosionRadius = Math.min(90, Math.max(54, (nextStats.explosionRadius || 46) + 12));
      nextStats.magnetRadius = Math.min(170, Math.round((nextStats.magnetRadius || 72) * 1.10));
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: Math.round(nextStats.maxHp * 0.15) };
    }
    if (upgradeId === 'evo_cryo_aegis') {
      nextEvos.evo_cryo_aegis = true;
      nextStats.evoCryoAegis = true;
      nextStats.droneLevel = Math.max(3, nextStats.droneLevel || 0);
      nextStats.droneDamage = Math.round((nextStats.droneDamage || 22) * 1.22);
      nextStats.droneFireRate = Number(((nextStats.droneFireRate || 1.7) * 1.15).toFixed(2));
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: Math.round(nextStats.maxHp * 0.2) };
    }

    if (upgradeId === 'overclock_bonus') {
      nextStats.damage = Math.round(nextStats.damage * 1.15);
      healAmount = Math.round(nextStats.maxHp * 0.30);
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: healAmount };
    }

    const item = UPGRADE_CATALOG.find(function (u) { return u.id === upgradeId; });
    if (!item) {
      return { stats: nextStats, upgradeLevels: nextLevels, ownedEvolutions: nextEvos, healAmount: 0 };
    }
    const nextLv = (nextLevels[upgradeId] || 0) + 1;
    nextLevels[upgradeId] = nextLv;
    let shieldGain = 0;
    let ultEnergyGain = 0;
    const applyOut = item.apply(nextStats, nextLv);
    if (typeof applyOut === 'number' && applyOut > 0) {
      healAmount = applyOut;
    } else if (applyOut && typeof applyOut === 'object') {
      if (applyOut.healAmount > 0) healAmount = applyOut.healAmount;
      if (applyOut.shieldGain > 0) shieldGain = applyOut.shieldGain;
      if (applyOut.ultEnergyGain > 0) ultEnergyGain = applyOut.ultEnergyGain;
    }
    return {
      stats: nextStats,
      upgradeLevels: nextLevels,
      ownedEvolutions: nextEvos,
      healAmount: healAmount,
      shieldGain: shieldGain,
      ultEnergyGain: ultEnergyGain
    };
  }

  function getWaveProfile(elapsedSec) {
    const t = Math.max(0, elapsedSec);
    const waveNumber = Math.floor(t / 25) + 1;
    // Opening seconds remain readable, then ramp pressure steadily across spawn rate, density, hp & speed
    const difficulty = t / 60;
    const spawnInterval = Math.max(0.20, 1.22 - difficulty * 0.42);
    const maxEnemies = Math.min(92, Math.round(16 + t * 0.52));
    const hpScale = 1 + difficulty * 1.05 + Math.pow(difficulty, 1.55) * 0.65;
    const speedScale = Math.min(1.72, 1 + difficulty * 0.18);

    // Archetype weights unlock cleanly over time
    const wSwarmer = Math.max(0.26, 0.80 - difficulty * 0.16);
    const wTank = t < 12 ? 0.08 : Math.min(0.28, 0.15 + difficulty * 0.06);
    const wShooter = t < 20 ? 0 : Math.min(0.28, 0.12 + (t - 20) * 0.003);
    const wCharger = t < 40 ? 0 : Math.min(0.26, 0.10 + (t - 40) * 0.003);
    const total = wSwarmer + wTank + wShooter + wCharger;

    return {
      waveNumber: waveNumber,
      spawnInterval: Number(spawnInterval.toFixed(3)),
      maxEnemies: maxEnemies,
      hpScale: Number(hpScale.toFixed(3)),
      speedScale: Number(speedScale.toFixed(3)),
      weights: {
        swarmer: wSwarmer / total,
        tank: wTank / total,
        shooter: wShooter / total,
        charger: wCharger / total
      }
    };
  }

  function pickEnemyArchetype(weights, rng) {
    const r = (typeof rng === 'function' ? rng : Math.random)();
    let acc = weights.swarmer;
    if (r < acc) return 'swarmer';
    acc += weights.tank;
    if (r < acc) return 'tank';
    acc += weights.shooter;
    if (r < acc) return 'shooter';
    return 'charger';
  }

  function findPriorityTarget(player, enemies, range) {
    const maxDistSq = range * range;
    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.hp <= 0) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > maxDistSq) continue;
      const dist = Math.sqrt(distSq);
      // Slight priority boost for immediate close threats and charging/shooting dangers
      let weight = dist;
      if (e.type === 'charger' && e.aiState === 'telegraph') weight *= 0.78;
      if (e.type === 'shooter' && e.aiState === 'telegraph') weight *= 0.85;
      if (dist < 72) weight *= 0.72;
      if (weight < bestScore) {
        bestScore = weight;
        best = e;
      }
    }
    return best;
  }

  function computeHitDamage(baseDamage, critChance, critMultiplier, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const isCrit = rand() < critChance;
    const variance = 0.92 + rand() * 0.16;
    const raw = baseDamage * variance * (isCrit ? critMultiplier : 1);
    return {
      damage: Math.max(1, Math.round(raw)),
      isCrit: isCrit
    };
  }

  function computeEnemySteering(enemy, player, timeSec) {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;
    // Perpendicular tangent vector for flanking / kiting
    const px = -ny * (enemy.flankSign || 1);
    const py = nx * (enemy.flankSign || 1);

    if (enemy.type === 'swarmer') {
      // Agile flanking weave: curves around player until closing in for the pinch
      const weave = dist > 75 ? Math.sin(timeSec * 3.1 + enemy.seed) * 0.58 + 0.22 : 0.08;
      const sx = nx + px * weave;
      const sy = ny + py * weave;
      const len = Math.hypot(sx, sy) || 1;
      return { vx: (sx / len) * enemy.speed, vy: (sy / len) * enemy.speed };
    }

    if (enemy.type === 'tank') {
      // Heavy steady relentless march
      return { vx: nx * enemy.speed, vy: ny * enemy.speed };
    }

    if (enemy.type === 'shooter') {
      // Midrange kiter: advances if too far, retreats if too close, strafes in sweet spot
      if (enemy.aiState === 'telegraph') {
        return { vx: px * enemy.speed * 0.25, vy: py * enemy.speed * 0.25 };
      }
      let radial = 0;
      if (dist > 205) radial = 0.95;
      else if (dist < 135) radial = -0.82;
      const sx = nx * radial + px * 0.78;
      const sy = ny * radial + py * 0.78;
      const len = Math.hypot(sx, sy) || 1;
      return { vx: (sx / len) * enemy.speed, vy: (sy / len) * enemy.speed };
    }

    if (enemy.type === 'charger') {
      if (enemy.aiState === 'telegraph') {
        return { vx: 0, vy: 0 };
      }
      if (enemy.aiState === 'dash') {
        return {
          vx: Math.cos(enemy.aimAngle) * enemy.speed * 3.15,
          vy: Math.sin(enemy.aimAngle) * enemy.speed * 3.15
        };
      }
      if (enemy.aiState === 'recover') {
        return { vx: nx * enemy.speed * 0.28, vy: ny * enemy.speed * 0.28 };
      }
      const sx = nx + px * 0.28;
      const sy = ny + py * 0.28;
      const len = Math.hypot(sx, sy) || 1;
      return { vx: (sx / len) * enemy.speed, vy: (sy / len) * enemy.speed };
    }

    // Boss: ominous orbital pressure while steadily closing
    const bossRadial = dist > 155 ? 0.85 : 0.25;
    const bx = nx * bossRadial + px * 0.55;
    const by = ny * bossRadial + py * 0.55;
    const blen = Math.hypot(bx, by) || 1;
    return { vx: (bx / blen) * enemy.speed, vy: (by / blen) * enemy.speed };
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  function parseBestRecord(raw) {
    const fallback = { bestTime: 0, bestKills: 0, bestLevel: 1 };
    if (!raw || typeof raw !== 'string') return fallback;
    try {
      const parsed = JSON.parse(raw);
      return {
        bestTime: Math.max(0, Number(parsed.bestTime) || 0),
        bestKills: Math.max(0, Math.floor(Number(parsed.bestKills) || 0)),
        bestLevel: Math.max(1, Math.floor(Number(parsed.bestLevel) || 1))
      };
    } catch (_err) {
      return fallback;
    }
  }

  function mergeBestRecord(prev, run) {
    const currentTime = Math.max(0, Math.floor(Number(run.time) || 0));
    const currentKills = Math.max(0, Math.floor(Number(run.kills) || 0));
    const currentLevel = Math.max(1, Math.floor(Number(run.level) || 1));

    const beatTime = currentTime > prev.bestTime;
    const beatKills = currentKills > prev.bestKills;
    const isNewBest = beatTime || (currentTime === prev.bestTime && beatKills && currentKills > 0);

    return {
      record: {
        bestTime: Math.max(prev.bestTime, currentTime),
        bestKills: Math.max(prev.bestKills, currentKills),
        bestLevel: Math.max(prev.bestLevel, currentLevel)
      },
      isNewBest: isNewBest
    };
  }

  /* -------------------------------------------------------------------
   * PLANETARY BODIES & ENVIRONMENTAL CONSEQUENCES (DETERMINISTIC GRID)
   * ----------------------------------------------------------------- */
  const PLANET_SECTOR_SIZE = 520;

  const PLANET_ARCHETYPES = {
    gravity: {
      type: 'gravity',
      tag: 'GRAVEDAD',
      tagEn: 'GRAVITY WELL',
      hudTitle: 'Pozo Gravitatorio',
      hudTitleEn: 'Gravity Well',
      hudEffect: 'VEL -36% · ATRACCIÓN',
      hudEffectEn: 'SPD -36% · SLINGSHOT',
      accent: '#a86bff',
      coreColor: '#281754',
      bandColor: '#4e2fa8',
      rimColor: '#c9a6ff',
      hasRings: true
    },
    thermal: {
      type: 'thermal',
      tag: 'CALOR EXTREMO',
      tagEn: 'SOLAR HEAT',
      hudTitle: 'Núcleo Volcánico',
      hudTitleEn: 'Volcanic Core',
      hudEffect: '-9 HP/S · QUEMA ENEMIGOS',
      hudEffectEn: '-9 HP/S · BURNS SWARM',
      accent: '#ff7b29',
      coreColor: '#3d100c',
      bandColor: '#c93814',
      rimColor: '#ffd06b',
      hasRings: false
    },
    cryo: {
      type: 'cryo',
      tag: 'CAMPO CRIO',
      tagEn: 'CRYO DRIFT',
      hudTitle: 'Planeta Glacial',
      hudTitleEn: 'Glacial Planet',
      hudEffect: 'ENEMIGOS -45% · VEL -18%',
      hudEffectEn: 'FOES -45% · SPD -18%',
      accent: '#5ce8ff',
      coreColor: '#10314a',
      bandColor: '#246d96',
      rimColor: '#d9fbff',
      hasRings: true
    },
    ion: {
      type: 'ion',
      tag: 'TORMENTA IÓNICA',
      tagEn: 'ION STORM',
      hudTitle: 'Mundo Iónico',
      hudTitleEn: 'Ion World',
      hudEffect: 'CADENCIA +30% · PULSO EMP',
      hudEffectEn: 'FIRE RATE +30% · EMP',
      accent: '#2ef2a6',
      coreColor: '#0b2d2b',
      bandColor: '#14705e',
      rimColor: '#a6ffdf',
      hasRings: false
    }
  };

  const PLANET_TYPE_ORDER = ['gravity', 'thermal', 'cryo', 'ion'];

  function hash2D(ix, iy, seed) {
    let h = (ix * 374761393 + iy * 668265263 + (seed || 1337) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }

  function buildPlanetForSector(sx, sy, worldSeed, dominantType) {
    const seed = worldSeed || 1337;

    // Guarantee four iconic contrasting planets in sectors surrounding spawn without overlapping (0, 0)
    if (sx === 0 && sy === -1) {
      const t0 = dominantType && dominantType !== 'mixed' ? dominantType : PLANET_TYPE_ORDER[Math.abs(seed) % 2];
      return createPlanetObj('p_0_-1', t0, 178, -218, 38, 128, 0.34, 0.4);
    }
    if (sx === -1 && sy === 0) {
      const t1 = (Math.abs(seed) % 2 === 0) ? 'gravity' : 'thermal';
      return createPlanetObj('p_-1_0', t1, -210, 185, 42, 134, -0.28, 1.8);
    }
    if (sx === 0 && sy === 0) {
      return createPlanetObj('p_0_0', 'cryo', 225, 295, 36, 124, 0.22, 2.7);
    }
    if (sx === 1 && sy === -1) {
      return createPlanetObj('p_1_-1', 'ion', 650, -195, 35, 122, -0.35, 3.6);
    }

    const presence = hash2D(sx, sy, seed + 17);
    if (presence < 0.22) return null; // ~78% of outer sectors contain a planet for rich exploration

    let type;
    if (dominantType && dominantType !== 'mixed' && hash2D(sx, sy, seed + 59) < 0.46) {
      type = dominantType;
    } else {
      const typeIdx = Math.floor(hash2D(sx, sy, seed + 41) * PLANET_TYPE_ORDER.length);
      type = PLANET_TYPE_ORDER[typeIdx];
    }
    const margin = 152;
    const span = PLANET_SECTOR_SIZE - margin * 2;
    const x = sx * PLANET_SECTOR_SIZE + margin + hash2D(sx, sy, seed + 73) * span;
    const y = sy * PLANET_SECTOR_SIZE + margin + hash2D(sx, sy, seed + 109) * span;
    const coreRadius = Math.round(32 + hash2D(sx, sy, seed + 151) * 16);
    const auraRadius = Math.round(coreRadius * 2.55 + 34 + hash2D(sx, sy, seed + 197) * 18);
    const tilt = (hash2D(sx, sy, seed + 229) - 0.5) * 0.9;
    const phase = hash2D(sx, sy, seed + 271) * Math.PI * 2;

    return createPlanetObj('p_' + sx + '_' + sy, type, Math.round(x), Math.round(y), coreRadius, auraRadius, tilt, phase);
  }

  function createPlanetObj(id, type, x, y, coreRadius, auraRadius, tilt, phase) {
    const meta = PLANET_ARCHETYPES[type] || PLANET_ARCHETYPES.gravity;
    return {
      id: id,
      type: meta.type,
      tag: meta.tag,
      tagEn: meta.tagEn,
      hudTitle: meta.hudTitle,
      hudTitleEn: meta.hudTitleEn,
      hudEffect: meta.hudEffect,
      hudEffectEn: meta.hudEffectEn,
      accent: meta.accent,
      coreColor: meta.coreColor,
      bandColor: meta.bandColor,
      rimColor: meta.rimColor,
      hasRings: meta.hasRings,
      x: x,
      y: y,
      coreRadius: coreRadius,
      auraRadius: auraRadius,
      tilt: tilt,
      phase: phase
    };
  }

  function getPlanetsNear(cx, cy, searchRadius, worldSeed, dominantType) {
    const r = Math.max(260, searchRadius || 620);
    const minSx = Math.floor((cx - r) / PLANET_SECTOR_SIZE);
    const maxSx = Math.floor((cx + r) / PLANET_SECTOR_SIZE);
    const minSy = Math.floor((cy - r) / PLANET_SECTOR_SIZE);
    const maxSy = Math.floor((cy + r) / PLANET_SECTOR_SIZE);
    const out = [];
    for (let sx = minSx; sx <= maxSx; sx++) {
      for (let sy = minSy; sy <= maxSy; sy++) {
        const p = buildPlanetForSector(sx, sy, worldSeed, dominantType);
        if (!p) continue;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const limit = r + p.auraRadius;
        if (dx * dx + dy * dy <= limit * limit) {
          out.push(p);
        }
      }
    }
    return out;
  }

  function evaluatePlanetEffects(pos, planets, elapsedSec) {
    const res = {
      speedMultiplier: 1,
      enemySpeedMultiplier: 1,
      fireRateMultiplier: 1,
      magnetMultiplier: 1,
      pullX: 0,
      pullY: 0,
      playerDps: 0,
      enemyDps: 0,
      ionPulseHit: false,
      ionPulseDamage: 0,
      activeTypes: [],
      primaryPlanet: null
    };
    let closestDist = Infinity;

    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      const dx = p.x - pos.x;
      const dy = p.y - pos.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > p.auraRadius) continue;

      if (res.activeTypes.indexOf(p.type) === -1) {
        res.activeTypes.push(p.type);
      }
      if (dist < closestDist) {
        closestDist = dist;
        res.primaryPlanet = p;
      }

      const depth = Math.max(0, Math.min(1, 1 - (dist - p.coreRadius) / Math.max(1, p.auraRadius - p.coreRadius)));

      if (p.type === 'gravity') {
        res.speedMultiplier = Math.min(res.speedMultiplier, 0.64);
        res.enemySpeedMultiplier = Math.min(res.enemySpeedMultiplier, 0.75);
        const pullStrength = 44 + depth * 56;
        res.pullX += (dx / dist) * pullStrength;
        res.pullY += (dy / dist) * pullStrength;
      } else if (p.type === 'thermal') {
        res.playerDps += 9 + depth * 4;
        res.enemyDps += 14 + depth * 8;
      } else if (p.type === 'cryo') {
        res.speedMultiplier = Math.min(res.speedMultiplier, 0.82);
        res.enemySpeedMultiplier = Math.min(res.enemySpeedMultiplier, 0.55);
      } else if (p.type === 'ion') {
        res.fireRateMultiplier = Math.max(res.fireRateMultiplier, 1.30);
        res.magnetMultiplier = Math.max(res.magnetMultiplier, 1.35);
        // Periodic EMP shock near inner storm ring (every 2.4s)
        const cycle = ((elapsedSec || 0) + p.phase) % 2.4;
        if (dist < p.coreRadius + (p.auraRadius - p.coreRadius) * 0.55 && cycle > 2.22) {
          res.ionPulseHit = true;
          res.ionPulseDamage = 10;
        }
      }
    }
    return res;
  }

  function resolvePlanetCollision(entity, planets) {
    let collided = false;
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      const dx = entity.x - p.x;
      const dy = entity.y - p.y;
      const minDist = p.coreRadius + (entity.radius || 12) + 2;
      const dSq = dx * dx + dy * dy;
      if (dSq < minDist * minDist) {
        const d = Math.sqrt(dSq) || 0.001;
        entity.x = p.x + (dx / d) * minDist;
        entity.y = p.y + (dy / d) * minDist;
        collided = true;
      }
    }
    return collided;
  }

  /* -------------------------------------------------------------------
   * ULTIMATE CHARGE ACCUMULATION & DAMAGE SKILLS (PURE DETERMINISTIC)
   * ----------------------------------------------------------------- */
  const ULTIMATE_ENERGY_PER_CHARGE = 100;
  const ULTIMATE_MAX_CHARGES = 3;
  const ULTIMATE_MAX_ENERGY = ULTIMATE_ENERGY_PER_CHARGE * ULTIMATE_MAX_CHARGES;

  const ULTIMATE_CATALOG = {
    nova: {
      id: 'nova',
      name: 'Pulso Nova',
      shortName: 'Nova',
      chargeCost: 1,
      key: 'Q',
      color: '#22e8ff',
      radius: 178,
      baseDamage: 68,
      damageScale: 2.0
    },
    storm: {
      id: 'storm',
      name: 'Tormenta de Rayos',
      shortName: 'Rayos',
      chargeCost: 2,
      key: 'E',
      color: '#c06cff',
      radius: 345,
      maxTargets: 7,
      baseDamage: 96,
      damageScale: 2.9
    },
    beam: {
      id: 'beam',
      name: 'Rayo Solar',
      shortName: 'Solar',
      chargeCost: 3,
      key: 'R',
      color: '#ff9e2c',
      length: 420,
      halfWidth: 26,
      duration: 2.2,
      tickInterval: 0.14,
      baseTickDamage: 24,
      damageScale: 0.65
    }
  };

  function createInitialUltimateState() {
    return {
      energy: 0,
      charges: 0,
      maxCharges: ULTIMATE_MAX_CHARGES,
      maxEnergy: ULTIMATE_MAX_ENERGY
    };
  }

  function addUltimateEnergy(ultState, rawGain, chargeRateMult) {
    const gain = Math.max(0, Number(rawGain) || 0) * Math.max(0.1, Number(chargeRateMult) || 1);
    const prevCharges = Math.floor(ultState.energy / ULTIMATE_ENERGY_PER_CHARGE);
    const nextEnergy = Math.min(ULTIMATE_MAX_ENERGY, ultState.energy + gain);
    const nextCharges = Math.floor(nextEnergy / ULTIMATE_ENERGY_PER_CHARGE);
    return {
      state: {
        energy: Number(nextEnergy.toFixed(3)),
        charges: nextCharges,
        maxCharges: ULTIMATE_MAX_CHARGES,
        maxEnergy: ULTIMATE_MAX_ENERGY
      },
      chargesGained: Math.max(0, nextCharges - prevCharges)
    };
  }

  function canActivateUltimate(ultState, skillId) {
    const skill = ULTIMATE_CATALOG[skillId];
    if (!skill || !ultState) return false;
    return ultState.charges >= skill.chargeCost;
  }

  function consumeUltimateCharge(ultState, skillId) {
    const skill = ULTIMATE_CATALOG[skillId];
    if (!skill || !canActivateUltimate(ultState, skillId)) {
      return { activated: false, state: ultState, skill: null };
    }
    const spent = skill.chargeCost * ULTIMATE_ENERGY_PER_CHARGE;
    const nextEnergy = Math.max(0, ultState.energy - spent);
    const nextCharges = Math.floor(nextEnergy / ULTIMATE_ENERGY_PER_CHARGE);
    return {
      activated: true,
      skill: skill,
      state: {
        energy: Number(nextEnergy.toFixed(3)),
        charges: nextCharges,
        maxCharges: ULTIMATE_MAX_CHARGES,
        maxEnergy: ULTIMATE_MAX_ENERGY
      }
    };
  }

  function selectStormTargets(origin, enemies, radius, maxTargets) {
    const rSq = radius * radius;
    const candidates = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.hp <= 0) continue;
      const dx = e.x - origin.x;
      const dy = e.y - origin.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= rSq) {
        // Prefer closer threats and bosses/tanks
        const priority = Math.sqrt(dSq) * (e.type === 'boss' ? 0.55 : (e.type === 'tank' ? 0.8 : 1));
        candidates.push({ enemy: e, priority: priority });
      }
    }
    candidates.sort(function (a, b) { return a.priority - b.priority; });
    return candidates.slice(0, maxTargets).map(function (c) { return c.enemy; });
  }

  function isPointOnBeam(origin, angle, length, halfWidth, target, targetRadius) {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const along = dx * dirX + dy * dirY;
    const r = targetRadius || 0;
    if (along < -r || along > length + r) return false;
    const perp = Math.abs(-dx * dirY + dy * dirX);
    return perp <= halfWidth + r;
  }

  /* -------------------------------------------------------------------
   * ADAPTIVE RHYTHMIC MUSIC INTENSITY & STEP SEQUENCER (DETERMINISTIC)
   * ----------------------------------------------------------------- */
  const MUSIC_CHORDS_MIDI = [
    { root: 38, arp: [50, 53, 57, 62, 57, 53], lead: [62, 65, 69, 67, 65, 62, 60, 62] }, // Dm
    { root: 34, arp: [46, 50, 53, 58, 53, 50], lead: [58, 62, 65, 62, 60, 58, 57, 58] }, // Bb
    { root: 41, arp: [53, 57, 60, 65, 60, 57], lead: [65, 69, 72, 69, 67, 65, 64, 65] }, // F
    { root: 36, arp: [48, 52, 55, 60, 55, 52], lead: [60, 64, 67, 69, 67, 64, 62, 61] }  // C -> A7 tension
  ];

  function midiToHz(midi) {
    return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(2));
  }

  function computeMusicIntensity(ctxState) {
    const st = ctxState || {};
    const wave = Math.max(1, Number(st.wave) || 1);
    const enemyCount = Math.max(0, Number(st.enemyCount) || 0);
    const bossActive = Boolean(st.bossActive);
    const solarBeamActive = Boolean(st.solarBeamActive);
    const overdriveActive = Boolean(st.overdriveActive);
    const hpRatio = typeof st.hpRatio === 'number' ? st.hpRatio : 1;

    let level = 0;
    if (bossActive || solarBeamActive) {
      level = 3;
    } else if (wave >= 4 || enemyCount >= 22 || hpRatio <= 0.35) {
      level = 2;
    } else if (wave >= 2 || enemyCount >= 10) {
      level = 1;
    }
    if (overdriveActive && level < 3) {
      level += 1;
    }

    const baseBpm = level === 3 ? 146 : (level === 2 ? 138 : (level === 1 ? 130 : 124));
    const waveBump = Math.min(6, (wave - 1) * 1.5);
    const odBump = overdriveActive ? 6 : 0;
    const bpm = Math.round(Math.min(156, baseBpm + (level < 3 ? waveBump : 0) + odBump));
    const filterCutoff = level === 3 ? 5400 : (level === 2 ? 3800 : (level === 1 ? 2600 : 1750));

    return {
      level: level,
      bpm: bpm,
      filterCutoff: filterCutoff,
      activeLayers: {
        kick: true,
        bass: true,
        hat: true,
        snare: level >= 1,
        arp: level >= 1,
        lead: level >= 2
      }
    };
  }

  function getMusicStepData(stepIndex, barIndex, intensityLevel) {
    const step = ((stepIndex % 16) + 16) % 16;
    const bar = ((barIndex % MUSIC_CHORDS_MIDI.length) + MUSIC_CHORDS_MIDI.length) % MUSIC_CHORDS_MIDI.length;
    const lv = Math.max(0, Math.min(3, Math.floor(intensityLevel || 0)));
    const chord = MUSIC_CHORDS_MIDI[bar];

    // 4-on-the-floor driving kick + syncopated excitement kick on high intensity
    const kick = (step % 4 === 0) || (lv >= 2 && step === 14) || (lv >= 3 && step === 10);
    const snare = lv >= 1 && (step === 4 || step === 12);
    const openHat = step % 4 === 2;
    const hat = openHat || (lv >= 1 && step % 2 === 1) || (lv >= 2);

    // Rolling 16th synthwave octave bassline
    const bassOctave = (step % 4 === 2 || (lv >= 2 && step % 4 === 3)) ? 12 : 0;
    const bassMidi = chord.root + bassOctave;
    const bassAccent = step % 4 === 0 || step % 4 === 2;

    // Shimmering arpeggio on 16th grid
    let arpHz = 0;
    if (lv >= 1) {
      const playArp = lv >= 2 ? (step % 2 === 0 || step === 15) : (step % 2 === 0);
      if (playArp) {
        const noteIdx = Math.floor(step / 2) % chord.arp.length;
        arpHz = midiToHz(chord.arp[noteIdx] + (lv === 3 && step >= 12 ? 12 : 0));
      }
    }

    // Heroic neon lead hook for high-excitement waves & boss battles
    let leadHz = 0;
    if (lv >= 2 && step % 2 === 0) {
      const leadSlot = Math.floor(step / 2);
      const leadGate = (lv === 3) ? true : (leadSlot !== 3 && leadSlot !== 7);
      if (leadGate) {
        leadHz = midiToHz(chord.lead[leadSlot % chord.lead.length] + (lv === 3 && bar === 3 ? 12 : 0));
      }
    }

    return {
      step: step,
      bar: bar,
      kick: kick,
      snare: snare,
      hat: hat,
      openHat: openHat,
      bassHz: midiToHz(bassMidi),
      bassAccent: bassAccent,
      arpHz: arpHz,
      leadHz: leadHz
    };
  }

  /* -------------------------------------------------------------------
   * ORBITAL COMBAT: GRAVITY SLINGSHOT, PLANET OVERLOAD & PERFECT DODGE
   * ----------------------------------------------------------------- */
  const PLANET_OVERLOAD_KILLS = 3;
  const PLANET_OVERLOAD_DURATION = 8.0;

  function evaluateGravitySlingshot(playerPos, playerVel, planets, cooldownMap, nowSec, boostMult) {
    const spd = Math.hypot(playerVel.vx || 0, playerVel.vy || 0);
    if (spd < 70 || !planets || !planets.length) {
      return { triggered: false, planetId: null, boostVx: 0, boostVy: 0, ultEnergyGain: 0 };
    }
    const dirX = playerVel.vx / spd;
    const dirY = playerVel.vy / spd;
    const mult = Math.max(0.5, Number(boostMult) || 1.0);
    const now = Number(nowSec) || 0;

    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.type !== 'gravity') continue;
      const dx = playerPos.x - p.x;
      const dy = playerPos.y - p.y;
      const dist = Math.hypot(dx, dy);
      // Grazing sweet spot near the planet rim
      const minR = p.coreRadius + 6;
      const maxR = p.coreRadius + (p.auraRadius - p.coreRadius) * 0.78;
      if (dist < minR || dist > maxR) continue;

      const lastCd = (cooldownMap && cooldownMap[p.id]) || -99;
      if (now - lastCd < 1.35) continue;

      const rx = dx / dist;
      const ry = dy / dist;
      // Tangential alignment = |r x v_hat|
      const cross = rx * dirY - ry * dirX;
      if (Math.abs(cross) < 0.45) continue;

      const sign = cross >= 0 ? 1 : -1;
      // Tangent unit vector along current orbital direction
      const tx = -ry * sign;
      const ty = rx * sign;
      const impulse = 235 * mult;
      return {
        triggered: true,
        planetId: p.id,
        boostVx: Number((tx * impulse).toFixed(2)),
        boostVy: Number((ty * impulse).toFixed(2)),
        ultEnergyGain: Math.round(22 * mult)
      };
    }
    return { triggered: false, planetId: null, boostVx: 0, boostVy: 0, ultEnergyGain: 0 };
  }

  function checkPerfectDodge(playerPos, playerRadius, hazards, grazeMargin) {
    const margin = typeof grazeMargin === 'number' ? grazeMargin : 26;
    const pr = playerRadius || 13;
    if (!hazards || !hazards.length) {
      return { triggered: false, hazardId: null, slowMoDuration: 0 };
    }
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (!h || h.grazed || h.dead) continue;
      const hr = h.radius || 6;
      const dist = Math.hypot(h.x - playerPos.x, h.y - playerPos.y);
      if (dist <= pr + hr + margin) {
        return {
          triggered: true,
          hazardId: h.id != null ? h.id : i,
          slowMoDuration: 0.25
        };
      }
    }
    return { triggered: false, hazardId: null, slowMoDuration: 0 };
  }

  /* -------------------------------------------------------------------
   * SHIPS, META-PROGRESSION, CAMPAIGN SECTORS & DAILY SEEDED CHALLENGE
   * ----------------------------------------------------------------- */
  const META_STORAGE_KEY = 'neon_swarm_survivor_meta_v2';

  const SHIP_CATALOG = [
    {
      id: 'vanguard',
      name: 'Vanguard MK-I',
      role: 'Equilibrada',
      roleEn: 'Balanced',
      cost: 0,
      primaryColor: '#00f0ff',
      secondaryColor: '#38bdf8',
      engineColor: '#ff2e7e',
      meshType: 'delta',
      weaponLabel: 'Cañón de Pulso',
      weaponLabelEn: 'Pulse Cannon',
      passiveLabel: '+12% carga Ultimate constante',
      passiveLabelEn: '+12% constant Ultimate charge',
      applyShip: function (stats) {
        stats.ultimateChargeRate = Number((stats.ultimateChargeRate * 1.12).toFixed(2));
      }
    },
    {
      id: 'spectre',
      name: 'Spectre-X',
      role: 'Velocista',
      roleEn: 'Interceptor',
      cost: 180,
      primaryColor: '#c084fc',
      secondaryColor: '#f472b6',
      engineColor: '#22e8ff',
      meshType: 'needle',
      weaponLabel: 'Dardos Gemelos',
      weaponLabelEn: 'Twin Darts',
      passiveLabel: 'Dash -25% CD y Roce da +35% ULT',
      passiveLabelEn: 'Dash -25% CD & Perfect Dodge +35% ULT',
      applyShip: function (stats) {
        stats.moveSpeed = Math.round(stats.moveSpeed * 1.12);
        stats.fireRate = Number((stats.fireRate * 1.14).toFixed(2));
        stats.projectileCount = Math.max(2, stats.projectileCount + 1);
        stats.damage = Math.round(stats.damage * 0.78);
        stats.dashCooldown = Number((stats.dashCooldown * 0.75).toFixed(2));
        stats.perfectDodgeUltGain = 105;
      }
    },
    {
      id: 'aegis',
      name: 'Aegis Titan',
      role: 'Blindada',
      roleEn: 'Armored',
      cost: 320,
      primaryColor: '#fbbf24',
      secondaryColor: '#fb923c',
      engineColor: '#38bdf8',
      meshType: 'heavy',
      weaponLabel: 'Plasma Pesado + 1 Orbe',
      weaponLabelEn: 'Heavy Plasma + 1 Orb',
      passiveLabel: '+35 HP máx. y empieza con 1 Orbe Orbital',
      passiveLabelEn: '+35 max HP & starts with 1 Orbital Orb',
      applyShip: function (stats) {
        stats.maxHp += 35;
        stats.hpRegen = Number((stats.hpRegen + 0.6).toFixed(2));
        stats.damage = Math.round(stats.damage * 1.24);
        stats.orbCount = Math.max(1, stats.orbCount + 1);
        stats.moveSpeed = Math.round(stats.moveSpeed * 0.94);
      }
    },
    {
      id: 'valkyrie',
      name: 'Nova Valkyrie',
      role: 'Orbital',
      roleEn: 'Orbital Striker',
      cost: 480,
      primaryColor: '#34d399',
      secondaryColor: '#22d3ee',
      engineColor: '#ffd166',
      meshType: 'wings',
      weaponLabel: 'Lanza Perforante',
      weaponLabelEn: 'Piercing Lance',
      passiveLabel: 'Proyectiles perforan +1 · Sobrecarga 11s · Honda +25%',
      passiveLabelEn: '+1 Pierce · 11s Planet Overload · +25% Slingshot',
      applyShip: function (stats) {
        stats.pierceCount = (stats.pierceCount || 0) + 1;
        stats.planetOverloadDuration = 11.0;
        stats.slingshotBoostMult = 1.25;
        stats.critChance = Number((stats.critChance + 0.08).toFixed(2));
      }
    }
  ];

  const SKIN_CATALOG = [
    {
      id: 'default',
      nameEs: 'Original',
      nameEn: 'Factory',
      primaryColor: null,
      secondaryColor: null,
      engineColor: null,
      swatch: '#22e8ff',
      unlockHintEs: 'Disponible desde el inicio',
      unlockHintEn: 'Unlocked by default'
    },
    {
      id: 'solar_gold',
      nameEs: 'Oro Solar',
      nameEn: 'Solar Gold',
      primaryColor: '#ffd166',
      secondaryColor: '#ff9e2c',
      engineColor: '#fff5cc',
      swatch: '#ffd166',
      unlockHintEs: 'Logro: Completa 1 Sector o logra 100 bajas en una partida',
      unlockHintEn: 'Achievement: Clear 1 Sector or reach 100 kills in a run'
    },
    {
      id: 'crimson_phantom',
      nameEs: 'Carmesí',
      nameEn: 'Crimson',
      primaryColor: '#ff2e7e',
      secondaryColor: '#9d174d',
      engineColor: '#00f0ff',
      swatch: '#ff2e7e',
      unlockHintEs: 'Logro: Activa Overdrive o logra 3 Esquives Perfectos',
      unlockHintEn: 'Achievement: Trigger Overdrive or land 3 Perfect Dodges'
    },
    {
      id: 'emerald_void',
      nameEs: 'Esmeralda',
      nameEn: 'Emerald',
      primaryColor: '#2ef2a6',
      secondaryColor: '#0d9488',
      engineColor: '#c084fc',
      swatch: '#2ef2a6',
      unlockHintEs: 'Logro: 3 Hondas Gravitatorias o 2 Sobrecargas Planetarias',
      unlockHintEn: 'Achievement: 3 Gravity Slingshots or 2 Planet Overloads'
    }
  ];

  const RISK_MODIFIERS = [
    {
      id: 'swarm_surge',
      nameEs: '+40% Enjambre',
      nameEn: '+40% Swarm',
      creditBonus: 0.35,
      enemyCountMult: 1.4,
      spawnRateMult: 1.35
    },
    {
      id: 'no_heal',
      nameEs: 'Sin Curar',
      nameEn: 'No Heal',
      creditBonus: 0.45,
      noHeal: true
    },
    {
      id: 'glass_cannon',
      nameEs: 'Cristal',
      nameEn: 'Glass',
      creditBonus: 0.30,
      maxHpMult: 0.65,
      damageMult: 1.30
    }
  ];

  const META_UPGRADES = [
    {
      id: 'armor',
      name: 'Blindaje Reforzado',
      nameEn: 'Reinforced Armor',
      maxRank: 5,
      costs: [45, 90, 150, 230, 340],
      describe: function (rank) { return '+' + (rank * 12) + ' HP máx. inicial (+12 por nivel)'; },
      describeEn: function (rank) { return '+' + (rank * 12) + ' starting max HP (+12 per rank)'; }
    },
    {
      id: 'magnet',
      name: 'Bobina Magnética',
      nameEn: 'Magnet Coil',
      maxRank: 5,
      costs: [40, 85, 140, 210, 310],
      describe: function (rank) { return '+' + (rank * 14) + '% radio de imán (+14% por nivel)'; },
      describeEn: function (rank) { return '+' + (rank * 14) + '% crystal magnet radius (+14% per rank)'; }
    },
    {
      id: 'reroll',
      name: 'Re-roll Táctico',
      nameEn: 'Tactical Re-roll',
      maxRank: 3,
      costs: [75, 160, 280],
      describe: function (rank) { return rank + ' re-roll' + (rank === 1 ? '' : 's') + ' de cartas por partida'; },
      describeEn: function (rank) { return rank + ' upgrade card re-roll' + (rank === 1 ? '' : 's') + ' per run'; }
    }
  ];

  const SECTOR_CATALOG = [
    {
      id: 'nebulosa_neon',
      index: 1,
      name: 'Nebulosa Neón',
      nameEn: 'Neon Nebula',
      subtitle: 'Sector equilibrado · Jefe: Núcleo Alfa',
      worldSeed: 1337,
      dominantPlanet: 'mixed',
      bossTimeSec: 180,
      bossName: 'NÚCLEO ALFA',
      bossNameEn: 'ALPHA CORE',
      bossMesh: 'dreadnought',
      accent: '#22e8ff',
      bgTint: 'rgba(12, 34, 58, 0.22)',
      creditBonus: 90
    },
    {
      id: 'cinturon_magmatico',
      index: 2,
      name: 'Cinturón Magmático',
      nameEn: 'Magma Belt',
      subtitle: 'Mundos volcánicos · Jefe: Titán Vulcano',
      worldSeed: 2411,
      dominantPlanet: 'thermal',
      bossTimeSec: 210,
      bossName: 'TITÁN VULCANO',
      bossNameEn: 'VULCAN TITAN',
      bossMesh: 'volcano',
      accent: '#ff7b29',
      bgTint: 'rgba(52, 18, 12, 0.24)',
      creditBonus: 130
    },
    {
      id: 'deriva_glacial',
      index: 3,
      name: 'Deriva Glacial',
      nameEn: 'Glacial Drift',
      subtitle: 'Planetas helados · Jefe: Crioleviatán',
      worldSeed: 3589,
      dominantPlanet: 'cryo',
      bossTimeSec: 225,
      bossName: 'CRIOLEVIATÁN',
      bossNameEn: 'CRYO LEVIATHAN',
      bossMesh: 'prism',
      accent: '#5ce8ff',
      bgTint: 'rgba(10, 38, 56, 0.24)',
      creditBonus: 165
    },
    {
      id: 'tormenta_ionica',
      index: 4,
      name: 'Tormenta Iónica',
      nameEn: 'Ion Storm',
      subtitle: 'Descargas EMP · Jefe: Arconte Volt',
      worldSeed: 4723,
      dominantPlanet: 'ion',
      bossTimeSec: 240,
      bossName: 'ARCONTE VOLT',
      bossNameEn: 'VOLT ARCHON',
      bossMesh: 'reactor',
      accent: '#2ef2a6',
      bgTint: 'rgba(10, 44, 38, 0.24)',
      creditBonus: 210
    },
    {
      id: 'colmena_vacio',
      index: 5,
      name: 'Colmena del Vacío',
      nameEn: 'Void Hive',
      subtitle: 'Pozos gravitatorios · Jefe: Singularidad Omega',
      worldSeed: 5903,
      dominantPlanet: 'gravity',
      bossTimeSec: 270,
      bossName: 'SINGULARIDAD OMEGA',
      bossNameEn: 'OMEGA SINGULARITY',
      bossMesh: 'singularity',
      accent: '#a86bff',
      bgTint: 'rgba(34, 14, 58, 0.26)',
      creditBonus: 280
    }
  ];

  const WAVE_EVENTS = [
    { id: 'meteor_shower', name: 'LLUVIA DE METEORITOS', nameEn: 'METEOR SHOWER', subtitle: 'Esquiva impactos y recoge esquirlas', color: '#ff8a24', duration: 14 },
    { id: 'ring_ambush', name: 'EMBOSCADA EN ANILLO', nameEn: 'RING AMBUSH', subtitle: 'Rompe el cerco del enjambre', color: '#ff3b7f', duration: 12 },
    { id: 'supply_beacon', name: 'BALIZA DE SUMINISTROS', nameEn: 'SUPPLY BEACON', subtitle: 'Resiste 6s dentro del anillo dorado', color: '#ffd166', duration: 22, holdRequired: 6.0 }
  ];

  function createSeededRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getDailyChallengeInfo(dateOverride) {
    const d = (dateOverride && typeof dateOverride.getUTCFullYear === 'function') ? dateOverride : new Date();
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const dateKey = yyyy + '-' + mm + '-' + dd;
    let hash = 2166136261;
    for (let i = 0; i < dateKey.length; i++) {
      hash ^= dateKey.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const seed = (hash >>> 0) % 900000 + 100000;
    const dominant = PLANET_TYPE_ORDER[seed % PLANET_TYPE_ORDER.length];
    return {
      dateKey: dateKey,
      seed: seed,
      code: 'D-' + yyyy + mm + dd,
      dominantPlanet: dominant
    };
  }

  function computeDailyScore(timeSec, kills, level) {
    return Math.round(Math.max(0, timeSec) * 14 + Math.max(0, kills) * 28 + Math.max(1, level) * 90);
  }

  function buildDailyLeaderboard(dateKey, playerEntry) {
    let hash = 5381;
    for (let i = 0; i < dateKey.length; i++) {
      hash = ((hash << 5) + hash + dateKey.charCodeAt(i)) | 0;
    }
    const rng = createSeededRng(hash >>> 0);
    const pilotNames = ['Vega-9', 'Kael_Orbital', 'LyraPulse', 'DracoZero', 'NyxNova', 'Orion_ES', 'SolariX', 'Tarkus'];
    const entries = [];
    for (let i = 0; i < 6; i++) {
      const nameIdx = Math.floor(rng() * pilotNames.length);
      const name = pilotNames.splice(nameIdx, 1)[0];
      const tSec = Math.round(85 + rng() * 195);
      const kills = Math.round(tSec * (0.45 + rng() * 0.42));
      const level = Math.max(2, Math.round(tSec / 28 + 1));
      entries.push({
        name: name,
        score: computeDailyScore(tSec, kills, level),
        time: tSec,
        kills: kills,
        level: level,
        isPlayer: false
      });
    }
    if (playerEntry && playerEntry.score > 0) {
      entries.push({
        name: 'TÚ',
        score: playerEntry.score,
        time: playerEntry.time || 0,
        kills: playerEntry.kills || 0,
        level: playerEntry.level || 1,
        isPlayer: true
      });
    }
    entries.sort(function (a, b) { return b.score - a.score; });
    return entries.map(function (e, idx) {
      return Object.assign({ rank: idx + 1 }, e);
    });
  }

  function pickWaveEvent(eventCount, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    // Cycle cleanly with slight randomness so players experience Supply Beacon & hazards reliably
    if (eventCount % 3 === 0) return WAVE_EVENTS[2]; // Baliza de Suministros first!
    return WAVE_EVENTS[Math.floor(rand() * WAVE_EVENTS.length)];
  }

  const SECTOR_BIOMES = {
    1: {
      id: 'nebula',
      bg: '#050814',
      nebA: 'rgba(0, 220, 255, 0.11)',
      nebB: 'rgba(180, 48, 255, 0.10)',
      gridMinor: 'rgba(0, 215, 255, 0.055)',
      gridMajor: 'rgba(0, 240, 255, 0.13)'
    },
    2: {
      id: 'magma',
      bg: '#10060a',
      nebA: 'rgba(255, 92, 34, 0.14)',
      nebB: 'rgba(255, 196, 48, 0.09)',
      gridMinor: 'rgba(255, 110, 52, 0.06)',
      gridMajor: 'rgba(255, 148, 66, 0.14)'
    },
    3: {
      id: 'glacial',
      bg: '#040d18',
      nebA: 'rgba(84, 224, 255, 0.14)',
      nebB: 'rgba(56, 132, 255, 0.11)',
      gridMinor: 'rgba(120, 232, 255, 0.065)',
      gridMajor: 'rgba(164, 242, 255, 0.15)'
    },
    4: {
      id: 'ion',
      bg: '#080618',
      nebA: 'rgba(196, 92, 255, 0.14)',
      nebB: 'rgba(0, 240, 255, 0.10)',
      gridMinor: 'rgba(196, 112, 255, 0.06)',
      gridMajor: 'rgba(218, 140, 255, 0.15)'
    },
    5: {
      id: 'void',
      bg: '#0d040e',
      nebA: 'rgba(255, 42, 118, 0.14)',
      nebB: 'rgba(130, 36, 255, 0.12)',
      gridMinor: 'rgba(255, 58, 132, 0.06)',
      gridMajor: 'rgba(255, 92, 152, 0.15)'
    },
    infinite: {
      id: 'infinite',
      bg: '#050812',
      nebA: 'rgba(0, 230, 255, 0.10)',
      nebB: 'rgba(255, 48, 136, 0.09)',
      gridMinor: 'rgba(0, 210, 255, 0.05)',
      gridMajor: 'rgba(0, 240, 255, 0.12)'
    },
    daily: {
      id: 'daily',
      bg: '#0b0914',
      nebA: 'rgba(255, 209, 102, 0.13)',
      nebB: 'rgba(0, 224, 255, 0.09)',
      gridMinor: 'rgba(255, 209, 102, 0.055)',
      gridMajor: 'rgba(255, 209, 102, 0.14)'
    }
  };

  const MISSION_CATALOG = [
    {
      id: 'slingshot_2',
      metric: 'slingshots',
      target: 2,
      reward: 40,
      titleEs: 'Realiza 2 Hondas Gravitatorias',
      titleEn: 'Trigger 2 Gravity Slingshots'
    },
    {
      id: 'asteroids_5',
      metric: 'asteroidsDestroyed',
      target: 5,
      reward: 35,
      titleEs: 'Destruye 5 asteroides',
      titleEn: 'Destroy 5 asteroids'
    },
    {
      id: 'overload_1',
      metric: 'planetOverloads',
      target: 1,
      reward: 50,
      titleEs: 'Sobrecarga 1 planeta',
      titleEn: 'Overload 1 planet'
    },
    {
      id: 'dodge_1',
      metric: 'perfectDodges',
      target: 1,
      reward: 45,
      titleEs: 'Logra 1 Esquive Perfecto',
      titleEn: 'Land 1 Perfect Dodge'
    },
    {
      id: 'kills_40',
      metric: 'kills',
      target: 40,
      reward: 40,
      titleEs: 'Elimina 40 enemigos',
      titleEn: 'Eliminate 40 enemies'
    },
    {
      id: 'ult_2',
      metric: 'ultActivations',
      target: 2,
      reward: 45,
      titleEs: 'Activa 2 habilidades Ultimate',
      titleEn: 'Activate 2 Ultimate skills'
    }
  ];

  function normalizeLanguage(rawLang) {
    if (!rawLang || typeof rawLang !== 'string') return 'es';
    const lower = rawLang.trim().toLowerCase();
    if (lower === 'en' || lower.indexOf('en-') === 0 || lower.indexOf('en_') === 0) return 'en';
    return 'es';
  }

  function ensureActiveMissions(meta) {
    const list = (meta && Array.isArray(meta.missions)) ? meta.missions : [];
    const seen = {};
    const valid = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || !item.id || seen[item.id]) continue;
      const def = MISSION_CATALOG.find(function (m) { return m.id === item.id; });
      if (!def) continue;
      seen[item.id] = true;
      valid.push({
        id: def.id,
        progress: Math.max(0, Math.min(def.target, Math.floor(Number(item.progress) || 0)))
      });
      if (valid.length >= 3) break;
    }
    for (let j = 0; j < MISSION_CATALOG.length && valid.length < 3; j++) {
      const cand = MISSION_CATALOG[j];
      if (!seen[cand.id]) {
        seen[cand.id] = true;
        valid.push({ id: cand.id, progress: 0 });
      }
    }
    return valid;
  }

  function applyRunToMissions(meta, telemetry) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const stats = telemetry || {};
    const current = ensureActiveMissions(next);
    const completed = [];
    const remaining = [];
    let bonusCredits = 0;
    const usedIds = {};

    for (let i = 0; i < current.length; i++) {
      const entry = current[i];
      const def = MISSION_CATALOG.find(function (m) { return m.id === entry.id; });
      if (!def) continue;
      const delta = Math.max(0, Math.floor(Number(stats[def.metric]) || 0));
      const updatedProgress = Math.min(def.target, entry.progress + delta);
      if (updatedProgress >= def.target) {
        completed.push({
          id: def.id,
          reward: def.reward,
          titleEs: def.titleEs,
          titleEn: def.titleEn
        });
        bonusCredits += def.reward;
        usedIds[def.id] = true;
      } else {
        remaining.push({ id: def.id, progress: updatedProgress });
        usedIds[def.id] = true;
      }
    }

    // Rotate fresh replacements for completed missions
    const cursor = (completed.length + (next.credits || 0)) % MISSION_CATALOG.length;
    for (let k = 0; k < MISSION_CATALOG.length && remaining.length < 3; k++) {
      const cand = MISSION_CATALOG[(cursor + k) % MISSION_CATALOG.length];
      if (!usedIds[cand.id]) {
        usedIds[cand.id] = true;
        remaining.push({ id: cand.id, progress: 0 });
      }
    }
    next.missions = ensureActiveMissions({ missions: remaining });
    next.credits += bonusCredits;
    return {
      meta: next,
      completed: completed,
      bonusCredits: bonusCredits
    };
  }

  function getUpgradeSynergyHint(upgradeId, upgradeLevels, ownedEvolutions, lang) {
    const levels = upgradeLevels || {};
    const owned = ownedEvolutions || {};
    const isEn = lang === 'en';
    const evoNamesEn = {
      evo_tesla_ring: 'Tesla Ring',
      evo_cluster_rain: 'Cluster Rain',
      evo_hyper_beam: 'Hyper-Beam Cannon',
      evo_singularity: 'Singularity Vortex',
      evo_cryo_aegis: 'Cryo-Aegis Drone'
    };
    const upNamesEn = {
      fire_rate: 'Turbo Cadence',
      multishot: 'Multishot',
      orbitals: 'Orbital Orbs',
      blast_crit: 'Explosive Core',
      damage_range: 'Plasma Overcharge',
      plasma_power: 'Plasma Overcharge',
      mobility_magnet: 'Thrusters & Magnet',
      escort_drone: 'Escort Drone',
      ultimate_reactor: 'Ultimate Reactor'
    };
    const normalizedSelf = upgradeId === 'plasma_power' ? 'damage_range' : upgradeId;
    for (let i = 0; i < EVOLUTION_CATALOG.length; i++) {
      const evo = EVOLUTION_CATALOG[i];
      if (owned[evo.id]) continue;
      const idx = evo.requires.indexOf(normalizedSelf);
      if (idx === -1) continue;
      const partnerId = evo.requires[idx === 0 ? 1 : 0];
      const lookupPartner = partnerId === 'damage_range' ? 'plasma_power' : partnerId;
      const partnerDef = UPGRADE_CATALOG.find(function (u) { return u.id === lookupPartner; });
      const partnerLv = getUpgradeReqLevel(levels, partnerId);
      const selfNextLv = getUpgradeReqLevel(levels, normalizedSelf) + 1;
      const partnerReady = partnerLv >= evo.minLevel;
      const pairWillBeReady = partnerReady && selfNextLv >= evo.minLevel;
      const evoName = isEn ? (evoNamesEn[evo.id] || evo.name) : evo.name;
      const partnerName = isEn
        ? (upNamesEn[partnerId] || (partnerDef ? (partnerDef.nameEn || partnerDef.name) : partnerId))
        : (partnerDef ? partnerDef.name : partnerId);
      const text = pairWillBeReady
        ? (isEn ? 'READY: Unlocks ' + evoName : 'LISTO: Desbloquea ' + evoName)
        : (isEn ? 'Synergy: +' + partnerName + ' -> ' + evoName : 'Sinergia: +' + partnerName + ' -> ' + evoName);
      return {
        evolutionId: evo.id,
        evolutionName: evoName,
        partnerId: partnerId,
        partnerName: partnerName,
        partnerReady: partnerReady,
        pairWillBeReady: pairWillBeReady,
        text: text
      };
    }
    return null;
  }

  function getUpgradeImpactPreview(upgradeId, stats, upgradeLevels, lang) {
    const isEn = lang === 'en';
    const curStats = stats || createInitialPlayerStats();
    const levels = upgradeLevels || {};
    const sim = applyUpgrade(curStats, levels, upgradeId, {});
    const next = sim.stats;
    const curLv = levels[upgradeId] || 0;
    const item = UPGRADE_CATALOG.find(function (u) { return u.id === upgradeId; });
    const nextLv = curLv + 1;

    let roleTag = '';
    let roleKind = '';
    if (upgradeId.indexOf('evo_') === 0) {
      roleTag = isEn ? 'GOLDEN EVO' : 'EVOLUCIÓN';
      roleKind = 'evo';
    } else if (curLv === 0 && (upgradeId === 'multishot' || upgradeId === 'orbitals' || upgradeId === 'blast_crit' || upgradeId === 'escort_drone')) {
      roleTag = isEn ? 'NEW SYSTEM' : 'NUEVA ARMA';
      roleKind = 'new';
    } else if (item && nextLv >= item.maxLevel) {
      roleTag = isEn ? 'MAX POWER' : 'RANGO MÁX';
      roleKind = 'max';
    }

    let deltaLabel = '';
    let callout = '';
    if (upgradeId === 'fire_rate') {
      deltaLabel = (isEn ? 'Rate ' : 'Cadencia ') + curStats.fireRate.toFixed(1) + '/s -> ' + next.fireRate.toFixed(1) + '/s' + (nextLv === 4 ? (isEn ? ' · +1 Pierce' : ' · +1 Perf.') : '');
      callout = (isEn ? 'FIRE RATE ' : 'CADENCIA ') + next.fireRate.toFixed(1) + '/s!';
    } else if (upgradeId === 'multishot') {
      deltaLabel = (isEn ? 'Volley ' : 'Disparos ') + curStats.projectileCount + ' -> ' + next.projectileCount;
      callout = (isEn ? 'VOLLEY x' : 'RÁFAGA x') + next.projectileCount + '!';
    } else if (upgradeId === 'orbitals') {
      deltaLabel = (isEn ? 'Orbs ' : 'Orbes ') + curStats.orbCount + ' -> ' + next.orbCount + ' · ' + next.orbDamage + (isEn ? ' DMG' : ' DAÑO');
      callout = (isEn ? 'ORBS x' : 'ORBES x') + next.orbCount + '!';
    } else if (upgradeId === 'blast_crit') {
      deltaLabel = (isEn ? 'Blast ' : 'Explosión ') + curStats.explosionRadius + 'px -> ' + next.explosionRadius + 'px · ' + Math.round(next.critChance * 100) + '% CRIT';
      callout = (isEn ? 'BLAST ' : 'EXPLOSIÓN ') + next.explosionRadius + 'px!';
    } else if (upgradeId === 'mobility_magnet') {
      const oldCd = Number((curStats.dashCooldown || 2.35).toFixed(2));
      const newCd = Number((next.dashCooldown || 2.02).toFixed(2));
      deltaLabel = 'Dash ' + oldCd + 's -> ' + newCd + 's · ' + (isEn ? 'Mag ' : 'Imán ') + next.magnetRadius;
      callout = 'DASH ' + newCd + 's!';
    } else if (upgradeId === 'plasma_power') {
      deltaLabel = (isEn ? 'DMG ' : 'Daño ') + curStats.damage + ' -> ' + next.damage + (nextLv === 4 ? (isEn ? ' · +1 Pierce' : ' · +1 Perf.') : '');
      callout = (isEn ? 'DMG ' : 'DAÑO ') + next.damage + '!';
    } else if (upgradeId === 'hull_regen') {
      deltaLabel = 'HP ' + curStats.maxHp + ' -> ' + next.maxHp + ' · +30 ' + (isEn ? 'Shield' : 'Escudo');
      callout = '+45 HP · +30 ' + (isEn ? 'SHIELD!' : 'ESCUDO!');
    } else if (upgradeId === 'ultimate_reactor') {
      deltaLabel = (isEn ? 'Ult ' : 'Ulti ') + 'x' + curStats.ultimateChargeRate.toFixed(1) + ' -> x' + next.ultimateChargeRate.toFixed(1) + ' · +30% ' + (isEn ? 'Now' : 'Ya');
      callout = '+30% ' + (isEn ? 'ULT CHARGE!' : 'CARGA ULTI!');
    } else if (upgradeId === 'escort_drone') {
      deltaLabel = (isEn ? 'Drone ' : 'Dron ') + (curLv === 0 ? 'OFF -> ' : curStats.droneDamage + ' -> ') + next.droneDamage + (isEn ? ' DMG' : ' DAÑO');
      callout = (isEn ? 'DRONE LV ' : 'DRON NV ') + nextLv + '!';
    } else if (upgradeId === 'overclock_bonus') {
      deltaLabel = (isEn ? 'DMG ' : 'Daño ') + curStats.damage + ' -> ' + next.damage + ' · +30% HP';
      callout = 'OVERCLOCK!';
    } else {
      deltaLabel = isEn ? 'Weapon Transformed · +15% HP' : 'Arma Transformada · +15% HP';
      callout = isEn ? 'EVOLUTION!' : '¡EVOLUCIÓN!';
    }

    return {
      deltaLabel: deltaLabel,
      roleTag: roleTag,
      roleKind: roleKind,
      callout: callout
    };
  }

  /* -------------------------------------------------------------------
   * COMBO / OVERDRIVE, CHEST ROULETTE, RISK MODIFIERS, SKINS, DAMAGE REPORT & 1-HAND ASSIST
   * ----------------------------------------------------------------- */
  function createInitialComboState() {
    return {
      count: 0,
      timer: 0,
      maxTimer: 3.6,
      multiplier: 1,
      overdriveTimer: 0,
      maxOverdrive: 6.0,
      noDamageStreak: 0,
      maxCombo: 0,
      overdriveActivations: 0
    };
  }

  function computeComboMultiplier(count) {
    if (count >= 45) return 8;
    if (count >= 30) return 6;
    if (count >= 18) return 4;
    if (count >= 10) return 3;
    if (count >= 4) return 2;
    return 1;
  }

  function registerComboKill(comboState) {
    const prev = comboState || createInitialComboState();
    const nextCount = prev.count + 1;
    const nextStreak = prev.noDamageStreak + 1;
    const nextMult = computeComboMultiplier(nextCount);
    let nextOd = prev.overdriveTimer;
    let triggeredOverdrive = false;
    let odCount = prev.overdriveActivations || 0;
    if (nextStreak > 0 && nextStreak % 15 === 0 && nextOd <= 0.1) {
      nextOd = prev.maxOverdrive || 6.0;
      triggeredOverdrive = true;
      odCount += 1;
    }
    return {
      state: {
        count: nextCount,
        timer: prev.maxTimer || 3.6,
        maxTimer: prev.maxTimer || 3.6,
        multiplier: nextMult,
        overdriveTimer: nextOd,
        maxOverdrive: prev.maxOverdrive || 6.0,
        noDamageStreak: nextStreak,
        maxCombo: Math.max(prev.maxCombo || 0, nextCount),
        overdriveActivations: odCount
      },
      triggeredOverdrive: triggeredOverdrive,
      multiplierChanged: nextMult > (prev.multiplier || 1)
    };
  }

  function stepComboState(comboState, dt) {
    const prev = comboState || createInitialComboState();
    const delta = Math.max(0, Number(dt) || 0);
    const nextOd = Math.max(0, prev.overdriveTimer - delta);
    let nextTimer = Math.max(0, prev.timer - delta);
    let nextCount = prev.count;
    let nextMult = prev.multiplier;
    if (nextTimer <= 0 && nextOd <= 0) {
      nextCount = 0;
      nextMult = 1;
    }
    return {
      count: nextCount,
      timer: nextTimer,
      maxTimer: prev.maxTimer || 3.6,
      multiplier: nextMult,
      overdriveTimer: nextOd,
      maxOverdrive: prev.maxOverdrive || 6.0,
      noDamageStreak: prev.noDamageStreak,
      maxCombo: prev.maxCombo || 0,
      overdriveActivations: prev.overdriveActivations || 0
    };
  }

  function resetComboOnDamage(comboState) {
    const prev = comboState || createInitialComboState();
    const halved = Math.floor(prev.count * 0.5);
    return {
      count: halved,
      timer: halved > 0 ? Math.min(prev.timer, 2.0) : 0,
      maxTimer: prev.maxTimer || 3.6,
      multiplier: computeComboMultiplier(halved),
      overdriveTimer: prev.overdriveTimer,
      maxOverdrive: prev.maxOverdrive || 6.0,
      noDamageStreak: 0,
      maxCombo: prev.maxCombo || 0,
      overdriveActivations: prev.overdriveActivations || 0
    };
  }

  function rollChestRoulette(upgradeLevels, ownedEvolutions, rng, lang) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const isEn = lang === 'en';
    const r = rand();
    let count = 1;
    let tier = 'single';
    if (r >= 0.88) {
      count = 5;
      tier = 'jackpot';
    } else if (r >= 0.52) {
      count = 3;
      tier = 'triple';
    }

    const simLevels = Object.assign({}, upgradeLevels || {});
    const simEvos = Object.assign({}, ownedEvolutions || {});
    const rewards = [];

    for (let slot = 0; slot < count; slot++) {
      const readyEvos = getAvailableEvolutions(simLevels, simEvos);
      if (readyEvos.length > 0) {
        const evo = readyEvos[Math.floor(rand() * readyEvos.length)];
        simEvos[evo.id] = true;
        rewards.push({
          id: evo.id,
          name: isEn ? (evo.nameEn || evo.name) : evo.name,
          color: evo.color,
          icon: evo.icon,
          isEvolution: true,
          nextLevel: 1,
          description: isEn ? (evo.descriptionEn || evo.description) : evo.description
        });
        continue;
      }

      const avail = UPGRADE_CATALOG.filter(function (u) {
        return (simLevels[u.id] || 0) < u.maxLevel;
      });
      if (avail.length > 0) {
        const picked = avail[Math.floor(rand() * avail.length)];
        const nextLv = (simLevels[picked.id] || 0) + 1;
        simLevels[picked.id] = nextLv;
        rewards.push({
          id: picked.id,
          name: isEn ? (picked.nameEn || picked.name) : picked.name,
          color: picked.color,
          icon: picked.icon,
          isEvolution: false,
          nextLevel: nextLv,
          description: isEn && picked.describeEn ? picked.describeEn(nextLv) : picked.describe(nextLv)
        });
      } else {
        rewards.push({
          id: 'overclock_bonus',
          name: isEn ? 'Overclock Pulse' : 'Pulso Sobrecargado',
          color: '#ffd166',
          icon: 'power',
          isEvolution: false,
          nextLevel: 1,
          description: isEn ? '+15% total damage & +30% HP' : '+15% daño total y +30% HP'
        });
      }
    }

    return {
      count: count,
      tier: tier,
      rewards: rewards
    };
  }

  function evaluateRiskModifiers(activeIds) {
    const list = Array.isArray(activeIds) ? activeIds : [];
    let creditMultiplier = 1.0;
    let enemyCountMult = 1.0;
    let spawnRateMult = 1.0;
    let maxHpMult = 1.0;
    let damageMult = 1.0;
    let noHeal = false;
    const validIds = [];

    for (let i = 0; i < RISK_MODIFIERS.length; i++) {
      const mod = RISK_MODIFIERS[i];
      if (list.indexOf(mod.id) === -1) continue;
      validIds.push(mod.id);
      creditMultiplier += mod.creditBonus;
      if (mod.enemyCountMult) enemyCountMult *= mod.enemyCountMult;
      if (mod.spawnRateMult) spawnRateMult *= mod.spawnRateMult;
      if (mod.maxHpMult) maxHpMult *= mod.maxHpMult;
      if (mod.damageMult) damageMult *= mod.damageMult;
      if (mod.noHeal) noHeal = true;
    }

    return {
      ids: validIds,
      creditMultiplier: Number(creditMultiplier.toFixed(2)),
      enemyCountMult: Number(enemyCountMult.toFixed(2)),
      spawnRateMult: Number(spawnRateMult.toFixed(2)),
      maxHpMult: Number(maxHpMult.toFixed(2)),
      damageMult: Number(damageMult.toFixed(2)),
      noHeal: noHeal
    };
  }

  function getEffectiveShipPalette(shipDef, skinId) {
    const ship = shipDef || SHIP_CATALOG[0];
    if (!skinId || skinId === 'default') return ship;
    const skin = SKIN_CATALOG.find(function (s) { return s.id === skinId; });
    if (!skin || !skin.primaryColor) return ship;
    return Object.assign({}, ship, {
      primaryColor: skin.primaryColor,
      secondaryColor: skin.secondaryColor || ship.secondaryColor,
      engineColor: skin.engineColor || ship.engineColor
    });
  }

  function evaluateSkinUnlocks(meta, telemetry) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const t = telemetry || {};
    next.careerStats.totalSlingshots += Math.max(0, Math.floor(Number(t.slingshots) || 0));
    next.careerStats.totalOverloads += Math.max(0, Math.floor(Number(t.planetOverloads) || 0));
    next.careerStats.totalDodges += Math.max(0, Math.floor(Number(t.perfectDodges) || 0));
    next.careerStats.bestCombo = Math.max(next.careerStats.bestCombo, Math.floor(Number(t.maxCombo) || 0));

    const newlyUnlocked = [];
    function grantSkin(skinId) {
      if (next.unlockedSkins.indexOf(skinId) === -1) {
        next.unlockedSkins.push(skinId);
        const def = SKIN_CATALOG.find(function (s) { return s.id === skinId; });
        if (def) newlyUnlocked.push(def);
      }
    }

    if (t.victory || (Number(t.kills) || 0) >= 100 || next.clearedSectors.length > 0) {
      grantSkin('solar_gold');
    }
    if ((Number(t.overdriveActivations) || 0) >= 1 || next.careerStats.totalDodges >= 3 || next.careerStats.bestCombo >= 18) {
      grantSkin('crimson_phantom');
    }
    if (next.careerStats.totalSlingshots >= 3 || next.careerStats.totalOverloads >= 2) {
      grantSkin('emerald_void');
    }

    return {
      meta: next,
      newlyUnlocked: newlyUnlocked
    };
  }

  function buildDamageReport(damageLog, lang) {
    const log = damageLog && typeof damageLog === 'object' ? damageLog : {};
    const isEn = lang === 'en';
    const labels = {
      main: { es: 'Arma Principal', en: 'Primary Weapon', color: '#00f0ff' },
      blast: { es: 'Núcleo Explosivo', en: 'Explosive Core', color: '#ffaa22' },
      evo_hyper_beam: { es: 'Cañón Hiper-Haz', en: 'Hyper-Beam', color: '#ffd166' },
      evo_cluster_rain: { es: 'Lluvia de Racimo', en: 'Cluster Rain', color: '#ffaa22' },
      orbitals: { es: 'Orbes Orbitales', en: 'Orbital Orbs', color: '#c06cff' },
      evo_tesla_ring: { es: 'Anillo Tesla', en: 'Tesla Ring', color: '#ffd166' },
      drone: { es: 'Dron Escolta', en: 'Escort Drone', color: '#38f8d4' },
      evo_cryo_aegis: { es: 'Escudo Criogénico', en: 'Cryo-Aegis Drone', color: '#7ef3ff' },
      evo_singularity: { es: 'Vórtice Singularidad', en: 'Singularity', color: '#d896ff' },
      ultimates: { es: 'Habilidades Ultimate', en: 'Ultimates', color: '#ff9e2c' },
      ult_nova: { es: 'Pulso Nova', en: 'Nova Pulse', color: '#22e8ff' },
      ult_storm: { es: 'Tormenta de Rayos', en: 'Lightning Storm', color: '#c06cff' },
      ult_beam: { es: 'Rayo Solar', en: 'Solar Beam', color: '#ff9e2c' },
      planets: { es: 'Sobrecarga Planetaria', en: 'Planet Overload', color: '#2ef2a6' },
      fleet: { es: 'Flota Escolta', en: 'Escort Fleet', color: '#60a5fa' },
      defenses: { es: 'Defensas Colonia', en: 'Colony Defenses', color: '#f472b6' }
    };
    const rows = [];
    let total = 0;
    const keys = Object.keys(log);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const val = Math.max(0, Math.round(Number(log[k]) || 0));
      if (val <= 0) continue;
      total += val;
      const meta = labels[k] || { es: k, en: k, color: '#38bdf8' };
      rows.push({
        id: k,
        label: isEn ? meta.en : meta.es,
        color: meta.color,
        damage: val,
        pct: 0
      });
    }
    if (total <= 0) return [];
    rows.sort(function (a, b) { return b.damage - a.damage; });
    const top = rows.slice(0, 4);
    for (let j = 0; j < top.length; j++) {
      top[j].pct = Math.max(1, Math.round((top[j].damage / total) * 100));
    }
    return top;
  }

  function evaluateOneHandAssist(playerPos, enemyBullets, enemies, dashReady, ultState) {
    const res = { shouldDash: false, dashDirX: 0, dashDirY: 0, triggerUltId: null };
    const p = playerPos || { x: 0, y: 0 };

    // 1. Auto-Dash if an enemy bullet is imminently about to hit the player
    if (dashReady && Array.isArray(enemyBullets) && enemyBullets.length > 0) {
      for (let i = 0; i < enemyBullets.length; i++) {
        const b = enemyBullets[i];
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4 && dist < 44) {
          // Check if bullet velocity is heading toward player
          const bSpd = Math.hypot(b.vx || 0, b.vy || 0) || 1;
          const dot = (dx * (b.vx || 0) + dy * (b.vy || 0)) / (dist * bSpd);
          if (dot > 0.65) {
            // Dash perpendicular to bullet trajectory
            res.shouldDash = true;
            res.dashDirX = -(b.vy || 0) / bSpd;
            res.dashDirY = (b.vx || 0) / bSpd;
            return res;
          }
        }
      }
    }

    // 2. Smart Auto-Ultimate when surrounded or facing a boss
    if (ultState && ultState.charges >= 1 && Array.isArray(enemies) && enemies.length > 0) {
      let closeCount = 0;
      let bossNear = false;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (e.type === 'boss' && d < 320) bossNear = true;
        if (d < 150) closeCount++;
      }
      if (ultState.charges >= 3 && (bossNear || enemies.length >= 14)) {
        res.triggerUltId = 'beam';
      } else if (ultState.charges >= 2 && (bossNear || closeCount >= 6)) {
        res.triggerUltId = 'storm';
      } else if (ultState.charges >= 1 && closeCount >= 7) {
        res.triggerUltId = 'nova';
      }
    }
    return res;
  }

  function mergeCloudSave(localEnvelope, cloudEnvelope) {
    const loc = localEnvelope && typeof localEnvelope === 'object' ? localEnvelope : {};
    const cld = cloudEnvelope && typeof cloudEnvelope === 'object' ? cloudEnvelope : {};
    const locBest = loc.best ? parseBestRecord(JSON.stringify(loc.best)) : { bestTime: 0, bestKills: 0, bestLevel: 1 };
    const cldBest = cld.best ? parseBestRecord(JSON.stringify(cld.best)) : { bestTime: 0, bestKills: 0, bestLevel: 1 };
    const mergedBest = mergeBestRecord(locBest, {
      time: cldBest.bestTime,
      kills: cldBest.bestKills,
      level: cldBest.bestLevel
    }).record;

    const locMeta = parseMetaState(loc.meta ? JSON.stringify(loc.meta) : null);
    const cldMeta = parseMetaState(cld.meta ? JSON.stringify(cld.meta) : null);

    const shipSet = {};
    const unlockedShips = [];
    locMeta.unlockedShips.concat(cldMeta.unlockedShips).forEach(function (s) {
      if (!shipSet[s]) { shipSet[s] = true; unlockedShips.push(s); }
    });
    const skinSet = {};
    const unlockedSkins = [];
    locMeta.unlockedSkins.concat(cldMeta.unlockedSkins).forEach(function (s) {
      if (!skinSet[s]) { skinSet[s] = true; unlockedSkins.push(s); }
    });
    const clearedSet = {};
    const clearedSectors = [];
    locMeta.clearedSectors.concat(cldMeta.clearedSectors).forEach(function (s) {
      if (!clearedSet[s]) { clearedSet[s] = true; clearedSectors.push(s); }
    });
    const mergedDaily = Object.assign({}, locMeta.dailyScores);
    Object.keys(cldMeta.dailyScores || {}).forEach(function (dateKey) {
      const a = mergedDaily[dateKey];
      const b = cldMeta.dailyScores[dateKey];
      if (!a || (b && (b.score || 0) > (a.score || 0))) {
        mergedDaily[dateKey] = b;
      }
    });

    const mergedFtue = {
      planet: Boolean((locMeta.ftueFlags && locMeta.ftueFlags.planet) || (cldMeta.ftueFlags && cldMeta.ftueFlags.planet)),
      ult: Boolean((locMeta.ftueFlags && locMeta.ftueFlags.ult) || (cldMeta.ftueFlags && cldMeta.ftueFlags.ult)),
      dash: Boolean((locMeta.ftueFlags && locMeta.ftueFlags.dash) || (cldMeta.ftueFlags && cldMeta.ftueFlags.dash)),
      empireTutorial: Boolean((locMeta.ftueFlags && locMeta.ftueFlags.empireTutorial) || (cldMeta.ftueFlags && cldMeta.ftueFlags.empireTutorial))
    };

    const combinedHistory = (locMeta.runHistory || []).concat(cldMeta.runHistory || []);
    const historySeen = {};
    const mergedHistory = [];
    for (let hi = 0; hi < combinedHistory.length; hi++) {
      const h = combinedHistory[hi];
      if (!h) continue;
      const key = h.ts + '_' + h.score + '_' + h.kills;
      if (!historySeen[key]) {
        historySeen[key] = true;
        mergedHistory.push(h);
      }
    }
    mergedHistory.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });

    const cldNewer = (Number(cld.updatedAt) || 0) > (Number(loc.updatedAt) || 0);
    const mergedMeta = parseMetaState(JSON.stringify({
      credits: Math.max(locMeta.credits, cldMeta.credits),
      selectedShip: cldNewer && unlockedShips.indexOf(cldMeta.selectedShip) !== -1 ? cldMeta.selectedShip : locMeta.selectedShip,
      unlockedShips: unlockedShips,
      selectedSkin: cldNewer && unlockedSkins.indexOf(cldMeta.selectedSkin) !== -1 ? cldMeta.selectedSkin : locMeta.selectedSkin,
      unlockedSkins: unlockedSkins,
      riskModifiers: cldNewer ? cldMeta.riskModifiers : locMeta.riskModifiers,
      oneHandAssist: cldNewer ? cldMeta.oneHandAssist : locMeta.oneHandAssist,
      musicVolume: cldNewer ? cldMeta.musicVolume : locMeta.musicVolume,
      sfxVolume: cldNewer ? cldMeta.sfxVolume : locMeta.sfxVolume,
      gfxQuality: cldNewer ? cldMeta.gfxQuality : locMeta.gfxQuality,
      careerStats: {
        totalSlingshots: Math.max(locMeta.careerStats.totalSlingshots, cldMeta.careerStats.totalSlingshots),
        totalOverloads: Math.max(locMeta.careerStats.totalOverloads, cldMeta.careerStats.totalOverloads),
        totalDodges: Math.max(locMeta.careerStats.totalDodges, cldMeta.careerStats.totalDodges),
        bestCombo: Math.max(locMeta.careerStats.bestCombo, cldMeta.careerStats.bestCombo)
      },
      upgrades: {
        armor: Math.max(locMeta.upgrades.armor, cldMeta.upgrades.armor),
        magnet: Math.max(locMeta.upgrades.magnet, cldMeta.upgrades.magnet),
        reroll: Math.max(locMeta.upgrades.reroll, cldMeta.upgrades.reroll)
      },
      unlockedSectorIndex: Math.max(locMeta.unlockedSectorIndex, cldMeta.unlockedSectorIndex),
      clearedSectors: clearedSectors,
      selectedMode: cldNewer ? cldMeta.selectedMode : locMeta.selectedMode,
      selectedSectorIndex: Math.max(1, Math.min(Math.max(locMeta.unlockedSectorIndex, cldMeta.unlockedSectorIndex), cldNewer ? cldMeta.selectedSectorIndex : locMeta.selectedSectorIndex)),
      hapticsEnabled: cldNewer ? cldMeta.hapticsEnabled : locMeta.hapticsEnabled,
      language: cldNewer ? cldMeta.language : locMeta.language,
      dailyScores: mergedDaily,
      missions: cldNewer ? cldMeta.missions : locMeta.missions,
      runHistory: mergedHistory.slice(0, 5),
      ftueFlags: mergedFtue,
      empire: mergeEmpireStates(locMeta.empire, cldMeta.empire, cldNewer)
    }));

    return {
      v: 4,
      updatedAt: Math.max(Number(loc.updatedAt) || 0, Number(cld.updatedAt) || 0),
      best: mergedBest,
      meta: mergedMeta
    };
  }

  /* -------------------------------------------------------------------
   * ORBITAL EMPIRE (COLONY, RESOURCES, TECH, FLEET, GALAXY)
   * ----------------------------------------------------------------- */
  const EMPIRE_BUILDINGS = [
    {
      id: 'metal_mine',
      nameEs: 'Mina de Metal',
      nameEn: 'Metal Mine',
      descEs: 'Extrae Metal del núcleo planetario de forma pasiva.',
      descEn: 'Passively extracts Metal from your colony core.',
      baseCost: { metal: 40, crystal: 15, deuterium: 0 },
      costMult: 1.45,
      maxLv: 12,
      baseProd: 18,
      energyUse: 10,
      resource: 'metal'
    },
    {
      id: 'crystal_mine',
      nameEs: 'Mina de Cristal',
      nameEn: 'Crystal Mine',
      descEs: 'Refina Cristal esencial para tecnología, escudos y sondas.',
      descEn: 'Refines Crystal needed for tech, shields, and probes.',
      baseCost: { metal: 48, crystal: 24, deuterium: 0 },
      costMult: 1.48,
      maxLv: 12,
      baseProd: 12,
      energyUse: 12,
      resource: 'crystal'
    },
    {
      id: 'deut_synth',
      nameEs: 'Sintetizador Deuterio',
      nameEn: 'Deuterium Synth',
      descEs: 'Sintetiza Deuterio para motores, cruceros y expediciones.',
      descEn: 'Synthesizes Deuterium for drives, cruisers, and expeditions.',
      baseCost: { metal: 70, crystal: 38, deuterium: 0 },
      costMult: 1.5,
      maxLv: 10,
      baseProd: 7,
      energyUse: 16,
      resource: 'deuterium'
    },
    {
      id: 'solar_plant',
      nameEs: 'Planta Solar',
      nameEn: 'Solar Plant',
      descEs: 'Genera Energía para mantener las minas al 100%.',
      descEn: 'Generates Energy to keep mines running at 100%.',
      baseCost: { metal: 45, crystal: 20, deuterium: 0 },
      costMult: 1.42,
      maxLv: 14,
      energyProd: 34
    },
    {
      id: 'research_lab',
      nameEs: 'Laboratorio I+D',
      nameEn: 'Research Lab',
      descEs: 'Desbloquea tecnologías avanzadas y reduce su coste -5%/nv.',
      descEn: 'Unlocks advanced research and cuts tech cost -5%/lv.',
      baseCost: { metal: 75, crystal: 55, deuterium: 10 },
      costMult: 1.55,
      maxLv: 8,
      researchDiscount: 0.05
    }
  ];

  const EMPIRE_RESEARCH = [
    {
      id: 'weapons_tech',
      nameEs: 'Tecnología Militar',
      nameEn: 'Weapons Tech',
      descEs: '+8% daño base en todas las armas de tu nave.',
      descEn: '+8% base damage on all ship weapons.',
      req: { research_lab: 1 },
      baseCost: { metal: 55, crystal: 35, deuterium: 10 },
      costMult: 1.65,
      maxLv: 10
    },
    {
      id: 'armor_tech',
      nameEs: 'Tecnología Blindaje',
      nameEn: 'Armor Tech',
      descEs: '+15 HP máximo a tu nave y +40 HP al núcleo de colonia.',
      descEn: '+15 max HP for your ship and +40 Colony Core HP.',
      req: { research_lab: 1 },
      baseCost: { metal: 65, crystal: 25, deuterium: 0 },
      costMult: 1.62,
      maxLv: 10
    },
    {
      id: 'shield_tech',
      nameEs: 'Tecnología Escudos',
      nameEn: 'Shielding Tech',
      descEs: 'Inicias cada partida con un Escudo Orbital (+18/nv).',
      descEn: 'Start every run with an Orbital Shield buffer (+18/lv).',
      req: { research_lab: 1 },
      baseCost: { metal: 45, crystal: 55, deuterium: 15 },
      costMult: 1.65,
      maxLv: 8
    },
    {
      id: 'impulse_drive',
      nameEs: 'Motor de Impulso',
      nameEn: 'Impulse Drive',
      descEs: '+5% velocidad de nave y -7% recarga de Dash.',
      descEn: '+5% ship speed and -7% Dash cooldown.',
      req: { research_lab: 1, weapons_tech: 1 },
      baseCost: { metal: 55, crystal: 45, deuterium: 22 },
      costMult: 1.65,
      maxLv: 8
    },
    {
      id: 'astrophysics',
      nameEs: 'Astrofísica',
      nameEn: 'Astrophysics',
      descEs: '+1 ranura de expedición cada 2 nv y +15% botín de expedición.',
      descEn: '+1 expedition slot per 2 lv and +15% expedition loot.',
      req: { research_lab: 2 },
      baseCost: { metal: 85, crystal: 80, deuterium: 40 },
      costMult: 1.72,
      maxLv: 6
    }
  ];

  const EMPIRE_FLEET = [
    {
      id: 'light_fighter',
      nameEs: 'Cazador Ligero',
      nameEn: 'Light Fighter',
      descEs: 'Escolta ágil que combate junto a ti (máx. 3 activos) y hace expediciones.',
      descEn: 'Agile wingman fighting beside you (max 3 active) & expeditions.',
      cost: { metal: 55, crystal: 20, deuterium: 0 },
      power: 12,
      maxDeploy: 3
    },
    {
      id: 'cruiser',
      nameEs: 'Crucero',
      nameEn: 'Cruiser',
      descEs: 'Escolta pesada de plasma anti-jefes (máx. 2 activos) y gran poder en expedición.',
      descEn: 'Heavy anti-boss plasma escort (max 2 active) & strong expeditions.',
      cost: { metal: 130, crystal: 55, deuterium: 20 },
      power: 34,
      maxDeploy: 2
    },
    {
      id: 'recycler',
      nameEs: 'Reciclador',
      nameEn: 'Recycler',
      descEs: '+35% recursos al recoger Campos de Escombros en Galaxia y combate.',
      descEn: '+35% yield when harvesting Debris Fields in Galaxy & combat.',
      cost: { metal: 80, crystal: 35, deuterium: 12 },
      power: 10,
      debrisBonus: 0.35
    },
    {
      id: 'espionage_probe',
      nameEs: 'Sonda Espionaje',
      nameEn: 'Espionage Probe',
      descEs: 'Espía planetas en Galaxia para revelar botín y ganar +15% daño táctico.',
      descEn: 'Spy Galaxy planets to reveal loot and gain +15% tactical damage.',
      cost: { metal: 15, crystal: 30, deuterium: 0 },
      power: 2
    }
  ];

  const EMPIRE_DEFENSES = [
    {
      id: 'light_laser',
      nameEs: 'Láser Ligero',
      nameEn: 'Light Laser',
      descEs: 'Torreta rápida montada en tu Colonia (modo Defensa de Colonia).',
      descEn: 'Rapid-fire turret mounted on your Colony (Colony Defense mode).',
      cost: { metal: 45, crystal: 15, deuterium: 0 },
      maxQty: 8,
      dps: 18
    },
    {
      id: 'gauss_cannon',
      nameEs: 'Cañón Gauss',
      nameEn: 'Gauss Cannon',
      descEs: 'Cañón magnético perforante anti-tanques y jefes en tu Colonia.',
      descEn: 'Piercing railgun turret targeting heavies & bosses at your Colony.',
      cost: { metal: 120, crystal: 65, deuterium: 20 },
      maxQty: 5,
      dps: 48
    },
    {
      id: 'shield_dome',
      nameEs: 'Cúpula de Escudo',
      nameEn: 'Shield Dome',
      descEs: 'Envuelve tu Colonia con un escudo regenerativo (+160 HP/cúpula).',
      descEn: 'Wraps your Colony in a regenerating dome (+160 HP/dome).',
      cost: { metal: 160, crystal: 120, deuterium: 35 },
      maxQty: 3,
      shieldHp: 160
    }
  ];

  const EMPIRE_GALAXY_PLANETS = [
    { sectorIndex: 1, coord: '1:1:1', metalMult: 1.3, crystalMult: 1.0, deutMult: 0.8, intelEs: 'Rico en Metal · Enjambres ligeros', intelEn: 'Metal-rich · Light swarms' },
    { sectorIndex: 2, coord: '1:1:2', metalMult: 1.5, crystalMult: 1.1, deutMult: 1.0, intelEs: 'Núcleo Magmático · +50% Metal en asteroides', intelEn: 'Magma Core · +50% asteroid Metal' },
    { sectorIndex: 3, coord: '1:1:3', metalMult: 1.1, crystalMult: 1.6, deutMult: 1.2, intelEs: 'Deriva Glacial · Cristales de alta pureza', intelEn: 'Glacial Drift · High-purity Crystals' },
    { sectorIndex: 4, coord: '1:1:4', metalMult: 1.2, crystalMult: 1.4, deutMult: 1.6, intelEs: 'Tormenta Iónica · Abundante Deuterio', intelEn: 'Ion Storm · Abundant Deuterium' },
    { sectorIndex: 5, coord: '1:1:5', metalMult: 1.6, crystalMult: 1.6, deutMult: 1.8, intelEs: 'Colmena Vacío · Botín máximo de escombros', intelEn: 'Void Hive · Maximum debris yield' }
  ];

  const EMPIRE_TUTORIAL_STEPS = [
    {
      id: 'colony',
      tab: 'colony',
      titleEs: '1. Colonia: Minas y Producción Offline',
      titleEn: '1. Colony: Mines & Offline Production',
      bodyEs: 'Tus minas producen Metal, Cristal y Deuterio cada segundo — incluso hasta 8 h mientras no juegas. Si la Energía baja del 100%, las minas rinden menos.',
      bodyEn: 'Your mines produce Metal, Crystal & Deuterium every second — even up to 8h offline. If Energy drops below 100%, mine output slows down.',
      tipEs: 'Consejo: sube tus Minas, mantén la Planta Solar en positivo y construye el Laboratorio I+D.',
      tipEn: 'Tip: upgrade Mines, keep Solar Plant above 100%, and build the Research Lab first.'
    },
    {
      id: 'research',
      tab: 'research',
      titleEs: '2. I+D: Mejoras Permanentes de Combate',
      titleEn: '2. R&D: Permanent Combat Techs',
      bodyEs: 'Cada tecnología investigada potencia tu nave en todas las partidas: más daño, más salud, Escudo Orbital inicial, Dash más rápido y más expediciones.',
      bodyEn: 'Every researched tech permanently boosts your ship across all runs: higher damage, armor, starting Orbital Shield, faster Dash & extra expeditions.',
      tipEs: 'Consejo: algunas tecnologías piden subir primero el nivel del Laboratorio I+D en Colonia.',
      tipEn: 'Tip: advanced techs require upgrading your Research Lab in the Colony tab first.'
    },
    {
      id: 'fleet',
      tab: 'fleet',
      titleEs: '3. Flota: Escoltas Reales y Expediciones',
      titleEn: '3. Fleet: Live Wingmen & Expeditions',
      bodyEs: 'Tus Cazas Ligeros (hasta 3) y Cruceros (hasta 2) disponibles vuelan junto a ti y disparan en combate real. También puedes enviar naves a Expediciones cronometradas.',
      bodyEn: 'Available Light Fighters (up to 3) & Cruisers (up to 2) fly beside you and fire in live combat. You can also send ships on timed Expeditions for bonus loot.',
      tipEs: 'Consejo: las naves en expedición quedan ocupadas hasta que vuelvan y reclames su botín.',
      tipEn: 'Tip: ships on an expedition stay busy until they return and you claim their rewards.'
    },
    {
      id: 'defense',
      tab: 'defense',
      titleEs: '4. Defensa: Torretas y Modo Asedio',
      titleEn: '4. Defense: Turrets & Colony Siege Mode',
      bodyEs: 'Construye Láseres Ligeros, Cañones Gauss y Cúpulas de Escudo para fortificar tu base [1:1:0]. En el menú principal elige el modo Defensa para combatir junto a ellas.',
      bodyEn: 'Build Light Lasers, Gauss Cannons & Shield Domes to fortify [1:1:0]. Pick the Defense mode on the title screen to fight alongside your live rotating turrets.',
      tipEs: 'Consejo: resistir las 5 oleadas y vencer al Jefe de asedio da un botín enorme de recursos.',
      tipEn: 'Tip: surviving all 5 siege waves and defeating the Boss yields massive resource loot.'
    },
    {
      id: 'galaxy',
      tab: 'galaxy',
      titleEs: '5. Galaxia: Espionaje y Reciclaje',
      titleEn: '5. Galaxy: Spy Probes & Debris Fields',
      bodyEs: 'En el mapa [1:1:1–5] lanza una Sonda para espiar un sector (+15% daño táctico y +8% crítico allí) y usa Recicladores para recoger los Campos de Escombros tras cada partida.',
      bodyEn: 'On the [1:1:1–5] map, send a Probe to spy a sector (+15% tactical damage & +8% crit there) and deploy Recyclers to harvest Debris Fields left after runs.',
      tipEs: 'Consejo: ¡ya tienes 2 Sondas, 1 Reciclador y un Campo de Escombros en [1:1:1] listos para probar!',
      tipEn: 'Tip: you start with 2 Probes, 1 Recycler & a starter Debris Field at [1:1:1] ready to test!'
    }
  ];

  function createDefaultEmpireState(nowMs) {
    const ts = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    return {
      resources: { metal: 120, crystal: 65, deuterium: 20 },
      buildings: { metal_mine: 1, crystal_mine: 1, deut_synth: 0, solar_plant: 1, research_lab: 0 },
      research: { weapons_tech: 0, armor_tech: 0, shield_tech: 0, impulse_drive: 0, astrophysics: 0 },
      fleet: { light_fighter: 1, cruiser: 0, recycler: 1, espionage_probe: 2 },
      defenses: { light_laser: 2, gauss_cannon: 0, shield_dome: 1 },
      expeditions: [],
      spiedSectors: [],
      debrisFields: { 1: { metal: 45, crystal: 22 } },
      lastTickAt: ts,
      defenseClears: 0
    };
  }

  function normalizeEmpireState(raw, nowMs) {
    const def = createDefaultEmpireState(nowMs);
    if (!raw || typeof raw !== 'object') return def;
    const r = raw.resources || {};
    const b = raw.buildings || {};
    const t = raw.research || {};
    const f = raw.fleet || {};
    const d = raw.defenses || {};
    const exps = Array.isArray(raw.expeditions)
      ? raw.expeditions.filter(function (e) { return e && typeof e.id === 'string' && e.endsAt > 0; }).slice(0, 4)
      : [];
    const spied = Array.isArray(raw.spiedSectors)
      ? raw.spiedSectors.filter(function (n) { return n >= 1 && n <= 5; })
      : [];
    const debris = {};
    if (raw.debrisFields && typeof raw.debrisFields === 'object') {
      Object.keys(raw.debrisFields).forEach(function (k) {
        const idx = Number(k);
        const item = raw.debrisFields[k];
        if (idx >= 1 && idx <= 5 && item && ((item.metal || 0) > 0 || (item.crystal || 0) > 0)) {
          debris[idx] = {
            metal: Math.max(0, Math.floor(Number(item.metal) || 0)),
            crystal: Math.max(0, Math.floor(Number(item.crystal) || 0))
          };
        }
      });
    }
    return {
      resources: {
        metal: Math.max(0, Math.floor(Number(r.metal) || 0)),
        crystal: Math.max(0, Math.floor(Number(r.crystal) || 0)),
        deuterium: Math.max(0, Math.floor(Number(r.deuterium) || 0))
      },
      buildings: {
        metal_mine: Math.max(0, Math.min(12, Math.floor(Number(b.metal_mine) || 0))),
        crystal_mine: Math.max(0, Math.min(12, Math.floor(Number(b.crystal_mine) || 0))),
        deut_synth: Math.max(0, Math.min(10, Math.floor(Number(b.deut_synth) || 0))),
        solar_plant: Math.max(0, Math.min(14, Math.floor(Number(b.solar_plant) || 0))),
        research_lab: Math.max(0, Math.min(8, Math.floor(Number(b.research_lab) || 0)))
      },
      research: {
        weapons_tech: Math.max(0, Math.min(10, Math.floor(Number(t.weapons_tech) || 0))),
        armor_tech: Math.max(0, Math.min(10, Math.floor(Number(t.armor_tech) || 0))),
        shield_tech: Math.max(0, Math.min(8, Math.floor(Number(t.shield_tech) || 0))),
        impulse_drive: Math.max(0, Math.min(8, Math.floor(Number(t.impulse_drive) || 0))),
        astrophysics: Math.max(0, Math.min(6, Math.floor(Number(t.astrophysics) || 0)))
      },
      fleet: {
        light_fighter: Math.max(0, Math.min(20, Math.floor(Number(f.light_fighter) || 0))),
        cruiser: Math.max(0, Math.min(12, Math.floor(Number(f.cruiser) || 0))),
        recycler: Math.max(0, Math.min(10, Math.floor(Number(f.recycler) || 0))),
        espionage_probe: Math.max(0, Math.min(25, Math.floor(Number(f.espionage_probe) || 0)))
      },
      defenses: {
        light_laser: Math.max(0, Math.min(8, Math.floor(Number(d.light_laser) || 0))),
        gauss_cannon: Math.max(0, Math.min(5, Math.floor(Number(d.gauss_cannon) || 0))),
        shield_dome: Math.max(0, Math.min(3, Math.floor(Number(d.shield_dome) || 0)))
      },
      expeditions: exps,
      spiedSectors: spied,
      debrisFields: debris,
      lastTickAt: typeof raw.lastTickAt === 'number' && isFinite(raw.lastTickAt) ? raw.lastTickAt : def.lastTickAt,
      defenseClears: Math.max(0, Math.floor(Number(raw.defenseClears) || 0))
    };
  }

  function mergeEmpireStates(locEmp, cldEmp, cldNewer) {
    const a = normalizeEmpireState(locEmp);
    const b = normalizeEmpireState(cldEmp);
    const spiedSet = {};
    const spied = [];
    a.spiedSectors.concat(b.spiedSectors).forEach(function (s) {
      if (!spiedSet[s]) { spiedSet[s] = true; spied.push(s); }
    });
    const debris = Object.assign({}, a.debrisFields);
    Object.keys(b.debrisFields).forEach(function (k) {
      const cur = debris[k];
      const inc = b.debrisFields[k];
      if (!cur || (inc.metal + inc.crystal) > (cur.metal + cur.crystal)) {
        debris[k] = { metal: inc.metal, crystal: inc.crystal };
      }
    });
    return normalizeEmpireState({
      resources: {
        metal: Math.max(a.resources.metal, b.resources.metal),
        crystal: Math.max(a.resources.crystal, b.resources.crystal),
        deuterium: Math.max(a.resources.deuterium, b.resources.deuterium)
      },
      buildings: {
        metal_mine: Math.max(a.buildings.metal_mine, b.buildings.metal_mine),
        crystal_mine: Math.max(a.buildings.crystal_mine, b.buildings.crystal_mine),
        deut_synth: Math.max(a.buildings.deut_synth, b.buildings.deut_synth),
        solar_plant: Math.max(a.buildings.solar_plant, b.buildings.solar_plant),
        research_lab: Math.max(a.buildings.research_lab, b.buildings.research_lab)
      },
      research: {
        weapons_tech: Math.max(a.research.weapons_tech, b.research.weapons_tech),
        armor_tech: Math.max(a.research.armor_tech, b.research.armor_tech),
        shield_tech: Math.max(a.research.shield_tech, b.research.shield_tech),
        impulse_drive: Math.max(a.research.impulse_drive, b.research.impulse_drive),
        astrophysics: Math.max(a.research.astrophysics, b.research.astrophysics)
      },
      fleet: {
        light_fighter: Math.max(a.fleet.light_fighter, b.fleet.light_fighter),
        cruiser: Math.max(a.fleet.cruiser, b.fleet.cruiser),
        recycler: Math.max(a.fleet.recycler, b.fleet.recycler),
        espionage_probe: Math.max(a.fleet.espionage_probe, b.fleet.espionage_probe)
      },
      defenses: {
        light_laser: Math.max(a.defenses.light_laser, b.defenses.light_laser),
        gauss_cannon: Math.max(a.defenses.gauss_cannon, b.defenses.gauss_cannon),
        shield_dome: Math.max(a.defenses.shield_dome, b.defenses.shield_dome)
      },
      expeditions: cldNewer ? b.expeditions : a.expeditions,
      spiedSectors: spied,
      debrisFields: debris,
      lastTickAt: Math.max(a.lastTickAt, b.lastTickAt),
      defenseClears: Math.max(a.defenseClears, b.defenseClears)
    });
  }

  function getEmpireEnergy(empire) {
    const emp = normalizeEmpireState(empire);
    const b = emp.buildings;
    const solarLv = b.solar_plant || 0;
    const produced = solarLv > 0 ? Math.round(34 * solarLv * Math.pow(1.12, solarLv - 1)) : 12;
    const consumed =
      (b.metal_mine || 0) * 10 +
      (b.crystal_mine || 0) * 12 +
      (b.deut_synth || 0) * 16;
    const factor = consumed <= 0 ? 1 : Math.min(1, Math.max(0.35, produced / consumed));
    return {
      produced: produced,
      consumed: consumed,
      net: produced - consumed,
      factor: Number(factor.toFixed(2))
    };
  }

  function getEmpireProductionRates(empire) {
    const emp = normalizeEmpireState(empire);
    const b = emp.buildings;
    const energy = getEmpireEnergy(emp);
    const mLv = b.metal_mine || 0;
    const cLv = b.crystal_mine || 0;
    const dLv = b.deut_synth || 0;
    const metalPerMin = Number(((mLv > 0 ? 18 * mLv * Math.pow(1.12, mLv - 1) : 6) * energy.factor).toFixed(1));
    const crystalPerMin = Number(((cLv > 0 ? 12 * cLv * Math.pow(1.12, cLv - 1) : 3) * energy.factor).toFixed(1));
    const deutPerMin = Number(((dLv > 0 ? 7 * dLv * Math.pow(1.12, dLv - 1) : 0) * energy.factor).toFixed(1));
    const storageCap = {
      metal: 1200 + mLv * 450,
      crystal: 800 + cLv * 320,
      deuterium: 500 + dLv * 240
    };
    return {
      metalPerMin: metalPerMin,
      crystalPerMin: crystalPerMin,
      deutPerMin: deutPerMin,
      energy: energy,
      storageCap: storageCap
    };
  }

  function tickEmpireProduction(empire, nowMs) {
    const ts = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    const emp = normalizeEmpireState(empire, ts);
    const elapsedSec = Math.max(0, Math.min(8 * 3600, (ts - emp.lastTickAt) / 1000));
    if (elapsedSec < 5) {
      return { empire: emp, gained: { metal: 0, crystal: 0, deuterium: 0 }, elapsedSec: elapsedSec };
    }
    const rates = getEmpireProductionRates(emp);
    const mins = elapsedSec / 60;
    const addM = Math.floor(rates.metalPerMin * mins);
    const addC = Math.floor(rates.crystalPerMin * mins);
    const addD = Math.floor(rates.deutPerMin * mins);
    const prevM = emp.resources.metal;
    const prevC = emp.resources.crystal;
    const prevD = emp.resources.deuterium;
    emp.resources.metal = Math.min(rates.storageCap.metal, prevM + addM);
    emp.resources.crystal = Math.min(rates.storageCap.crystal, prevC + addC);
    emp.resources.deuterium = Math.min(rates.storageCap.deuterium, prevD + addD);
    // Only advance lastTickAt if at least 1 resource was ticked (prevents losing fractional seconds on rapid polling)
    const gainedM = emp.resources.metal - prevM;
    const gainedC = emp.resources.crystal - prevC;
    const gainedD = emp.resources.deuterium - prevD;
    if (addM > 0 || addC > 0 || addD > 0) {
      emp.lastTickAt = ts;
    }
    return {
      empire: emp,
      gained: { metal: gainedM, crystal: gainedC, deuterium: gainedD },
      elapsedSec: Math.round(elapsedSec)
    };
  }

  function getBuildingCost(buildingId, currentLevel) {
    const def = EMPIRE_BUILDINGS.find(function (b) { return b.id === buildingId; });
    if (!def) return { metal: 0, crystal: 0, deuterium: 0 };
    const lv = Math.max(0, Math.floor(Number(currentLevel) || 0));
    const scale = Math.pow(def.costMult, lv);
    return {
      metal: Math.round(def.baseCost.metal * scale),
      crystal: Math.round(def.baseCost.crystal * scale),
      deuterium: Math.round(def.baseCost.deuterium * scale)
    };
  }

  function getResearchCost(techId, currentLevel, labLevel) {
    const def = EMPIRE_RESEARCH.find(function (t) { return t.id === techId; });
    if (!def) return { metal: 0, crystal: 0, deuterium: 0 };
    const lv = Math.max(0, Math.floor(Number(currentLevel) || 0));
    const discount = Math.max(0.6, 1 - Math.max(0, (labLevel || 0) - 1) * 0.05);
    const scale = Math.pow(def.costMult, lv) * discount;
    return {
      metal: Math.round(def.baseCost.metal * scale),
      crystal: Math.round(def.baseCost.crystal * scale),
      deuterium: Math.round(def.baseCost.deuterium * scale)
    };
  }

  function canAffordResources(res, cost) {
    const r = res || { metal: 0, crystal: 0, deuterium: 0 };
    const c = cost || { metal: 0, crystal: 0, deuterium: 0 };
    return (r.metal || 0) >= (c.metal || 0) &&
      (r.crystal || 0) >= (c.crystal || 0) &&
      (r.deuterium || 0) >= (c.deuterium || 0);
  }

  function spendResources(res, cost) {
    res.metal = Math.max(0, (res.metal || 0) - (cost.metal || 0));
    res.crystal = Math.max(0, (res.crystal || 0) - (cost.crystal || 0));
    res.deuterium = Math.max(0, (res.deuterium || 0) - (cost.deuterium || 0));
  }

  function checkResearchPrereqs(empire, techId) {
    const emp = normalizeEmpireState(empire);
    const def = EMPIRE_RESEARCH.find(function (t) { return t.id === techId; });
    if (!def) return { met: false, missing: [] };
    const missing = [];
    const keys = Object.keys(def.req || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const need = def.req[k];
      const cur = emp.buildings[k] !== undefined ? emp.buildings[k] : (emp.research[k] || 0);
      if (cur < need) {
        missing.push({ id: k, need: need, cur: cur });
      }
    }
    return { met: missing.length === 0, missing: missing };
  }

  function upgradeEmpireBuilding(meta, buildingId) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const def = EMPIRE_BUILDINGS.find(function (b) { return b.id === buildingId; });
    if (!def) return { ok: false, meta: next };
    const curLv = next.empire.buildings[buildingId] || 0;
    if (curLv >= def.maxLv) return { ok: false, meta: next, reason: 'max' };
    const cost = getBuildingCost(buildingId, curLv);
    if (!canAffordResources(next.empire.resources, cost)) return { ok: false, meta: next, reason: 'funds', cost: cost };
    spendResources(next.empire.resources, cost);
    next.empire.buildings[buildingId] = curLv + 1;
    return { ok: true, meta: next, cost: cost, newLevel: curLv + 1 };
  }

  function upgradeEmpireResearch(meta, techId) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const def = EMPIRE_RESEARCH.find(function (t) { return t.id === techId; });
    if (!def) return { ok: false, meta: next };
    const curLv = next.empire.research[techId] || 0;
    if (curLv >= def.maxLv) return { ok: false, meta: next, reason: 'max' };
    const pre = checkResearchPrereqs(next.empire, techId);
    if (!pre.met) return { ok: false, meta: next, reason: 'prereq', missing: pre.missing };
    const cost = getResearchCost(techId, curLv, next.empire.buildings.research_lab || 0);
    if (!canAffordResources(next.empire.resources, cost)) return { ok: false, meta: next, reason: 'funds', cost: cost };
    spendResources(next.empire.resources, cost);
    next.empire.research[techId] = curLv + 1;
    return { ok: true, meta: next, cost: cost, newLevel: curLv + 1 };
  }

  function buildEmpireShip(meta, shipId, qty) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const def = EMPIRE_FLEET.find(function (f) { return f.id === shipId; });
    const count = Math.max(1, Math.min(5, Math.floor(Number(qty) || 1)));
    if (!def) return { ok: false, meta: next };
    const maxMap = { light_fighter: 20, cruiser: 12, recycler: 10, espionage_probe: 25 };
    const cur = next.empire.fleet[shipId] || 0;
    if (cur + count > (maxMap[shipId] || 20)) return { ok: false, meta: next, reason: 'max' };
    const cost = {
      metal: def.cost.metal * count,
      crystal: def.cost.crystal * count,
      deuterium: def.cost.deuterium * count
    };
    if (!canAffordResources(next.empire.resources, cost)) return { ok: false, meta: next, reason: 'funds', cost: cost };
    spendResources(next.empire.resources, cost);
    next.empire.fleet[shipId] = cur + count;
    return { ok: true, meta: next, cost: cost, newCount: cur + count };
  }

  function buildEmpireDefense(meta, defenseId, qty) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const def = EMPIRE_DEFENSES.find(function (d) { return d.id === defenseId; });
    const count = Math.max(1, Math.min(3, Math.floor(Number(qty) || 1)));
    if (!def) return { ok: false, meta: next };
    const cur = next.empire.defenses[defenseId] || 0;
    if (cur + count > def.maxQty) return { ok: false, meta: next, reason: 'max' };
    const cost = {
      metal: def.cost.metal * count,
      crystal: def.cost.crystal * count,
      deuterium: def.cost.deuterium * count
    };
    if (!canAffordResources(next.empire.resources, cost)) return { ok: false, meta: next, reason: 'funds', cost: cost };
    spendResources(next.empire.resources, cost);
    next.empire.defenses[defenseId] = cur + count;
    return { ok: true, meta: next, cost: cost, newCount: cur + count };
  }

  function getMaxExpeditionSlots(empire) {
    const emp = normalizeEmpireState(empire);
    return 1 + Math.floor((emp.research.astrophysics || 0) / 2);
  }

  function getAvailableFleet(empire) {
    const emp = normalizeEmpireState(empire);
    const busy = { light_fighter: 0, cruiser: 0, recycler: 0, espionage_probe: 0 };
    for (let i = 0; i < emp.expeditions.length; i++) {
      const sh = emp.expeditions[i].ships || {};
      busy.light_fighter += sh.light_fighter || 0;
      busy.cruiser += sh.cruiser || 0;
      busy.recycler += sh.recycler || 0;
      busy.espionage_probe += sh.espionage_probe || 0;
    }
    return {
      light_fighter: Math.max(0, (emp.fleet.light_fighter || 0) - busy.light_fighter),
      cruiser: Math.max(0, (emp.fleet.cruiser || 0) - busy.cruiser),
      recycler: Math.max(0, (emp.fleet.recycler || 0) - busy.recycler),
      espionage_probe: Math.max(0, (emp.fleet.espionage_probe || 0) - busy.espionage_probe)
    };
  }

  function launchEmpireExpedition(meta, durationSec, nowMs) {
    const ts = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const maxSlots = getMaxExpeditionSlots(next.empire);
    if (next.empire.expeditions.length >= maxSlots) {
      return { ok: false, meta: next, reason: 'slots' };
    }
    const avail = getAvailableFleet(next.empire);
    const sendShips = {
      light_fighter: Math.min(3, avail.light_fighter),
      cruiser: Math.min(2, avail.cruiser),
      recycler: Math.min(1, avail.recycler),
      espionage_probe: avail.light_fighter === 0 && avail.cruiser === 0 ? Math.min(1, avail.espionage_probe) : 0
    };
    const totalSent = sendShips.light_fighter + sendShips.cruiser + sendShips.recycler + sendShips.espionage_probe;
    if (totalSent <= 0) {
      return { ok: false, meta: next, reason: 'no_ships' };
    }
    const dur = Math.max(20, Math.min(300, Math.floor(Number(durationSec) || 60)));
    const deutCost = dur >= 150 ? 15 : (dur >= 75 ? 8 : 0);
    if (next.empire.resources.deuterium < deutCost) {
      return { ok: false, meta: next, reason: 'deuterium', deutCost: deutCost };
    }
    next.empire.resources.deuterium -= deutCost;
    const fleetPower = sendShips.light_fighter * 12 + sendShips.cruiser * 34 + sendShips.recycler * 10 + sendShips.espionage_probe * 2;
    const exp = {
      id: 'exp_' + ts + '_' + next.empire.expeditions.length,
      startedAt: ts,
      endsAt: ts + dur * 1000,
      durationSec: dur,
      ships: sendShips,
      fleetPower: fleetPower
    };
    next.empire.expeditions.push(exp);
    return { ok: true, meta: next, expedition: exp };
  }

  function claimEmpireExpedition(meta, expId, nowMs, rng) {
    const ts = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const idx = next.empire.expeditions.findIndex(function (e) { return e.id === expId; });
    if (idx === -1) return { ok: false, meta: next, reason: 'not_found' };
    const exp = next.empire.expeditions[idx];
    if (ts < exp.endsAt) return { ok: false, meta: next, reason: 'in_progress' };

    next.empire.expeditions.splice(idx, 1);
    const rand = typeof rng === 'function' ? rng : Math.random;
    const astroMult = 1 + (next.empire.research.astrophysics || 0) * 0.15;
    const durScale = exp.durationSec >= 150 ? 2.1 : (exp.durationSec >= 75 ? 1.45 : 1.0);
    const powerScale = 1 + Math.min(2.5, (exp.fleetPower || 12) / 55);
    const roll = rand();

    let type = 'treasure';
    const reward = { metal: 0, crystal: 0, deuterium: 0, credits: 0, bonusShip: null };
    if (roll < 0.48) {
      type = 'treasure';
      reward.metal = Math.round(55 * durScale * powerScale * astroMult);
      reward.crystal = Math.round(32 * durScale * powerScale * astroMult);
      reward.deuterium = Math.round(14 * durScale * astroMult);
    } else if (roll < 0.72) {
      type = 'abandoned_ship';
      reward.bonusShip = (exp.durationSec >= 90 && rand() < 0.45) ? 'light_fighter' : 'espionage_probe';
      reward.metal = Math.round(25 * durScale * astroMult);
      if (reward.bonusShip === 'light_fighter') {
        next.empire.fleet.light_fighter = Math.min(20, (next.empire.fleet.light_fighter || 0) + 1);
      } else {
        next.empire.fleet.espionage_probe = Math.min(25, (next.empire.fleet.espionage_probe || 0) + 1);
      }
    } else if (roll < 0.88) {
      type = 'dark_matter';
      reward.credits = Math.round(30 * durScale * astroMult);
      reward.crystal = Math.round(24 * durScale * astroMult);
      next.credits += reward.credits;
    } else {
      type = 'pirates';
      // Skirmish: stronger fleets win big salvage!
      const won = (exp.fleetPower || 0) >= 22;
      reward.metal = Math.round((won ? 75 : 22) * durScale * astroMult);
      reward.crystal = Math.round((won ? 40 : 12) * durScale * astroMult);
      reward.deuterium = Math.round((won ? 18 : 5) * durScale * astroMult);
    }
    next.empire.resources.metal += reward.metal;
    next.empire.resources.crystal += reward.crystal;
    next.empire.resources.deuterium += reward.deuterium;
    return {
      ok: true,
      meta: next,
      outcome: { type: type, reward: reward }
    };
  }

  function spyGalaxySector(meta, sectorIndex) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const sec = Math.max(1, Math.min(5, Math.floor(Number(sectorIndex) || 1)));
    if (next.empire.spiedSectors.indexOf(sec) !== -1) {
      return { ok: true, meta: next, alreadySpied: true };
    }
    if ((next.empire.fleet.espionage_probe || 0) < 1) {
      return { ok: false, meta: next, reason: 'no_probes' };
    }
    next.empire.fleet.espionage_probe -= 1;
    next.empire.spiedSectors.push(sec);
    return { ok: true, meta: next, alreadySpied: false };
  }

  function recycleGalaxyDebris(meta, sectorIndex) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const sec = Math.max(1, Math.min(5, Math.floor(Number(sectorIndex) || 1)));
    const field = next.empire.debrisFields[sec];
    if (!field || (field.metal <= 0 && field.crystal <= 0)) {
      return { ok: false, meta: next, reason: 'no_debris' };
    }
    const avail = getAvailableFleet(next.empire);
    if (avail.recycler < 1) {
      return { ok: false, meta: next, reason: 'no_recyclers' };
    }
    const mult = Math.min(3.0, 1 + (avail.recycler - 1) * 0.35);
    const gained = {
      metal: Math.round(field.metal * mult),
      crystal: Math.round(field.crystal * mult)
    };
    next.empire.resources.metal += gained.metal;
    next.empire.resources.crystal += gained.crystal;
    delete next.empire.debrisFields[sec];
    return { ok: true, meta: next, gained: gained };
  }

  function addCombatDebris(meta, sectorIndex, metalAmt, crystalAmt) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const sec = Math.max(1, Math.min(5, Math.floor(Number(sectorIndex) || 1)));
    const cur = next.empire.debrisFields[sec] || { metal: 0, crystal: 0 };
    const addM = Math.max(0, Math.round(Number(metalAmt) || 0));
    const addC = Math.max(0, Math.round(Number(crystalAmt) || 0));
    if (addM > 0 || addC > 0) {
      next.empire.debrisFields[sec] = {
        metal: Math.min(900, cur.metal + addM),
        crystal: Math.min(600, cur.crystal + addC)
      };
    }
    return next;
  }

  function calculateRunEmpireLoot(runInfo, empire) {
    const r = runInfo || {};
    const emp = normalizeEmpireState(empire);
    const secIdx = Math.max(1, Math.min(5, Math.floor(Number(r.sectorIndex) || 1)));
    const gal = EMPIRE_GALAXY_PLANETS[secIdx - 1] || EMPIRE_GALAXY_PLANETS[0];
    const recMult = Math.min(2.6, 1 + (emp.fleet.recycler || 0) * 0.25);
    const defBonus = r.mode === 'defense' && r.victory ? 1.55 : (r.mode === 'defense' ? 1.2 : 1.0);

    const metal = Math.round(((r.kills || 0) * 0.9 + (r.asteroidsDestroyed || 0) * 8 + (r.bossesKilled || 0) * 45) * gal.metalMult * defBonus);
    const crystal = Math.round(((r.kills || 0) * 0.45 + (r.level || 1) * 4 + (r.bossesKilled || 0) * 28) * gal.crystalMult * defBonus);
    const deuterium = Math.round(((r.planetOverloadCount || 0) * 14 + (r.slingshotCount || 0) * 4 + (r.bossesKilled || 0) * 16 + (r.victory ? 18 : 0)) * gal.deutMult * defBonus);

    const debrisMetal = (r.bossesKilled || 0) > 0 || (r.kills || 0) >= 25
      ? Math.round(((r.kills || 0) * 0.4 + (r.bossesKilled || 0) * 35) * recMult)
      : 0;
    const debrisCrystal = (r.bossesKilled || 0) > 0 || (r.kills || 0) >= 25
      ? Math.round(((r.kills || 0) * 0.2 + (r.bossesKilled || 0) * 20) * recMult)
      : 0;

    return {
      metal: Math.max(8, metal),
      crystal: Math.max(4, crystal),
      deuterium: Math.max(0, deuterium),
      debrisMetal: debrisMetal,
      debrisCrystal: debrisCrystal
    };
  }

  function clampVolume(val, fallback) {
    if (typeof val !== 'number' || !isFinite(val)) return fallback;
    return Math.max(0, Math.min(1, Number(val.toFixed(2))));
  }

  function sanitizeRunEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const mode = (entry.mode === 'infinite' || entry.mode === 'daily' || entry.mode === 'defense') ? entry.mode : 'campaign';
    const sectorIndex = Math.max(1, Math.min(SECTOR_CATALOG.length, Math.floor(Number(entry.sectorIndex) || 1)));
    const shipId = typeof entry.shipId === 'string' && entry.shipId ? entry.shipId.slice(0, 24) : 'vanguard';
    const topWeapons = Array.isArray(entry.topWeapons)
      ? entry.topWeapons.filter(function (w) { return typeof w === 'string' && w.length > 0; }).slice(0, 3).map(function (w) { return w.slice(0, 36); })
      : [];
    return {
      ts: Math.max(0, Math.floor(Number(entry.ts) || 0)),
      mode: mode,
      sectorIndex: sectorIndex,
      victory: Boolean(entry.victory),
      shipId: shipId,
      time: Math.max(0, Math.floor(Number(entry.time) || 0)),
      kills: Math.max(0, Math.floor(Number(entry.kills) || 0)),
      level: Math.max(1, Math.floor(Number(entry.level) || 1)),
      wave: Math.max(1, Math.floor(Number(entry.wave) || 1)),
      score: Math.max(0, Math.floor(Number(entry.score) || 0)),
      topWeapons: topWeapons
    };
  }

  function normalizeRunHistory(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length && out.length < 5; i++) {
      const clean = sanitizeRunEntry(list[i]);
      if (clean) out.push(clean);
    }
    return out;
  }

  function normalizeGfxQuality(val) {
    if (val === 'ultra' || val === 'high' || val === 'classic' || val === 'auto') {
      return val;
    }
    return 'auto';
  }

  function createDefaultMetaState() {
    return {
      credits: 0,
      selectedShip: 'vanguard',
      unlockedShips: ['vanguard'],
      selectedSkin: 'default',
      unlockedSkins: ['default'],
      riskModifiers: [],
      oneHandAssist: false,
      musicVolume: 0.75,
      sfxVolume: 0.85,
      gfxQuality: 'auto',
      careerStats: { totalSlingshots: 0, totalOverloads: 0, totalDodges: 0, bestCombo: 0 },
      upgrades: { armor: 0, magnet: 0, reroll: 0 },
      unlockedSectorIndex: 1,
      clearedSectors: [],
      selectedMode: 'campaign',
      selectedSectorIndex: 1,
      hapticsEnabled: true,
      language: 'auto',
      dailyScores: {},
      missions: ensureActiveMissions({ missions: [] }),
      runHistory: [],
      ftueFlags: { planet: false, ult: false, dash: false, empireTutorial: false },
      empire: createDefaultEmpireState()
    };
  }

  function parseMetaState(raw) {
    const def = createDefaultMetaState();
    if (!raw) return def;
    try {
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return def;
      const unlockedShips = Array.isArray(p.unlockedShips) && p.unlockedShips.length ? p.unlockedShips.slice() : ['vanguard'];
      if (unlockedShips.indexOf('vanguard') === -1) unlockedShips.unshift('vanguard');
      const selectedShip = unlockedShips.indexOf(p.selectedShip) !== -1 ? p.selectedShip : 'vanguard';
      const unlockedSkins = Array.isArray(p.unlockedSkins) && p.unlockedSkins.length ? p.unlockedSkins.slice() : ['default'];
      if (unlockedSkins.indexOf('default') === -1) unlockedSkins.unshift('default');
      const selectedSkin = unlockedSkins.indexOf(p.selectedSkin) !== -1 ? p.selectedSkin : 'default';
      const riskModifiers = Array.isArray(p.riskModifiers)
        ? p.riskModifiers.filter(function (id) { return RISK_MODIFIERS.some(function (m) { return m.id === id; }); })
        : [];
      const cs = p.careerStats && typeof p.careerStats === 'object' ? p.careerStats : {};
      const ups = p.upgrades || {};
      const ftue = p.ftueFlags || {};
      const langVal = (p.language === 'es' || p.language === 'en') ? p.language : 'auto';
      return {
        credits: Math.max(0, Math.floor(Number(p.credits) || 0)),
        selectedShip: selectedShip,
        unlockedShips: unlockedShips,
        selectedSkin: selectedSkin,
        unlockedSkins: unlockedSkins,
        riskModifiers: riskModifiers,
        oneHandAssist: Boolean(p.oneHandAssist),
        musicVolume: clampVolume(p.musicVolume, 0.75),
        sfxVolume: clampVolume(p.sfxVolume, 0.85),
        gfxQuality: normalizeGfxQuality(p.gfxQuality),
        careerStats: {
          totalSlingshots: Math.max(0, Math.floor(Number(cs.totalSlingshots) || 0)),
          totalOverloads: Math.max(0, Math.floor(Number(cs.totalOverloads) || 0)),
          totalDodges: Math.max(0, Math.floor(Number(cs.totalDodges) || 0)),
          bestCombo: Math.max(0, Math.floor(Number(cs.bestCombo) || 0))
        },
        upgrades: {
          armor: Math.max(0, Math.min(5, Math.floor(Number(ups.armor) || 0))),
          magnet: Math.max(0, Math.min(5, Math.floor(Number(ups.magnet) || 0))),
          reroll: Math.max(0, Math.min(3, Math.floor(Number(ups.reroll) || 0)))
        },
        unlockedSectorIndex: Math.max(1, Math.min(SECTOR_CATALOG.length, Math.floor(Number(p.unlockedSectorIndex) || 1))),
        clearedSectors: Array.isArray(p.clearedSectors) ? p.clearedSectors.slice() : [],
        selectedMode: (p.selectedMode === 'infinite' || p.selectedMode === 'daily' || p.selectedMode === 'defense') ? p.selectedMode : 'campaign',
        selectedSectorIndex: Math.max(1, Math.min(SECTOR_CATALOG.length, Math.floor(Number(p.selectedSectorIndex) || 1))),
        hapticsEnabled: p.hapticsEnabled !== false,
        language: langVal,
        dailyScores: (p.dailyScores && typeof p.dailyScores === 'object') ? Object.assign({}, p.dailyScores) : {},
        missions: ensureActiveMissions(p),
        runHistory: normalizeRunHistory(p.runHistory),
        ftueFlags: {
          planet: Boolean(ftue.planet),
          ult: Boolean(ftue.ult),
          dash: Boolean(ftue.dash),
          empireTutorial: Boolean(ftue.empireTutorial)
        },
        empire: normalizeEmpireState(p.empire)
      };
    } catch (_err) {
      return def;
    }
  }

  function recordRunHistory(meta, entry) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    if (!entry || typeof entry !== 'object') return next;
    const raw = Object.assign({}, entry, { ts: Number(entry.ts) || Date.now() });
    const clean = sanitizeRunEntry(raw);
    if (clean) {
      next.runHistory = [clean].concat(next.runHistory).slice(0, 5);
    }
    return next;
  }

  function getBuildSummary(upgradeLevels, ownedEvolutions, lang) {
    const levels = upgradeLevels || {};
    const owned = ownedEvolutions || {};
    const isEn = lang === 'en';
    const upgrades = [];
    for (let i = 0; i < UPGRADE_CATALOG.length; i++) {
      const u = UPGRADE_CATALOG[i];
      const lv = Math.max(0, Math.floor(Number(levels[u.id]) || 0));
      if (lv > 0) {
        upgrades.push({
          id: u.id,
          name: isEn ? (u.nameEn || u.name) : u.name,
          color: u.color,
          icon: u.icon,
          level: lv,
          maxLevel: u.maxLevel
        });
      }
    }
    const evolutions = [];
    for (let j = 0; j < EVOLUTION_CATALOG.length; j++) {
      const evo = EVOLUTION_CATALOG[j];
      if (owned[evo.id]) {
        evolutions.push({
          id: evo.id,
          name: isEn ? (evo.nameEn || evo.name) : evo.name,
          color: evo.color,
          icon: evo.icon,
          description: isEn ? (evo.descriptionEn || evo.description) : evo.description
        });
      }
    }
    return { upgrades: upgrades, evolutions: evolutions };
  }

  function getEvolutionCodex(upgradeLevels, ownedEvolutions, lang) {
    const levels = upgradeLevels || {};
    const ownedMap = ownedEvolutions || {};
    const isEn = lang === 'en';
    return EVOLUTION_CATALOG.map(function (evo) {
      const owned = Boolean(ownedMap[evo.id]);
      let allMet = true;
      const requirements = evo.requires.map(function (reqId) {
        const lookupId = reqId === 'damage_range' ? 'plasma_power' : reqId;
        const uDef = UPGRADE_CATALOG.find(function (u) { return u.id === lookupId; });
        const current = getUpgradeReqLevel(levels, reqId);
        const met = current >= evo.minLevel;
        if (!met) allMet = false;
        return {
          id: lookupId,
          name: uDef ? (isEn ? (uDef.nameEn || uDef.name) : uDef.name) : lookupId,
          color: uDef ? uDef.color : evo.color,
          current: current,
          required: evo.minLevel,
          met: met
        };
      });
      return {
        id: evo.id,
        name: isEn ? (evo.nameEn || evo.name) : evo.name,
        color: evo.color,
        icon: evo.icon,
        description: isEn ? (evo.descriptionEn || evo.description) : evo.description,
        owned: owned,
        ready: !owned && allMet,
        minLevel: evo.minLevel,
        requirements: requirements
      };
    });
  }

  function applyMetaToStats(baseStats, meta) {
    const stats = Object.assign({}, baseStats);
    const m = meta || createDefaultMetaState();
    const ship = SHIP_CATALOG.find(function (s) { return s.id === m.selectedShip; }) || SHIP_CATALOG[0];
    stats.shipId = ship.id;
    ship.applyShip(stats);
    const armorRank = (m.upgrades && m.upgrades.armor) || 0;
    const magnetRank = (m.upgrades && m.upgrades.magnet) || 0;
    const rerollRank = (m.upgrades && m.upgrades.reroll) || 0;
    stats.maxHp += armorRank * 12;
    stats.magnetRadius = Math.min(165, Math.round(stats.magnetRadius * (1 + magnetRank * 0.14)));
    stats.rerollsLeft = 1 + rerollRank;

    // Orbital Empire Research Technologies & Fleet Escorts & Spied Sector Intel
    const emp = normalizeEmpireState(m.empire);
    const res = emp.research || {};
    if (res.weapons_tech > 0) {
      stats.damage = Math.round(stats.damage * (1 + res.weapons_tech * 0.08));
    }
    if (res.armor_tech > 0) {
      stats.maxHp += res.armor_tech * 15;
    }
    stats.startingShield = (res.shield_tech || 0) * 18;
    if (res.impulse_drive > 0) {
      stats.moveSpeed = Math.round(stats.moveSpeed * (1 + res.impulse_drive * 0.05));
      stats.dashCooldownMult = Math.max(0.52, Number((1 - res.impulse_drive * 0.07).toFixed(2)));
    } else {
      stats.dashCooldownMult = 1;
    }
    const spied = Array.isArray(emp.spiedSectors) && emp.spiedSectors.indexOf(m.selectedSectorIndex || 1) !== -1;
    stats.sectorIntelActive = Boolean(spied && m.selectedMode === 'campaign');
    if (stats.sectorIntelActive) {
      stats.damage = Math.round(stats.damage * 1.15);
      stats.critChance = Math.min(0.85, Number((stats.critChance + 0.08).toFixed(2)));
    }
    const availFleet = getAvailableFleet(emp);
    stats.escortFighters = m.selectedMode === 'daily' ? 0 : Math.min(3, availFleet.light_fighter);
    stats.escortCruisers = m.selectedMode === 'daily' ? 0 : Math.min(2, availFleet.cruiser);

    // Apply active Risk Modifiers (only in Campaign / Infinite / Defense; Daily keeps fair fixed rules)
    if (m.selectedMode !== 'daily' && Array.isArray(m.riskModifiers) && m.riskModifiers.length > 0) {
      const rm = evaluateRiskModifiers(m.riskModifiers);
      stats.maxHp = Math.max(30, Math.round(stats.maxHp * rm.maxHpMult));
      stats.damage = Math.round(stats.damage * rm.damageMult);
      if (rm.noHeal) {
        stats.hpRegen = 0;
        stats.noHealActive = true;
      }
    }
    return stats;
  }

  function calculateRunCredits(runInfo) {
    const r = runInfo || {};
    const fromKills = Math.floor((r.kills || 0) * 1.15);
    const fromTime = Math.floor((r.time || 0) * 0.35);
    const fromBosses = (r.bossesKilled || 0) * 45;
    const fromVictory = r.victory ? (r.sectorCreditBonus || 90) : 0;
    const fromDaily = r.mode === 'daily' ? 35 : 0;
    const fromCombo = Math.floor((r.maxCombo || 0) * 0.6 + (r.overdriveActivations || 0) * 12);
    const base = Math.max(10, fromKills + fromTime + fromBosses + fromVictory + fromDaily + fromCombo);
    const riskMult = Math.max(1, Number(r.riskCreditMultiplier) || 1);
    return Math.round(base * riskMult);
  }

  function buyMetaUpgrade(meta, upgradeId) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const def = META_UPGRADES.find(function (u) { return u.id === upgradeId; });
    if (!def) return { ok: false, meta: next };
    const curRank = next.upgrades[upgradeId] || 0;
    if (curRank >= def.maxRank) return { ok: false, meta: next };
    const cost = def.costs[curRank];
    if (next.credits < cost) return { ok: false, meta: next };
    next.credits -= cost;
    next.upgrades[upgradeId] = curRank + 1;
    return { ok: true, meta: next, cost: cost };
  }

  function unlockShip(meta, shipId) {
    const next = parseMetaState(JSON.stringify(meta || createDefaultMetaState()));
    const ship = SHIP_CATALOG.find(function (s) { return s.id === shipId; });
    if (!ship) return { ok: false, meta: next };
    if (next.unlockedShips.indexOf(shipId) !== -1) {
      next.selectedShip = shipId;
      return { ok: true, meta: next, equippedOnly: true };
    }
    if (next.credits < ship.cost) return { ok: false, meta: next };
    next.credits -= ship.cost;
    next.unlockedShips.push(shipId);
    next.selectedShip = shipId;
    return { ok: true, meta: next, cost: ship.cost };
  }

  root.NeonSwarmLogic = {
    STORAGE_KEY: STORAGE_KEY,
    META_STORAGE_KEY: META_STORAGE_KEY,
    UPGRADE_CATALOG: UPGRADE_CATALOG,
    EVOLUTION_CATALOG: EVOLUTION_CATALOG,
    PLANET_ARCHETYPES: PLANET_ARCHETYPES,
    PLANET_SECTOR_SIZE: PLANET_SECTOR_SIZE,
    PLANET_OVERLOAD_KILLS: PLANET_OVERLOAD_KILLS,
    PLANET_OVERLOAD_DURATION: PLANET_OVERLOAD_DURATION,
    ULTIMATE_CATALOG: ULTIMATE_CATALOG,
    ULTIMATE_ENERGY_PER_CHARGE: ULTIMATE_ENERGY_PER_CHARGE,
    ULTIMATE_MAX_CHARGES: ULTIMATE_MAX_CHARGES,
    SHIP_CATALOG: SHIP_CATALOG,
    SKIN_CATALOG: SKIN_CATALOG,
    RISK_MODIFIERS: RISK_MODIFIERS,
    META_UPGRADES: META_UPGRADES,
    SECTOR_CATALOG: SECTOR_CATALOG,
    SECTOR_BIOMES: SECTOR_BIOMES,
    MISSION_CATALOG: MISSION_CATALOG,
    WAVE_EVENTS: WAVE_EVENTS,
    createInitialPlayerStats: createInitialPlayerStats,
    xpForLevel: xpForLevel,
    getAvailableEvolutions: getAvailableEvolutions,
    getUpgradeSynergyHint: getUpgradeSynergyHint,
    getUpgradeImpactPreview: getUpgradeImpactPreview,
    rollUpgradeChoices: rollUpgradeChoices,
    applyUpgrade: applyUpgrade,
    getWaveProfile: getWaveProfile,
    pickEnemyArchetype: pickEnemyArchetype,
    findPriorityTarget: findPriorityTarget,
    computeHitDamage: computeHitDamage,
    computeEnemySteering: computeEnemySteering,
    getPlanetsNear: getPlanetsNear,
    evaluatePlanetEffects: evaluatePlanetEffects,
    evaluateGravitySlingshot: evaluateGravitySlingshot,
    resolvePlanetCollision: resolvePlanetCollision,
    checkPerfectDodge: checkPerfectDodge,
    createInitialUltimateState: createInitialUltimateState,
    addUltimateEnergy: addUltimateEnergy,
    canActivateUltimate: canActivateUltimate,
    consumeUltimateCharge: consumeUltimateCharge,
    selectStormTargets: selectStormTargets,
    isPointOnBeam: isPointOnBeam,
    computeMusicIntensity: computeMusicIntensity,
    getMusicStepData: getMusicStepData,
    createSeededRng: createSeededRng,
    getDailyChallengeInfo: getDailyChallengeInfo,
    computeDailyScore: computeDailyScore,
    buildDailyLeaderboard: buildDailyLeaderboard,
    pickWaveEvent: pickWaveEvent,
    normalizeLanguage: normalizeLanguage,
    normalizeGfxQuality: normalizeGfxQuality,
    ensureActiveMissions: ensureActiveMissions,
    applyRunToMissions: applyRunToMissions,
    createInitialComboState: createInitialComboState,
    registerComboKill: registerComboKill,
    stepComboState: stepComboState,
    resetComboOnDamage: resetComboOnDamage,
    rollChestRoulette: rollChestRoulette,
    evaluateRiskModifiers: evaluateRiskModifiers,
    getEffectiveShipPalette: getEffectiveShipPalette,
    evaluateSkinUnlocks: evaluateSkinUnlocks,
    buildDamageReport: buildDamageReport,
    evaluateOneHandAssist: evaluateOneHandAssist,
    mergeCloudSave: mergeCloudSave,
    createDefaultMetaState: createDefaultMetaState,
    parseMetaState: parseMetaState,
    recordRunHistory: recordRunHistory,
    getBuildSummary: getBuildSummary,
    getEvolutionCodex: getEvolutionCodex,
    applyMetaToStats: applyMetaToStats,
    calculateRunCredits: calculateRunCredits,
    buyMetaUpgrade: buyMetaUpgrade,
    unlockShip: unlockShip,
    EMPIRE_BUILDINGS: EMPIRE_BUILDINGS,
    EMPIRE_RESEARCH: EMPIRE_RESEARCH,
    EMPIRE_FLEET: EMPIRE_FLEET,
    EMPIRE_DEFENSES: EMPIRE_DEFENSES,
    EMPIRE_GALAXY_PLANETS: EMPIRE_GALAXY_PLANETS,
    EMPIRE_TUTORIAL_STEPS: EMPIRE_TUTORIAL_STEPS,
    createDefaultEmpireState: createDefaultEmpireState,
    normalizeEmpireState: normalizeEmpireState,
    mergeEmpireStates: mergeEmpireStates,
    getEmpireEnergy: getEmpireEnergy,
    getEmpireProductionRates: getEmpireProductionRates,
    tickEmpireProduction: tickEmpireProduction,
    getBuildingCost: getBuildingCost,
    getResearchCost: getResearchCost,
    canAffordResources: canAffordResources,
    checkResearchPrereqs: checkResearchPrereqs,
    upgradeEmpireBuilding: upgradeEmpireBuilding,
    upgradeEmpireResearch: upgradeEmpireResearch,
    buildEmpireShip: buildEmpireShip,
    buildEmpireDefense: buildEmpireDefense,
    getMaxExpeditionSlots: getMaxExpeditionSlots,
    getAvailableFleet: getAvailableFleet,
    launchEmpireExpedition: launchEmpireExpedition,
    claimEmpireExpedition: claimEmpireExpedition,
    spyGalaxySector: spyGalaxySector,
    recycleGalaxyDebris: recycleGalaxyDebris,
    addCombatDebris: addCombatDebris,
    calculateRunEmpireLoot: calculateRunEmpireLoot,
    formatTime: formatTime,
    parseBestRecord: parseBestRecord,
    mergeBestRecord: mergeBestRecord
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
