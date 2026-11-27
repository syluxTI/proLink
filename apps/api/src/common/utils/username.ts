export const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/;

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'apps',
  'assets',
  'auth',
  'login',
  'logout',
  'entrar',
  'sair',
  'cadastro',
  'conta',
  'painel',
  'comecar',
  '404',
  'docs',
  'blog',
  'status',
  'signup',
  'register',
  'me',
  'p',
  'u',
  'user',
  'users',
  'profile',
  'profiles',
  'settings',
  'dashboard',
  'health',
  'static',
  'public',
  'root',
  'support',
  'help',
  'about',
  'terms',
  'privacy',
  'lync',
  'loopgate',
  'www',
  'mail',
  'null',
  'undefined',
]);

export function normalizeUsername(input: string): string {
  const value = input.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(value)) {
    throw new Error('Username must have 3-30 characters using letters, numbers, ".", "_" or "-"');
  }
  if (/[._-]{2,}/.test(value)) {
    throw new Error('Username cannot contain consecutive separators');
  }
  if (RESERVED_USERNAMES.has(value)) {
    throw new Error('This username is reserved');
  }
  return value;
}
