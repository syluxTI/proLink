import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(API_ROOT, '../..');
const DIST = resolve(API_ROOT, 'dist');

const USAGE = `
Promove ou rebaixa uma conta entre USER e ADMIN, sem SQL na mao.

  npm --prefix apps/api run admin -- alguem@exemplo.com
  npm --prefix apps/api run admin -- alguem@exemplo.com --demote
  npm --prefix apps/api run admin -- --list

Flags:
  --demote   devolve a conta para USER
  --list     mostra quem ja e ADMIN e sai
  --dry      diz o que faria, sem gravar

Em producao, rode dentro do container (railway ssh -s api) ou com
"railway run", para que DATABASE_URL seja a real.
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

function loadEnvFiles() {
  for (const file of [resolve(API_ROOT, '.env'), resolve(REPO_ROOT, '.env')]) {
    if (existsSync(file)) loadDotenv({ path: file, override: false, quiet: true });
  }
}

async function importDist(relative) {
  const file = resolve(DIST, relative);
  if (!existsSync(file)) {
    throw new Error(`dist/${relative} nao existe. Compile antes com "npm --prefix apps/api run build".`);
  }
  return import(pathToFileURL(file).href);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    console.log(USAGE);
    return;
  }
  loadEnvFiles();

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL nao esta definida.');
  }

  const { PrismaClient } = await importDist('generated/prisma/client.js');
  const prisma = new PrismaClient();

  try {
    if (flags.list) {
      const admins = await prisma.user.findMany({
        where: { role: 'ADMIN', deletedAt: null },
        select: { email: true, name: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!admins.length) {
        console.log('[admin] nenhuma conta ADMIN ativa.');
        return;
      }
      console.log(`[admin] ${admins.length} conta(s) ADMIN:`);
      for (const a of admins) console.log(`  ${a.email}${a.name ? ` (${a.name})` : ''}`);
      return;
    }

    const email = (positional[0] ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      console.log(USAGE);
      throw new Error('informe o e-mail da conta.');
    }

    const user = await prisma.user.findFirst({
      where: { email, deletedAt: null },
      select: { id: true, email: true, name: true, role: true },
    });
    if (!user) throw new Error(`nenhuma conta ativa com o e-mail ${email}.`);

    const target = flags.demote ? 'USER' : 'ADMIN';
    if (user.role === target) {
      console.log(`[admin] ${user.email} ja esta como ${target}. Nada a fazer.`);
      return;
    }

    if (flags.dry) {
      console.log(`[admin] (dry) ${user.email}: ${user.role} -> ${target}`);
      return;
    }

    await prisma.user.update({ where: { id: user.id }, data: { role: target } });
    console.log(`[admin] ${user.email}: ${user.role} -> ${target}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`\n[admin] ${error.message}`);
  process.exitCode = 1;
});
