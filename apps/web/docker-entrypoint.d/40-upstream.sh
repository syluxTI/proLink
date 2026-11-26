#!/bin/sh
set -eu
upstream="${API_UPSTREAM:-api:3000}"
ns="$(awk '/^nameserver/ { print $2; exit }' /etc/resolv.conf)"
case "$ns" in
  *:*) ns="[$ns]" ;;
  "") ns="127.0.0.11" ;;
esac
sed -e "s|__API_UPSTREAM__|$upstream|g" -e "s|__RESOLVER__|$ns|g" /etc/nginx/nginx.conf.tpl > /etc/nginx/conf.d/default.conf
echo "nginx: proxying /api/ to http://$upstream (resolver $ns)"
