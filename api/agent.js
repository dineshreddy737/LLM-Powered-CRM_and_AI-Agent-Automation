import { runAgent } from '../lib/agents.js';
import { articles as defaults } from '../public/seed.js';

const config = () => ({
  url: process.env.SUPABASE_URL?.replace(/\/$/, ''),
  key: process.env.SUPABASE_PUBLISHABLE_KEY
});
const error = (res, status, message) => res.status(status).json({ error: message });
const sized = (value, size) => typeof value === 'string' && value.trim().length > 0 && value.length <= size;
const bounded = (x, limit) => Number.isFinite(x) && x >= 0 && x <= limit;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { url, key } = config();
  const connected = Boolean(url && key);
  if (req.method === 'GET') return res.status(200).json({
    storage: connected ? 'supabase' : 'browser',
    model: connected && process.env.OPENAI_API_KEY ? 'openai' : 'rules',
    auth: connected ? { url, key } : null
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
  const { workflow, message, metrics, articles = defaults, history = [] } = body ?? {};
  if (!['support','coach'].includes(workflow) || (workflow === 'support' && !sized(message, 2000))) {
    return error(res, 400, 'Choose a valid workflow and enter a message of up to 2,000 characters.');
  }
  if (workflow === 'coach' && (!metrics || !bounded(metrics.handled, 100000) || !bounded(metrics.resolved, metrics.handled)
      || !bounded(metrics.csat, 100) || !bounded(metrics.response, 1440))) return error(res, 400, 'Enter valid performance metrics.');
  if (!Array.isArray(articles) || articles.length > 30 || !articles.every(a => a && sized(a.id,100) && sized(a.title,100) && sized(a.text,3000))
      || !Array.isArray(history) || history.length > 6 || !history.every(m => m && ['user','agent'].includes(m.role) && sized(m.text,2000))) {
    return error(res, 400, 'Invalid knowledge articles or conversation history.');
  }
  if (connected) {
    const authorization = req.headers.authorization;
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
  return res.status(200).json(await runAgent({ workflow, message, articles, history, metrics }, connected && Boolean(process.env.OPENAI_API_KEY)));
}
