const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('icey', {
  // Minecraft
  launchMinecraft: (installationId, opts) => ipcRenderer.invoke('launch-mc', installationId, opts),
  getKnownServers: () => ipcRenderer.invoke('get-known-servers'),
  socialCall: (method, route, body) => ipcRenderer.invoke('social-call', method, route, body),
  socialNotifyGame: (title, text, reply) => ipcRenderer.invoke('social-notify-game', title, text, reply),
  onSocialRefresh: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('social-refresh', handler);
    return () => ipcRenderer.removeListener('social-refresh', handler);
  },
  getGearTextures: (names) => ipcRenderer.invoke('get-gear-textures', names),
  getGameSound: (name) => ipcRenderer.invoke('get-game-sound', name),
  pingServer: (address) => ipcRenderer.invoke('ping-server', address),
  getSkinTexture: (username) => ipcRenderer.invoke('get-skin-texture', username),
  getSkinId: (username) => ipcRenderer.invoke('get-skin-id', username),
  stopMinecraft: (launchId) => ipcRenderer.send('stop-mc', launchId),
  getRunningMc: () => ipcRenderer.invoke('get-running-mc'),
  onMcEvent: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('mc-event', handler);
    return () => ipcRenderer.removeListener('mc-event', handler);
  },

  // Installations
  getInstallations: () => ipcRenderer.invoke('get-installations'),
  getVersionArt: (version) => ipcRenderer.invoke('version-art', version),
  saveInstallation: (data) => ipcRenderer.invoke('save-installation', data),
  deleteInstallation: (id) => ipcRenderer.invoke('delete-installation', id),
  updateInstallationImage: (id, imagePath) => ipcRenderer.invoke('update-installation-image', id, imagePath),

  iceyModMissing: (id) => ipcRenderer.invoke('icey-mod-missing', id),
  makeFabric: (id) => ipcRenderer.invoke('make-fabric', id),

  // The same installations and settings on every computer of the account
  cloudStatus: () => ipcRenderer.invoke('cloud-status'),
  cloudSyncNow: () => ipcRenderer.invoke('cloud-sync-now'),
  cloudForget: () => ipcRenderer.invoke('cloud-forget'),
  onCloudSynced: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('cloud-synced', handler);
    return () => ipcRenderer.removeListener('cloud-synced', handler);
  },

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (data) => ipcRenderer.invoke('save-settings', data),

  // Files & system
  openFolder: (folderPath) => ipcRenderer.send('open-folder', folderPath),
  selectFile: (filters) => ipcRenderer.invoke('select-file', filters),
  copyFile: (src, dest) => ipcRenderer.invoke('copy-file', src, dest),
  getInstalledMods: (installationId) => ipcRenderer.invoke('get-installed-mods', installationId),
  copyModsFromInstallation: (sourceId, targetId) => ipcRenderer.invoke('copy-mods-from-installation', sourceId, targetId),
  onCopyModsProgress: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('copy-mods-progress', handler);
    return () => ipcRenderer.removeListener('copy-mods-progress', handler);
  },
  deleteMod: (installationId, filename) => ipcRenderer.invoke('delete-mod', installationId, filename),
  cleanupSmpMods: (installationId) => ipcRenderer.invoke('cleanup-smp-mods', installationId),
  verifyJar: (filePath, minBytes) => ipcRenderer.invoke('verify-jar', filePath, minBytes),
  toggleMod: (installationId, filename) => ipcRenderer.invoke('toggle-mod', installationId, filename),
  registerResourcepack: (installationId, filename) => ipcRenderer.invoke('register-resourcepack', installationId, filename),
  importWorld: (installationId, zipPath) => ipcRenderer.invoke('import-world', installationId, zipPath),

  // Downloads
  downloadFile: (url, dest) => ipcRenderer.invoke('download-file', url, dest),
  onDownloadProgress: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('download-progress', handler);
    return () => ipcRenderer.removeListener('download-progress', handler);
  },

  // Libraries
  downloadLibraries: (installationId, versionJsonUrl) => ipcRenderer.invoke('download-libraries', installationId, versionJsonUrl),
  downloadMcLibraries: (versionJsonUrl) => ipcRenderer.invoke('download-mc-libraries', versionJsonUrl),
  getMcDir: () => ipcRenderer.invoke('get-mc-dir'),
  getInstallGameDir: (installationId) => ipcRenderer.invoke('get-install-game-dir', installationId),

  // Fabric
  installFabric: (installationId, mcVersion) => ipcRenderer.invoke('install-fabric', installationId, mcVersion),

  // Shaders
  installIris: (mcVersion, installationId) => ipcRenderer.invoke('install-iris', mcVersion, installationId),
  getInstalledShaderpacks: (installationId) => ipcRenderer.invoke('get-installed-shaderpacks', installationId),
  deleteShaderpack: (installationId, filename) => ipcRenderer.invoke('delete-shaderpack', installationId, filename),
  ensureShaderDeps: (installationId, mcVersion) => ipcRenderer.invoke('ensure-shader-deps', installationId, mcVersion),

  // Panoramas
  getPanoramas: () => ipcRenderer.invoke('get-panoramas'),
  getPanoramaPreview: (filename) => ipcRenderer.invoke('get-panorama-preview', filename),
  // The launcher's own background: the game's panoramas and Icey's packs
  getBgPanoramas: () => ipcRenderer.invoke('get-bg-panoramas'),
  getBgPanorama: (id) => ipcRenderer.invoke('get-bg-panorama', id),

  // Updates
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  updateState: () => ipcRenderer.invoke('update-state'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  updateSkip: () => ipcRenderer.invoke('update-skip'),
  onUpdateState: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('update-state', handler);
    return () => ipcRenderer.removeListener('update-state', handler);
  },

  // Misc
  autoDetectJava: () => ipcRenderer.invoke('auto-detect-java'),
  downloadJava: () => ipcRenderer.invoke('download-java'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  sendFeedback: (text) => ipcRenderer.invoke('send-feedback', text),
  getInstallStamp: () => ipcRenderer.invoke('get-install-stamp'),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  getDataDir: () => ipcRenderer.invoke('get-data-dir'),
  getInstallationsDir: () => ipcRenderer.invoke('get-installations-dir'),
  getCacheDir: () => ipcRenderer.invoke('get-cache-dir'),

  // Auth
  msLogin: () => ipcRenderer.invoke('ms-login'),
  msLogout: () => ipcRenderer.invoke('ms-logout'),
  getAuth: () => ipcRenderer.invoke('get-auth'),
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  getAccountFaces: () => ipcRenderer.invoke('get-account-faces'),
  switchAccount: (uuid) => ipcRenderer.invoke('switch-account', uuid),
  removeAccount: (uuid) => ipcRenderer.invoke('remove-account', uuid),
  addOfflineAccount: (username) => ipcRenderer.invoke('add-offline-account', username),
  uploadSkin: (skinPath, variant) => ipcRenderer.invoke('upload-skin', skinPath, variant),
  uploadSkinFromUrl: (url, variant) => ipcRenderer.invoke('upload-skin-from-url', url, variant),
  getMcProfile: () => ipcRenderer.invoke('get-mc-profile'),
  importLauncherAccounts: () => ipcRenderer.invoke('import-launcher-accounts'),
  importClientsScan: () => ipcRenderer.invoke('import-clients-scan'),
  importClientsPickFolder: () => ipcRenderer.invoke('import-clients-pick-folder'),
  importClientsRun: (ids, opts) => ipcRenderer.invoke('import-clients-run', ids, opts),
  onImportClientsProgress: (callback) => {
    const handler = (_, data) => callback(data);
    ipcRenderer.on('import-clients-progress', handler);
    return () => ipcRenderer.removeListener('import-clients-progress', handler);
  },
  openOfficialLauncher: () => ipcRenderer.invoke('open-official-launcher'),

  // Info page — skin download + cape upload
  downloadSkinPng: (username) => ipcRenderer.invoke('download-skin-png', username),
  wardrobeList: () => ipcRenderer.invoke('wardrobe-list'),
  wardrobeWear: (id) => ipcRenderer.invoke('wardrobe-wear', id),
  wardrobeRemove: (id) => ipcRenderer.invoke('wardrobe-remove', id),
  wardrobeEdit: (id, change) => ipcRenderer.invoke('wardrobe-edit', id, change),
  wardrobeAddFile: () => ipcRenderer.invoke('wardrobe-add-file'),
  wardrobeAddPlayer: (name) => ipcRenderer.invoke('wardrobe-add-player', name),
  installCustomCape: (bytes, originalName) => ipcRenderer.invoke('install-custom-cape', bytes, originalName),
  openCapeFolder: () => ipcRenderer.invoke('open-cape-folder'),
  getCosmeticsOf: (uuid) => ipcRenderer.invoke('get-cosmetics-of', uuid),
  setCosmetics: (wear, capePng) => ipcRenderer.invoke('set-cosmetics', wear, capePng),
  setEmotes: (em) => ipcRenderer.invoke('set-emotes', em),
  onEmotesChanged: (cb) => ipcRenderer.on('emotes-changed', (_, em) => cb(em)),
  queryServerStatus: (address) => ipcRenderer.invoke('query-server-status', address),

  // Window controls
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  closeWindow: () => ipcRenderer.send('window-close')
});
