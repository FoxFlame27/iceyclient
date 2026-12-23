const MinecraftLauncher = {
  _state: 'idle', // idle | starting | running
  _sessionStart: null,      // kept for getSessionTime UI — tracks the oldest live session
  _sessions: new Map(),     // launchId -> startTime (ms)
  _timerInterval: null,
  _listeners: [],
  _mcEventCleanup: null,

  init() {
    if (this._mcEventCleanup) return;
    this._mcEventCleanup = window.icey.onMcEvent((data) => {
      switch (data.type) {
        case 'mc-started':
          this._onStarted(data.launchId);
          break;
        case 'mc-stopped':
          this._onStopped(data.launchId);
          break;
        case 'mc-error':
          this._onStopped(data.launchId);
          Toast.error(data.message || 'Minecraft encountered an error');
          break;
        case 'mc-crashed':
          _showCrashModal(data);
          break;
        case 'toast':
          Toast.show(data.message, data.level || 'info');
          break;
      }
    });
  },

  _onStarted(launchId) {
    // mc-started fires once per matching log line (LWJGL/OpenAL/Setting user:),
    // so we only record the start the FIRST time for each launchId.
    const id = launchId || 'legacy';
    if (!this._sessions.has(id)) {
      this._sessions.set(id, Date.now());
    }
    this._setState('running');
  },

  _onStopped(launchId) {
    const id = launchId || 'legacy';
    const startedAt = this._sessions.get(id);
    if (startedAt) {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      if (elapsed > 0) {
        const prev = SettingsManager.get('totalPlaytime') || 0;
        SettingsManager.set('totalPlaytime', prev + elapsed);
      }
      this._sessions.delete(id);
    }
    // Only return to idle when ALL instances have stopped.
    if (this._sessions.size === 0) {
      this._setState('idle');
    } else {
      // Keep in running state for UI.
      this._sessionStart = Math.min(...this._sessions.values());
      this._notifyListeners();
    }
  },

  getState() {
    return this._state;
  },

  // A game about to start without the Icey mod says so first: HUDs, menu and
  // shaders would silently be missing. True: a question is up, don't start.
  _plainOk: new Set(),          // "Play anyway", until the launcher closes
  async _warnNoIcey(installationId, opts) {
    if (this._plainOk.has(installationId)) return false;
    let miss = null;
    try { miss = await window.icey.iceyModMissing(installationId); } catch (_) {}
    if (!miss) return false;
    if (miss.reason === 'no-build') {
      Toast.info('No Icey mod for Minecraft ' + miss.version + ': the game starts without HUDs and menu.', 8000);
      return false;
    }
    if (!miss.build) return false;             // Fabric would not bring the Icey mod to this version either
    this._ask = { installationId, opts };
    showModal(`
      <div class="modal-header">
        <h2 class="modal-title">Icey needs Fabric</h2>
        <button class="modal-close" onclick="closeModal()">
          <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
        </button>
      </div>
      <div class="modal-body">This is a vanilla installation, so the game would start without Icey's HUDs, menu, shaders and mods. Add Fabric to get them. Your worlds and settings stay.</div>
      <div class="modal-footer">
        <button class="modal-btn modal-btn-outline" onclick="closeModal(); MinecraftLauncher._playAsked(false)">Play anyway</button>
        <button class="modal-btn modal-btn-primary" onclick="closeModal(); MinecraftLauncher._playAsked(true)">Add Fabric and play</button>
      </div>
    `);
    return true;
  },
  async _playAsked(addFabric) {
    const ask = this._ask;
    this._ask = null;
    if (!ask) return;
    if (!addFabric) this._plainOk.add(ask.installationId);
    else {
      Toast.info('Adding Fabric…');
      try {
        const r = await window.icey.makeFabric(ask.installationId);
        if (r && r.error) { Toast.error(r.error); return; }
      } catch (e) { Toast.error(e.message); return; }
    }
    this.launch(ask.installationId, ask.opts);
  },

  async launch(installationId, opts) {
    if (this._state !== 'idle') return;
    if (!installationId) {
      Toast.info('Select an installation first');
      return;
    }
    if (await this._warnNoIcey(installationId, opts)) return;
    if (this._state !== 'idle') return;

    this._setState('starting');
    const result = await window.icey.launchMinecraft(installationId, opts);

    if (result.error) {
      this._setState('idle');
      if (result.error === 'JAVA_NOT_FOUND') {
        showModal(`
          <div class="modal-header">
            <h2 class="modal-title">Java Required</h2>
            <button class="modal-close" onclick="closeModal()">
              <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>
          <div class="modal-body">Java is not installed or could not be found. Please install Java 17+ to launch Minecraft.</div>
          <div class="modal-footer">
            <button class="modal-btn modal-btn-primary" onclick="window.icey.openExternal('https://adoptium.net'); closeModal();">Open Java Download</button>
          </div>
        `);
      } else if (result.error === 'LAUNCHER_SESSION_EXPIRED') {
        showModal(`
          <div class="modal-header">
            <h2 class="modal-title">Minecraft Launcher session expired</h2>
            <button class="modal-close" onclick="closeModal()">
              <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>
          <div class="modal-body">Icey is using the account from the official Minecraft Launcher, and that sign-in has run out. Open the Minecraft Launcher once so it signs back in, then press Play again. Or sign in with Microsoft here instead.</div>
          <div class="modal-footer">
            <button class="modal-btn modal-btn-outline" onclick="window.icey.openOfficialLauncher(); closeModal();">Open Minecraft Launcher</button>
            <button class="modal-btn modal-btn-primary" onclick="closeModal(); (typeof _navLogin === 'function' ? _navLogin() : window.icey.msLogin().then(() => loadNavProfile()));">Sign in with Microsoft</button>
          </div>
        `);
      } else if (result.error === 'NEEDS_ROSETTA') {
        showModal(`
          <div class="modal-header">
            <h2 class="modal-title">Rosetta needed</h2>
            <button class="modal-close" onclick="closeModal()">
              <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>
          <div class="modal-body">Minecraft 1.12.2 and older only run through Rosetta on a Mac with an Apple chip. Open Terminal, run "softwareupdate --install-rosetta", then press Play again.</div>
          <div class="modal-footer">
            <button class="modal-btn modal-btn-primary" onclick="closeModal()">Close</button>
          </div>
        `);
      } else if (String(result.error).startsWith('JAVA_TOO_OLD')) {
        const parts = String(result.error).split(':');
        const need = parts[1] || '?', have = parts[2] && parts[2] !== '0' ? parts[2] : 'none';
        showModal(`
          <div class="modal-header">
            <h2 class="modal-title">Newer Java Needed</h2>
            <button class="modal-close" onclick="closeModal()">
              <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>
          <div class="modal-body">This Minecraft version needs Java ${need}, but only Java ${have} was found and the automatic download failed (no internet?). Install Java ${need} from Adoptium, or set its path under Settings &rsaquo; Advanced &rsaquo; Java.</div>
          <div class="modal-footer">
            <button class="modal-btn modal-btn-outline" onclick="switchPage('options'); closeModal();">Open Settings</button>
            <button class="modal-btn modal-btn-primary" onclick="window.icey.openExternal('https://adoptium.net/temurin/releases/?version=${need}'); closeModal();">Download Java ${need}</button>
          </div>
        `);
      } else if (result.error === 'VERSION_NOT_FOUND') {
        showModal(`
          <div class="modal-header">
            <h2 class="modal-title">Minecraft Not Found</h2>
            <button class="modal-close" onclick="closeModal()">
              <svg width="14" height="14" viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>
          <div class="modal-body">Version ${this._currentVersion || ''} was not found in your .minecraft folder. Launch this version once from the official Minecraft launcher first, then try again.</div>
          <div class="modal-footer">
            <button class="modal-btn modal-btn-primary" onclick="switchPage('installations'); closeModal();">Go to Installations</button>
          </div>
        `);
      } else {
        Toast.error(result.error);
      }
    }
  },

  stop() {
    if (this._state === 'running') {
      window.icey.stopMinecraft();
      this._setState('idle');
    }
  },

  _setState(state) {
    this._state = state;
    if (state === 'running') {
      // Oldest live session determines the timer shown in the UI.
      if (this._sessions.size > 0) {
        this._sessionStart = Math.min(...this._sessions.values());
      } else if (!this._sessionStart) {
        this._sessionStart = Date.now();
      }
    } else {
      this._sessionStart = null;
    }
    this._notifyListeners();
  },

  getSessionTime() {
    if (!this._sessionStart) return '00:00:00';
    const elapsed = Math.floor((Date.now() - this._sessionStart) / 1000);
    const h = String(Math.floor(elapsed / 3600)).padStart(2, '0');
    const m = String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  },

  onChange(callback) {
    this._listeners.push(callback);
    return () => {
      this._listeners = this._listeners.filter(l => l !== callback);
    };
  },

  _notifyListeners() {
    this._listeners.forEach(l => l(this._state));
  }
};

MinecraftLauncher.init();

function _showCrashModal(data) {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const linesHtml = (data.tail || []).map(l => `<div>${esc(l)}</div>`).join('') || '<div style="color:var(--text-muted)">(no output captured)</div>';
  const user = data.username ? ` &bull; ${esc(data.username)}` : '';
  showModal(`
    <div class="crash-modal">
      <div class="crash-modal-header">
        <div>
          <div class="crash-modal-title">Minecraft crashed</div>
          <div class="crash-modal-sub">Exit code ${data.code}${user}</div>
        </div>
        <button class="modal-close" onclick="closeModal()">&times;</button>
      </div>
      <div class="crash-modal-body" id="crash-modal-body">${linesHtml}</div>
      <div class="crash-modal-footer">
        <button class="options-btn" onclick="_copyCrashLog()">Copy</button>
        <button class="options-btn" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
  // Scroll the body to the bottom so the latest / likely-crash lines are visible
  setTimeout(() => {
    const body = document.getElementById('crash-modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  }, 20);
  window._lastCrashTail = (data.tail || []).join('\n');
}

function _copyCrashLog() {
  try {
    navigator.clipboard.writeText(window._lastCrashTail || '');
    Toast.success('Crash log copied');
  } catch (_) { Toast.error('Copy failed'); }
}
