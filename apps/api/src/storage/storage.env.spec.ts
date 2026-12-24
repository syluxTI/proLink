import { describe, expect, it } from 'vitest';
import { validateEnv } from '../config/env.js';
import { S3StorageService } from './s3-storage.service.js';

const BASE: NodeJS.ProcessEnv = {
  NODE_ENV: 'development',
  JWT_ACCESS_SECRET: 'a-very-long-development-secret-value-0001',
  DATABASE_URL: 'postgresql://lync:lync@127.0.0.1:5432/lync?schema=public',
};

const S3_VARS: NodeJS.ProcessEnv = {
  S3_ENDPOINT: 'https://t3.storageapi.dev',
  S3_REGION: 'auto',
  S3_BUCKET: 'files-xyxhbn6wpobei6k-luw',
  S3_ACCESS_KEY_ID: 'access-key-id',
  S3_SECRET_ACCESS_KEY: 'secret-access-key',
  S3_URL_STYLE: 'virtual-host',
};

function envOf(overrides: NodeJS.ProcessEnv = {}) {
  return validateEnv({ ...BASE, ...overrides }).storage;
}

describe('storage env', () => {
  it('defaults to the disk driver when no bucket is configured', () => {
    expect(envOf().driver).toBe('local');
  });

  it('switches to s3 on its own once the bucket variables are present', () => {
    expect(envOf(S3_VARS).driver).toBe('s3');
  });

  it('accepts disk as the spelling for the local driver', () => {
    expect(envOf({ ...S3_VARS, STORAGE_DRIVER: 'disk' }).driver).toBe('local');
  });

  it('rejects an unknown driver', () => {
    expect(() => envOf({ STORAGE_DRIVER: 'ftp' })).toThrow(/STORAGE_DRIVER must be disk or s3/);
  });

  it('requires the bucket and the credentials when s3 is forced', () => {
    expect(() => envOf({ STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET is required/);
    expect(() => envOf({ STORAGE_DRIVER: 's3', S3_BUCKET: 'files' })).toThrow(/S3_ACCESS_KEY_ID/);
  });

  it('maps the url style onto the path-style flag', () => {
    expect(envOf(S3_VARS).s3.forcePathStyle).toBe(false);
    expect(envOf({ ...S3_VARS, S3_URL_STYLE: 'path' }).s3.forcePathStyle).toBe(true);
    expect(() => envOf({ ...S3_VARS, S3_URL_STYLE: 'dns' })).toThrow(/S3_URL_STYLE must be virtual-host or path/);
  });

  it('still honours the legacy path-style flag when no url style is given', () => {
    const { S3_URL_STYLE: _ignored, ...withoutStyle } = S3_VARS;
    expect(envOf({ ...withoutStyle, S3_FORCE_PATH_STYLE: 'false' }).s3.forcePathStyle).toBe(false);
    expect(envOf(withoutStyle).s3.forcePathStyle).toBe(true);
  });

  it('stores the stable api route, never the bucket object url, so the record never expires', () => {
    const env = validateEnv({ ...BASE, ...S3_VARS, PUBLIC_URL: 'https://loopgate.sylux.com.br' });
    const service = new S3StorageService(env, { send: async () => ({}) } as never, (async () => '') as never);
    expect(service.publicUrl('users/abc/image/a.webp')).toBe(
      'https://loopgate.sylux.com.br/api/uploads/users/abc/image/a.webp',
    );
  });

  it('builds the railway virtual-host object url for the redirect target', () => {
    const env = validateEnv({ ...BASE, ...S3_VARS });
    const service = new S3StorageService(env, { send: async () => ({}) } as never, (async () => '') as never);
    expect(service.objectUrl('users/abc/image/a.webp')).toBe(
      'https://files-xyxhbn6wpobei6k-luw.t3.storageapi.dev/users/abc/image/a.webp',
    );
  });

  it('stores the cdn url directly when a public base url is configured', () => {
    const env = validateEnv({ ...BASE, ...S3_VARS, S3_PUBLIC_BASE_URL: 'https://cdn.loopgate.com.br/' });
    const service = new S3StorageService(env, { send: async () => ({}) } as never, (async () => '') as never);
    expect(service.publicUrl('users/abc/image/a.webp')).toBe('https://cdn.loopgate.com.br/users/abc/image/a.webp');
    expect(service.objectUrl('users/abc/image/a.webp')).toBe('https://cdn.loopgate.com.br/users/abc/image/a.webp');
  });
});
