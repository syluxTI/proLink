import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

declare global {
  interface Window {
    __lgAppReady?: () => void;
    __RENDER_ROUTE__?: boolean;
  }
}

function splashDone(): void {
  window.__lgAppReady?.();
}

function registerWorker(): void {
  if (isDevMode() || window.__RENDER_ROUTE__) return;
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

bootstrapApplication(App, appConfig)
  .then(() => {
    splashDone();
    registerWorker();
  })
  .catch((err) => {
    splashDone();
    console.error(err);
  });
