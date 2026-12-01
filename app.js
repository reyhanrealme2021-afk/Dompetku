const STORAGE_KEYS = {
  INIT: 'dompetku_init_pwa_v1',
  TX: 'dompetku_tx_v1',
  CATS: 'dompetku_cats_v1',
  LIMIT: 'dompetku_limit_v1',
  GOAL: 'dompetku_goal_v1',
  DEBTS: 'dompetku_debts_v1',
  RECURRING: 'dompetku_recurring_v1',
  THEME: 'dompetku_theme_v1',
  LAST_BACKUP: 'dompetku_backup_v1'
};

const VIBRANT_PALETTE = {
  makan: '#FF6B4A',
  kopi: '#FFB800',
  bensin: '#3B82F6',
  belanja: '#EC4899',
  tagihan: '#8B5CF6',
  lain_keluar: '#14B8A6',
  gaji: '#10B981',
  freelance: '#06B6D4',
  lain_masuk: '#6366F1'
};

const DEFAULT_CATEGORIES = [
  { id: 'makan', name: 'Makan & Minum', type: 'expense', color: '#FF6B4A' },
  { id: 'kopi', name: 'Kopi & Jajan', type: 'expense', color: '#FFB800' },
  { id: 'bensin', name: 'Bensin & Motor', type: 'expense', color: '#3B82F6' },
  { id: 'belanja', name: 'Belanja Harian', type: 'expense', color: '#EC4899' },
  { id: 'tagihan', name: 'Kuota & Listrik', type: 'expense', color: '#8B5CF6' },
  { id: 'lain_keluar', name: 'Lainnya', type: 'expense', color: '#14B8A6' },
  { id: 'gaji', name: 'Gaji / Upah', type: 'income', color: '#10B981' },
  { id: 'freelance', name: 'Freelance / Jasa', type: 'income', color: '#06B6D4' },
  { id: 'lain_masuk', name: 'Pemasukan Lain', type: 'income', color: '#6366F1' }
];

let state = {
  transactions: [],
  categories: [],
  monthlyLimit: 2000000,
  goal: { name: 'Target Tabungan Utama', target: 5000000, saved: 0 },
  debts: [],
  recurring: [],
  selectedMonth: '',
  chartMode: 'expense',
  activeSliceIndex: -1,
  selectedWeekIndex: -1,
  weeklySummaryData: [],
  activeEntryType: 'expense',
  selectedCategoryId: 'makan',
  pendingReceiptDataUrl: '',
  presaveDraft: null,
  isMasked: false,
  lastDeletedTx: null,
  undoTimer: null,
  activeRecognition: null
};

let donut3D = { renderer: null, scene: null, camera: null, group: null, meshes: [], rotY: 0.45, dragging: false, lastX: 0 };
let weekly3D = { renderer: null, scene: null, camera: null, group: null, bars: [] };

const $ = (id) => document.getElementById(id);

function formatRp(num, allowMask = true) {
  if (allowMask && state.isMasked) return 'Rp •••••••';
  const val = Math.round(Number(num) || 0);
  const prefix = val < 0 ? '-Rp ' : 'Rp ';
  return prefix + Math.abs(val).toLocaleString('id-ID');
}

function todayISO() {
  const d = new Date();
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, withUndo = false) {
  const bar = $('toast-bar');
  const undoBtn = $('btn-toast-undo');
  $('toast-msg').textContent = msg;
  undoBtn.classList.toggle('hidden', !withUndo);
  bar.classList.remove('hidden');
  clearTimeout(state.undoTimer);
  state.undoTimer = setTimeout(() => {
    bar.classList.add('hidden');
    state.lastDeletedTx = null;
  }, 6000);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEYS.INIT, 'true');
    localStorage.setItem(STORAGE_KEYS.TX, JSON.stringify(state.transactions));
    localStorage.setItem(STORAGE_KEYS.CATS, JSON.stringify(state.categories));
    localStorage.setItem(STORAGE_KEYS.LIMIT, String(state.monthlyLimit));
    localStorage.setItem(STORAGE_KEYS.GOAL, JSON.stringify(state.goal));
    localStorage.setItem(STORAGE_KEYS.DEBTS, JSON.stringify(state.debts));
    localStorage.setItem(STORAGE_KEYS.RECURRING, JSON.stringify(state.recurring));
    updateStorageIndicator();
  } catch (err) {
    showToast('Memori browser penuh! Bersihkan foto struk lama.');
  }
}

function loadState() {
  const initialized = localStorage.getItem(STORAGE_KEYS.INIT);
  if (!initialized) {
    const today = todayISO();
    const ym = today.slice(0, 7);
    state.categories = [...DEFAULT_CATEGORIES];
    state.transactions = [
      { id: 'tx1', type: 'income', amount: 3500000, categoryId: 'gaji', note: 'Saldo Awal / Gaji', date: `${ym}-01`, receipt: '' },
      { id: 'tx2', type: 'expense', amount: 18000, categoryId: 'kopi', note: 'Kopi Gula Aren', date: today, receipt: '' },
      { id: 'tx3', type: 'expense', amount: 35000, categoryId: 'bensin', note: 'Isi Pertamax', date: today, receipt: '' }
    ];
    state.monthlyLimit = 2000000;
    state.goal = { name: 'Target Tabungan Utama', target: 5000000, saved: 500000 };
    localStorage.setItem(STORAGE_KEYS.LAST_BACKUP, String(Date.now()));
    saveState();
  } else {
    state.transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.TX) || '[]');
    const savedCats = JSON.parse(localStorage.getItem(STORAGE_KEYS.CATS) || JSON.stringify(DEFAULT_CATEGORIES));
    state.categories = savedCats.map((c) => ({
      ...c,
      color: VIBRANT_PALETTE[c.id] || c.color || '#10B981'
    }));
    state.monthlyLimit = Number(localStorage.getItem(STORAGE_KEYS.LIMIT) || 2000000);
    state.goal = JSON.parse(localStorage.getItem(STORAGE_KEYS.GOAL) || '{"name":"Target Tabungan","target":5000000,"saved":0}');
    state.debts = JSON.parse(localStorage.getItem(STORAGE_KEYS.DEBTS) || '[]');
    state.recurring = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECURRING) || '[]');
  }
}

function getCategory(id) {
  return state.categories.find((c) => c.id === id) || { id: 'other', name: 'Umum', color: '#10B981' };
}

function populateMonthOptions() {
  const select = $('month-filter');
  const months = new Set([todayISO().slice(0, 7)]);
  state.transactions.forEach((t) => {
    if (t.date && t.date.length >= 7) months.add(t.date.slice(0, 7));
  });
  const sorted = Array.from(months).sort().reverse();
  const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  select.innerHTML = sorted
    .map((ym) => {
      const [y, m] = ym.split('-');
      return `<option value="${ym}">${monthNames[Number(m) - 1]} ${y}</option>`;
    })
    .join('');
  if (!state.selectedMonth || !sorted.includes(state.selectedMonth)) {
    state.selectedMonth = sorted[0];
  }
  select.value = state.selectedMonth;
}

function getFilteredMonthTx() {
  return state.transactions.filter((t) => t.date && t.date.startsWith(state.selectedMonth));
}

function parseSmartNLP(rawText) {
  const text = rawText.trim().toLowerCase();
  if (!text) return null;

  const wordNums = {
    seribu: 1000, dua: 2, tiga: 3, empat: 4, lima: 5,
    enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
    sebelas: 11, 'dua puluh': 20, 'tiga puluh': 30, 'lima puluh': 50
  };

  let amount = 0;
  const numMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?\b/);
  if (numMatch) {
    let base = parseFloat(numMatch[1].replace(',', '.'));
    const unit = numMatch[2] || '';
    if (unit === 'jt' || unit === 'juta') base *= 1000000;
    else if (unit === 'rb' || unit === 'ribu' || unit === 'k') base *= 1000;
    else if (base < 1000) base *= 1000;
    amount = Math.round(base);
  } else {
    for (const [word, val] of Object.entries(wordNums)) {
      if (text.includes(word)) {
        amount = val < 1000 ? val * 1000 : val;
        break;
      }
    }
  }

  const isIncome = /(gaji|masuk|dapat|bonus|transfer masuk|fee|jual)/.test(text);
  const type = isIncome ? 'income' : 'expense';

  let categoryId = type === 'income' ? 'lain_masuk' : 'lain_keluar';
  if (type === 'income') {
    if (text.includes('gaji')) categoryId = 'gaji';
    else if (text.includes('fee') || text.includes('desain') || text.includes('jasa')) categoryId = 'freelance';
  } else {
    if (/(kopi|es|jajan|snack|roti|boba)/.test(text)) categoryId = 'kopi';
    else if (/(makan|nasi|ayam|bakso|mie|warteg)/.test(text)) categoryId = 'makan';
    else if (/(bensin|pertamax|pertalite|solar|oli|servis|motor)/.test(text)) categoryId = 'bensin';
    else if (/(kuota|pulsa|listrik|token|wifi|air)/.test(text)) categoryId = 'tagihan';
    else if (/(belanja|indomaret|alfamart|sabun|beras)/.test(text)) categoryId = 'belanja';
  }

  const cleanNote = rawText
    .replace(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/gi, '')
    .trim() || getCategory(categoryId).name;

  return { type, amount, categoryId, note: cleanNote, date: todayISO() };
}

function getCurrentSlices(monthTx) {
  let slices = [];
  if (state.chartMode === 'ratio') {
    const inc = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const exp = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    if (inc > 0) slices.push({ label: 'Pemasukan', value: inc, color: '#10B981' });
    if (exp > 0) slices.push({ label: 'Pengeluaran', value: exp, color: '#FF6B4A' });
  } else {
    const grouped = {};
    monthTx
      .filter((t) => t.type === state.chartMode)
      .forEach((t) => {
        grouped[t.categoryId] = (grouped[t.categoryId] || 0) + t.amount;
      });
    slices = Object.entries(grouped)
      .map(([catId, val]) => {
        const cat = getCategory(catId);
        return { label: cat.name, value: val, color: cat.color };
      })
      .sort((a, b) => b.value - a.value);
  }
  return slices;
}

/* =========================================================
   MATERIAL GLOSSY CERAH & STUDIO LIGHTING THREE.JS
   ========================================================= */
function createGlossyMaterial(hexColor, extraOpts = {}) {
  const base = new THREE.Color(hexColor);
  if (typeof THREE.MeshPhysicalMaterial !== 'undefined') {
    return new THREE.MeshPhysicalMaterial({
      color: base,
      emissive: base,
      emissiveIntensity: extraOpts.emissiveIntensity ?? 0.16,
      roughness: extraOpts.roughness ?? 0.22,
      metalness: extraOpts.metalness ?? 0.05,
      clearcoat: extraOpts.clearcoat ?? 0.85,
      clearcoatRoughness: 0.15
    });
  }
  return new THREE.MeshStandardMaterial({
    color: base,
    emissive: base,
    emissiveIntensity: extraOpts.emissiveIntensity ?? 0.18,
    roughness: 0.24,
    metalness: 0.08
  });
}

function addStudioLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.25);
  hemi.position.set(0, 10, 0);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(3.5, 9, 7);

  const fillLight = new THREE.DirectionalLight(0xd1fae5, 0.7);
  fillLight.position.set(-5, 5, 5);

  scene.add(hemi, keyLight, fillLight);
}

function setupThreeScenes() {
  if (typeof THREE === 'undefined') return;

  const dCanvas = $('donut3d-canvas');
  if (dCanvas && !donut3D.renderer) {
    donut3D.renderer = new THREE.WebGLRenderer({ canvas: dCanvas, antialias: true, alpha: true });
    donut3D.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    donut3D.renderer.setSize(340, 240, false);
    if (THREE.SRGBColorSpace) donut3D.renderer.outputColorSpace = THREE.SRGBColorSpace;

    donut3D.scene = new THREE.Scene();
    donut3D.camera = new THREE.PerspectiveCamera(36, 340 / 240, 0.1, 100);
    donut3D.camera.position.set(0, 3.8, 5.1);
    donut3D.camera.lookAt(0, -0.05, 0);

    addStudioLights(donut3D.scene);

    donut3D.group = new THREE.Group();
    donut3D.scene.add(donut3D.group);
  }

  const wCanvas = $('weekly-canvas');
  if (wCanvas && !weekly3D.renderer) {
    wCanvas.style.width = '100%';
    wCanvas.style.maxWidth = '100%';
    weekly3D.renderer = new THREE.WebGLRenderer({ canvas: wCanvas, antialias: true, alpha: true });
    weekly3D.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    weekly3D.renderer.setSize(460, 225, false);
    if (THREE.SRGBColorSpace) weekly3D.renderer.outputColorSpace = THREE.SRGBColorSpace;

    weekly3D.scene = new THREE.Scene();
    // Kamera menghadap depan dengan sedikit elevasi atas agar terlihat seperti diagram batang normal versi 3D
    weekly3D.camera = new THREE.PerspectiveCamera(30, 460 / 225, 0.1, 100);
    weekly3D.camera.position.set(0.35, 1.95, 5.85);
    weekly3D.camera.lookAt(0, 0.92, 0);

    addStudioLights(weekly3D.scene);

    weekly3D.group = new THREE.Group();
    weekly3D.scene.add(weekly3D.group);
  }
}

function rebuild3DDonutMeshes(monthTx) {
  if (!donut3D.group || typeof THREE === 'undefined') return;
  while (donut3D.group.children.length) {
    donut3D.group.remove(donut3D.group.children[0]);
  }
  donut3D.meshes = [];

  const slices = getCurrentSlices(monthTx);
  const total = slices.reduce((s, x) => s + x.value, 0);

  const baseGeo = new THREE.RingGeometry(0.95, 1.85, 64);
  const baseMat = new THREE.MeshBasicMaterial({ color: 0x064e3b, transparent: true, opacity: 0.1, side: THREE.DoubleSide });
  const baseRing = new THREE.Mesh(baseGeo, baseMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = -0.32;
  donut3D.group.add(baseRing);

  if (total === 0) {
    const emptyGeo = new THREE.TorusGeometry(1.35, 0.34, 24, 64);
    const emptyMat = createGlossyMaterial('#94a3b8');
    const emptyMesh = new THREE.Mesh(emptyGeo, emptyMat);
    emptyMesh.rotation.x = Math.PI / 2;
    donut3D.group.add(emptyMesh);
    return;
  }

  let startAngle = 0;
  slices.forEach((sl, idx) => {
    const sweep = (sl.value / total) * Math.PI * 2;
    const gap = slices.length > 1 ? 0.045 : 0;
    const arcSweep = Math.max(0.06, sweep - gap);

    const shape = new THREE.Shape();
    const outerR = 1.78;
    const innerR = 0.94;
    shape.absarc(0, 0, outerR, startAngle, startAngle + arcSweep, false);
    shape.absarc(0, 0, innerR, startAngle + arcSweep, startAngle, true);
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.055,
      bevelSegments: 5,
      curveSegments: 42
    });
    extrudeGeo.rotateX(-Math.PI / 2);

    const mat = createGlossyMaterial(sl.color);
    const mesh = new THREE.Mesh(extrudeGeo, mat);
    const midAngle = startAngle + arcSweep / 2;
    mesh.userData = { idx, midAngle, label: sl.label, value: sl.value };
    donut3D.group.add(mesh);
    donut3D.meshes.push(mesh);

    startAngle += sweep;
  });
}

/* =========================================================
   DIAGRAM BATANG NORMAL 3D (TEGAK, PENUH & RAPI SEPERTI BAR CHART BIASA)
   ========================================================= */
function createNormal3DBar(width, height, depth) {
  const hw = width / 2;
  const r = 0.04;
  const h = Math.max(0.14, height);

  // Bentuk tampak depan persegi panjang dengan sudut atas membulat halus, lalu di-extrude ke belakang untuk efek 3D
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, h - r);
  shape.quadraticCurveTo(hw, h, hw - r, h);
  shape.lineTo(-hw + r, h);
  shape.quadraticCurveTo(-hw, h, -hw, h - r);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 3
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function rebuild3DWeeklyMeshes(monthTx) {
  if (!weekly3D.group || !weekly3D.renderer || typeof THREE === 'undefined') return;
  while (weekly3D.group.children.length) {
    weekly3D.group.remove(weekly3D.group.children[0]);
  }
  weekly3D.bars = [];

  const isDark = document.body.classList.contains('dark');
  const gridColor = isDark ? 0x334155 : 0xe2e8f0;
  const axisColor = isDark ? 0x475569 : 0xcbd5e1;

  // 1. Garis sumbu X dasar & 3 garis kisi horizontal tipis seperti diagram batang standar
  const baseLineGeo = new THREE.BoxGeometry(5.1, 0.02, 0.42);
  const baseLineMat = new THREE.MeshBasicMaterial({ color: axisColor });
  const baseLine = new THREE.Mesh(baseLineGeo, baseLineMat);
  baseLine.position.set(0, -0.01, 0);
  weekly3D.group.add(baseLine);

  [0.52, 1.04, 1.56, 2.08].forEach((gy) => {
    const lineGeo = new THREE.BoxGeometry(5.0, 0.012, 0.012);
    const lineMat = new THREE.MeshBasicMaterial({ color: gridColor });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(0, gy, -0.25);
    weekly3D.group.add(line);
  });

  // 2. Hitung data per minggu (Minggu 1 - Minggu 4)
  const weeks = [
    { inc: 0, exp: 0 },
    { inc: 0, exp: 0 },
    { inc: 0, exp: 0 },
    { inc: 0, exp: 0 }
  ];

  monthTx.forEach((t) => {
    const day = Number(t.date.slice(8, 10)) || 1;
    const idx = Math.min(3, Math.floor((day - 1) / 7));
    if (t.type === 'income') weeks[idx].inc += t.amount;
    else weeks[idx].exp += t.amount;
  });

  state.weeklySummaryData = weeks;

  // Skala akar kuadrat agar pengeluaran puluhan ribu tetap terlihat jelas di samping pemasukan jutaan
  const maxSqrt = Math.max(Math.sqrt(100000), ...weeks.flatMap((w) => [Math.sqrt(w.inc), Math.sqrt(w.exp)]));
  const maxHeight = 2.02;

  weeks.forEach((w, i) => {
    const groupX = -1.8 + i * 1.2;
    const isSel = i === state.selectedWeekIndex;

    const incH = w.inc > 0 ? Math.max(0.24, (Math.sqrt(w.inc) / maxSqrt) * maxHeight) : 0.14;
    const expH = w.exp > 0 ? Math.max(0.24, (Math.sqrt(w.exp) / maxSqrt) * maxHeight) : 0.14;

    // Batang Masuk (Hijau Emerald)
    const incGeo = createNormal3DBar(0.38, incH, 0.28);
    const incMat = createGlossyMaterial(w.inc > 0 ? '#10B981' : (isDark ? '#334155' : '#cbd5e1'), {
      emissiveIntensity: isSel ? 0.36 : 0.14
    });
    const incMesh = new THREE.Mesh(incGeo, incMat);
    incMesh.position.set(groupX - 0.22, 0, 0);

    // Batang Keluar (Coral Orange)
    const expGeo = createNormal3DBar(0.38, expH, 0.28);
    const expMat = createGlossyMaterial(w.exp > 0 ? '#FF6B4A' : (isDark ? '#334155' : '#cbd5e1'), {
      emissiveIntensity: isSel ? 0.36 : 0.14
    });
    const expMesh = new THREE.Mesh(expGeo, expMat);
    expMesh.position.set(groupX + 0.22, 0, 0);

    weekly3D.group.add(incMesh, expMesh);
    weekly3D.bars.push(incMesh, expMesh);
  });

  // Lurus menghadap depan (tanpa miring aneh) & diam kokoh
  weekly3D.group.rotation.set(0, 0, 0);
  weekly3D.renderer.render(weekly3D.scene, weekly3D.camera);

  let controlsWrap = $('weekly-3d-controls');
  if (!controlsWrap) {
    controlsWrap = document.createElement('div');
    controlsWrap.id = 'weekly-3d-controls';
    controlsWrap.style.marginTop = '8px';
    $('weekly-canvas').parentNode.appendChild(controlsWrap);
  }

  const sel = state.selectedWeekIndex;
  const detailText =
    sel >= 0 && weeks[sel]
      ? `Minggu ${sel + 1}: Masuk ${formatRp(weeks[sel].inc, false)} • Keluar ${formatRp(weeks[sel].exp, false)}`
      : 'Hijau: Masuk • Coral: Keluar (Ketuk minggu untuk detail)';

  controlsWrap.innerHTML = `
    <div class="quick-chips" style="justify-content:center;">
      ${[0, 1, 2, 3]
        .map(
          (idx) =>
            `<button type="button" class="chip-btn week-pill-btn" data-week-idx="${idx}" style="${
              sel === idx ? 'background:#059669;color:#fff;border-color:#059669;' : ''
            }">Mgg ${idx + 1}</button>`
        )
        .join('')}
    </div>
    <p class="helper-text" style="text-align:center;margin-top:6px;">${detailText}</p>
  `;
}

function animateThreeLoops(nowMs) {
  const t = nowMs / 1000;
  if ($('page-dashboard')?.classList.contains('active') && donut3D.renderer && donut3D.group) {
    if (!donut3D.dragging && state.activeSliceIndex === -1) {
      donut3D.rotY += 0.008;
    }
    donut3D.group.rotation.y = donut3D.rotY;
    donut3D.group.position.y = Math.sin(t * 2.2) * 0.08;

    donut3D.meshes.forEach((m) => {
      const active = m.userData.idx === state.activeSliceIndex;
      const targetPop = active ? 0.3 : 0;
      const targetLift = active ? 0.2 : 0;
      const tx = Math.cos(m.userData.midAngle) * targetPop;
      const tz = -Math.sin(m.userData.midAngle) * targetPop;
      m.position.x += (tx - m.position.x) * 0.15;
      m.position.z += (tz - m.position.z) * 0.15;
      m.position.y += (targetLift - m.position.y) * 0.15;
      if (m.material && 'emissiveIntensity' in m.material) {
        m.material.emissiveIntensity = active ? 0.38 : 0.16;
      }
    });

    donut3D.renderer.render(donut3D.scene, donut3D.camera);
  }
  requestAnimationFrame(animateThreeLoops);
}

function renderLegend(monthTx) {
  const slices = getCurrentSlices(monthTx);
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total === 0) {
    $('chart-legend').innerHTML = '';
    return;
  }
  $('chart-legend').innerHTML = slices
    .map((sl, idx) => {
      const pct = Math.round((sl.value / total) * 100);
      const isActive = state.activeSliceIndex === idx;
      return `<div class="legend-item" data-slice-idx="${idx}" style="cursor:pointer;${isActive ? 'outline:2px solid ' + sl.color + ';' : ''}">
        <div class="legend-left"><span class="legend-dot" style="background:${sl.color}"></span><span>${escapeHtml(sl.label)} (${pct}%)</span></div>
        <strong>${formatRp(sl.value)}</strong>
      </div>`;
    })
    .join('');
}

function renderDashboard() {
  populateMonthOptions();
  setupThreeScenes();
  const monthTx = getFilteredMonthTx();
  const today = todayISO();

  let totalAll = 0;
  state.transactions.forEach((t) => {
    totalAll += t.type === 'income' ? t.amount : -t.amount;
  });

  let monthInc = 0;
  let monthExp = 0;
  let todayExp = 0;
  const catTotals = {};

  monthTx.forEach((t) => {
    if (t.type === 'income') {
      monthInc += t.amount;
    } else {
      monthExp += t.amount;
      if (t.date === today) todayExp += t.amount;
      catTotals[t.categoryId] = (catTotals[t.categoryId] || 0) + t.amount;
    }
  });

  $('total-balance').textContent = formatRp(totalAll);
  $('month-income').textContent = formatRp(monthInc);
  $('month-expense').textContent = formatRp(monthExp);
  $('today-expense').textContent = formatRp(todayExp);
  $('tx-count-badge').textContent = `${monthTx.length} Transaksi`;

  const limitPct = state.monthlyLimit > 0 ? Math.min(100, Math.round((monthExp / state.monthlyLimit) * 100)) : 0;
  $('limit-text').textContent = `${formatRp(monthExp, false)} / ${formatRp(state.monthlyLimit, false)} (${limitPct}%)`;
  $('limit-fill').style.width = `${limitPct}%`;
  $('limit-fill').style.background = limitPct >= 90 ? '#f87171' : '#34d399';

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - now.getDate() + 1);
  const remainingBudget = Math.max(0, state.monthlyLimit - monthExp);
  const safeDaily = Math.floor(remainingBudget / remainingDays);
  $('safe-daily-badge').textContent = `Aman ${formatRp(safeDaily, false)}/hr`;

  const topCatEntry = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];
  $('top-category').textContent = topCatEntry ? `${getCategory(topCatEntry[0]).name}` : '-';

  const elapsedDays = Math.max(1, now.getDate());
  const dailyBurn = monthExp / elapsedDays;
  const projectedMonthExp = Math.round(dailyBurn * daysInMonth);
  const forecastEl = $('forecast-text');
  const autoSaveWrap = $('autosave-action-wrap');

  if (monthExp === 0) {
    forecastEl.textContent = 'Belum ada pengeluaran tercatat bulan ini. Mulai catat transaksi pertamamu!';
    autoSaveWrap.classList.add('hidden');
  } else if (projectedMonthExp > state.monthlyLimit) {
    forecastEl.textContent = `Peringatan: Ritme jajanmu (${formatRp(dailyBurn, false)}/hr) diproyeksikan tembus ${formatRp(projectedMonthExp, false)} di akhir bulan.`;
    autoSaveWrap.classList.add('hidden');
  } else {
    forecastEl.textContent = `Ritme aman! Estimasi pengeluaran akhir bulan sekitar ${formatRp(projectedMonthExp, false)} (masih di bawah limit).`;
    const spareToday = Math.max(0, safeDaily - todayExp);
    if (spareToday >= 5000) {
      const suggestSave = Math.min(25000, Math.floor(spareToday / 5000) * 5000);
      $('btn-autosave-now').textContent = `Sisihkan ${formatRp(suggestSave, false)} ke Tabungan`;
      $('btn-autosave-now').dataset.saveAmt = String(suggestSave);
      autoSaveWrap.classList.remove('hidden');
    } else {
      autoSaveWrap.classList.add('hidden');
    }
  }

  rebuild3DDonutMeshes(monthTx);
  rebuild3DWeeklyMeshes(monthTx);
  renderLegend(monthTx);
  renderRecentTx(monthTx);
}

function renderTxItemHTML(t, showDelete = false) {
  const cat = getCategory(t.categoryId);
  const sign = t.type === 'income' ? '+' : '-';
  const receiptBtn = t.receipt
    ? `<button type="button" class="btn-mini-emerald" onclick="viewReceiptPhoto('${t.id}')">Struk</button>`
    : '';
  const delBtn = showDelete
    ? `<button type="button" class="btn-mini-danger" onclick="deleteTx('${t.id}')">Hapus</button>`
    : '';

  return `<div class="tx-item">
    <div class="tx-main">
      <div class="tx-title">${escapeHtml(t.note || cat.name)}</div>
      <div class="tx-meta">${escapeHtml(cat.name)} • ${escapeHtml(t.date)}</div>
    </div>
    <div class="tx-right">
      <span class="tx-amt ${t.type}">${sign}${formatRp(t.amount)}</span>
      <div class="tx-actions">${receiptBtn}${delBtn}</div>
    </div>
  </div>`;
}

function renderRecentTx(monthTx) {
  const list = [...monthTx].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  $('recent-tx-list').innerHTML = list.length
    ? list.map((t) => renderTxItemHTML(t, false)).join('')
    : '<p class="helper-text">Belum ada transaksi pada periode ini.</p>';
}

function renderHistoryPage() {
  const q = $('history-search').value.trim().toLowerCase();
  const typeFilter = $('history-type-filter').value;
  const filtered = state.transactions
    .filter((t) => {
      const catName = getCategory(t.categoryId).name.toLowerCase();
      const matchText = !q || (t.note || '').toLowerCase().includes(q) || catName.includes(q);
      const matchType = typeFilter === 'all' || t.type === typeFilter;
      return matchText && matchType;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  $('full-tx-list').innerHTML = filtered.length
    ? filtered.map((t) => renderTxItemHTML(t, true)).join('')
    : '<p class="helper-text">Tidak ditemukan transaksi yang cocok.</p>';
}

function renderCategoryGrid() {
  const cats = state.categories.filter((c) => c.type === state.activeEntryType);
  if (!cats.some((c) => c.id === state.selectedCategoryId) && cats.length) {
    state.selectedCategoryId = cats[0].id;
  }
  $('category-grid').innerHTML = cats
    .map(
      (c) => `<button type="button" class="cat-pill ${c.id === state.selectedCategoryId ? 'active' : ''}" data-cat-id="${c.id}">${escapeHtml(c.name)}</button>`
    )
    .join('');
}

function renderFeaturesPage() {
  const pct = state.goal.target > 0 ? Math.min(100, Math.round((state.goal.saved / state.goal.target) * 100)) : 0;
  $('goal-name-label').textContent = state.goal.name;
  $('goal-saved-text').textContent = formatRp(state.goal.saved);
  $('goal-target-text').textContent = `dari ${formatRp(state.goal.target, false)} (${pct}%)`;
  $('goal-fill').style.width = `${pct}%`;
  $('monthly-limit-input').value = state.monthlyLimit;

  $('debt-list').innerHTML = state.debts.length
    ? state.debts
        .map(
          (d) => `<div class="tx-item">
            <div class="tx-main">
              <div class="tx-title">${escapeHtml(d.person)} (${d.kind === 'receivable' ? 'Piutang' : 'Hutang'})</div>
              <div class="tx-meta">${escapeHtml(d.note || '')}</div>
            </div>
            <div class="tx-right">
              <strong class="tx-amt ${d.kind === 'receivable' ? 'income' : 'expense'}">${formatRp(d.amount)}</strong>
              <button type="button" class="btn-mini-emerald" onclick="settleDebt('${d.id}')">Lunas</button>
            </div>
          </div>`
        )
        .join('')
    : '<p class="helper-text">Tidak ada catatan kasbon aktif.</p>';

  $('recurring-list').innerHTML = state.recurring.length
    ? state.recurring
        .map(
          (r) => `<div class="tx-item">
            <div class="tx-main">
              <div class="tx-title">${escapeHtml(r.name)}</div>
              <div class="tx-meta">Jatuh tempo tgl ${r.day}</div>
            </div>
            <div class="tx-right">
              <strong class="tx-amt expense">${formatRp(r.amount)}</strong>
              <button type="button" class="btn-mini-emerald" onclick="payRecurring('${r.id}')">Catat Bayar</button>
            </div>
          </div>`
        )
        .join('')
    : '<p class="helper-text">Belum ada jadwal tagihan rutin.</p>';

  updateStorageIndicator();
}

function updateStorageIndicator() {
  let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  $('storage-usage-text').textContent = `Memori terpakai: ${mb} MB / 4.50 MB`;
}

function addTransaction(tx) {
  state.transactions.unshift({
    id: 'tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    ...tx
  });
  saveState();
  renderDashboard();
  renderHistoryPage();
}

window.deleteTx = function (id) {
  const idx = state.transactions.findIndex((t) => t.id === id);
  if (idx === -1) return;
  const [removed] = state.transactions.splice(idx, 1);
  state.lastDeletedTx = removed;
  saveState();
  renderDashboard();
  renderHistoryPage();
  showToast('Transaksi dihapus', true);
};

window.viewReceiptPhoto = function (id) {
  const tx = state.transactions.find((t) => t.id === id);
  if (!tx || !tx.receipt) return;
  $('modal-photo-img').src = tx.receipt;
  $('modal-photo').classList.remove('hidden');
};

window.settleDebt = function (id) {
  state.debts = state.debts.filter((d) => d.id !== id);
  saveState();
  renderFeaturesPage();
  showToast('Kasbon ditandai lunas');
};

window.payRecurring = function (id) {
  const item = state.recurring.find((r) => r.id === id);
  if (!item) return;
  addTransaction({
    type: 'expense',
    amount: item.amount,
    categoryId: 'tagihan',
    note: item.name,
    date: todayISO(),
    receipt: ''
  });
  showToast(`Tagihan ${item.name} dicatat`);
};

function switchPage(pageName) {
  if (state.activeRecognition) {
    try { state.activeRecognition.stop(); } catch (_) {}
  }
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
  document.querySelectorAll('.page-section').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.page === pageName));
  $(`page-${pageName}`).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (pageName === 'dashboard') renderDashboard();
  if (pageName === 'history') renderHistoryPage();
  if (pageName === 'features') renderFeaturesPage();
}

function compressImage(file, callback) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxW = 640;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL('image/jpeg', 0.6));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function buildMonthReportData() {
  const list = getFilteredMonthTx();
  const inc = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const exp = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  return { period: state.selectedMonth, list, inc, exp, net: inc - exp };
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindEvents() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });

  $('btn-quick-add').addEventListener('click', () => switchPage('add'));
  $('btn-see-all').addEventListener('click', () => switchPage('history'));

  $('month-filter').addEventListener('change', (e) => {
    state.selectedMonth = e.target.value;
    state.activeSliceIndex = -1;
    state.selectedWeekIndex = -1;
    renderDashboard();
  });

  $('btn-toggle-mask').addEventListener('click', () => {
    state.isMasked = !state.isMasked;
    renderDashboard();
  });

  $('btn-toggle-theme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem(STORAGE_KEYS.THEME, document.body.classList.contains('dark') ? 'dark' : 'light');
    renderDashboard();
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.chartMode = btn.dataset.chartMode;
      state.activeSliceIndex = -1;
      const monthTx = getFilteredMonthTx();
      rebuild3DDonutMeshes(monthTx);
      renderLegend(monthTx);
    });
  });

  const dCanvas = $('donut3d-canvas');
  dCanvas.addEventListener('pointerdown', (e) => {
    donut3D.dragging = true;
    donut3D.lastX = e.clientX;
  });
  dCanvas.addEventListener('pointermove', (e) => {
    if (!donut3D.dragging) return;
    donut3D.rotY += (e.clientX - donut3D.lastX) * 0.015;
    donut3D.lastX = e.clientX;
  });
  dCanvas.addEventListener('pointerup', () => {
    donut3D.dragging = false;
  });

  document.addEventListener('click', (e) => {
    const weekBtn = e.target.closest('.week-pill-btn');
    if (weekBtn) {
      const idx = Number(weekBtn.dataset.weekIdx);
      state.selectedWeekIndex = state.selectedWeekIndex === idx ? -1 : idx;
      rebuild3DWeeklyMeshes(getFilteredMonthTx());
    }
  });

  $('chart-legend').addEventListener('click', (e) => {
    const item = e.target.closest('[data-slice-idx]');
    if (!item) return;
    const idx = Number(item.dataset.sliceIdx);
    state.activeSliceIndex = state.activeSliceIndex === idx ? -1 : idx;
    renderLegend(getFilteredMonthTx());
  });

  $('btn-autosave-now').addEventListener('click', () => {
    const amt = Number($('btn-autosave-now').dataset.saveAmt || 0);
    if (amt <= 0) return;
    state.goal.saved += amt;
    addTransaction({
      type: 'expense',
      amount: amt,
      categoryId: 'lain_keluar',
      note: 'Auto-Save ke Tabungan',
      date: todayISO(),
      receipt: ''
    });
    showToast(`Berhasil menyisihkan ${formatRp(amt, false)}`);
  });

  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.mode-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isManual = tab.dataset.entryTab === 'manual';
      $('entry-tab-manual').classList.toggle('hidden', !isManual);
      $('entry-tab-split').classList.toggle('hidden', isManual);
    });
  });

  document.querySelectorAll('.type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeEntryType = btn.dataset.txType;
      renderCategoryGrid();
    });
  });

  $('category-grid').addEventListener('click', (e) => {
    const pill = e.target.closest('.cat-pill');
    if (!pill) return;
    state.selectedCategoryId = pill.dataset.catId;
    renderCategoryGrid();
  });

  document.querySelectorAll('[data-add-amt]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const current = Number($('tx-amount').value || 0);
      $('tx-amount').value = current + Number(chip.dataset.addAmt);
    });
  });

  $('btn-nlp-preview').addEventListener('click', () => {
    const parsed = parseSmartNLP($('nlp-input').value);
    if (!parsed || parsed.amount <= 0) {
      showToast('Masukkan nominal di kalimatmu, misal: kopi 18rb');
      return;
    }
    state.presaveDraft = parsed;
    state.activeEntryType = parsed.type;
    state.selectedCategoryId = parsed.categoryId;
    renderCategoryGrid();
    $('tx-amount').value = parsed.amount;
    $('tx-note').value = parsed.note;
    $('tx-date').value = parsed.date;
    $('presave-summary').textContent = `${parsed.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} • ${formatRp(parsed.amount, false)} • ${getCategory(parsed.categoryId).name} (${parsed.note})`;
    $('presave-card').classList.remove('hidden');
  });

  $('btn-confirm-presave').addEventListener('click', () => {
    if (!state.presaveDraft) return;
    addTransaction({ ...state.presaveDraft, receipt: state.pendingReceiptDataUrl });
    state.presaveDraft = null;
    state.pendingReceiptDataUrl = '';
    $('nlp-input').value = '';
    $('presave-card').classList.add('hidden');
    $('receipt-preview-box').classList.add('hidden');
    showToast('Transaksi disimpan!');
    switchPage('dashboard');
  });

  $('btn-close-presave').addEventListener('click', () => $('presave-card').classList.add('hidden'));

  $('btn-nlp-direct').addEventListener('click', () => {
    const parsed = parseSmartNLP($('nlp-input').value);
    if (!parsed || parsed.amount <= 0) {
      showToast('Ketik nominal dulu, misal: bensin 35rb');
      return;
    }
    addTransaction({ ...parsed, receipt: state.pendingReceiptDataUrl });
    $('nlp-input').value = '';
    state.pendingReceiptDataUrl = '';
    $('receipt-preview-box').classList.add('hidden');
    showToast(`Tersimpan: ${parsed.note} (${formatRp(parsed.amount, false)})`);
    switchPage('dashboard');
  });

  $('btn-voice').addEventListener('click', () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      $('voice-status').textContent = 'Browser ini tidak mendukung input suara langsung. Ketik kalimat di kotak atas.';
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'id-ID';
    rec.interimResults = false;
    state.activeRecognition = rec;
    $('btn-voice').classList.add('listening');
    $('voice-status').textContent = 'Mendengarkan... Ucapkan misal "kopi delapan belas ribu"';

    rec.onresult = (ev) => {
      const transcript = ev.results[0][0].transcript;
      $('nlp-input').value = transcript;
      $('voice-status').textContent = `Terbaca: "${transcript}"`;
      $('btn-nlp-preview').click();
    };
    rec.onerror = () => {
      $('voice-status').textContent = 'Suara tidak tertangkap atau izin mikrofon ditolak.';
    };
    rec.onend = () => {
      $('btn-voice').classList.remove('listening');
      state.activeRecognition = null;
    };
    rec.start();
  });

  ['receipt-camera', 'receipt-gallery'].forEach((id) => {
    $(id).addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      compressImage(file, (dataUrl) => {
        state.pendingReceiptDataUrl = dataUrl;
        $('receipt-thumb').src = dataUrl;
        $('receipt-preview-box').classList.remove('hidden');
        showToast('Foto struk siap dilampirkan');
      });
    });
  });

  $('btn-clear-receipt').addEventListener('click', () => {
    state.pendingReceiptDataUrl = '';
    $('receipt-preview-box').classList.add('hidden');
  });

  $('tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = Number($('tx-amount').value);
    if (amount <= 0) return;
    addTransaction({
      type: state.activeEntryType,
      amount,
      categoryId: state.selectedCategoryId,
      date: $('tx-date').value || todayISO(),
      note: $('tx-note').value.trim() || getCategory(state.selectedCategoryId).name,
      receipt: state.pendingReceiptDataUrl
    });
    e.target.reset();
    $('tx-date').value = todayISO();
    state.pendingReceiptDataUrl = '';
    $('receipt-preview-box').classList.add('hidden');
    showToast('Transaksi berhasil disimpan');
    switchPage('dashboard');
  });

  $('split-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('split-title').value.trim();
    const total = Number($('split-total').value);
    const mine = Number($('split-mine').value);
    const friend = $('split-friend').value.trim();
    const date = $('split-date').value || todayISO();
    const owed = Math.max(0, total - mine);

    if (mine > 0) {
      addTransaction({ type: 'expense', amount: mine, categoryId: 'makan', note: `${title} (Porsi Saya)`, date, receipt: '' });
    }
    if (owed > 0) {
      state.debts.unshift({ id: 'debt_' + Date.now(), kind: 'receivable', person: friend, amount: owed, note: title });
      saveState();
    }
    e.target.reset();
    $('split-date').value = todayISO();
    showToast('Porsi & piutang teman dicatat');
    switchPage('dashboard');
  });

  $('btn-add-cat-inline').addEventListener('click', () => {
    const name = prompt('Nama kategori baru:');
    if (!name || !name.trim()) return;
    const id = 'cat_' + Date.now();
    state.categories.push({ id, name: name.trim(), type: state.activeEntryType, color: '#14B8A6' });
    state.selectedCategoryId = id;
    saveState();
    renderCategoryGrid();
    showToast('Kategori ditambahkan');
  });

  $('history-search').addEventListener('input', renderHistoryPage);
  $('history-type-filter').addEventListener('change', renderHistoryPage);

  $('btn-edit-goal').addEventListener('click', () => {
    const name = prompt('Nama target tabungan:', state.goal.name);
    if (name === null) return;
    const target = Number(prompt('Nominal target (Rp):', state.goal.target));
    if (target > 0) {
      state.goal.name = name.trim() || state.goal.name;
      state.goal.target = target;
      saveState();
      renderFeaturesPage();
      showToast('Target tabungan diperbarui');
    }
  });

  $('btn-goal-deposit').addEventListener('click', () => {
    const amt = Number($('goal-deposit-input').value);
    if (amt <= 0) return;
    state.goal.saved += amt;
    $('goal-deposit-input').value = '';
    saveState();
    renderFeaturesPage();
    showToast('Saldo tabungan bertambah');
  });

  $('btn-save-limit').addEventListener('click', () => {
    const lim = Number($('monthly-limit-input').value);
    if (lim > 0) {
      state.monthlyLimit = lim;
      saveState();
      renderDashboard();
      showToast('Limit bulanan diperbarui');
    }
  });

  $('btn-add-debt').addEventListener('click', () => {
    const person = prompt('Nama orang:');
    if (!person) return;
    const amount = Number(prompt('Nominal (Rp):'));
    if (!amount || amount <= 0) return;
    const isReceivable = confirm('Klik OK jika dia berhutang ke kamu (Piutang).\nKlik Cancel jika kamu yang berhutang (Hutang).');
    state.debts.unshift({
      id: 'debt_' + Date.now(),
      kind: isReceivable ? 'receivable' : 'payable',
      person: person.trim(),
      amount,
      note: todayISO()
    });
    saveState();
    renderFeaturesPage();
  });

  $('btn-add-recurring').addEventListener('click', () => {
    const name = prompt('Nama tagihan rutin (misal: WiFi / Listrik):');
    if (!name) return;
    const amount = Number(prompt('Nominal tagihan (Rp):'));
    if (!amount || amount <= 0) return;
    const day = Number(prompt('Tanggal jatuh tempo tiap bulan (1-31):', '10')) || 10;
    state.recurring.unshift({ id: 'rec_' + Date.now(), name: name.trim(), amount, day });
    saveState();
    renderFeaturesPage();
  });

  $('btn-open-advisor').addEventListener('click', () => $('modal-advisor').classList.remove('hidden'));
  document.querySelectorAll('.advisor-q').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('advisor-input').value = btn.dataset.q;
      $('advisor-form').dispatchEvent(new Event('submit'));
    });
  });

  $('advisor-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('advisor-input').value.toLowerCase();
    const list = getFilteredMonthTx();
    const exp = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const inc = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);

    if (q.includes('boros')) {
      const grouped = {};
      list.filter((t) => t.type === 'expense').forEach((t) => {
        grouped[t.categoryId] = (grouped[t.categoryId] || 0) + t.amount;
      });
      const top = Object.entries(grouped).sort((a, b) => b[1] - a[1])[0];
      $('advisor-answer').textContent = top
        ? `Kategori paling boros bulan ini adalah ${getCategory(top[0]).name} dengan total ${formatRp(top[1], false)}.`
        : 'Belum ada pengeluaran bulan ini.';
    } else if (q.includes('rata')) {
      const day = Math.max(1, new Date().getDate());
      $('advisor-answer').textContent = `Rata-rata pengeluaran harianmu bulan ini sekitar ${formatRp(exp / day, false)} per hari.`;
    } else {
      const num = parseSmartNLP(q)?.amount || 300000;
      const sisa = state.monthlyLimit - exp;
      $('advisor-answer').textContent = sisa >= num
        ? `Masih aman! Setelah dikurangi ${formatRp(num, false)}, sisa limit bulananmu masih ${formatRp(sisa - num, false)}.`
        : `Sebaiknya ditahan dulu—sisa limit bulananmu saat ini hanya ${formatRp(Math.max(0, sisa), false)} (Surplus/Defisit bulan ini: ${formatRp(inc - exp, false)}).`;
    }
  });

  const openReport = () => {
    const r = buildMonthReportData();
    $('report-summary-box').innerHTML = `
      <strong>Periode: ${r.period}</strong><br/>
      Total Pemasukan: ${formatRp(r.inc, false)}<br/>
      Total Pengeluaran: ${formatRp(r.exp, false)}<br/>
      Selisih Bersih: <strong>${formatRp(r.net, false)}</strong> (${r.list.length} transaksi)
    `;
    $('modal-report').classList.remove('hidden');
  };
  $('btn-open-report').addEventListener('click', openReport);
  $('btn-feat-report').addEventListener('click', openReport);

  $('btn-dl-print').addEventListener('click', () => {
    const r = buildMonthReportData();
    const rows = r.list
      .map((t) => `<tr><td>${t.date}</td><td>${escapeHtml(getCategory(t.categoryId).name)}</td><td>${escapeHtml(t.note)}</td><td>${t.type === 'income' ? '+' : '-'}${formatRp(t.amount, false)}</td></tr>`)
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Laporan ${r.period}</title><style>body{font-family:sans-serif;padding:20px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:8px;text-align:left}</style></head><body><h2>Laporan DompetKu (${r.period})</h2><p>Pemasukan: ${formatRp(r.inc, false)} | Pengeluaran: ${formatRp(r.exp, false)} | Selisih: ${formatRp(r.net, false)}</p><table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Catatan</th><th>Nominal</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.print();
    } else {
      triggerDownload(new Blob([html], { type: 'text/html' }), `Laporan_DompetKu_${r.period}.html`);
    }
  });

  $('btn-dl-excel').addEventListener('click', () => {
    const r = buildMonthReportData();
    const rows = r.list
      .map((t) => `<tr><td>${t.date}</td><td>${escapeHtml(getCategory(t.categoryId).name)}</td><td>${escapeHtml(t.note)}</td><td>${t.type === 'expense' ? -t.amount : t.amount}</td></tr>`)
      .join('');
    const table = `<table><tr><th>Tanggal</th><th>Kategori</th><th>Catatan</th><th>Nominal</th></tr>${rows}<tr><td colspan="3">Selisih Bersih</td><td>${r.net}</td></tr></table>`;
    triggerDownload(new Blob([table], { type: 'application/vnd.ms-excel' }), `Laporan_DompetKu_${r.period}.xls`);
    showToast('File Excel diunduh');
  });

  $('btn-dl-csv').addEventListener('click', () => {
    const r = buildMonthReportData();
    const lines = ['Tanggal,Jenis,Kategori,Catatan,Nominal', ...r.list.map((t) => `${t.date},${t.type},"${getCategory(t.categoryId).name}","${(t.note || '').replace(/"/g, '""')}",${t.amount}`)];
    triggerDownload(new Blob([lines.join('\n')], { type: 'text/csv' }), `Laporan_DompetKu_${r.period}.csv`);
    showToast('File CSV diunduh');
  });

  $('btn-dl-png').addEventListener('click', () => {
    const r = buildMonthReportData();
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 380;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`DompetKu — Ringkasan ${r.period}`, 36, 60);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText(`Pemasukan : ${formatRp(r.inc, false)}`, 36, 135);
    ctx.fillStyle = '#fecaca';
    ctx.fillText(`Pengeluaran : ${formatRp(r.exp, false)}`, 36, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`Selisih Bersih : ${formatRp(r.net, false)}`, 36, 260);
    c.toBlob((blob) => {
      if (blob) triggerDownload(blob, `Ringkasan_DompetKu_${r.period}.png`);
      showToast('Kartu ringkasan PNG diunduh');
    });
  });

  const exportJSON = () => {
    const payload = {
      app: 'DompetKu',
      exportedAt: new Date().toISOString(),
      transactions: state.transactions,
      categories: state.categories,
      monthlyLimit: state.monthlyLimit,
      goal: state.goal,
      debts: state.debts,
      recurring: state.recurring
    };
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `Backup_DompetKu_${todayISO()}.json`);
    localStorage.setItem(STORAGE_KEYS.LAST_BACKUP, String(Date.now()));
    $('backup-reminder-banner').classList.add('hidden');
    showToast('Backup JSON berhasil diunduh');
  };

  $('btn-export-json').addEventListener('click', exportJSON);
  $('btn-banner-backup').addEventListener('click', exportJSON);
  $('btn-backup-before-reset').addEventListener('click', exportJSON);
  $('btn-banner-dismiss').addEventListener('click', () => $('backup-reminder-banner').classList.add('hidden'));

  $('import-json-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (Array.isArray(data.transactions)) state.transactions = data.transactions;
        if (Array.isArray(data.categories)) state.categories = data.categories;
        if (data.monthlyLimit) state.monthlyLimit = Number(data.monthlyLimit);
        if (data.goal) state.goal = data.goal;
        if (Array.isArray(data.debts)) state.debts = data.debts;
        if (Array.isArray(data.recurring)) state.recurring = data.recurring;
        saveState();
        renderDashboard();
        renderFeaturesPage();
        showToast('Data backup berhasil dipulihkan');
      } catch (_) {
        showToast('Format file JSON tidak valid');
      }
    };
    reader.readAsText(file);
  });

  $('btn-clear-photos').addEventListener('click', () => {
    state.transactions = state.transactions.map((t) => ({ ...t, receipt: '' }));
    saveState();
    renderDashboard();
    renderHistoryPage();
    showToast('Semua lampiran foto struk dibersihkan');
  });

  $('btn-open-reset').addEventListener('click', () => $('modal-reset').classList.remove('hidden'));
  $('btn-confirm-reset').addEventListener('click', () => {
    const keepCats = $('keep-categories-check').checked;
    state.transactions = [];
    state.debts = [];
    state.recurring = [];
    state.goal = { name: state.goal.name, target: state.goal.target, saved: 0 };
    if (!keepCats) state.categories = [...DEFAULT_CATEGORIES];
    saveState();
    $('modal-reset').classList.add('hidden');
    renderDashboard();
    renderHistoryPage();
    renderFeaturesPage();
    showToast('Seluruh data berhasil direset ke Rp 0');
  });

  $('btn-toast-undo').addEventListener('click', () => {
    if (!state.lastDeletedTx) return;
    state.transactions.unshift(state.lastDeletedTx);
    state.lastDeletedTx = null;
    saveState();
    renderDashboard();
    renderHistoryPage();
    $('toast-bar').classList.add('hidden');
    showToast('Transaksi dikembalikan');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
  });
}

function initApp() {
  if (localStorage.getItem(STORAGE_KEYS.THEME) === 'dark') {
    document.body.classList.add('dark');
  }
  loadState();
  $('tx-date').value = todayISO();
  $('split-date').value = todayISO();
  renderCategoryGrid();
  bindEvents();
  renderDashboard();
  requestAnimationFrame(animateThreeLoops);

  const lastBackup = Number(localStorage.getItem(STORAGE_KEYS.LAST_BACKUP) || Date.now());
  if (Date.now() - lastBackup > 7 * 24 * 60 * 60 * 1000) {
    $('backup-reminder-banner').classList.remove('hidden');
  }
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update();
    }).catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', initApp);