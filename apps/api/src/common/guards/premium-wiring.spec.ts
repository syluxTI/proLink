import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { describe, expect, it } from 'vitest';
import { PREMIUM_FEATURE_KEY, PremiumGuard } from './premium.guard.js';
import { GalleryController } from '../../gallery/gallery.controller.js';
import { GenerationsController } from '../../generations/generations.controller.js';
import { LinksController } from '../../links/links.controller.js';
import type { PremiumFeature } from '../../billing/entitlements.js';

type Handler = (...args: never[]) => unknown;

function handler(target: object, name: string): Handler {
  const method = (target as Record<string, Handler>)[name];
  if (typeof method !== 'function') throw new Error(`${name} is not a route handler`);
  return method;
}

function guards(target: object, name: string): unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, handler(target, name)) as unknown[]) ?? [];
}

function features(target: object, name: string): PremiumFeature[] {
  return (Reflect.getMetadata(PREMIUM_FEATURE_KEY, handler(target, name)) as PremiumFeature[]) ?? [];
}

function classGuards(target: unknown): unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target as object) as unknown[]) ?? [];
}

describe('premium wiring on the routes', () => {
  const gallery = GalleryController.prototype;
  const generations = GenerationsController.prototype;
  const links = LinksController.prototype;

  it('keeps the whole gallery free, even with the trial expired', () => {
    expect(classGuards(GalleryController)).not.toContain(PremiumGuard);
    for (const route of ['list', 'detail', 'download', 'remove']) {
      expect(guards(gallery, route)).not.toContain(PremiumGuard);
      expect(features(gallery, route)).toEqual([]);
    }
  });

  it('keeps reading the generation feed free', () => {
    for (const route of ['usage', 'list', 'get', 'cancel']) {
      expect(guards(generations, route)).not.toContain(PremiumGuard);
      expect(features(generations, route)).toEqual([]);
    }
  });

  it('gates every route that spends AI on an active subscription', () => {
    expect(guards(generations, 'create')).toContain(PremiumGuard);
    expect(features(generations, 'create')).toEqual(['AI_GENERATION']);
    expect(guards(generations, 'analyze')).toContain(PremiumGuard);
    expect(features(generations, 'analyze')).toEqual(['AI_GENERATION']);
    expect(guards(links, 'generateTrailer')).toContain(PremiumGuard);
    expect(features(links, 'generateTrailer')).toEqual(['AI_GENERATION']);
  });

  it('gates the visual layout editor', () => {
    expect(guards(links, 'layout')).toContain(PremiumGuard);
    expect(features(links, 'layout')).toEqual(['VISUAL_EDITING']);
  });
});
