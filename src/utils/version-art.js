// The picture of an installation: the user's own when one is set, else the
// one Mojang drew for its Minecraft update (fetched and kept by
// version-art.js in the main process), else the general Minecraft picture.
// The launcher's background shows that of the selected installation
// (utils/pano-bg.js).
const VersionArt = (() => {
  const DEFAULT = 'assets/installbg-default.png';
  const asked = new Map();        // version → promise of its big picture's address, or null
  // One CSS variable per version: a card drawn before its picture is here
  // shows it by itself once it arrives.
  const name = (version) => '--art-' + String(version || '').replace(/[^\w]/g, '_');

  // Safe inside url('…') and url("…") alike.
  function fileUrl(file) {
    const p = encodeURI(String(file).replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F').replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
    return 'file://' + (p.startsWith('/') ? '' : '/') + p;
  }
  function official(version) {
    if (!version) return Promise.resolve(null);
    if (!asked.has(version)) {
      asked.set(version, window.icey.getVersionArt(version).then(files => {
        if (!files) { setTimeout(() => asked.delete(version), 60000); return null; }
        document.documentElement.style.setProperty(name(version), `url("${fileUrl(files.card)}")`);
        return fileUrl(files.full);
      }).catch(() => { asked.delete(version); return null; }));
    }
    return asked.get(version);
  }

  // For the background-image of a card. The version's picture lies under the user's own
  // and shows when that file has been moved or deleted.
  function css(inst) {
    official(inst.version);
    return (inst.image ? `url('${fileUrl(inst.image)}'), ` : '') + `var(${name(inst.version)}, url('${DEFAULT}'))`;
  }
  // The address of the picture; own = false leaves the user's own out.
  async function url(inst, own = true) {
    if (own && inst.image) return fileUrl(inst.image);
    return (await official(inst.version)) || DEFAULT;
  }
  async function selected() {
    try {
      const list = (await window.icey.getInstallations()) || [];
      return list.find(i => i.selected) || null;
    } catch (_) { return null; }
  }
  return { css, url, selected };
})();
