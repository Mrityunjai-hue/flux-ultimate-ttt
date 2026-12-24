/**
 * FLUX — Multiplayer endpoint configuration.
 * Deploy /cloudflare with `npx wrangler deploy`, then set DEFAULT_WS_URL below
 * (or set it from the Lobby's Server Settings / window.FLUX_WS_URL).
 */

export const DEFAULT_WS_URL = 'https://flux-multiplayer.flux-mj.workers.dev';

export function getWsUrl() {
  if (typeof window !== 'undefined' && window.FLUX_WS_URL) {
    return String(window.FLUX_WS_URL).replace(/\/+$/, '');
  }
  try {
    const saved = localStorage.getItem('flux-ws-url');
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore storage errors
  }
  return DEFAULT_WS_URL;
}

export function setWsUrl(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem('flux-ws-url', clean);
    else localStorage.removeItem('flux-ws-url');
  } catch {
    // ignore storage errors
  }
  return clean;
}
