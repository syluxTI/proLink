import type { LocaleCode } from '../locales';
import { BASE_MESSAGES, type MessageCatalog } from './pt-BR';

const LOADERS: Record<LocaleCode, () => Promise<MessageCatalog>> = {
  'pt-BR': () => Promise.resolve(BASE_MESSAGES),
  'en-US': () => import('./en-US').then((module) => module.enUS),
  'en-GB': () => import('./en-GB').then((module) => module.enGB),
  'es-ES': () => import('./es-ES').then((module) => module.esES),
  'fr-FR': () => import('./fr-FR').then((module) => module.frFR),
  'de-DE': () => import('./de-DE').then((module) => module.deDE),
  'ja-JP': () => import('./ja-JP').then((module) => module.jaJP),
  'zh-CN': () => import('./zh-CN').then((module) => module.zhCN),
  'ar-SA': () => import('./ar-SA').then((module) => module.arSA),
  'he-IL': () => import('./he-IL').then((module) => module.heIL),
};

export function loadMessages(code: LocaleCode): Promise<MessageCatalog> {
  return LOADERS[code]();
}
