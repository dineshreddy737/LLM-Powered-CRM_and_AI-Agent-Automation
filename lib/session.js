export function authConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? {url,key} : null;
}

const cookieName = 'relay_session';
export function cookieAuthorization(req) {
  const entry = req.headers?.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='));
  const token = entry?.slice(cookieName.length + 1);
  return token && /^[\w.-]+$/.test(token) ? `Bearer ${token}` : null;
}

export function sessionCookie(req, token = '', seconds = 0) {
  const local = !process.env.VERCEL && !req.socket?.encrypted && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? '');
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${local ? '' : '; Secure'}`;
}

export function sameOrigin(req) {
  const {origin,host} = req.headers;
  if (!origin || !host) return false;
  try {
    const from = new URL(origin);
    return from.host === host && (from.protocol === 'https:' ||
      (!process.env.VERCEL && ['localhost','127.0.0.1','[::1]'].includes(from.hostname) && from.protocol === 'http:'));
  } catch { return false; }
}

export function supabase(cfg,path,{authorization,...options} = {}) {
  return fetch(cfg.url + path,{
    ...options,signal:AbortSignal.timeout(4500),
    headers:{...options.headers,apikey:cfg.key,...(authorization && {authorization})}
  });
}
