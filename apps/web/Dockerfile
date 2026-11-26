FROM node:24-alpine AS build
WORKDIR /app
ENV CI=true
COPY package.json package-lock.json ./
RUN npm ci
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY public ./public
COPY src ./src
RUN npx ng build --configuration production

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY nginx.conf.tpl /etc/nginx/nginx.conf.tpl
COPY --chmod=755 docker-entrypoint.d/40-upstream.sh /docker-entrypoint.d/40-upstream.sh
COPY --from=build /app/dist/web/browser /usr/share/nginx/html
EXPOSE 8080
