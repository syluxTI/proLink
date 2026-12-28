import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { randomToken, sha256 } from '../common/utils/crypto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateTotpSecret, matchTotp, otpauthUri } from './hub-totp.js';

export const HUB_MFA_ISSUER = 'Sylux Hub';
export const HUB_MFA_MAX_ATTEMPTS = 5;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const ENROLLMENT_TTL_MS = 15 * 60 * 1000;
const KEY_SALT = 'loopgate-hub';
const KEY_INFO = 'hub-mfa-v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const EXPIRED_MESSAGE = 'A verificação expirou. Entre de novo com e-mail e senha.';

export interface HubMfaEnrollment {
  secret: string;
  otpauthUri: string;
  issuer: string;
  account: string;
}

export interface HubMfaChallengeView {
  challenge: string;
  expiresAt: string;
  enrollment: HubMfaEnrollment | null;
}

export interface HubMfaResult {
  email: string;
  enrolled: boolean;
  cookies: string[];
}

@Injectable()
export class HubMfaService {
  private readonly logger = new Logger(HubMfaService.name);
  private readonly key: Buffer;

  constructor(
    @Inject(APP_ENV) env: AppEnv,
    private readonly prisma: PrismaService,
  ) {
    this.key = Buffer.from(hkdfSync('sha256', env.jwtAccessSecret, KEY_SALT, KEY_INFO, 32));
  }

  seal(plain: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  }

  open(sealed: string): string {
    const raw = Buffer.from(sealed, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, IV_BYTES));
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  }

  async begin(email: string, cookies: string[], req: Request): Promise<HubMfaChallengeView> {
    await this.prisma.hubMfaChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
    let factor = await this.prisma.hubMfa.findUnique({ where: { email } });
    if (!factor) {
      factor = await this.prisma.hubMfa.create({ data: { email, secret: this.seal(generateTotpSecret()) } });
    }
    let enrollment: HubMfaEnrollment | null = null;
    if (!factor.confirmedAt) {
      const secret = this.reveal(factor.secret);
      enrollment = { secret, otpauthUri: otpauthUri(secret, email, HUB_MFA_ISSUER), issuer: HUB_MFA_ISSUER, account: email };
    }
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + (enrollment ? ENROLLMENT_TTL_MS : CHALLENGE_TTL_MS));
    await this.prisma.hubMfaChallenge.create({
      data: {
        tokenHash: sha256(token),
        email,
        cookies: cookies.length > 0 ? this.seal(JSON.stringify(cookies)) : null,
        ip: typeof req.ip === 'string' && req.ip.length > 0 ? req.ip.replace(/^::ffff:/i, '').slice(0, 64) : null,
        expiresAt,
      },
    });
    return { challenge: token, expiresAt: expiresAt.toISOString(), enrollment };
  }

  async complete(token: string, code: string): Promise<HubMfaResult> {
    const challenge = await this.prisma.hubMfaChallenge.findUnique({ where: { tokenHash: sha256(token) } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= HUB_MFA_MAX_ATTEMPTS) {
      throw new UnauthorizedException(EXPIRED_MESSAGE);
    }
    const counted = await this.prisma.hubMfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, attempts: { lt: HUB_MFA_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) throw new UnauthorizedException(EXPIRED_MESSAGE);

    const factor = await this.prisma.hubMfa.findUnique({ where: { email: challenge.email } });
    if (!factor) throw new UnauthorizedException(EXPIRED_MESSAGE);
    const step = matchTotp(this.reveal(factor.secret), code);
    if (step === null) throw new UnauthorizedException('Código incorreto');
    const enrolling = !factor.confirmedAt;

    const accepted = await this.prisma.hubMfa.updateMany({
      where: { id: factor.id, OR: [{ lastStep: null }, { lastStep: { lt: step } }] },
      data: { lastStep: step, confirmedAt: factor.confirmedAt ?? new Date() },
    });
    if (accepted.count === 0) throw new UnauthorizedException('Este código já foi usado. Aguarde o próximo.');

    const consumed = await this.prisma.hubMfaChallenge.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (consumed.count === 0) throw new UnauthorizedException(EXPIRED_MESSAGE);

    return { email: challenge.email, enrolled: enrolling, cookies: challenge.cookies ? this.cookies(challenge.cookies) : [] };
  }

  private reveal(sealed: string): string {
    try {
      return this.open(sealed);
    } catch {
      this.logger.error('Hub MFA secret cannot be decrypted with the current key');
      throw new ServiceUnavailableException('A verificação em duas etapas do hub precisa ser reconfigurada');
    }
  }

  private cookies(sealed: string): string[] {
    const parsed: unknown = JSON.parse(this.reveal(sealed));
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : [];
  }
}
