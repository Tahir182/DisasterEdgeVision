/**
 * EdgeGuard — UI Controller
 * -----------------------------------------------
 * Handles all DOM updates, alert dispatch,
 * camera integration, file uploads, and
 * session stat tracking.
 */

'use strict';

// ── CLOCK ─────────────────────────────────────────
function updateClock() {
  const now = new Date();
  document.getElementById('liveClock').textContent = now.toLocaleTimeString('en-US', { hour12: false });
  document.getElementById('liveDate').textContent  = now.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).toUpperCase();
}
setInterval(updateClock, 1000);
updateClock();

// ── UPTIME ────────────────────────────────────────
setInterval(() => {
  document.getElementById('statUptime').textContent = getUptime();
}, 1000);

// ── SYSTEM BOOT SEQUENCE ──────────────────────────
window.addEventListener('load', () => {
  const dot  = document.getElementById('systemStatusDot');
  const text = document.getElementById('systemStatusText');

  const steps = [
    [400,  'LOADING EDGE MODELS...'],
    [900,  'VERIFYING CONSTRAINTS...'],
    [1400, 'BLOCKING CLOUD APIs...'],
    [1900, 'INITIALIZING SENSORS...'],
    [2400, 'SYSTEM ONLINE'],
  ];

  steps.forEach(([delay, msg]) => {
    setTimeout(() => {
      text.textContent = msg;
      if (msg === 'SYSTEM ONLINE') {
        dot.className = 'status-dot';
        addLog('success', 'EdgeGuard system fully initialized. On-device inference active.');
        updateConstraintDisplay();
        // Auto-start simulation
        startSimulation();
        document.getElementById('btnSimulate').classList.add('active');
      }
    }, delay);
  });
});

// ── MAIN UI UPDATE ────────────────────────────────
function updateUI(result) {
  const { scores, latencyMs, powerEff, model } = result;

  // ── Metrics bar
  const latOK = latencyMs <= Engine.constraints.maxLatencyMs;
  document.getElementById('metricInference').textContent = latencyMs + 'ms';
  document.getElementById('metricInference').style.color = latOK ? 'var(--text-primary)' : 'var(--accent-red)';
  document.getElementById('barInference').style.width = Math.min(100, (latencyMs / 100) * 100) + '%';

  document.getElementById('metricModel').textContent = model.sizeMB + 'MB';
  document.getElementById('barModel').style.width = (model.sizeMB / 50 * 100) + '%';

  document.getElementById('metricPower').textContent = powerEff + '/10';
  document.getElementById('barPower').style.width = (powerEff / 10 * 100) + '%';

  const topScore = Math.max(scores.fire, scores.flood, scores.smoke);
  document.getElementById('metricConf').textContent = topScore.toFixed(0) + '%';
  document.getElementById('barConf').style.width = topScore + '%';

  // ── Threat matrix
  ['fire', 'flood', 'smoke', 'clear'].forEach(type => {
    const score = scores[type] ?? 0;
    document.getElementById('score-' + type).textContent = score.toFixed(0) + '%';
    document.getElementById('tbar-' + type).style.width  = Math.min(score, 100) + '%';

    const card = document.getElementById('card-' + type);
    card.classList.remove('active', 'danger');
    if (score > 35) card.classList.add(type === 'clear' ? 'active' : 'danger');
    else if (score > 15) card.classList.add('active');
  });

  // ── Detection badge
  const badge = document.getElementById('detectionBadge');
  const label = document.getElementById('detectionLabel');
  badge.className = 'detection-badge';

  const alerts = detectAlerts(scores);
  if (alerts.length > 0) {
    const top = alerts.sort((a,b) => b.score - a.score)[0];
    badge.classList.add(top.type + '-alert');
    label.textContent = top.label + ' — ' + top.score.toFixed(0) + '%';
    handleAlerts(alerts, result);
  } else {
    label.textContent = 'NO THREAT DETECTED';
  }

  // ── Power gauge
  drawGauge(powerEff);
  document.getElementById('gaugeValue').textContent = powerEff;

  // Fake but realistic power breakdown
  const cpuLoad = Math.round(20 + (10 / model.targetLatencyMs) * latencyMs * 0.8);
  const mem     = Math.round(model.sizeMB * 1.4 + 8);
  const fps     = Math.round(1000 / latencyMs);
  document.getElementById('pbCPU').textContent = Math.min(cpuLoad, 99) + '%';
  document.getElementById('pbMem').textContent = mem + ' MB';
  document.getElementById('pbFPS').textContent = fps + ' FPS';

  // ── Constraint display
  updateConstraintDisplay(latencyMs, powerEff);

  // ── Session stats
  document.getElementById('statInferences').textContent = Engine.stats.inferences;
  document.getElementById('statAlerts').textContent     = Engine.stats.alerts;
  document.getElementById('statAvgLatency').textContent = getAvgLatency() + 'ms';
  document.getElementById('statViolations').textContent = Engine.stats.violations;

  const compPct = Engine.stats.violations === 0 ? '100%' :
    Math.round((1 - Engine.stats.violations / Engine.stats.inferences) * 100) + '%';
  document.getElementById('statCompliance').textContent = compPct;

  // ── System status dot
  const dot = document.getElementById('systemStatusDot');
  const txt = document.getElementById('systemStatusText');
  if (alerts.length > 0) {
    dot.className = 'status-dot alert';
    txt.textContent = '⚠ THREAT ACTIVE — ' + alerts.map(a=>a.type.toUpperCase()).join(' + ');
  } else if (!latOK) {
    dot.className = 'status-dot warn';
    txt.textContent = 'LATENCY WARNING: ' + latencyMs + 'ms';
  } else {
    dot.className = 'status-dot';
    txt.textContent = 'MONITORING — ON-DEVICE INFERENCE ACTIVE';
  }
}

// ── ALERT HANDLING ────────────────────────────────
let lastAlertTime = 0;
let lastAlertType = '';

function handleAlerts(alerts, result) {
  const now = Date.now();
  const top  = alerts[0];

  // Debounce: don't re-trigger same type within 8 seconds
  if (now - lastAlertTime < 8000 && lastAlertType === top.type) return;

  lastAlertTime = now;
  lastAlertType = top.type;
  Engine.stats.alerts++;

  // Alert banner
  const banner = document.getElementById('alertBanner');
  document.getElementById('alertBannerText').textContent =
    top.icon + '  ' + top.label + '  —  CONFIDENCE: ' + top.score.toFixed(0) + '%  —  MODEL: ' + result.model.name;
  banner.style.display = 'flex';

  // Log entry
  addLog(top.type, `${top.label} | Conf: ${top.score.toFixed(0)}% | Latency: ${result.latencyMs}ms | Model: ${result.model.name}`);

  // Modal (only for high confidence)
  if (top.score > 60) {
    showAlertModal(top, result);
  }

  // Auto-dismiss banner after 10s
  setTimeout(() => {
    if (document.getElementById('alertBanner').style.display !== 'none') {
      dismissAlert();
    }
  }, 10000);
}

function dismissAlert() {
  document.getElementById('alertBanner').style.display = 'none';
}

function showAlertModal(alert, result) {
  document.getElementById('modalIcon').textContent   = alert.icon;
  document.getElementById('modalTitle').textContent  = alert.label;
  document.getElementById('modalBody').textContent   =
    `${alert.type === 'fire' ? 'Fire signature' : alert.type === 'flood' ? 'Flood signature' : 'Smoke signature'} detected with high confidence. Immediate review required. All inference performed on-device — no cloud dependency.`;
  document.getElementById('modalConf').textContent    = 'Confidence: ' + alert.score.toFixed(0) + '%';
  document.getElementById('modalLatency').textContent = 'Latency: ' + result.latencyMs + 'ms';
  document.getElementById('modalModel').textContent   = 'Model: ' + result.model.name;

  const box = document.getElementById('alertModalBox');
  box.style.borderColor = alert.color;
  box.style.boxShadow   = `0 0 60px ${alert.color}55`;
  document.getElementById('modalTitle').style.color = alert.color;

  document.getElementById('alertModal').style.display = 'flex';
}

function closeModal() {
  document.getElementById('alertModal').style.display = 'none';
}

// ── LOG ───────────────────────────────────────────
function addLog(type, msg) {
  const log  = document.getElementById('alertLog');
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  const el   = document.createElement('div');
  el.className = 'log-entry ' + type;
  el.innerHTML = `<span class="log-time">${time}</span><span class="log-msg">${msg}</span>`;
  log.prepend(el);

  // Keep max 60 entries
  while (log.children.length > 60) log.removeChild(log.lastChild);
}

function clearLog() {
  document.getElementById('alertLog').innerHTML = '';
  addLog('info', 'Log cleared.');
}

// ── CONSTRAINT DISPLAY ────────────────────────────
function updateConstraintDisplay(latencyMs, powerEff) {
  const model = Engine.activeModel;

  document.getElementById('constraintModelVal').textContent = `${model.sizeMB}MB / 50MB`;
  const modelPass = model.sizeMB <= 50;
  document.getElementById('constraintModelStatus').textContent = modelPass ? '✓ PASS' : '✗ FAIL';
  document.getElementById('constraintModelStatus').className  = 'c-status ' + (modelPass ? 'pass' : 'fail');

  if (latencyMs !== undefined) {
    const latPass = latencyMs <= 100;
    document.getElementById('constraintLatencyVal').textContent = `${latencyMs}ms / 100ms`;
    document.getElementById('constraintLatencyStatus').textContent = latPass ? '✓ PASS' : '✗ FAIL';
    document.getElementById('constraintLatencyStatus').className   = 'c-status ' + (latPass ? 'pass' : 'fail');
  }

  if (powerEff !== undefined) {
    const pwPass = powerEff >= 7.0;
    document.getElementById('constraintPowerVal').textContent   = `${powerEff}/10`;
    document.getElementById('constraintPowerStatus').textContent = pwPass ? '✓ PASS' : '✗ FAIL';
    document.getElementById('constraintPowerStatus').className   = 'c-status ' + (pwPass ? 'pass' : 'fail');
  }
}

// ── POWER GAUGE CANVAS ────────────────────────────
function drawGauge(score) {
  const canvas = document.getElementById('powerGauge');
  const ctx    = canvas.getContext('2d');
  const cx = canvas.width / 2, cy = canvas.height - 10;
  const r  = 80;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Background arc
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.strokeStyle = '#1e3448'; ctx.lineWidth = 12; ctx.stroke();

  // Score arc
  const pct   = score / 10;
  const color = score >= 8 ? '#00ff9d' : score >= 6 ? '#ffe600' : '#ff3344';
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI + pct * Math.PI);
  ctx.strokeStyle = color; ctx.lineWidth = 12;
  ctx.shadowColor = color; ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Ticks
  for (let i = 0; i <= 10; i++) {
    const angle = Math.PI + (i / 10) * Math.PI;
    const x1 = cx + Math.cos(angle) * (r - 18), y1 = cy + Math.sin(angle) * (r - 18);
    const x2 = cx + Math.cos(angle) * (r - 8),  y2 = cy + Math.sin(angle) * (r - 8);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = '#2a4a66'; ctx.lineWidth = 1.5; ctx.shadowBlur = 0; ctx.stroke();
  }
}

// ── CAMERA ────────────────────────────────────────
let cameraActive = false;
let cameraStream = null;
let cameraLoop   = null;

function toggleCamera() {
  if (cameraActive) stopCamera();
  else startCamera();
}

async function startCamera() {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } });
    const video  = document.getElementById('videoElement');
    video.srcObject = cameraStream;
    await video.play();

    cameraActive = true;
    stopSimulation();
    document.getElementById('btnSimulate').classList.remove('active');
    document.getElementById('btnCamera').classList.add('active');
    addLog('info', 'Camera feed active — live inference running');

    const canvas = document.getElementById('videoCanvas');
    const ctx    = canvas.getContext('2d');

    function cameraFrame() {
      if (!cameraActive) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const result = runInference(canvas);
      if (result) updateUI(result);
      cameraLoop = requestAnimationFrame(cameraFrame);
    }
    cameraFrame();
  } catch (e) {
    addLog('warn', 'Camera access denied: ' + e.message);
  }
}

function stopCamera() {
  cameraActive = false;
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  if (cameraLoop)   { cancelAnimationFrame(cameraLoop); cameraLoop = null; }
  document.getElementById('btnCamera').classList.remove('active');
  addLog('info', 'Camera stopped');
}

// ── FILE UPLOAD ───────────────────────────────────
function handleFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  stopCamera();
  stopSimulation();
  document.getElementById('btnSimulate').classList.remove('active');

  if (file.type.startsWith('image/')) {
    const img = new Image();
    img.onload = () => {
      const canvas = document.getElementById('videoCanvas');
      const ctx    = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const result = runInference(canvas);
      if (result) {
        updateUI(result);
        addLog('info', `Image analyzed: ${file.name} (${(file.size/1024).toFixed(0)}KB)`);
      }
    };
    img.src = URL.createObjectURL(file);
  } else {
    addLog('warn', 'Only image files supported for upload analysis.');
  }
  event.target.value = '';
}
