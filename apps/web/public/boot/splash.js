(function () {
  var APP_ROOTS = [
    '404',
    'acceder',
    'agb',
    'anmelden',
    'app',
    'conditions',
    'confidentialite',
    'connexion',
    'convite',
    'dashboard',
    'datenschutz',
    'einladung',
    'entrar',
    'invitacion',
    'invitation',
    'invite',
    'login',
    'offres',
    'painel',
    'panel',
    'planes',
    'plans',
    'planos',
    'privacidad',
    'privacidade',
    'privacy',
    'tableau-de-bord',
    'tarife',
    'terminos',
    'terms',
    'termos',
  ];

  var SESSION_KEY = 'loopgate.splash';
  var THEME_KEY = 'loopgate.theme';

  var doc = document;
  var root = doc.documentElement;
  var node = doc.getElementById('lg-splash');

  applyTheme();
  if (!node) return;

  if (!shouldShow()) {
    node.parentNode.removeChild(node);
    return;
  }

  var reduced = media('(prefers-reduced-motion: reduce)');
  var MIN_MS = reduced ? 620 : 1760;
  var COVER_MS = reduced ? 180 : 820;
  var FADE_MS = reduced ? 180 : 360;
  var CAP_MS = 7000;

  var started = Date.now();
  var leaving = false;

  node.hidden = false;
  root.classList.add('lg-booting');
  remember();

  window.__lgAppReady = leave;
  setTimeout(leave, CAP_MS);

  function leave() {
    if (leaving) return;
    leaving = true;
    setTimeout(function () {
      node.classList.add('is-covering');
      setTimeout(function () {
        node.classList.add('is-done');
        setTimeout(function () {
          if (node.parentNode) node.parentNode.removeChild(node);
          root.classList.remove('lg-booting');
        }, FADE_MS + 80);
      }, COVER_MS);
    }, Math.max(0, MIN_MS - (Date.now() - started)));
  }

  function shouldShow() {
    if (window.__RENDER_ROUTE__) return false;
    if (installed()) return true;
    if (!isAppRoute()) return false;
    try {
      return sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch (error) {
      return true;
    }
  }

  function installed() {
    if (navigator.standalone === true) return true;
    if (location.search.indexOf('source=pwa') > 0) return true;
    return media('(display-mode: standalone)') || media('(display-mode: fullscreen)') || media('(display-mode: minimal-ui)');
  }

  function isAppRoute() {
    var path = location.pathname.replace(/^\/+/, '');
    if (!path) return true;
    return APP_ROOTS.indexOf(path.split('/')[0].toLowerCase()) >= 0;
  }

  function remember() {
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch (error) {
      return;
    }
  }

  function applyTheme() {
    var choice = null;
    try {
      choice = localStorage.getItem(THEME_KEY);
    } catch (error) {
      choice = null;
    }
    if (choice !== 'light' && choice !== 'dark') choice = media('(prefers-color-scheme: light)') ? 'light' : 'dark';
    root.setAttribute('data-theme', choice);
  }

  function media(query) {
    try {
      return !!window.matchMedia && window.matchMedia(query).matches;
    } catch (error) {
      return false;
    }
  }
})();
