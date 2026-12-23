// Cosmetics: every cape, hat and pet in one gallery. Pick one to see it
// on your own skin on the right, then equip it. One per kind: a cape, a
// hat and a pet can be worn together, two hats cannot. A cape and wings
// share the back: putting one on takes the other off.
let _cosViewer = null;
let _cosObserver = null;
let _cosCfg = null;          // what is equipped
let _cosFilter = 'all';
let _cosSel = null;          // id shown in the preview (or 'custom')

const _COS_KIND = { cape: 'Cape', hat: 'Hat', wings: 'Wings', pet: 'Pet' };
let _cosTurn = null;         // how the preview is turned: { yaw, pitch, zoom, auto }

function _cosDispose() {
  if (_cosObserver) { _cosObserver.disconnect(); _cosObserver = null; }
  if (_cosViewer) { try { Cosmetics.clear(_cosViewer); _cosViewer.dispose(); } catch (_) {} _cosViewer = null; }
}

function _cosSlotOf(id) { return id === 'custom' ? 'cape' : (Cosmetics.byId(id) || {}).slot; }

async function CosmeticsPageInit() {
  const page = document.getElementById('page-cosmetics');
  if (!page) return;
  _cosDispose();
  // The game's own Cosmetics menu may have changed what is worn.
  try { const s = await window.icey.getSettings(); if (s && SettingsManager._settings) SettingsManager._settings.cosmetics = s.cosmetics; } catch (_) {}
  _cosCfg = Cosmetics.get();
  if (_cosSel && _cosSel !== 'custom' && !Cosmetics.byId(_cosSel)) _cosSel = null;

  const tab = (key, label) => `<button class="cos-tab ${_cosFilter === key ? 'on' : ''}" data-filter="${key}" onclick="_cosSetFilter('${key}')">${label}</button>`;
  const on = `<span class="cos-card-on" role="img" aria-label="Equipped"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l5 5L19 7"/></svg></span>`;
  const card = (it) => `
    <button class="cos-card" data-id="${it.id}" data-slot="${it.slot}" onclick="_cosSelect('${it.id}')">
      <span class="cos-card-art"><canvas width="${it.slot === 'cape' ? 200 : 400}" height="${it.slot === 'cape' ? 320 : 400}" data-thumb="${it.id}"></canvas></span>
      <span class="cos-card-name">${_escapeHtml(it.name)}</span>
      ${on}
    </button>`;

  page.innerHTML = `
    <div class="cos">
      <div class="cos-head">
        <h1 class="cos-title">Cosmetics</h1>
        <div class="cos-tabs">${tab('all', 'All')}${tab('cape', 'Capes')}${tab('hat', 'Hats')}${tab('wings', 'Wings')}${tab('pet', 'Pets')}</div>
      </div>
      <div class="cos-body">
        <div class="cos-grid" id="cos-grid">
          ${Cosmetics.items().map(card).join('')}
          <button class="cos-card cos-card-own" data-id="custom" data-slot="cape" onclick="_cosOwnCape()">
            <span class="cos-card-art" id="cos-own-art">
              <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </span>
            <span class="cos-card-name">Your own cape</span>
            ${on}
          </button>
          <input type="file" id="cos-own-file" accept="image/png" style="display:none" onchange="_cosOwnFile(event)">
        </div>
        <div class="cos-side">
          <div class="cos-stage" id="cos-stage">
            <canvas class="cos-canvas" id="cos-canvas"></canvas>
          </div>
          <div class="cos-panel">
            <div class="cos-pick">
              <div class="cos-info">
                <div class="cos-info-name" id="cos-info-name"></div>
                <div class="cos-info-desc" id="cos-info-desc"></div>
              </div>
              <button class="cos-equip" id="cos-equip" onclick="_cosToggleEquip()">Equip</button>
            </div>
            <div class="cos-wearing">
              ${Cosmetics.SLOTS.map(s => `
                <div class="cos-worn" data-slot="${s}">
                  <button class="cos-worn-main" onclick="_cosWornClick('${s}')">
                    <canvas width="96" height="96" data-worn="${s}"></canvas>
                    <span class="cos-worn-text"><span class="cos-worn-kind">${_COS_KIND[s]}</span><span class="cos-worn-name" data-worn-name="${s}"></span></span>
                  </button>
                  <button class="cos-worn-off" onclick="_cosTakeOff('${s}')" aria-label="Take off"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>`;

  const cards = new Map([...page.querySelectorAll('canvas[data-thumb]')].map(cv => [cv.dataset.thumb, cv]));
  const draw = (it) => {
    const cv = cards.get(it.id);
    if (!cv || !cv.isConnected) return;
    try { Cosmetics.thumb(it, cv); } catch (e) { console.warn('[cosmetics] picture failed:', it.id, e); }
  };
  // The page can be used at once; the pictures of the models fill in.
  for (const id of cards.keys()) draw(Cosmetics.byId(id));
  _cosOwnArt();
  _cosApplyFilter();
  _cosSync();
  _cosInitViewer();
  try { await Cosmetics.makePictures(400, draw); } catch (e) { console.warn('[cosmetics] pictures failed:', e); }
  if (page.querySelector('.cos')) _cosSync();
}

function _cosOwnArt() {
  const el = document.getElementById('cos-own-art');
  if (el && _cosCfg.customCape) el.innerHTML = `<img src="${_cosCfg.customCape}" alt="" draggable="false">`;
}

function _cosSetFilter(key) {
  _cosFilter = key;
  document.querySelectorAll('.cos-tab').forEach(b => b.classList.toggle('on', b.dataset.filter === key));
  _cosApplyFilter();
}
function _cosApplyFilter() {
  document.querySelectorAll('.cos-card').forEach(c => { c.hidden = _cosFilter !== 'all' && c.dataset.slot !== _cosFilter; });
  const grid = document.getElementById('cos-grid');
  if (grid) grid.scrollTop = 0;
}

// What the preview shows: what is equipped, with the picked item in its place.
function _cosPreviewWear() {
  const wear = { cape: _cosCfg.cape, hat: _cosCfg.hat, wings: _cosCfg.wings, pet: _cosCfg.pet };
  if (_cosSel) Cosmetics.wear(wear, _cosSlotOf(_cosSel), _cosSel);
  return wear;
}

function _cosSync() {
  document.querySelectorAll('.cos-card').forEach(c => {
    c.classList.toggle('selected', c.dataset.id === _cosSel);
    c.classList.toggle('equipped', _cosCfg[c.dataset.slot] === c.dataset.id);
  });
  const it = _cosSel === 'custom' ? { slot: 'cape', name: 'Your own cape', desc: 'A cape picture of your own. Everyone with Icey Client sees it.' } : (_cosSel && Cosmetics.byId(_cosSel));
  const name = document.getElementById('cos-info-name'), desc = document.getElementById('cos-info-desc'), btn = document.getElementById('cos-equip');
  if (name) name.textContent = it ? it.name : 'Pick something';
  if (desc) desc.textContent = it ? it.desc : 'Choose something on the left to try it on.';
  if (btn) {
    const on = it && _cosCfg[it.slot] === _cosSel;
    btn.disabled = !it;
    btn.textContent = on ? 'Take off' : 'Equip';
    btn.classList.toggle('off', !!on);
  }
  for (const s of Cosmetics.SLOTS) {
    const cv = document.querySelector(`canvas[data-worn="${s}"]`);
    if (!cv) continue;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const id = _cosCfg[s];
    cv.closest('.cos-worn').classList.toggle('empty', !id);
    const label = document.querySelector(`[data-worn-name="${s}"]`);
    if (label) label.textContent = !id ? 'None' : id === 'custom' ? 'Your own cape' : Cosmetics.byId(id).name;
    if (id === 'custom' && _cosCfg.customCape) {
      const img = new Image();
      img.onload = () => { g.imageSmoothingEnabled = false; const k = img.width / 64; g.drawImage(img, k, k, 10 * k, 16 * k, 20, 4, 55, 88); };
      img.src = _cosCfg.customCape;
    } else if (id && Cosmetics.byId(id)) {
      try { Cosmetics.thumb(Cosmetics.byId(id), cv); } catch (_) {}
    }
  }
}

function _cosSelect(id) {
  _cosSel = id;
  _cosSync();
  _cosFace(_cosSlotOf(id));
  if (_cosViewer) Cosmetics.apply(_cosViewer, _cosPreviewWear(), _cosCfg.customCape);
}

function _cosWornClick(slot) {
  if (_cosCfg[slot]) _cosSelect(_cosCfg[slot]);
  else _cosSetFilter(slot);
}

async function _cosTakeOff(slot) {
  if (!_cosCfg[slot]) return;
  if (_cosSel === _cosCfg[slot]) _cosSel = null;
  _cosCfg[slot] = null;
  _cosSync();
  if (_cosViewer) Cosmetics.apply(_cosViewer, _cosPreviewWear(), _cosCfg.customCape);
  await _cosCommit(slot);
}

async function _cosToggleEquip() {
  if (!_cosSel) return;
  const slot = _cosSlotOf(_cosSel);
  const emptied = Cosmetics.wear(_cosCfg, slot, _cosCfg[slot] === _cosSel ? null : _cosSel);
  _cosSync();
  if (_cosViewer) Cosmetics.apply(_cosViewer, _cosPreviewWear(), _cosCfg.customCape);
  await _cosCommit(emptied === 'cape' ? 'cape' : slot);
}

// Saves the choice and hands it to the game (every installation) and to
// the Icey network, so other Icey Client players see it too.
async function _cosCommit(changedSlot) {
  await Cosmetics.save(_cosCfg);
  try {
    let capePng;                                    // undefined: the cape did not change
    if (changedSlot === 'cape') {
      if (_cosCfg.cape === 'custom') capePng = _cosDataUrlBytes(_cosCfg.customCape);
      else if (_cosCfg.cape) capePng = await Cosmetics.capeBytes(Cosmetics.byId(_cosCfg.cape));
      else capePng = null;                          // taken off
    }
    const res = await window.icey.setCosmetics({ cape: _cosCfg.cape, hat: _cosCfg.hat, wings: _cosCfg.wings, pet: _cosCfg.pet }, capePng);
    if (res && res.error) Toast.error('Could not save cosmetics: ' + res.error);
  } catch (e) { Toast.error('Could not save cosmetics: ' + e.message); }
}

function _cosDataUrlBytes(url) {
  const bin = atob(String(url).split(',')[1] || '');
  const out = new Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Your own cape: the card opens a file picker the first time, and
// selects the cape once there is one (pick it again to change it).
function _cosOwnCape() {
  if (_cosCfg.customCape && _cosSel !== 'custom') { _cosSelect('custom'); return; }
  const f = document.getElementById('cos-own-file');
  if (f) f.click();
}
async function _cosOwnFile(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!/\.png$/i.test(file.name)) { Toast.error('Cape must be a PNG'); return; }
  if (file.size > 512 * 1024) { Toast.error('That picture is too large for a cape'); return; }
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const img = new Image();
  const ok = await new Promise(res => { img.onload = () => res(img.width === img.height * 2 && img.width >= 64); img.onerror = () => res(false); img.src = url; });
  if (!ok) { Toast.error('A cape is 64×32 pixels (or a multiple of that)'); return; }
  _cosCfg.customCape = url;
  Cosmetics.wear(_cosCfg, 'cape', 'custom');
  _cosSel = 'custom';
  _cosOwnArt();
  _cosSync();
  if (_cosViewer) Cosmetics.apply(_cosViewer, _cosPreviewWear(), _cosCfg.customCape);
  await _cosCommit('cape');
}

// ── Turning the preview ── drag anywhere on the stage: all the way round,
// tilting only a little so the player never lies on their side. The wheel
// comes closer. Capes and wings are shown from behind when picked.
function _cosFace(slot) {
  if (!_cosTurn) return;
  _cosTurn.goal = slot === 'cape' || slot === 'wings' ? Math.PI - 0.5 : -0.4;
  _cosTurn.auto = false;
}
function _cosFit(stage) {
  if (!_cosViewer) return;
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  _cosViewer.setSize(w, h);
  _cosViewer.zoom = Math.min(0.62, 0.64 * w / h) * _cosTurn.zoom;
}
function _cosControls(stage, viewer) {
  const turn = _cosTurn = { yaw: -0.4, pitch: 0.06, zoom: 1, auto: true, goal: null };
  viewer.controls.enabled = false;
  viewer.autoRotate = false;
  let from = null;
  stage.onpointerdown = (e) => { if (e.button) return; from = { x: e.clientX, y: e.clientY, yaw: turn.yaw, pitch: turn.pitch }; turn.auto = false; turn.goal = null; stage.setPointerCapture(e.pointerId); stage.classList.add('dragging'); };
  stage.onpointermove = (e) => {
    if (!from) return;
    turn.yaw = from.yaw + (e.clientX - from.x) * 0.011;
    turn.pitch = Math.max(-0.35, Math.min(0.55, from.pitch + (e.clientY - from.y) * 0.006));
  };
  stage.onpointerup = stage.onpointercancel = () => { from = null; stage.classList.remove('dragging'); };
  stage.onwheel = (e) => { e.preventDefault(); turn.zoom = Math.max(0.7, Math.min(1.9, turn.zoom * Math.exp(-e.deltaY * 0.0012))); _cosFit(stage); };
  let last = performance.now();
  const step = (now) => {
    if (_cosViewer !== viewer) return;
    requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (turn.auto) turn.yaw += dt * 0.35;
    if (turn.goal != null) {
      const d = Math.atan2(Math.sin(turn.goal - turn.yaw), Math.cos(turn.goal - turn.yaw));      // the short way round
      turn.yaw += d * Math.min(1, dt * 7);
      if (Math.abs(d) < 0.01) turn.goal = null;
    }
    viewer.playerWrapper.rotation.set(turn.pitch, turn.yaw, 0);
  };
  requestAnimationFrame(step);
}

async function _cosInitViewer() {
  const canvas = document.getElementById('cos-canvas');
  if (!canvas || !window.skinview3d) return;
  const stage = canvas.parentElement;
  let name = 'MHF_Steve';
  try { const auth = await window.icey.getAuth(); if (auth && auth.username) name = auth.username; } catch (_) {}
  let tex = null;
  try { tex = await window.icey.getSkinTexture(name); } catch (_) {}
  if (!canvas.isConnected || !tex || tex.error || !tex.dataUrl) return;
  try {
    const viewer = new skinview3d.SkinViewer({ canvas, width: Math.max(1, stage.clientWidth), height: Math.max(1, stage.clientHeight) });
    await viewer.loadSkin(tex.dataUrl, { model: tex.slim ? 'slim' : 'default' });
    if (!canvas.isConnected) { viewer.dispose(); return; }
    viewer.fov = 36;
    viewer.playerWrapper.position.y = -5;
    viewer.globalLight.intensity = 2.6;
    viewer.cameraLight.intensity = 1.1;
    viewer.animation = new skinview3d.IdleAnimation();
    _cosViewer = viewer;
    _cosControls(stage, viewer);
    _cosFit(stage);
    if (_cosSel) _cosFace(_cosSlotOf(_cosSel));
    await Cosmetics.apply(viewer, _cosPreviewWear(), _cosCfg.customCape);
    canvas.classList.add('shown');
    _cosObserver = new ResizeObserver(() => {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (w > 0 && h > 0) { _cosFit(stage); }
      else _cosDispose();
    });
    _cosObserver.observe(stage);
  } catch (e) {
    console.warn('[cosmetics] preview failed:', e);
    _cosDispose();
  }
}
