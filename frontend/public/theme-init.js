// Applies the saved theme before first paint. Lives in /public so the CSP can stay script-src 'self'.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('guardflow:v1:state') || 'null');
    if (s && s.v === 1 && (s.theme === 'dark' || s.theme === 'light')) {
      document.documentElement.setAttribute('data-theme', s.theme);
      document.documentElement.style.colorScheme = s.theme;
    }
  } catch (e) {
    /* storage blocked: stay light */
  }
})();
