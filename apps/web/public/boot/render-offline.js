if (window.__RENDER_ROUTE__) {
  var offline = document.head.querySelectorAll('link[href*="fonts.googleapis.com"], link[href*="fonts.gstatic.com"], script[src*="googletagmanager.com"]');
  for (var i = 0; i < offline.length; i++) offline[i].remove();
}
