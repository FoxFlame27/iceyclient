// The picture of an installation: the user's own when one is set, else one
// of our landscapes (assets/versions, painted by tools/version-art.cpp).
// Each generation of Minecraft versions has its own; small updates
// (26.4, 26.4.1) share one. The launcher's background shows the picture of
// the selected installation (utils/pano-bg.js).
const VersionArt = (() => {
  function scene(version) {
    const v = String(version || '');
    // Snapshots (25w14a, 26.4-snapshot-2) go with the year they belong to.
    const snap = v.match(/^(\d\d)w\d\d/);
    if (snap) return +snap[1] >= 26 ? 'frost' : +snap[1] >= 24 ? 'ruin' : 'hills';
    const m = v.match(/(\d+)\.(\d+)/);
    if (!m) return 'islands';
    const major = +m[1], minor = +m[2];
    if (major >= 26) return ({ 1: 'meadow', 2: 'canyon', 3: 'amber', 4: 'frost' })[minor] || 'islands';
    if (major !== 1) return 'islands';
    if (minor >= 21) return 'ruin';
    return ({ 20: 'blossom', 19: 'glow', 18: 'peaks', 17: 'geode', 16: 'ember', 15: 'meadow', 14: 'meadow', 13: 'reef' })[minor] || 'hills';
  }
  const ours = (inst) => 'assets/versions/' + scene(inst && inst.version) + '.jpg';
  function url(inst) {
    if (!inst || !inst.image) return ours(inst);
    // Safe inside url('…') and url("…") alike.
    const p = encodeURI(String(inst.image).replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F').replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
    return 'file://' + (p.startsWith('/') ? '' : '/') + p;
  }
  // For background-image: ours lies under the user's own, and shows when
  // that file has been moved or deleted.
  const css = (inst) => (inst && inst.image ? `url('${url(inst)}'), ` : '') + `url('${ours(inst)}')`;
  async function selected() {
    try {
      const list = (await window.icey.getInstallations()) || [];
      return list.find(i => i.selected) || null;
    } catch (_) { return null; }
  }
  return { scene, url, ours, css, selected };
})();
