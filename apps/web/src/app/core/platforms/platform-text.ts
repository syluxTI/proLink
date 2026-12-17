import { Injectable, inject } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import type { Platform } from '../api/api.types';
import { platformMeta, type PlatformMeta } from './platforms';

@Injectable({ providedIn: 'root' })
export class PlatformTextService {
  private readonly i18n = inject(I18nService);

  name(platform: Platform | PlatformMeta): string {
    const meta = this.resolve(platform);
    return meta.nameKey ? this.i18n.t(meta.nameKey) : meta.name;
  }

  cta(platform: Platform | PlatformMeta): string {
    const meta = this.resolve(platform);
    return this.i18n.t(`platform.cta.${meta.cta}`, { name: this.name(meta) });
  }

  handlePlaceholder(platform: Platform | PlatformMeta): string {
    const meta = this.resolve(platform);
    return meta.handleToken ? this.i18n.t(`placeholder.${meta.handleToken}`) : '';
  }

  urlPlaceholder(platform: Platform | PlatformMeta): string {
    const meta = this.resolve(platform);
    if (!meta.urlTemplate) return '';
    if (!meta.urlTemplate.includes('{handle}')) return meta.urlTemplate;
    return meta.urlTemplate.replace('{handle}', this.handlePlaceholder(meta));
  }

  private resolve(platform: Platform | PlatformMeta): PlatformMeta {
    return typeof platform === 'string' ? platformMeta(platform) : platform;
  }
}
