map $request_uri $lg_csp {
  ~^/_render/  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";
  default      "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client https://appleid.cdn-apple.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://connect.facebook.net; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://fonts.googleapis.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com/gsi/ https://appleid.apple.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://googleads.g.doubleclick.net https://www.google.com https://www.google.com.br https://www.googletagmanager.com https://www.googleadservices.com https://connect.facebook.net https://www.facebook.com; frame-src https://accounts.google.com https://appleid.apple.com https://www.facebook.com; base-uri 'self'; form-action 'self' https://appleid.apple.com; frame-ancestors 'none'; object-src 'none'";
}

map $request_uri $lg_robots {
  ~^/_render/  "noindex, nofollow";
  default      "";
}

server {
  listen 8080;
  listen [::]:8080;
  server_name _;
  resolver __RESOLVER__ valid=10s ipv6=on;
  root /usr/share/nginx/html;
  index index.html;

  server_tokens off;
  client_max_body_size 1m;

  gzip on;
  gzip_vary on;
  gzip_min_length 1024;
  gzip_types text/plain text/css application/javascript application/json image/svg+xml;

  add_header X-Content-Type-Options nosniff always;
  add_header X-Frame-Options DENY always;
  add_header Referrer-Policy strict-origin-when-cross-origin always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
  add_header Content-Security-Policy $lg_csp always;
  add_header X-Robots-Tag $lg_robots always;

  location ^~ /api/ {
    client_max_body_size 26m;
    set $api_upstream "__API_UPSTREAM__";
    proxy_pass http://$api_upstream;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 30s;
    proxy_hide_header Content-Security-Policy;
    proxy_hide_header X-Frame-Options;
  }

  location ^~ /boot/ {
    expires -1;
    try_files $uri =404;
  }

  location = /sw.js {
    expires -1;
    try_files $uri =404;
  }

  location = /manifest.webmanifest {
    expires -1;
    types { application/manifest+json webmanifest; }
    default_type application/manifest+json;
    try_files $uri =404;
  }

  location ~* \.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?)$ {
    expires 1y;
    try_files $uri =404;
  }

  location / {
    expires -1;
    try_files $uri $uri/ /index.html;
  }
}
