import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(API_ROOT, '../..');
const DIST = resolve(API_ROOT, 'dist');

const USAGE = `
Dispara o e-mail real de assinatura confirmada usando o MailService configurado.

  npm --prefix apps/api run mail:test -- destino@exemplo.com
  npm --prefix apps/api run mail:test -- destino@exemplo.com --driver=resend --plan=YEARLY

Flags:
  --driver=resend|smtp|log   sobrepoe MAIL_DRIVER so nesta execucao
  --plan=<CODE>              plano usado no corpo (padrao: o primeiro pago do catalogo)
  --name=<nome>              primeiro nome do destinatario
  --reference=<LG-XXXXXX>    referencia da cobranca no comprovante
  --dry                      monta o e-mail e imprime o resumo sem enviar

Em producao, rode com as variaveis reais injetadas (railway run ...) ou dentro do
container, onde dist/ ja existe. Localmente use "mail:test:build" para compilar antes.
`;

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      flags[key] = value ?? 'true';
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function fail(message) {
  console.error(`\n[mail:test] ${message}`);
  process.exitCode = 1;
}

function loadEnvFiles() {
  for (const file of [resolve(API_ROOT, '.env'), resolve(REPO_ROOT, '.env')]) {
    if (existsSync(file)) loadDotenv({ path: file, override: false, quiet: true });
  }
}

async function importDist(relative) {
  const file = resolve(DIST, relative);
  if (!existsSync(file)) {
    throw new Error(
      `dist/${relative} nao existe. Compile antes com "npm --prefix apps/api run build" ` +
        `ou rode "npm --prefix apps/api run mail:test:build".`,
    );
  }
  return import(pathToFileURL(file).href);
}

function resolveEnv(validateEnv) {
  try {
    return { env: validateEnv(process.env), complete: true };
  } catch (error) {
    const filled = {
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://mail-test:mail-test@127.0.0.1:5432/mail-test',
      JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
      ...process.env,
      DEV_AUTH_ENABLED: 'false',
    };
    if (process.env.NODE_ENV === 'production') filled.NODE_ENV = 'development';
    return { env: validateEnv(filled), complete: false, reason: error.message };
  }
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (flags.help || flags.h) {
    console.log(USAGE);
    return;
  }

  const to = positional[0];
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    console.log(USAGE);
    fail('informe um destinatario valido como primeiro argumento.');
    return;
  }

  loadEnvFiles();
  if (flags.driver) process.env.MAIL_DRIVER = flags.driver;

  const { validateEnv } = await importDist('config/env.js');
  const { MailService, buildMailEnvelope } = await importDist('mail/mail.service.js');
  const { buildWelcomeMail } = await importDist('mail/templates/welcome.js');
  const { planCatalog, formatBrl } = await importDist('billing/plans.js');

  const resolved = resolveEnv(validateEnv);
  if (!resolved.complete) {
    console.warn(
      `[mail:test] variaveis fora do bloco de e-mail estao incompletas (${resolved.reason}); ` +
        'seguindo com valores de preenchimento apenas para montar o MailService.',
    );
  }
  const env = resolved.env;

  const catalog = planCatalog({ trialDays: env.trialDays, referralRewardCents: env.referral.rewardCents });
  const plan =
    catalog.find((candidate) => candidate.code === flags.plan) ??
    catalog.find((candidate) => candidate.priceCents > 0) ??
    catalog[0];
  if (!plan) {
    fail('o catalogo de planos esta vazio.');
    return;
  }

  const now = new Date();
  const reference = flags.reference ?? `LG-TESTE${randomBytes(2).toString('hex').toUpperCase()}`;
  const mail = {
    ...buildWelcomeMail({
      to,
      firstName: flags.name ?? 'Luis',
      planName: plan.name,
      planPeriodLabel: plan.periodLabel,
      amountCents: plan.priceCents,
      renewsAt: new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000),
      pageUrl: `${env.publicUrl}/teste`,
      dashboardUrl: `${env.publicUrl}/app`,
      receipt: {
        reference,
        payerName: flags.payer ?? 'Teste de Entrega',
        bank: env.pix.bank,
        paidAt: now,
        document: '12345678909',
      },
    }),
    reference,
  };

  const envelope = buildMailEnvelope(mail, env.mail);
  console.log('[mail:test] driver   ', env.mail.driver);
  console.log('[mail:test] from     ', envelope.from);
  console.log('[mail:test] reply-to ', envelope.replyTo ?? '(nenhum)');
  console.log('[mail:test] headers  ', envelope.headers ?? '(nenhum)');
  console.log('[mail:test] to       ', envelope.to);
  console.log('[mail:test] subject  ', envelope.subject);
  console.log('[mail:test] plano    ', `${plan.code} · ${formatBrl(plan.priceCents)}`);
  console.log('[mail:test] html     ', `${mail.html.length} bytes`);

  if (flags.dry === 'true') {
    console.log('[mail:test] --dry: nada foi enviado.');
    return;
  }

  const sent = await new MailService(env).send(mail);
  if (!sent) {
    fail(`o driver ${env.mail.driver} nao aceitou a mensagem. Veja os logs acima para o motivo.`);
    return;
  }
  console.log(`\n[mail:test] enviado via ${env.mail.driver} para ${to} (ref=${reference}).`);
}

main().catch((error) => {
  fail(error.message);
});
