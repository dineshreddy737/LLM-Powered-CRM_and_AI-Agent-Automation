import { assist,validAssist } from '../lib/assist.js';
import { runAgent } from '../lib/agents.js';
import { articles as defaults } from '../public/seed.js';

import { authConfig, cookieAuthorization, sameOrigin } from '../lib/session.js';

const error = (res, status, message) => res.status(status).json({ error: message });
const sized = (value, size) => typeof value === 'string' && value.trim().length > 0 && value.length <= size;
const articleId = /^[a-zA-Z0-9_-]{1,100}$/;
const validArticle = a => a && typeof a.id === 'string' && articleId.test(a.id) && sized(a.title,100) && sized(a.text,3000)
  && (a.category === undefined || sized(a.category,60))
  && (a.internal === undefined || typeof a.internal === 'boolean')
  && (a.tags === undefined || Array.isArray(a.tags) && a.tags.length <= 15 && a.tags.every(tag => sized(tag,60)));
const demoWindow = new Map();
function demoQuota(ip, now = Date.now()) {
  if (demoWindow.size >= 1000) for (const [key, slot] of demoWindow) if (slot.until <= now) demoWindow.delete(key);
  if (!demoWindow.has(ip) && demoWindow.size >= 1000) return false;
  const current = demoWindow.get(ip);
  const slot = current?.until > now ? current : { until:now+60000,count:0 };
  demoWindow.set(ip,slot);
  return ++slot.count <= 60;
}
const bounded = (x, limit) => Number.isFinite(x) && x >= 0 && x <= limit;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const config = authConfig();
  const connected = Boolean(config);
  if (req.method === 'GET') return res.status(200).json({
    storage: connected ? 'supabase' : 'browser',
    model: connected && process.env.OPENAI_API_KEY ? 'openai' : 'rules',
    auth: connected
  });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return error(res, 405, 'Method not allowed.');
  }
  let body = req.body;
  try {
    const raw = typeof body === 'string' ? body : JSON.stringify(body ?? {});
    if (Buffer.byteLength(raw) > 140000) return error(res, 413, 'Request is too large.');
    body = JSON.parse(raw);
  } catch {
    return error(res, 400, 'Expected a JSON object.');
  }
  const { workflow, message, metrics, articles = defaults, history = [], kind, facts } = body ?? {};
  if (!['support','coach','assist'].includes(workflow) || (workflow === 'support' && !sized(message, 2000))) {
    return error(res, 400, 'Choose a valid workflow and enter a message of up to 2,000 characters.');
  }
  if (workflow === 'assist' && !validAssist(kind,facts)) return error(res,400,'Invalid CRM workflow data.');
  if (workflow === 'coach' && (!metrics || !bounded(metrics.handled, 100000) || !bounded(metrics.resolved, metrics.handled)
      || !bounded(metrics.csat, 100) || !bounded(metrics.response, 1440))) return error(res, 400, 'Enter valid performance metrics.');
  if (!Array.isArray(articles) || articles.length > 30 || !articles.every(validArticle) || new Set(articles.map(a => a.id)).size !== articles.length
      || !Array.isArray(history) || history.length > 6 || !history.every(m => m && ['user','agent'].includes(m.role) && sized(m.text,2000))) {
    return error(res, 400, 'Invalid knowledge articles or conversation history.');
  }
  if (!connected && !demoQuota(req.headers?.['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'local')) return error(res,429,'Too many requests. Try again in a minute.');
  if (connected) {
    const {url,key} = config;
    const bearer = req.headers.authorization;
    const authorization = bearer || cookieAuthorization(req);
    if (!bearer && authorization && !sameOrigin(req)) return error(res,403,'Open the workspace on its own site to run this workflow.');
    if (!authorization?.startsWith('Bearer ')) return error(res, 401, 'Sign in before using this workspace.');
    try {
      const identity = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization }, signal: AbortSignal.timeout(3000) });
      if (identity.status === 401 || identity.status === 403) return error(res, 401, 'Your session expired. Sign in again.');
      if (!identity.ok) return error(res, 503, 'Authentication is temporarily unavailable.');
      if (process.env.OPENAI_API_KEY) {
        const quota = await fetch(`${url}/rest/v1/rpc/take_ai_slot`, {
          method: 'POST', headers: { apikey: key, authorization, 'Content-Type': 'application/json' },
          body: '{}', signal: AbortSignal.timeout(3000)
        });
        if (!quota.ok) return error(res, 503, 'AI rate limits are temporarily unavailable.');
        if (await quota.json() !== true) return error(res, 429, 'AI request limit reached. Try again in a minute.');
      }
    } catch {
      return error(res, 503, 'Workspace services are temporarily unavailable.');
    }
  }
  const live = connected && Boolean(process.env.OPENAI_API_KEY);
  return res.status(200).json(await (workflow === 'assist' ? assist(kind,facts,live) : runAgent({workflow,message,articles,metrics},live)));
}
