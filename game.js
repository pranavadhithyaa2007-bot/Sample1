(() => {
  "use strict";

  // DOM References
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const scoreEl = document.getElementById("scoreValue");
  const bestEl = document.getElementById("bestValue");
  const waveEl = document.getElementById("waveValue");
  const comboBadge = document.getElementById("comboBadge");
  const energyFill = document.getElementById("energyFill");
  const livesDisplay = document.getElementById("livesDisplay");

  const startOverlay = document.getElementById("startOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");

  const startBtn = document.getElementById("startBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartPauseBtn = document.getElementById("restartPauseBtn");
  const retryBtn = document.getElementById("retryBtn");
  const muteBtn = document.getElementById("muteBtn");
  const pauseBtn = document.getElementById("pauseBtn");

  const startBestEl = document.getElementById("startBest");
  const finalScoreEl = document.getElementById("finalScore");
  const finalBestEl = document.getElementById("finalBest");
  const finalCoinsEl = document.getElementById("finalCoins");
  const finalComboEl = document.getElementById("finalCombo");
  const newBestTag = document.getElementById("newBestTag");

  // Audio (Procedural Web Audio API)
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }
    playTone(freq, endFreq, duration, type = "sine", volume = 0.12) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }
    coin(combo, tier) {
      const base = 440 + Math.min(combo, 8) * 55 + tier * 90;
      this.playTone(base, base * 1.45, 0.11, "triangle", 0.11);
      setTimeout(() => this.playTone(base * 1.5, base * 1.75, 0.08, "sine", 0.06), 30);
    }
    zap() {
      this.playTone(220, 58, 0.28, "sawtooth", 0.16);
      this.playTone(140, 40, 0.22, "square", 0.09);
    }
    shieldBreak() {
      this.playTone(720, 220, 0.26, "triangle", 0.14);
      this.playTone(1040, 380, 0.18, "sine", 0.1);
    }
    powerup() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.playTone(f, f * 1.05, 0.12, "triangle", 0.1), i * 55);
      });
    }
    arcCharge() {
      this.playTone(180, 520, 0.35, "sawtooth", 0.045);
    }
    gameOver() {
      [330, 262, 196, 130].forEach((f, i) => {
        setTimeout(() => this.playTone(f, f * 0.9, 0.2, "sawtooth", 0.09), i * 95);
      });
    }
  }

  const sfx = new SoundEngine();

  // Persistent High Score
  const BEST_KEY = "coin_magnet_best_v1";
  let bestScore = parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0;
  startBestEl.textContent = bestScore;
  bestEl.textContent = bestScore;

  // Canvas Resize
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Single-screen level geometry (walls & platforms)
  const WALL_T = 22;
  let platforms = [];
  let bgShapes = [];

  function buildLevel() {
    platforms = [];
    const topY = 64;
    const playW = width - WALL_T * 2;
    const playH = height - topY - WALL_T;
    const cx = width / 2;
    const cy = topY + playH / 2;

    const addPlat = (rx, ry, rw, rh, color, topColor, rimColor) => {
      const w = clamp(playW * rw, 84, 280);
      const h = clamp(playH * rh, 24, 38);
      platforms.push({
        x: WALL_T + playW * rx - w / 2,
        y: topY + playH * ry - h / 2,
        w, h,
        color,
        topColor,
        rimColor
      });
    };

    // Colourful symmetrical single-screen arcade layout
    // Upper left & right ledges
    addPlat(0.20, 0.24, 0.20, 0.055, "#ff6b6b", "#ffb3b3", "#c92a2a");
    addPlat(0.80, 0.24, 0.20, 0.055, "#ff6b6b", "#ffb3b3", "#c92a2a");

    // Center raised bridge
    addPlat(0.50, 0.36, 0.24, 0.058, "#f59e0b", "#fde68a", "#b45309");

    // Side mid-level shelves
    addPlat(0.14, 0.56, 0.16, 0.055, "#10b981", "#a7f3d0", "#047857");
    addPlat(0.86, 0.56, 0.16, 0.055, "#10b981", "#a7f3d0", "#047857");

    // Lower center twin bumpers
    addPlat(0.35, 0.76, 0.17, 0.055, "#06b6d4", "#a5f3fc", "#0e7490");
    addPlat(0.65, 0.76, 0.17, 0.055, "#06b6d4", "#a5f3fc", "#0e7490");

    // Decorative soft background shapes (clouds/bokeh)
    bgShapes = [
      { x: cx - playW * 0.32, y: cy - playH * 0.28, r: 90, c: "rgba(255,255,255,0.10)" },
      { x: cx + playW * 0.28, y: cy - playH * 0.22, r: 110, c: "rgba(255,244,180,0.11)" },
      { x: cx, y: cy + playH * 0.18, r: 140, c: "rgba(56,232,255,0.09)" },
      { x: cx - playW * 0.35, y: cy + playH * 0.30, r: 75, c: "rgba(255,107,107,0.09)" },
      { x: cx + playW * 0.36, y: cy + playH * 0.26, r: 85, c: "rgba(52,211,153,0.10)" }
    ];
  }

  function resolveCircleRect(entity, rect, bounce = 0.65) {
    const closestX = clamp(entity.x, rect.x, rect.x + rect.w);
    const closestY = clamp(entity.y, rect.y, rect.y + rect.h);
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const dSq = dx * dx + dy * dy;
    if (dSq >= entity.radius * entity.radius) return false;

    const d = Math.sqrt(dSq);
    let nx = 0, ny = -1;
    let overlap = entity.radius - d;
    if (d > 0.0001) {
      nx = dx / d;
      ny = dy / d;
    } else {
      // Inside rect: push out along shallowest axis
      const left = entity.x - rect.x;
      const right = rect.x + rect.w - entity.x;
      const top = entity.y - rect.y;
      const bottom = rect.y + rect.h - entity.y;
      const minEdge = Math.min(left, right, top, bottom);
      if (minEdge === left) { nx = -1; ny = 0; overlap = left + entity.radius; }
      else if (minEdge === right) { nx = 1; ny = 0; overlap = right + entity.radius; }
      else if (minEdge === top) { nx = 0; ny = -1; overlap = top + entity.radius; }
      else { nx = 0; ny = 1; overlap = bottom + entity.radius; }
    }

    entity.x += nx * overlap;
    entity.y += ny * overlap;

    const dot = entity.vx * nx + entity.vy * ny;
    if (dot < 0) {
      entity.vx -= (1 + bounce) * dot * nx;
      entity.vy -= (1 + bounce) * dot * ny;
    }
    return true;
  }

  function isInsideAnyPlatform(x, y, pad = 12) {
    for (const p of platforms) {
      if (x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad) {
        return true;
      }
    }
    return false;
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildLevel();
  }
  window.addEventListener("resize", resize);
  resize();

  // Game State
  const STATE = { MENU: 0, PLAYING: 1, PAUSED: 2, OVER: 3 };
  let state = STATE.MENU;

  let score = 0;
  let coinsCollected = 0;
  let combo = 0;
  let maxCombo = 1;
  let comboTimer = 0;
  let wave = 1;
  let elapsed = 0;
  let lives = 3;
  let shakeTime = 0;
  let shakeMag = 0;
  let hitStop = 0;
  let bgPulse = 0;

  // Entities
  const player = {
    x: width / 2,
    y: height / 2,
    vx: 0,
    vy: 0,
    radius: 22,
    angle: -Math.PI / 2,
    energy: 100,
    maxEnergy: 100,
    boosting: false,
    shield: false,
    overchargeTimer: 0,
    invulnTimer: 0,
    trail: []
  };

  let coins = [];
  let hazards = []; // bouncing zap orbs & sparks
  let arcs = [];    // tesla lightning arcs
  let powerups = [];
  let particles = [];
  let popups = [];

  // Spawner timers
  let coinSpawnTimer = 0;
  let hazardSpawnTimer = 0;
  let arcSpawnTimer = 0;
  let powerupSpawnTimer = 0;

  // Input
  const keys = new Set();
  const pointer = { x: width / 2, y: height / 2, active: false, down: false };

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) {
      e.preventDefault();
    }
    if ((k === "p" || k === "escape") && (state === STATE.PLAYING || state === STATE.PAUSED)) {
      togglePause();
    }
    if (k === "enter" && (state === STATE.MENU || state === STATE.OVER)) {
      startGame();
    }
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  canvas.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    sfx.init();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
    pointer.down = true;
  });
  window.addEventListener("pointerup", () => {
    pointer.down = false;
  });
  canvas.addEventListener("pointerleave", () => {
    pointer.active = false;
    pointer.down = false;
  });

  // Buttons
  startBtn.addEventListener("click", startGame);
  retryBtn.addEventListener("click", startGame);
  restartPauseBtn.addEventListener("click", startGame);
  resumeBtn.addEventListener("click", togglePause);
  pauseBtn.addEventListener("click", () => {
    if (state === STATE.PLAYING || state === STATE.PAUSED) togglePause();
  });
  muteBtn.addEventListener("click", () => {
    sfx.init();
    sfx.muted = !sfx.muted;
    muteBtn.textContent = sfx.muted ? "🔇" : "🔊";
  });

  // Helpers
  const rand = (min, max) => Math.random() * (max - min) + min;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

  function addShake(mag, duration) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, duration);
  }

  function spawnParticles(x, y, color, count = 10, speed = 170, size = 3.5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.35, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(0.28, 0.58),
        maxLife: 0.58,
        color,
        size: rand(size * 0.55, size * 1.25)
      });
    }
  }

  function addPopup(x, y, text, color = "#ffd166", size = 16) {
    popups.push({ x, y, text, color, size, life: 0.75, maxLife: 0.75, vy: -58 });
  }

  // Coin Tiers
  const COIN_TIERS = [
    { name: "bronze", value: 10, radius: 11, color: "#f59e0b", rim: "#b45309", shine: "#fde68a", weight: 52 },
    { name: "silver", value: 25, radius: 12, color: "#e2e8f0", rim: "#64748b", shine: "#ffffff", weight: 28 },
    { name: "gold",   value: 50, radius: 13.5, color: "#ffd166", rim: "#d97706", shine: "#fff7cc", weight: 16 },
    { name: "ruby",   value: 150, radius: 12.5, color: "#fb7185", rim: "#be123c", shine: "#ffe4e6", weight: 4 }
  ];

  function pickCoinTier() {
    const total = COIN_TIERS.reduce((s, t) => s + t.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < COIN_TIERS.length; i++) {
      r -= COIN_TIERS[i].weight;
      if (r <= 0) return i;
    }
    return 0;
  }

  function spawnCoinCluster() {
    const margin = WALL_T + 38;
    const count = Math.random() < 0.45 ? Math.floor(rand(3, 6)) : 1;
    let cx = width / 2;
    let cy = height / 2;

    // 50% chance to place coins neatly above a colourful platform
    if (platforms.length > 0 && Math.random() < 0.5) {
      const p = platforms[Math.floor(Math.random() * platforms.length)];
      cx = clamp(p.x + rand(20, p.w - 20), margin, width - margin);
      cy = clamp(p.y - 28, 86, height - margin);
      for (let i = 0; i < count; i++) {
        const tierIdx = count > 1 && i > 0 ? Math.min(2, pickCoinTier()) : pickCoinTier();
        const t = COIN_TIERS[tierIdx];
        const spacing = count > 1 ? (p.w - 32) / Math.max(1, count - 1) : 0;
        const px = count > 1 ? p.x + 16 + i * spacing : cx;
        coins.push({
          x: clamp(px, margin, width - margin),
          y: clamp(p.y - 26 - Math.sin((i / Math.max(1, count - 1)) * Math.PI) * 10, 86, height - margin),
          vx: rand(-10, 10),
          vy: rand(-10, 10),
          radius: t.radius,
          tier: tierIdx,
          value: t.value,
          color: t.color,
          rim: t.rim,
          shine: t.shine,
          phase: Math.random() * Math.PI * 2,
          life: rand(12, 18),
          magnetized: false
        });
      }
      return;
    }

    for (let tries = 0; tries < 10; tries++) {
      cx = rand(margin, Math.max(margin + 1, width - margin));
      cy = rand(88, Math.max(89, height - margin));
      if (!isInsideAnyPlatform(cx, cy, 22)) break;
    }

    for (let i = 0; i < count; i++) {
      const tierIdx = count > 1 && i > 0 ? Math.min(2, pickCoinTier()) : pickCoinTier();
      const t = COIN_TIERS[tierIdx];
      const ox = count > 1 ? rand(-44, 44) : 0;
      const oy = count > 1 ? rand(-32, 32) : 0;
      let px = clamp(cx + ox, margin, width - margin);
      let py = clamp(cy + oy, 86, height - margin);
      if (isInsideAnyPlatform(px, py, 14)) py -= 34;
      coins.push({
        x: px,
        y: clamp(py, 86, height - margin),
        vx: rand(-20, 20),
        vy: rand(-20, 20),
        radius: t.radius,
        tier: tierIdx,
        value: t.value,
        color: t.color,
        rim: t.rim,
        shine: t.shine,
        phase: Math.random() * Math.PI * 2,
        life: rand(12, 18),
        magnetized: false
      });
    }
  }

  function spawnHazard(type = "orb") {
    // Spawn on edges away from player
    let x = 0, y = 0;
    for (let tries = 0; tries < 10; tries++) {
      const edge = Math.floor(Math.random() * 4);
      if (edge === 0) { x = rand(30, width - 30); y = 60; }
      else if (edge === 1) { x = width - 30; y = rand(70, height - 30); }
      else if (edge === 2) { x = rand(30, width - 30); y = height - 30; }
      else { x = 30; y = rand(70, height - 30); }
      if (dist(x, y, player.x, player.y) > 220) break;
    }

    const speedBase = 110 + wave * 18;
    const angle = Math.atan2(player.y - y, player.x - x) + rand(-0.6, 0.6);

    if (type === "spark") {
      hazards.push({
        type: "spark",
        x, y,
        vx: Math.cos(angle) * (speedBase * 0.72),
        vy: Math.sin(angle) * (speedBase * 0.72),
        radius: 13,
        life: 10 + wave * 0.5,
        spin: rand(-6, 6),
        angle: 0
      });
    } else {
      hazards.push({
        type: "orb",
        x, y,
        vx: Math.cos(angle) * speedBase,
        vy: Math.sin(angle) * speedBase,
        radius: 18,
        life: 14 + wave * 0.6,
        spin: rand(-4, 4),
        angle: 0
      });
    }
  }

  function spawnArc() {
    const pad = 70;
    const x1 = rand(pad, width - pad);
    const y1 = rand(pad + 30, height - pad);
    const len = clamp(Math.min(width, height) * rand(0.32, 0.56), 170, 420);
    const a = rand(0, Math.PI * 2);
    const x2 = clamp(x1 + Math.cos(a) * len, pad, width - pad);
    const y2 = clamp(y1 + Math.sin(a) * len, pad + 30, height - pad);

    arcs.push({
      x1, y1, x2, y2,
      timer: 0,
      telegraph: Math.max(0.9, 1.45 - wave * 0.06),
      active: 1.9,
      sounded: false
    });
  }

  function spawnPowerup() {
    const type = !player.shield && Math.random() < 0.55 ? "shield" : "overcharge";
    const pad = 80;
    powerups.push({
      type,
      x: rand(pad, Math.max(pad + 1, width - pad)),
      y: rand(pad + 30, Math.max(pad + 31, height - pad)),
      radius: 16,
      phase: 0,
      life: 11
    });
  }

  function resetGame() {
    score = 0;
    coinsCollected = 0;
    combo = 0;
    maxCombo = 1;
    comboTimer = 0;
    wave = 1;
    elapsed = 0;
    lives = 3;
    shakeTime = 0;
    shakeMag = 0;
    hitStop = 0;

    player.x = width / 2;
    player.y = height / 2;
    player.vx = 0;
    player.vy = 0;
    player.energy = 100;
    player.boosting = false;
    player.shield = false;
    player.overchargeTimer = 0;
    player.invulnTimer = 0;
    player.trail = [];

    coins = [];
    hazards = [];
    arcs = [];
    powerups = [];
    particles = [];
    popups = [];

    coinSpawnTimer = 0.2;
    hazardSpawnTimer = 1.6;
    arcSpawnTimer = 4.5;
    powerupSpawnTimer = 9.0;

    for (let i = 0; i < 6; i++) spawnCoinCluster();
    spawnHazard("orb");
    updateHUD();
  }

  function startGame() {
    sfx.init();
    resetGame();
    state = STATE.PLAYING;
    startOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
  }

  function togglePause() {
    if (state === STATE.PLAYING) {
      state = STATE.PAUSED;
      pauseOverlay.classList.remove("hidden");
    } else if (state === STATE.PAUSED) {
      state = STATE.PLAYING;
      pauseOverlay.classList.add("hidden");
    }
  }

  function triggerGameOver() {
    state = STATE.OVER;
    sfx.gameOver();
    hud.classList.add("hidden");
    gameOverOverlay.classList.remove("hidden");

    const isNewBest = score > bestScore;
    if (isNewBest) {
      bestScore = score;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }

    finalScoreEl.textContent = score;
    finalBestEl.textContent = bestScore;
    finalCoinsEl.textContent = coinsCollected;
    finalComboEl.textContent = `x${maxCombo}`;
    bestEl.textContent = bestScore;
    startBestEl.textContent = bestScore;
    newBestTag.classList.toggle("hidden", !isNewBest);
  }

  function updateHUD() {
    scoreEl.textContent = score;
    bestEl.textContent = Math.max(bestScore, score);
    waveEl.textContent = wave;

    const pct = clamp((player.energy / player.maxEnergy) * 100, 0, 100);
    energyFill.style.width = `${pct}%`;
    energyFill.classList.toggle("overcharge", player.overchargeTimer > 0);
    energyFill.classList.toggle("low", player.overchargeTimer <= 0 && pct < 25);

    if (combo > 1) {
      comboBadge.textContent = `x${combo}`;
      comboBadge.classList.remove("hidden");
    } else {
      comboBadge.classList.add("hidden");
    }

    let hearts = "";
    for (let i = 0; i < 3; i++) {
      hearts += i < lives ? "❤️" : "🖤";
    }
    livesDisplay.textContent = hearts;
  }

  function hurtPlayer(hx, hy) {
    if (player.invulnTimer > 0 || state !== STATE.PLAYING) return;

    if (player.shield) {
      player.shield = false;
      player.invulnTimer = 1.2;
      sfx.shieldBreak();
      addShake(9, 0.25);
      hitStop = 0.06;
      spawnParticles(player.x, player.y, "#60a5fa", 22, 260, 4.5);
      addPopup(player.x, player.y - 26, "SHIELD BROKEN!", "#60a5fa", 16);
      return;
    }

    lives -= 1;
    combo = 0;
    comboTimer = 0;
    player.invulnTimer = 1.65;
    sfx.zap();
    addShake(14, 0.35);
    hitStop = 0.09;
    spawnParticles(player.x, player.y, "#67e8f9", 26, 290, 4.5);
    spawnParticles(player.x, player.y, "#ff4d6d", 14, 220, 4);
    addPopup(player.x, player.y - 30, "ZAPPED!", "#ff4d6d", 18);

    // Push player away slightly from hazard
    const a = Math.atan2(player.y - hy, player.x - hx);
    player.vx += Math.cos(a) * 320;
    player.vy += Math.sin(a) * 320;

    if (lives <= 0) {
      triggerGameOver();
    }
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // Main Update
  function update(dt) {
    bgPulse += dt;

    if (state !== STATE.PLAYING) {
      // Gentle ambient animation on menu
      if (state === STATE.MENU) {
        updateParticles(dt);
      }
      return;
    }

    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    elapsed += dt;
    wave = 1 + Math.floor(elapsed / 18);

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    // Combo decay
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    // Player timers
    if (player.invulnTimer > 0) player.invulnTimer -= dt;
    if (player.overchargeTimer > 0) player.overchargeTimer -= dt;

    // Boost / Pulse input
    const wantsBoost = keys.has(" ") || keys.has("shift") || pointer.down;
    if (player.overchargeTimer > 0) {
      player.boosting = true;
      player.energy = Math.min(player.maxEnergy, player.energy + dt * 45);
    } else if (wantsBoost && player.energy > 4) {
      player.boosting = true;
      player.energy = Math.max(0, player.energy - dt * 36);
    } else {
      player.boosting = false;
      player.energy = Math.min(player.maxEnergy, player.energy + dt * 24);
    }

    // Player movement
    let ix = 0, iy = 0;
    if (keys.has("w") || keys.has("arrowup")) iy -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iy += 1;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;

    if (ix !== 0 || iy !== 0) {
      const m = Math.hypot(ix, iy);
      ix /= m;
      iy /= m;
      const accel = 2600;
      player.vx += ix * accel * dt;
      player.vy += iy * accel * dt;
      player.vx *= Math.pow(0.06, dt);
      player.vy *= Math.pow(0.06, dt);
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else if (pointer.active) {
      const dx = pointer.x - player.x;
      const dy = pointer.y - player.y;
      const follow = 14;
      player.vx = dx * follow;
      player.vy = dy * follow;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else {
      player.vx *= Math.pow(0.03, dt);
      player.vy *= Math.pow(0.03, dt);
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    }

    // Clamp to arena walls & bounce off platforms
    player.x = clamp(player.x, WALL_T + player.radius, width - WALL_T - player.radius);
    player.y = clamp(player.y, 64 + player.radius, height - WALL_T - player.radius);
    for (const plat of platforms) {
      resolveCircleRect(player, plat, 0.25);
    }

    const speed = Math.hypot(player.vx, player.vy);
    if (speed > 25) {
      const targetAngle = Math.atan2(player.vy, player.vx);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, dt * 12);
    }

    // Trail
    player.trail.push({ x: player.x, y: player.y, life: 0.22 });
    if (player.trail.length > 14) player.trail.shift();
    for (let i = player.trail.length - 1; i >= 0; i--) {
      player.trail[i].life -= dt;
      if (player.trail[i].life <= 0) player.trail.splice(i, 1);
    }

    // Magnet Radius
    const pullRadius = player.overchargeTimer > 0
      ? 280
      : player.boosting
        ? 215
        : 125;

    // Spawners
    coinSpawnTimer -= dt;
    if (coinSpawnTimer <= 0) {
      spawnCoinCluster();
      coinSpawnTimer = Math.max(0.55, 1.35 - wave * 0.06);
    }

    hazardSpawnTimer -= dt;
    const maxHazards = Math.min(12, 3 + wave);
    if (hazardSpawnTimer <= 0) {
      if (hazards.length < maxHazards) {
        const sparkChance = wave >= 2 ? 0.35 : 0;
        spawnHazard(Math.random() < sparkChance ? "spark" : "orb");
      }
      hazardSpawnTimer = Math.max(1.2, 2.8 - wave * 0.16);
    }

    arcSpawnTimer -= dt;
    if (arcSpawnTimer <= 0) {
      spawnArc();
      arcSpawnTimer = Math.max(2.6, 5.2 - wave * 0.28);
    }

    powerupSpawnTimer -= dt;
    if (powerupSpawnTimer <= 0) {
      if (powerups.length < 2) spawnPowerup();
      powerupSpawnTimer = rand(10, 15);
    }

    // Update Coins
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.phase += dt * 4.5;
      c.life -= dt;

      const d = dist(c.x, c.y, player.x, player.y);
      if (d < pullRadius) {
        c.magnetized = true;
        const a = Math.atan2(player.y - c.y, player.x - c.x);
        const strength = (player.overchargeTimer > 0 ? 1150 : player.boosting ? 880 : 540) * (1 - d / (pullRadius * 1.15));
        c.vx += Math.cos(a) * strength * dt * 2.2;
        c.vy += Math.sin(a) * strength * dt * 2.2;
      } else {
        c.magnetized = false;
      }

      c.vx *= Math.pow(0.28, dt);
      c.vy *= Math.pow(0.28, dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;

      // Bounce off arena walls & platforms
      if (c.x < WALL_T + c.radius) { c.x = WALL_T + c.radius; c.vx = Math.abs(c.vx); }
      if (c.x > width - WALL_T - c.radius) { c.x = width - WALL_T - c.radius; c.vx = -Math.abs(c.vx); }
      if (c.y < 64 + c.radius) { c.y = 64 + c.radius; c.vy = Math.abs(c.vy); }
      if (c.y > height - WALL_T - c.radius) { c.y = height - WALL_T - c.radius; c.vy = -Math.abs(c.vy); }
      for (const plat of platforms) {
        if (!c.magnetized) resolveCircleRect(c, plat, 0.6);
      }

      // Collect
      if (d < player.radius + c.radius + 4) {
        combo = Math.min(8, combo + 1);
        maxCombo = Math.max(maxCombo, combo);
        comboTimer = 2.6;
        const mult = (player.overchargeTimer > 0 ? 2 : 1) * combo;
        const gained = c.value * mult;
        score += gained;
        coinsCollected += 1;

        sfx.coin(combo, c.tier);
        spawnParticles(c.x, c.y, c.color, 8 + c.tier * 3, 180, 3.2);
        addPopup(c.x, c.y - 12, `+${gained}`, c.shine, c.tier >= 2 ? 17 : 14);
        coins.splice(i, 1);
        continue;
      }

      if (c.life <= 0) coins.splice(i, 1);
    }

    // Update Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      p.phase += dt * 4;
      p.life -= dt;
      const d = dist(p.x, p.y, player.x, player.y);
      if (d < pullRadius * 0.65) {
        const a = Math.atan2(player.y - p.y, player.x - p.x);
        p.x += Math.cos(a) * 260 * dt;
        p.y += Math.sin(a) * 260 * dt;
      }
      if (d < player.radius + p.radius + 4) {
        sfx.powerup();
        if (p.type === "shield") {
          player.shield = true;
          spawnParticles(p.x, p.y, "#60a5fa", 18, 220, 4);
          addPopup(p.x, p.y - 16, "SHIELD UP!", "#60a5fa", 16);
        } else {
          player.overchargeTimer = 6.5;
          spawnParticles(p.x, p.y, "#34d399", 20, 240, 4.5);
          addPopup(p.x, p.y - 16, "OVERCHARGE x2!", "#ffd166", 17);
        }
        powerups.splice(i, 1);
        continue;
      }
      if (p.life <= 0) powerups.splice(i, 1);
    }

    // Update Hazards
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.angle += h.spin * dt;
      h.life -= dt;

      // Sparks subtly curve toward player when player is boosting
      if (h.type === "spark") {
        const d = dist(h.x, h.y, player.x, player.y);
        if (d < 360) {
          const a = Math.atan2(player.y - h.y, player.x - h.x);
          const pull = player.boosting ? 150 : 55;
          h.vx += Math.cos(a) * pull * dt;
          h.vy += Math.sin(a) * pull * dt;
          const spd = Math.hypot(h.vx, h.vy);
          const cap = 155 + wave * 12;
          if (spd > cap) { h.vx = (h.vx / spd) * cap; h.vy = (h.vy / spd) * cap; }
        }
      }

      h.x += h.vx * dt;
      h.y += h.vy * dt;

      // Bounce off arena walls & platforms
      if (h.x < WALL_T + h.radius) { h.x = WALL_T + h.radius; h.vx = Math.abs(h.vx); }
      if (h.x > width - WALL_T - h.radius) { h.x = width - WALL_T - h.radius; h.vx = -Math.abs(h.vx); }
      if (h.y < 64 + h.radius) { h.y = 64 + h.radius; h.vy = Math.abs(h.vy); }
      if (h.y > height - WALL_T - h.radius) { h.y = height - WALL_T - h.radius; h.vy = -Math.abs(h.vy); }
      for (const plat of platforms) {
        resolveCircleRect(h, plat, 1.0);
      }

      if (dist(h.x, h.y, player.x, player.y) < player.radius + h.radius - 5) {
        hurtPlayer(h.x, h.y);
      }

      if (h.life <= 0) {
        spawnParticles(h.x, h.y, "#67e8f9", 6, 110, 2.5);
        hazards.splice(i, 1);
      }
    }

    // Update Tesla Arcs
    for (let i = arcs.length - 1; i >= 0; i--) {
      const arc = arcs[i];
      arc.timer += dt;
      if (!arc.sounded && arc.timer >= arc.telegraph) {
        arc.sounded = true;
        sfx.arcCharge();
        addShake(4, 0.12);
      }
      if (arc.timer >= arc.telegraph && arc.timer <= arc.telegraph + arc.active) {
        const d = pointToSegmentDist(player.x, player.y, arc.x1, arc.y1, arc.x2, arc.y2);
        if (d < player.radius + 6) {
          hurtPlayer((arc.x1 + arc.x2) / 2, (arc.y1 + arc.y2) / 2);
        }
      }
      if (arc.timer >= arc.telegraph + arc.active) {
        arcs.splice(i, 1);
      }
    }

    updateParticles(dt);
    updateHUD();
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy *= Math.pow(0.18, dt);
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.life -= dt;
      p.y += p.vy * dt;
      p.vy *= Math.pow(0.4, dt);
      if (p.life <= 0) popups.splice(i, 1);
    }
  }

  // Drawing Helpers
  function drawGrid() {
    // Colourful sky-arcade backdrop
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#1e3a8a");
    sky.addColorStop(0.5, "#312e81");
    sky.addColorStop(1, "#0f172a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Soft floating bokeh shapes
    for (const s of bgShapes) {
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(s.x, s.y + Math.sin(bgPulse * 0.7 + s.x * 0.01) * 10, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle diagonal tile grid
    const step = 48;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = WALL_T; x < width - WALL_T; x += step) {
      ctx.moveTo(x, 64);
      ctx.lineTo(x, height - WALL_T);
    }
    for (let y = 64; y < height - WALL_T; y += step) {
      ctx.moveTo(WALL_T, y);
      ctx.lineTo(width - WALL_T, y);
    }
    ctx.stroke();
  }

  function drawWallsAndPlatforms() {
    // Outer Arena Walls
    const wallGrad = ctx.createLinearGradient(0, 0, width, height);
    wallGrad.addColorStop(0, "#6366f1");
    wallGrad.addColorStop(0.5, "#8b5cf6");
    wallGrad.addColorStop(1, "#ec4899");
    ctx.fillStyle = wallGrad;

    // Left, Right, Bottom walls + Top HUD rail
    ctx.fillRect(0, 56, WALL_T, height - 56);
    ctx.fillRect(width - WALL_T, 56, WALL_T, height - 56);
    ctx.fillRect(0, height - WALL_T, width, WALL_T);
    ctx.fillRect(0, 56, width, 8);

    // Inner bright trim border
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(WALL_T, 64, width - WALL_T * 2, height - 64 - WALL_T);

    // Colourful Platforms
    for (const p of platforms) {
      const r = 10;
      ctx.save();

      // Drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.beginPath();
      ctx.roundRect(p.x + 4, p.y + 7, p.w, p.h, r);
      ctx.fill();

      // Main platform body
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.rimColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, r);
      ctx.fill();
      ctx.stroke();

      // Glossy top strip
      ctx.fillStyle = p.topColor;
      ctx.beginPath();
      ctx.roundRect(p.x + 5, p.y + 4, p.w - 10, Math.max(6, p.h * 0.28), 6);
      ctx.fill();

      // Corner rivets
      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
      ctx.beginPath();
      ctx.arc(p.x + 12, p.y + p.h / 2 + 2, 2.5, 0, Math.PI * 2);
      ctx.arc(p.x + p.w - 12, p.y + p.h / 2 + 2, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawLightning(x1, y1, x2, y2, segments = 10, jitter = 14, color = "#67e8f9", lw = 3) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const bx = x1 + (x2 - x1) * t + rand(-jitter, jitter);
      const by = y1 + (y2 - y1) * t + rand(-jitter, jitter);
      ctx.lineTo(bx, by);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawMagnet() {
    // Trail
    for (let i = 0; i < player.trail.length; i++) {
      const tr = player.trail[i];
      const alpha = (tr.life / 0.22) * 0.22;
      ctx.fillStyle = player.overchargeTimer > 0
        ? `rgba(255, 209, 102, ${alpha})`
        : `rgba(56, 189, 248, ${alpha})`;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, 12 * (tr.life / 0.22), 0, Math.PI * 2);
      ctx.fill();
    }

    // Magnetic Field Rings
    const pullRadius = player.overchargeTimer > 0 ? 280 : player.boosting ? 215 : 125;
    ctx.save();
    const fieldColor = player.overchargeTimer > 0
      ? "255, 209, 102"
      : player.boosting
        ? "103, 232, 249"
        : "120, 170, 255";
    const grad = ctx.createRadialGradient(player.x, player.y, 16, player.x, player.y, pullRadius);
    grad.addColorStop(0, `rgba(${fieldColor}, ${player.boosting ? 0.16 : 0.08})`);
    grad.addColorStop(1, `rgba(${fieldColor}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(player.x, player.y, pullRadius, 0, Math.PI * 2);
    ctx.fill();

    // Animated ring
    const ringT = (bgPulse * (player.boosting ? 2.1 : 1.0)) % 1;
    ctx.strokeStyle = `rgba(${fieldColor}, ${(1 - ringT) * (player.boosting ? 0.55 : 0.28)})`;
    ctx.lineWidth = player.boosting ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 24 + ringT * (pullRadius - 24), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Blink during invulnerability
    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 14) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Horseshoe Magnet Body
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    // Outer metallic arch (red / blue classic horseshoe)
    ctx.lineCap = "butt";
    // Top half (Red)
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(-4, 0, 15, Math.PI, Math.PI * 2, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, -15);
    ctx.lineTo(13, -15);
    ctx.stroke();

    // Bottom half (Blue)
    ctx.strokeStyle = "#3b82f6";
    ctx.beginPath();
    ctx.arc(-4, 0, 15, Math.PI, 0, true);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 15);
    ctx.lineTo(13, 15);
    ctx.stroke();

    // Metallic Pole Tips
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(10, -20.5, 7, 11);
    ctx.fillRect(10, 9.5, 7, 11);

    // Gloss highlight
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-4, 0, 17, Math.PI * 1.15, Math.PI * 1.55);
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;

    // Shield Bubble
    if (player.shield) {
      ctx.save();
      ctx.strokeStyle = "#60a5fa";
      ctx.fillStyle = "rgba(96, 165, 250, 0.14)";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "#60a5fa";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawCoins() {
    for (const c of coins) {
      const bob = Math.sin(c.phase) * 2.2;
      ctx.save();
      ctx.translate(c.x, c.y + bob);

      // Tether line when magnetized
      if (c.magnetized) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = "rgba(255, 209, 102, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y + bob);
        ctx.lineTo(player.x, player.y);
        ctx.stroke();
        ctx.restore();
      }

      // Fade out near end of life
      if (c.life < 2.2) ctx.globalAlpha = Math.max(0.25, c.life / 2.2);

      // Coin glow
      ctx.shadowColor = c.color;
      ctx.shadowBlur = c.tier >= 2 ? 14 : 8;

      ctx.fillStyle = c.color;
      ctx.strokeStyle = c.rim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner shine
      ctx.shadowBlur = 0;
      ctx.fillStyle = c.shine;
      ctx.beginPath();
      ctx.arc(-c.radius * 0.28, -c.radius * 0.28, c.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawPowerups() {
    for (const p of powerups) {
      const pulse = 1 + Math.sin(p.phase * 1.4) * 0.1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pulse, pulse);
      const col = p.type === "shield" ? "#60a5fa" : "#34d399";
      ctx.shadowColor = col;
      ctx.shadowBlur = 16;
      ctx.fillStyle = p.type === "shield" ? "rgba(96, 165, 250, 0.25)" : "rgba(52, 211, 153, 0.25)";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = "16px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.type === "shield" ? "🛡" : "✦", 0, 1);
      ctx.restore();
    }
  }

  function drawHazards() {
    for (const h of hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.angle);

      if (h.type === "spark") {
        // Spiky homing spark
        ctx.shadowColor = "#f43f5e";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#ffe4e6";
        ctx.strokeStyle = "#ff4d6d";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? h.radius + 5 : h.radius - 4;
          const a = (i / 8) * Math.PI * 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Electrified Zap Orb
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 18;
        const g = ctx.createRadialGradient(0, 0, 3, 0, 0, h.radius);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.45, "#67e8f9");
        g.addColorStop(1, "#0284c7");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
        ctx.fill();

        // Orbiting spikes
        ctx.strokeStyle = "#a5f3fc";
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(0, 0, h.radius + 5, a, a + 0.85);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  function drawArcs() {
    for (const arc of arcs) {
      const charging = arc.timer < arc.telegraph;
      // Draw tesla nodes
      const nodeColor = charging ? "#fbbf24" : "#67e8f9";
      for (const [nx, ny] of [[arc.x1, arc.y1], [arc.x2, arc.y2]]) {
        ctx.save();
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = nodeColor;
        ctx.lineWidth = 3;
        ctx.shadowColor = nodeColor;
        ctx.shadowBlur = charging ? 8 : 16;
        ctx.beginPath();
        ctx.arc(nx, ny, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (charging) {
        const pct = arc.timer / arc.telegraph;
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${0.25 + pct * 0.55})`;
        ctx.lineWidth = 2 + pct * 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(arc.x1, arc.y1);
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
        ctx.restore();
      } else {
        drawLightning(arc.x1, arc.y1, arc.x2, arc.y2, 12, 13, "#67e8f9", 4.5);
        drawLightning(arc.x1, arc.y1, arc.x2, arc.y2, 10, 6, "#ffffff", 2);
      }
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const pop of popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${pop.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "#0b1020";
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.save();

    if (shakeTime > 0) {
      const ox = rand(-shakeMag, shakeMag);
      const oy = rand(-shakeMag, shakeMag);
      ctx.translate(ox, oy);
    }

    ctx.clearRect(-20, -20, width + 40, height + 40);
    drawGrid();
    drawWallsAndPlatforms();

    if (state !== STATE.MENU) {
      drawArcs();
      drawPowerups();
      drawCoins();
      drawHazards();
      drawMagnet();
    } else {
      // Decorative magnet on start screen background
      player.x = width / 2 + Math.sin(bgPulse * 0.9) * 140;
      player.y = height / 2 + Math.cos(bgPulse * 1.1) * 90;
      player.angle = Math.atan2(Math.sin(bgPulse * 1.1) * -1, Math.cos(bgPulse * 0.9));
      drawMagnet();
    }

    drawParticles();
    ctx.restore();
  }

  // Loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
