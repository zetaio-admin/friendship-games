// Synchronous pre-paint theme boot (prevents dark/light flash on reload).
(function () {
  try {
    var saved = localStorage.getItem('whisoo_theme');
    var mode = saved === 'light' || saved === 'dark' ? saved : 'dark';
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'light' ? '#F5F0E6' : '#0C0B0A');
  } catch (e) {}
})();
