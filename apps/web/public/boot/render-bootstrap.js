(function () {
  if (location.pathname.indexOf('/_render/') !== 0) return;
  window.__RENDER_ROUTE__ = true;
  if (!window.__RENDER_CLOCK__) {
    var clock = { nowMs: 1700000000000 };
    window.__RENDER_CLOCK__ = clock;
    Date.now = function () { return clock.nowMs; };
    if (window.performance) window.performance.now = function () { return clock.nowMs; };
  }
  if (!window.__RENDER_BRIDGE__) {
    var bridge = {};
    bridge.promise = new Promise(function (resolve, reject) {
      bridge.resolve = resolve;
      bridge.reject = reject;
    });
    window.__RENDER_BRIDGE__ = bridge;
    window.__renderReady = bridge.promise;
  }
  var native = window.matchMedia.bind(window);
  window.matchMedia = function (query) {
    var text = String(query);
    if (text.indexOf('prefers-reduced-motion') < 0) return native(query);
    return {
      matches: text.indexOf('no-preference') >= 0,
      media: text,
      onchange: null,
      addEventListener: function () {},
      removeEventListener: function () {},
      addListener: function () {},
      removeListener: function () {},
      dispatchEvent: function () { return false; }
    };
  };
})();
