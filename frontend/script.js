/* ══════════════════════════════════════════
   CONFIG
   If you deploy the frontend separately from the backend, change
   API_BASE to your backend's full URL, e.g. 'https://your-api.onrender.com'.
   Leave it as '' if Flask is serving this frontend itself (same origin).
══════════════════════════════════════════ */
const API_BASE = '';
const CONF_THRESHOLD = 0.80;

/* ══════════════════════════════════════════  STATE  ══════════════════════════════════════════ */
let currentCategory = null;   // 'rock' | 'mineral'
let currentFile = null;       // File or Blob to upload
let cameraStream = null;

/* ══════════════════════════════════════════  THEME  ══════════════════════════════════════════ */
function toggleTheme() {
  const html = document.documentElement;
  const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  document.getElementById('theme-btn').textContent = next === 'dark' ? '🌙' : '☀️';
}

/* ══════════════════════════════════════════  SERVER HEALTH CHECK  ══════════════════════════════════════════ */
window.addEventListener('DOMContentLoaded', async () => {
  setStatus('loading', 'Checking server…');
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    if (!res.ok) throw new Error('bad response');
    setStatus('ready', 'Server ready');
  } catch (e) {
    setStatus('error', 'Server unreachable');
    const el = document.getElementById('model-error');
    el.classList.add('visible');
    document.getElementById('model-error-msg').innerHTML =
      `Could not reach the backend at <code>${API_BASE || window.location.origin}</code>. ` +
      'Make sure the Flask server is running and reachable from this page.';
  }
});

/* ══════════════════════════════════════════  STEP 1: SPECIMEN TYPE  ══════════════════════════════════════════ */
function selectCategory(category) {
  currentCategory = category;
  document.getElementById('mode-rock').classList.toggle('active', category === 'rock');
  document.getElementById('mode-mineral').classList.toggle('active', category === 'mineral');
  document.getElementById('input-card').style.display = '';
  hideResults();
  updateCTA();
}

/* ══════════════════════════════════════════  TABS  ══════════════════════════════════════════ */
function switchTab(tab, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tab-' + tab).classList.add('active');
  if (tab !== 'camera') stopCamera();
  currentFile = null; updateCTA(); hideResults();
}

/* ══════════════════════════════════════════  UPLOAD  ══════════════════════════════════════════ */
function handleFile(e) {
  const file = e.target.files[0]; if (!file) return;
  currentFile = file;
  const img = document.getElementById('preview-img');
  img.src = URL.createObjectURL(file);
  document.getElementById('drop-zone').style.display = 'none';
  document.getElementById('preview-wrap').classList.add('visible');
  updateCTA(); hideResults();
}
function resetUpload() {
  document.getElementById('file-input').value = '';
  document.getElementById('preview-img').src = '';
  document.getElementById('drop-zone').style.display = '';
  document.getElementById('preview-wrap').classList.remove('visible');
  currentFile = null; updateCTA(); hideResults();
}
const dz = document.getElementById('drop-zone');
dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag-over'); });
dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
dz.addEventListener('drop', e => {
  e.preventDefault(); dz.classList.remove('drag-over');
  const f = e.dataTransfer.files[0];
  if (f && f.type.startsWith('image/')) handleFile({ target: { files: e.dataTransfer.files } });
});

/* ══════════════════════════════════════════  CAMERA  ══════════════════════════════════════════ */
async function startCamera() {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const v = document.getElementById('camera-video');
    v.srcObject = cameraStream; v.classList.add('active');
    document.getElementById('camera-placeholder').style.display = 'none';
    document.getElementById('captured-img').classList.remove('visible');
    document.getElementById('cam-start-btn').disabled = true;
    document.getElementById('cam-snap-btn').disabled = false;
    document.getElementById('cam-retake-btn').style.display = 'none';
    currentFile = null; updateCTA();
  } catch (e) { alert('Camera access denied. Please use the Upload tab instead.'); }
}
function capturePhoto() {
  const v = document.getElementById('camera-video');
  const c = document.getElementById('camera-canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  stopCamera();
  c.toBlob((blob) => {
    currentFile = blob;
    const img = document.getElementById('captured-img');
    img.src = URL.createObjectURL(blob);
    img.classList.add('visible');
    updateCTA();
  }, 'image/jpeg', 0.92);
  document.getElementById('cam-snap-btn').disabled = true;
  document.getElementById('cam-retake-btn').style.display = '';
  hideResults();
}
function retakePhoto() {
  document.getElementById('captured-img').classList.remove('visible');
  currentFile = null; updateCTA(); hideResults(); startCamera();
}
function stopCamera() {
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  const v = document.getElementById('camera-video');
  v.srcObject = null; v.classList.remove('active');
  document.getElementById('cam-start-btn').disabled = false;
  document.getElementById('cam-snap-btn').disabled = true;
}

/* ══════════════════════════════════════════  CLASSIFY  ══════════════════════════════════════════ */
async function classify() {
  if (!currentCategory || !currentFile) return;
  showLoading('Reading the specimen…');
  try {
    const form = new FormData();
    form.append('image', currentFile, 'specimen.jpg');
    form.append('category', currentCategory);

    const res = await fetch(`${API_BASE}/api/predict`, { method: 'POST', body: form });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Prediction failed (${res.status})`);
    }
    const result = await res.json();
    showResults(result);

    // Fetch the field-guide explanation in the background, don't block the bars.
    showLoading('Cross-referencing the field guide…');
    const others = result.candidates.slice(1, 4).map(c => c.name);
    const explainRes = await fetch(`${API_BASE}/api/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: result.top.name, category: currentCategory, others }),
    });
    const info = explainRes.ok ? await explainRes.json() : fallbackInfo();
    fillSpotlight(result.top.name, info);
  } catch (e) {
    alert('Something went wrong: ' + e.message);
    console.error(e);
  } finally {
    hideLoading();
  }
}

/* ══════════════════════════════════════════  RESULTS  ══════════════════════════════════════════ */
function showResults(result) {
  const candidates = result.candidates;
  const top = result.top;
  const pct = Math.round(top.confidence * 100);
  const isLow = top.confidence < CONF_THRESHOLD;

  const sec = document.getElementById('results-section');
  sec.classList.add('visible');
  setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);

  const badge = document.getElementById('top-badge');
  badge.textContent = pct + '% ' + top.name;
  badge.className = 'top-badge ' + (pct >= 80 ? 'badge-high' : pct >= 50 ? 'badge-med' : 'badge-low');

  document.getElementById('low-conf-warn').classList.toggle('hidden', !isLow);

  const cont = document.getElementById('bars-container');
  cont.innerHTML = '';
  candidates.forEach((c, i) => {
    const rowPct = Math.round(c.confidence * 100);
    const div = document.createElement('div');
    div.className = 'bar-row' + (i === 0 ? ' top' : '');
    div.innerHTML = `
      <div class="bar-meta">
        <span class="bar-label-text">${c.name}</span>
        <span class="bar-pct">${rowPct}%</span>
      </div>
      <div class="bar-track"><div class="bar-fill" id="fill-${i}"></div></div>`;
    cont.appendChild(div);
    setTimeout(() => {
      div.classList.add('animate');
      setTimeout(() => { document.getElementById('fill-' + i).style.width = rowPct + '%'; }, 80);
    }, i * 100);
  });

  document.getElementById('info-name').textContent = top.name;
  document.getElementById('info-type').textContent = currentCategory === 'rock' ? 'Rock' : 'Mineral';
  document.getElementById('info-desc').textContent = 'Fetching field-guide notes…';
  document.getElementById('props-grid').innerHTML = '';
  document.getElementById('tags-wrap').innerHTML = '';
  sec.querySelector('.spotlight-card').style.opacity = isLow ? '.6' : '1';
}

function fillSpotlight(name, info) {
  document.getElementById('info-name').textContent = name;
  document.getElementById('info-type').textContent = info.type || (currentCategory === 'rock' ? 'Rock' : 'Mineral');
  document.getElementById('info-desc').textContent = info.description || '';
  document.getElementById('props-grid').innerHTML = `
    <div class="prop-cell"><div class="prop-label">Hardness (Mohs)</div><div class="prop-val">${info.hardness ?? '—'}</div></div>
    <div class="prop-cell"><div class="prop-label">Typical Color</div><div class="prop-val">${info.color ?? '—'}</div></div>
    <div class="prop-cell"><div class="prop-label">Luster</div><div class="prop-val">${info.luster ?? '—'}</div></div>
    <div class="prop-cell"><div class="prop-label">Formation</div><div class="prop-val">${info.formation ?? '—'}</div></div>`;
  document.getElementById('tags-wrap').innerHTML = (info.uses || []).map(u => `<span class="tag">${u}</span>`).join('');
}

function fallbackInfo() {
  return {
    type: currentCategory === 'rock' ? 'Rock' : 'Mineral',
    description: 'Could not reach the field guide right now. Try again in a moment.',
    hardness: '—', color: '—', luster: '—', formation: '—', uses: [],
  };
}

function hideResults() { document.getElementById('results-section').classList.remove('visible'); }

/* ══════════════════════════════════════════  HELPERS  ══════════════════════════════════════════ */
function updateCTA() { document.getElementById('classify-btn').disabled = !(currentCategory && currentFile); }
function setStatus(s, t) {
  const d = document.getElementById('status-dot');
  d.className = 'status-dot' + (s ? ' ' + s : '');
  document.getElementById('status-text').textContent = t;
}
function showLoading(m) { document.getElementById('loading-text').textContent = m; document.getElementById('loading-overlay').classList.add('visible'); }
function hideLoading() { document.getElementById('loading-overlay').classList.remove('visible'); }
