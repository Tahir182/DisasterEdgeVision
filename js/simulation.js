/**
 * EdgeGuard — Simulation Engine
 * -----------------------------------------------
 * Generates synthetic disaster scenario frames
 * rendered on canvas using procedural graphics.
 * Each scenario is visually distinct.
 * Cycles automatically with time limits enforced.
 */

'use strict';

const Simulation = {
  active: false,
  frameLoop: null,
  scenarioIndex: 0,
  frameCount: 0,
  scenarioDuration: 240, // frames per scenario

  scenarios: [
    { name: 'CLEAR',       fn: 'drawClear',       weight: 1 },
    { name: 'FIRE',        fn: 'drawFire',        weight: 1 },
    { name: 'FLOOD',       fn: 'drawFlood',       weight: 1 },
    { name: 'SMOKE',       fn: 'drawSmoke',       weight: 1 },
    { name: 'NIGHT-FIRE',  fn: 'drawNightFire',   weight: 1 },
    { name: 'FLOOD-2',     fn: 'drawFloodWave',   weight: 1 },
  ],

  t: 0, // animation time
};

// ── START / STOP ──────────────────────────────────
function startSimulation() {
  if (Simulation.active) return;
  Simulation.active = true;
  Simulation.t = 0;
  Simulation.frameCount = 0;
  addLog('info', 'Simulation started: cycling disaster scenarios');
  renderLoop();
}

function stopSimulation() {
  Simulation.active = false;
  if (Simulation.frameLoop) cancelAnimationFrame(Simulation.frameLoop);
  Simulation.frameLoop = null;
}

function toggleSimulation() {
  if (Simulation.active) {
    stopSimulation();
    document.getElementById('btnSimulate').classList.remove('active');
    addLog('info', 'Simulation stopped');
  } else {
    startSimulation();
    document.getElementById('btnSimulate').classList.add('active');
  }
}

// ── RENDER LOOP ───────────────────────────────────
function renderLoop() {
  if (!Simulation.active) return;

  const canvas = document.getElementById('videoCanvas');
  const ctx = canvas.getContext('2d');

  Simulation.t += 0.04;
  Simulation.frameCount++;

  // Cycle scenario
  if (Simulation.frameCount % Simulation.scenarioDuration === 0) {
    Simulation.scenarioIndex = (Simulation.scenarioIndex + 1) % Simulation.scenarios.length;
    const sc = Simulation.scenarios[Simulation.scenarioIndex];
    addLog('info', `Scenario change → ${sc.name}`);
  }

  const scenario = Simulation.scenarios[Simulation.scenarioIndex];
  ScenarioPainters[scenario.fn](ctx, canvas.width, canvas.height, Simulation.t);

  // Run inference on this frame
  const result = runInference(canvas);
  if (result) updateUI(result);

  Simulation.frameLoop = requestAnimationFrame(renderLoop);
}

// ── SCENARIO PAINTERS ─────────────────────────────
const ScenarioPainters = {

  // ── 1. CLEAR SCENE
  drawClear(ctx, w, h, t) {
    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1a3a6e');
    sky.addColorStop(1, '#3a7cbf');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sun
    const sunY = h * 0.25 + Math.sin(t * 0.2) * 4;
    const sunGrad = ctx.createRadialGradient(w*0.75, sunY, 0, w*0.75, sunY, 60);
    sunGrad.addColorStop(0, '#fff7cc');
    sunGrad.addColorStop(0.4, '#ffe060');
    sunGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(w*0.75, sunY, 60, 0, Math.PI*2);
    ctx.fill();

    // Ground
    const ground = ctx.createLinearGradient(0, h*0.6, 0, h);
    ground.addColorStop(0, '#2d5a1b');
    ground.addColorStop(1, '#1a3a0f');
    ctx.fillStyle = ground;
    ctx.fillRect(0, h*0.6, w, h*0.4);

    // Buildings (silhouette)
    ctx.fillStyle = '#0d1f3c';
    [60, 130, 200, 300, 400, 490, 560].forEach((x, i) => {
      const bh = 80 + i * 12;
      ctx.fillRect(x, h*0.6 - bh, 35 + i*3, bh);
    });

    // Clouds
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (let c = 0; c < 4; c++) {
      const cx = ((t * 15 + c * 160) % (w + 100)) - 50;
      const cy = 50 + c * 25;
      ctx.beginPath(); ctx.ellipse(cx, cy, 60, 20, 0, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx+30, cy-10, 40, 16, 0, 0, Math.PI*2); ctx.fill();
    }

    // Status overlay
    _drawHUD(ctx, w, h, 'ALL CLEAR', '#00ff9d');
  },

  // ── 2. FIRE SCENE
  drawFire(ctx, w, h, t) {
    // Dark sky
    const sky = ctx.createLinearGradient(0, 0, 0, h*0.5);
    sky.addColorStop(0, '#1a0800');
    sky.addColorStop(1, '#3d1500');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Ground
    ctx.fillStyle = '#1a0500';
    ctx.fillRect(0, h*0.65, w, h*0.35);

    // Building silhouettes
    ctx.fillStyle = '#0a0200';
    [80, 180, 290, 400, 510].forEach((x, i) => {
      ctx.fillRect(x, h*0.35, 40 + i*8, h*0.3);
    });

    // Flames — multiple sources
    [[w*0.2, h*0.65], [w*0.5, h*0.65], [w*0.75, h*0.68]].forEach(([fx, fy], fi) => {
      _drawFlameCluster(ctx, fx, fy, t + fi * 1.1, 70 + fi*20);
    });

    // Ember particles
    _drawEmbers(ctx, w, h, t);

    // Orange glow on ground
    const glow = ctx.createRadialGradient(w*0.5, h*0.65, 0, w*0.5, h*0.65, w*0.5);
    glow.addColorStop(0, 'rgba(255,100,0,0.25)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    _drawHUD(ctx, w, h, '⚠ FIRE DETECTED', '#ff4c1c');
  },

  // ── 3. FLOOD SCENE
  drawFlood(ctx, w, h, t) {
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, h*0.4);
    sky.addColorStop(0, '#0a1628');
    sky.addColorStop(1, '#1a3050');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h*0.5);

    // Heavy clouds
    ctx.fillStyle = 'rgba(40,60,90,0.9)';
    for (let c = 0; c < 8; c++) {
      const cx = (c / 8) * w * 1.2;
      const cy = 30 + (c % 3) * 20;
      ctx.beginPath(); ctx.ellipse(cx, cy, 90, 35, 0, 0, Math.PI*2); ctx.fill();
    }

    // Rain
    ctx.strokeStyle = 'rgba(100,180,255,0.5)';
    ctx.lineWidth = 1;
    for (let r = 0; r < 80; r++) {
      const rx = (r * 89 + Math.floor(t * 8) * 31) % w;
      const ry = (r * 47 + Math.floor(t * 8) * 17) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 3, ry + 15);
      ctx.stroke();
    }

    // Flood water
    const waterY = h * 0.52 + Math.sin(t * 0.8) * 6;
    const water = ctx.createLinearGradient(0, waterY, 0, h);
    water.addColorStop(0, '#0055bb');
    water.addColorStop(0.3, '#003a8a');
    water.addColorStop(1, '#001a4a');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterY, w, h - waterY);

    // Water waves
    ctx.strokeStyle = 'rgba(100,180,255,0.4)'; ctx.lineWidth = 2;
    for (let wave = 0; wave < 5; wave++) {
      const wy = waterY + wave * 20;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 10) {
        const y = wy + Math.sin((x / 60) + t * 2 + wave) * 4;
        wave === 0 && x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Submerged objects
    ctx.fillStyle = '#001a3a';
    ctx.fillRect(50, waterY - 30, 60, 80);   // building
    ctx.fillRect(280, waterY - 10, 40, 50);  // post
    ctx.fillRect(450, waterY - 20, 80, 60);  // structure

    // Debris floating
    ctx.fillStyle = '#8B6914';
    [100, 250, 380, 520].forEach((dx, i) => {
      const x = (dx + t * 20 * (i % 2 === 0 ? 1 : -1)) % w;
      const y = waterY + 15 + Math.sin(t + i) * 4;
      ctx.fillRect(x, y, 25, 8);
    });

    _drawHUD(ctx, w, h, '⚠ FLOOD DETECTED', '#0088ff');
  },

  // ── 4. SMOKE SCENE
  drawSmoke(ctx, w, h, t) {
    // Background
    ctx.fillStyle = '#1a1f24';
    ctx.fillRect(0, 0, w, h);

    // Ground / structure
    ctx.fillStyle = '#0d1318';
    ctx.fillRect(0, h*0.7, w, h*0.3);
    ctx.fillStyle = '#161f28';
    [100, 250, 380, 510].forEach((x, i) => {
      ctx.fillRect(x, h*0.4, 55, h*0.3);
    });

    // Smoke plumes
    [[w*0.25, h*0.7], [w*0.55, h*0.7], [w*0.78, h*0.72]].forEach(([sx, sy], pi) => {
      _drawSmokePlume(ctx, sx, sy, t + pi * 2, pi);
    });

    // Reduced visibility effect
    ctx.fillStyle = 'rgba(80,90,100,0.18)';
    ctx.fillRect(0, 0, w, h);

    _drawHUD(ctx, w, h, '⚠ SMOKE DETECTED', '#a0b4c8');
  },

  // ── 5. NIGHT FIRE
  drawNightFire(ctx, w, h, t) {
    ctx.fillStyle = '#05080a';
    ctx.fillRect(0, 0, w, h);

    // Stars
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let s = 0; s < 60; s++) {
      const sx = ((s * 137) % w);
      const sy = ((s * 89)  % (h * 0.5));
      const sr = 0.5 + Math.sin(t * 2 + s) * 0.3;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI*2); ctx.fill();
    }

    // Building silhouettes
    ctx.fillStyle = '#060a0d';
    [50,150,250,350,450,540].forEach((x, i) => {
      const bh = 90 + i * 15;
      ctx.fillRect(x, h*0.7 - bh, 38, bh);
      // Windows lit orange
      for (let wr = 0; wr < 4; wr++) {
        for (let wc = 0; wc < 2; wc++) {
          if (Math.random() > 0.4) {
            ctx.fillStyle = `rgba(255,${100 + Math.floor(Math.random()*80)},0,0.7)`;
            ctx.fillRect(x + 6 + wc*16, h*0.7 - bh + 10 + wr*18, 10, 12);
          }
          ctx.fillStyle = '#060a0d';
        }
      }
      ctx.fillStyle = '#060a0d';
    });

    // Massive fire at base
    _drawFlameCluster(ctx, w*0.4, h*0.7, t, 120);
    _drawFlameCluster(ctx, w*0.6, h*0.7, t*1.1, 90);
    _drawEmbers(ctx, w, h, t);

    // Night glow
    const glow = ctx.createRadialGradient(w*0.5, h*0.7, 0, w*0.5, h*0.7, w*0.65);
    glow.addColorStop(0, 'rgba(255,80,0,0.3)');
    glow.addColorStop(0.5, 'rgba(200,40,0,0.15)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    _drawHUD(ctx, w, h, '⚠ NIGHT FIRE CRITICAL', '#ff4c1c');
  },

  // ── 6. FLOOD WAVE
  drawFloodWave(ctx, w, h, t) {
    // Dusk sky
    const sky = ctx.createLinearGradient(0, 0, 0, h*0.55);
    sky.addColorStop(0, '#1a0a28');
    sky.addColorStop(1, '#3d1050');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h*0.6);

    // Storm clouds
    ctx.fillStyle = 'rgba(30,10,50,0.95)';
    for (let c = 0; c < 10; c++) {
      const cx = (c / 10) * w * 1.2;
      ctx.beginPath(); ctx.ellipse(cx, 40 + (c%4)*15, 100, 40, 0, 0, Math.PI*2); ctx.fill();
    }

    // Flash lightning
    if (Math.sin(t * 7) > 0.93) {
      ctx.fillStyle = 'rgba(180,200,255,0.15)';
      ctx.fillRect(0, 0, w, h);
      _drawLightning(ctx, w*0.3 + Math.random()*w*0.4, 0, h*0.45, t);
    }

    // Wave surge
    const surge = Math.max(0, Math.sin(t * 0.7) * 0.1);
    const waterY = h * (0.45 - surge);

    const water = ctx.createLinearGradient(0, waterY, 0, h);
    water.addColorStop(0, '#1a0055');
    water.addColorStop(0.2, '#220066');
    water.addColorStop(1, '#0d0033');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterY, w, h - waterY);

    // Turbulent waves
    ctx.strokeStyle = 'rgba(160,100,255,0.5)'; ctx.lineWidth = 2.5;
    for (let wave = 0; wave < 6; wave++) {
      const wy = waterY + wave * 18;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = wy + Math.sin((x / 40) + t * 3.5 + wave) * (8 - wave);
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    _drawHUD(ctx, w, h, '⚠ FLASH FLOOD SURGE', '#4444ff');
  },
};

// ── HELPER DRAWERS ────────────────────────────────
function _drawFlameCluster(ctx, x, y, t, size) {
  const layers = [
    { r: size, col0: 'rgba(255,255,80,0.9)',  col1: 'rgba(255,160,0,0)' },
    { r: size*0.7, col0: 'rgba(255,140,20,0.85)', col1: 'rgba(255,60,0,0)' },
    { r: size*0.5, col0: 'rgba(255,60,0,0.9)',    col1: 'rgba(200,0,0,0)' },
  ];

  layers.forEach(({r, col0, col1}, i) => {
    const ox = Math.sin(t * 2.1 + i) * 8;
    const oy = -Math.abs(Math.sin(t * 1.7 + i)) * size * 0.4;
    const grad = ctx.createRadialGradient(x+ox, y+oy, 0, x+ox, y, r);
    grad.addColorStop(0, col0);
    grad.addColorStop(1, col1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x+ox, y - r*0.3 + oy, r * 0.4, r * 0.7, 0, 0, Math.PI*2);
    ctx.fill();
  });
}

function _drawEmbers(ctx, w, h, t) {
  for (let e = 0; e < 30; e++) {
    const ex = (e * 113 + t * 40) % w;
    const ey = h * 0.65 - ((t * 30 + e * 40) % (h * 0.6));
    const er = 1 + Math.sin(t * 5 + e) * 0.5;
    ctx.fillStyle = `rgba(255,${Math.floor(100 + Math.random()*100)},0,0.8)`;
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI*2); ctx.fill();
  }
}

function _drawSmokePlume(ctx, x, y, t, idx) {
  for (let p = 0; p < 20; p++) {
    const age = (p / 20);
    const px = x + Math.sin(t * 0.5 + p) * age * 60;
    const py = y - age * 200 + Math.sin(t + p*0.5) * 10;
    const pr = 20 + age * 60;
    const alpha = (1 - age) * 0.25;
    const grey = Math.floor(80 + age * 60);
    ctx.fillStyle = `rgba(${grey},${grey+5},${grey+10},${alpha})`;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI*2); ctx.fill();
  }
}

function _drawLightning(ctx, x, y1, y2, t) {
  ctx.strokeStyle = 'rgba(200,220,255,0.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y1);
  let cx = x, cy = y1;
  while (cy < y2) {
    cy += 20; cx += (Math.random() - 0.5) * 40;
    ctx.lineTo(cx, cy);
  }
  ctx.stroke();
}

function _drawHUD(ctx, w, h, label, color) {
  // Top-right timestamp
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(w - 170, 8, 160, 22);
  ctx.fillStyle = color;
  ctx.font = '11px "Share Tech Mono"';
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleTimeString(), w - 12, 24);

  // Grid overlay (subtle)
  ctx.strokeStyle = 'rgba(0,229,255,0.06)'; ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 40) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += 40) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  }
  ctx.textAlign = 'left';
}
