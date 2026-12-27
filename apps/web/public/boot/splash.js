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

  var MARK_MS = 1560;
  var BLADE_MS = 1420;
  var WIPE_MS = 900;
  var STAGGER = 130;
  var WORD_DELAY = 1360;
  var WORD_MS = 820;
  var MIN_MS = 2400;
  var LENGTH_MS = 500;
  var COVER_MS = 960;
  var FADE_MS = 340;
  var CAP_MS = 7000;
  var LEAN = 9.9;
  var ORIGINS = ['5.65px 14px', '15.3px 14px', '23.45px 14px'];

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
  var animated = typeof node.animate === 'function' && !reduced;
  var mark = node.querySelector('.lg-splash-mark');
  var word = node.querySelector('.lg-splash-word');
  var text = node.querySelector('.lg-splash-text');
  var flood = node.querySelector('.lg-splash-flood');
  var blades = node.querySelectorAll('.lg-splash-blade');
  var wipes = node.querySelectorAll('.lg-splash-wipe');
  var idles = [];

  var started = Date.now();
  var leaving = false;

  node.hidden = false;
  root.classList.add('lg-booting');
  remember();
  preloadFont();

  if (animated) enter();
  else node.classList.add('is-still');

  window.__lgAppReady = leave;
  setTimeout(leave, CAP_MS);

  function enter() {
    mark.animate(
      [
        { transform: 'translate(-30vmin, -38vmin) rotate(-58deg) scale(8.2)', easing: 'cubic-bezier(0.26, 0.48, 0.38, 0.88)' },
        { transform: 'translate(-12vmin, -15vmin) rotate(-29deg) scale(3.6)', offset: 0.3, easing: 'cubic-bezier(0.32, 0.08, 0.3, 1)' },
        { transform: 'translate(-1vmin, -1.5vmin) rotate(-7deg) scale(1.34)', offset: 0.52, easing: 'cubic-bezier(0.42, 0, 0.24, 1)' },
        { transform: 'translate(0vmin, 0vmin) rotate(5.5deg) scale(0.88)', offset: 0.68, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
        { transform: 'translate(0vmin, 0vmin) rotate(-2.6deg) scale(1.09)', offset: 0.8, easing: 'ease-in-out' },
        { transform: 'translate(0vmin, 0vmin) rotate(1deg) scale(0.97)', offset: 0.9, easing: 'ease-in-out' },
        { transform: 'translate(0vmin, 0vmin) rotate(0deg) scale(1)', offset: 1 },
      ],
      { duration: MARK_MS, fill: 'both', easing: 'linear' },
    );

    for (var i = 0; i < blades.length; i++) flex(blades[i], i);
    for (var w = 0; w < wipes.length; w++) {
      wipes[w].animate([{ transform: 'translateY(31px)' }, { transform: 'translateY(0px)' }], {
        duration: WIPE_MS,
        delay: w * STAGGER,
        fill: 'both',
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      });
    }

    setTimeout(revealWord, WORD_DELAY);
  }

  function flex(blade, index) {
    var lift = 13 + index * 2.6;
    var side = 7 - index * 1.4;
    var tilt = 14 + index * 3.5;
    var run = blade.animate(
      [
        {
          transform: 'translate(' + -side + 'px, ' + -lift + 'px) rotate(' + -tilt + 'deg) scaleY(3.1) scaleX(0.5) skewX(-22deg)',
          easing: 'cubic-bezier(0.26, 0.46, 0.4, 0.9)',
        },
        {
          transform: 'translate(' + -side * 0.34 + 'px, ' + -lift * 0.3 + 'px) rotate(' + -tilt * 0.36 + 'deg) scaleY(1.7) scaleX(0.76) skewX(-11deg)',
          offset: 0.32,
          easing: 'cubic-bezier(0.34, 0.06, 0.26, 1)',
        },
        { transform: 'translate(0px, 0px) rotate(5.4deg) scaleY(0.76) scaleX(1.16) skewX(12deg)', offset: 0.54, easing: 'cubic-bezier(0.32, 0, 0.2, 1)' },
        { transform: 'translate(0px, 0px) rotate(-3deg) scaleY(1.17) scaleX(0.93) skewX(-7deg)', offset: 0.68, easing: 'ease-in-out' },
        { transform: 'translate(0px, 0px) rotate(1.5deg) scaleY(0.93) scaleX(1.045) skewX(3.6deg)', offset: 0.8, easing: 'ease-in-out' },
        { transform: 'translate(0px, 0px) rotate(-0.7deg) scaleY(1.045) scaleX(0.982) skewX(-1.6deg)', offset: 0.89, easing: 'ease-in-out' },
        { transform: 'translate(0px, 0px) rotate(0.25deg) scaleY(0.99) scaleX(1.006) skewX(0.6deg)', offset: 0.95, easing: 'ease-in-out' },
        { transform: 'translate(0px, 0px) rotate(0deg) scaleY(1) scaleX(1) skewX(0deg)', offset: 1 },
      ],
      { duration: BLADE_MS, delay: index * STAGGER, fill: 'both', easing: 'linear' },
    );

    if (!run.finished) return;
    run.finished
      .then(function () {
        if (leaving) return;
        idles.push(
          blade.animate([{ transform: 'rotate(0deg) scaleY(1) skewX(0deg)' }, { transform: 'rotate(-0.9deg) scaleY(1.035) skewX(-1.8deg)' }], {
            duration: 1500 + index * 130,
            delay: index * 140,
            direction: 'alternate',
            iterations: Infinity,
            easing: 'ease-in-out',
          }),
        );
      })
      .catch(noop);
  }

  function revealWord() {
    if (leaving) return;
    var full = text.getBoundingClientRect().width;
    if (!full) {
      node.classList.add('is-still');
      return;
    }
    var run = word.animate([{ width: '0px' }, { width: full + 'px' }], {
      duration: WORD_MS,
      fill: 'both',
      easing: 'cubic-bezier(0.45, 0.04, 0.22, 1)',
    });
    if (!run.finished) return;
    run.finished
      .then(function () {
        node.classList.add('is-still');
        run.cancel();
      })
      .catch(noop);
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    setTimeout(function () {
      cover();
      setTimeout(function () {
        node.classList.add('is-done');
        setTimeout(function () {
          if (node.parentNode) node.parentNode.removeChild(node);
          root.classList.remove('lg-booting');
        }, FADE_MS + 80);
      }, animated ? COVER_MS : 0);
    }, Math.max(0, MIN_MS - (Date.now() - started)));
  }

  function cover() {
    if (!animated) {
      flood.style.opacity = '1';
      return;
    }
    for (var i = 0; i < idles.length; i++) idles[i].cancel();

    var box = mark.getBoundingClientRect();
    var tall = Math.max(1, window.innerHeight || doc.documentElement.clientHeight || 1);
    var wide = Math.max(1, window.innerWidth || doc.documentElement.clientWidth || 1);
    var stretch = Math.max(8, Math.ceil((tall * 2.6) / Math.max(1, box.height)));
    var spread = Math.max(14, Math.ceil((wide * 2.4) / Math.max(1, box.width * (5.1 / 30))));
    var widenAt = LENGTH_MS / COVER_MS;

    mark.animate(
      [
        { transform: 'rotate(' + LEAN + 'deg) scaleY(1) rotate(' + -LEAN + 'deg)', easing: 'cubic-bezier(0.34, 0.44, 0.22, 1)' },
        { transform: 'rotate(' + LEAN + 'deg) scaleY(' + stretch + ') rotate(' + -LEAN + 'deg)', offset: widenAt, easing: 'linear' },
        { transform: 'rotate(' + LEAN + 'deg) scaleY(' + stretch + ') rotate(' + -LEAN + 'deg)', offset: 1 },
      ],
      { duration: COVER_MS, fill: 'forwards', easing: 'linear' },
    );

    for (var b = 0; b < blades.length; b++) {
      blades[b].animate(
        [
          { transform: lean(1), transformOrigin: ORIGINS[b], offset: 0, easing: 'linear' },
          { transform: lean(1.06), transformOrigin: ORIGINS[b], offset: widenAt, easing: 'cubic-bezier(0.5, 0, 0.72, 0.46)' },
          { transform: lean(spread), transformOrigin: ORIGINS[b], offset: 1 },
        ],
        { duration: COVER_MS, fill: 'forwards', easing: 'linear' },
      );
    }

    word.animate([{ opacity: 1, transform: 'translateX(0px)' }, { opacity: 0, transform: 'translateX(-14px)' }], {
      duration: 320,
      fill: 'forwards',
      easing: 'ease-in',
    });

    flood.animate([{ opacity: 0, easing: 'linear' }, { opacity: 0, offset: 0.9, easing: 'linear' }, { opacity: 1 }], {
      duration: COVER_MS,
      fill: 'forwards',
      easing: 'linear',
    });
  }

  function lean(amount) {
    return 'rotate(' + LEAN + 'deg) scaleX(' + amount + ') rotate(' + -LEAN + 'deg)';
  }

  function preloadFont() {
    try {
      if (doc.fonts && doc.fonts.load) doc.fonts.load('600 48px "Chakra Petch"').catch(noop);
    } catch (error) {
      return;
    }
  }

  function shouldShow() {
    if (window.__RENDER_ROUTE__) return false;
    if (isDesktop()) return false;
    if (installed()) return true;
    if (!isAppRoute()) return false;
    try {
      return sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch (error) {
      return true;
    }
  }

  function isDesktop() {
    return media('(min-width: 901px)') && media('(pointer: fine)');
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

  function noop() {}
})();
