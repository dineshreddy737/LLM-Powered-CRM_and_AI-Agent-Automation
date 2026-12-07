import {authConfig,cookieAuthorization,sameOrigin,sessionCookie,supabase} from '../lib/session.js';

const fail = (res,status,error) => res.status(status).json({error});
const collections = ['people','tickets','onboarding','articles','runs'];
const valid = data => data && collections.every(key => Array.isArray(data[key]));
export default async function workspace(req,res) {
  res.setHeader('Cache-Control','no-store');
  const cfg = authConfig();
  if (!cfg) return fail(res,503,'Private workspace storage is not configured.');
  if (!['GET','POST'].includes(req.method)) {
    res.setHeader('Allow','GET, POST');
    return fail(res,405,'Method not allowed.');
  }
  if (req.method === 'POST' && !sameOrigin(req)) return fail(res,403,'Open the workspace on its own site to save changes.');
  const authorization = cookieAuthorization(req);
  if (!authorization) return fail(res,401,'Sign in to open your workspace.');
  try {
    let query = '?select=data,revision';
    const options = {authorization};
    if (req.method === 'POST') {
      const {revision,data} = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) ?? {};
      if (!valid(data) || (revision !== null && (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647))) {
        return fail(res,400,'Workspace data is invalid.');
      }
      options.method = revision === null ? 'POST' : 'PATCH';
      if (revision !== null) query += `&revision=eq.${revision}`;
      options.headers = {'Content-Type':'application/json',Prefer:'return=representation'};
      options.body = JSON.stringify({data,revision:(revision ?? -1)+1});
      if (Buffer.byteLength(options.body) > 950000) return fail(res,413,'Workspace storage limit reached.');
    }
    const upstream = await supabase(cfg,'/rest/v1/workspaces' + query,options);
    if (upstream.status === 401 || upstream.status === 403) {
      res.setHeader('Set-Cookie',sessionCookie(req));
      return fail(res,401,'Your session expired. Sign in again.');
    }
    if (upstream.status === 409) return fail(res,409,'Another tab saved changes. Try again.');
    if (!upstream.ok) return fail(res,503,'Workspace storage is temporarily unavailable.');
    const rows = await upstream.json();
    if (req.method === 'POST' && !rows.length) return fail(res,409,'Another tab saved changes. Try again.');
    return res.status(200).json(rows[0] ?? {data:null,revision:null});
  } catch (error) {
    return error instanceof SyntaxError ? fail(res,400,'Expected valid JSON.') : fail(res,503,'Workspace storage is temporarily unavailable.');
  }
}
