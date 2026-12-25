(function () {
  var state = { event: null, installed: false };
  window.__lgInstall = state;

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    state.event = event;
    window.dispatchEvent(new CustomEvent('lg:install-ready'));
  });

  window.addEventListener('appinstalled', function () {
    state.event = null;
    state.installed = true;
    window.dispatchEvent(new CustomEvent('lg:installed'));
  });
})();
