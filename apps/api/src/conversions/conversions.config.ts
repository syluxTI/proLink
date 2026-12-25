export const CONVERSIONS_ENV = Symbol('CONVERSIONS_ENV');

export const DEFAULT_CONVERSION_TIMEZONE = 'America/Sao_Paulo';
export const DEFAULT_CONVERSION_CURRENCY = 'BRL';
export const DEFAULT_VISIT_CONVERSION_VALUE = 1;

const ACTION_ID = /^\d{1,20}$/;
const CUSTOMER_ID = /^\d{10}$/;
const CURRENCY = /^[A-Z]{3}$/;

export interface ConversionsEnv {
  visitActionId: string | null;
  visitLabel: string | null;
  conversionCustomerId: string | null;
  timezone: string;
  currencyCode: string;
  visitValue: number;
}

export function isValidTimezone(value: string): boolean {
  if (value.trim().length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function text(raw: NodeJS.ProcessEnv, key: string): string | null {
  return raw[key]?.trim() || null;
}

function actionId(raw: NodeJS.ProcessEnv, key: string): string | null {
  const value = text(raw, key);
  if (!value) return null;
  if (!ACTION_ID.test(value)) {
    throw new Error(`Environment variable ${key} must be the numeric id of a Google Ads conversion action`);
  }
  return value;
}

function customerId(raw: NodeJS.ProcessEnv, key: string): string | null {
  const value = text(raw, key);
  if (!value) return null;
  const normalized = value.replace(/\D/g, '');
  if (!CUSTOMER_ID.test(normalized)) {
    throw new Error(`Environment variable ${key} must be a 10 digit Google Ads customer id`);
  }
  return normalized;
}

function timezone(raw: NodeJS.ProcessEnv, key: string): string {
  const value = text(raw, key);
  if (!value) return DEFAULT_CONVERSION_TIMEZONE;
  if (!isValidTimezone(value)) {
    throw new Error(`Environment variable ${key} must be a valid IANA time zone`);
  }
  return value;
}

function currency(raw: NodeJS.ProcessEnv, key: string): string {
  const value = text(raw, key);
  if (!value) return DEFAULT_CONVERSION_CURRENCY;
  const normalized = value.toUpperCase();
  if (!CURRENCY.test(normalized)) {
    throw new Error(`Environment variable ${key} must be a three letter currency code`);
  }
  return normalized;
}

function value(raw: NodeJS.ProcessEnv, key: string): number {
  const parsed = text(raw, key);
  if (!parsed) return DEFAULT_VISIT_CONVERSION_VALUE;
  const number = Number.parseFloat(parsed);
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`Environment variable ${key} must be zero or a positive number`);
  }
  return number;
}

export function validateConversionsEnv(raw: NodeJS.ProcessEnv): ConversionsEnv {
  return {
    visitActionId: actionId(raw, 'GOOGLE_ADS_VISIT_CONVERSION_ACTION_ID'),
    visitLabel: text(raw, 'GOOGLE_ADS_VISIT_CONVERSION_LABEL'),
    conversionCustomerId: customerId(raw, 'GOOGLE_ADS_VISIT_CONVERSION_CUSTOMER_ID'),
    timezone: timezone(raw, 'GOOGLE_ADS_CONVERSION_TIMEZONE'),
    currencyCode: currency(raw, 'GOOGLE_ADS_CONVERSION_CURRENCY'),
    visitValue: value(raw, 'GOOGLE_ADS_VISIT_CONVERSION_VALUE'),
  };
}
