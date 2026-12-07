import {authConfig,cookieAuthorization,sameOrigin,sessionCookie,supabase} from '../lib/session.js';

const fail = (res,status,error) => res.status(status).json({error});
export default async function session(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow','POST');
    return fail(res,405,'Method not allowed.');
  }
  if (!sameOrigin(req)) return fail(res,403,'Open the workspace on its own site to sign in.');
  const cfg = authConfig();
  if (!cfg) return fail(res,503,'Private sign-in is not configured for this deployment.');
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (body?.action === 'logout') {
      res.setHeader('Set-Cookie',sessionCookie(req));
      const authorization = cookieAuthorization(req);
      if (authorization) await supabase(cfg,'/auth/v1/logout?scope=local',{method:'POST',authorization}).catch(() => {});
      return res.status(200).json({authenticated:false});
    }
    const {email,password} = body ?? {};
    if (body?.action !== 'login' || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || typeof password !== 'string' || !password.length || password.length > 1024) return fail(res,400,'Enter a valid email and password.');
    const upstream = await supabase(cfg,'/auth/v1/token?grant_type=password',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})
    });
    if (upstream.status === 429) return fail(res,429,'Too many sign-in attempts. Try again later.');
    if (upstream.status >= 500) return fail(res,503,'Sign-in is temporarily unavailable.');
    if (!upstream.ok) return fail(res,401,'Sign-in failed. Check your credentials or contact your administrator.');
    const {access_token:token,expires_in:expires} = await upstream.json();
    if (typeof token !== 'string' || !/^[\w.-]+$/.test(token) || !Number.isSafeInteger(expires) || expires < 1) {
      return fail(res,503,'Sign-in is temporarily unavailable.');
    }
    res.setHeader('Set-Cookie',sessionCookie(req,token,Math.min(expires,3600)));
    return res.status(200).json({authenticated:true});
  } catch (error) {
    return error instanceof SyntaxError ? fail(res,400,'Expected valid JSON.') : fail(res,503,'Sign-in is temporarily unavailable.');
  }
}
