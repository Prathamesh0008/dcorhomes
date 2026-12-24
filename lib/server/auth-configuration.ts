import 'server-only';
import { mongoConfigured } from './mongodb';

const productionEmailOrigin = 'https://www.dcorhome.com';
const localHosts = ['localhost', '127.0.0.1', '[::1]'];

export function authConfiguration() {
  const issues: string[] = [];
  const setting = process.env.BETTER_AUTH_URL === undefined ? 'SITE_URL' : 'BETTER_AUTH_URL';
  let origin: string | null = null;
  try {
    const url = new URL(process.env[setting] || '');
    const local = localHosts.includes(url.hostname);
    const localHttp = url.protocol === 'http:' && local &&
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_LOCAL_HTTP === 'true');
    if (!url.username && !url.password && url.pathname === '/' && !url.search && !url.hash &&
      (url.protocol === 'https:' || localHttp)) origin = url.origin;
  } catch { /* Report the invalid setting by name below. */ }
  if (!origin) issues.push(setting);
  if (!mongoConfigured()) issues.push('MONGODB_URI/MONGODB_DB');
  if ((process.env.BETTER_AUTH_SECRET?.trim().length || 0) < 32) issues.push('BETTER_AUTH_SECRET');
  return { origin, issues };
}

export function emailLinkOrigin() {
  for (const value of [process.env.BETTER_AUTH_URL, process.env.SITE_URL]) {
    try {
      const url = new URL(value || '');
      const publicDomain = ['www.dcorhome.com', 'dcorhome.com'].includes(url.hostname.toLowerCase());
      if (publicDomain && url.protocol === 'https:' &&
          !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) {
        return productionEmailOrigin;
      }
    } catch { /* Try the other configured URL before using the production domain. */ }
  }
  // Local authentication URLs must never appear in public email links.
  return productionEmailOrigin;
}

// Emit setting names only, never secret values.
export function authConfigurationIssues() {
  return authConfiguration().issues;
}
