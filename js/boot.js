// Runs before the page paints: refuse to be framed (clickjacking), apply the saved theme.
(function () {
  if (window.top !== window.self) {
    document.documentElement.style.display = 'none';
    try { window.top.location = window.self.location.href; } catch (e) {}
    return;
  }
  var t = 'dark', m = false;
  try { t = localStorage.getItem('stackscan.theme') || 'dark'; m = localStorage.getItem('stackscan.motion') === 'reduce'; } catch (e) {}
  if (!/^(dark|light|system)$/.test(t)) t = 'dark';
  document.documentElement.setAttribute('data-theme', t);
  if (m) document.documentElement.classList.add('reduce-motion');
})();
