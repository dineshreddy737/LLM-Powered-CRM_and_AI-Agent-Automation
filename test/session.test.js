import test from 'node:test';
import assert from 'node:assert/strict';
import session from '../api/session.js';
import workspace from '../api/workspace.js';
import {assist,validAssist} from '../lib/assist.js';

function credentials(t) {
  const settings = {SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'publishable-test-key'};
  for (const [key,value] of Object.entries(settings)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
  }
}
const req = (method,body,cookie,origin='https://crm.example.test') => ({method,body,headers:{host:'crm.example.test',origin,cookie}});
const res = () => ({headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(b){this.body=b;}});
test('login forwards a password only to Supabase and returns an HttpOnly session cookie',async t => {
  credentials(t);
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.equal(url,'https://auth.example.test/auth/v1/token?grant_type=password');
    assert.equal(JSON.parse(options.body).password,'fixture-password');
    return Response.json({access_token:'fixture.access.token',refresh_token:'unused',expires_in:3600});
  });
  const output = res();
  await session(req('POST',{action:'login',email:'user@example.test',password:'fixture-password'}),output);
  assert.equal(output.code,200);
  assert.deepEqual(output.body,{authenticated:true});
  assert.match(output.headers['Set-Cookie'],/HttpOnly; SameSite=Strict; Max-Age=3600; Secure/);
});
test('cross-origin session and storage changes never reach the provider',async t => {
  credentials(t);
  const provider = t.mock.method(globalThis,'fetch',()=> {throw new Error('unexpected');});
  for (const handler of [session,workspace]) {
    const output = res();
    await handler(req('POST',{},'relay_session=fixture.access.token','https://other.example.test'),output);
    assert.equal(output.code,403);
  }
  assert.equal(provider.mock.callCount(),0);
});
test('private reads require the session and writes preserve optimistic revision checks',async t => {
  credentials(t);
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.match(url,/revision=eq\.4$/);
    assert.equal(opts.headers.authorization,'Bearer fixture.access.token');
    assert.equal(JSON.parse(opts.body).revision,5);
    return Response.json([]);
  });
  const anonymous = res();
  await workspace(req('GET'),anonymous);
  assert.equal(anonymous.code,401);
  const stale = res();
  const data = {people:[],tickets:[],onboarding:[],articles:[],runs:[]};
  await workspace(req('POST',{data,revision:4},'relay_session=fixture.access.token'),stale);
  assert.equal(stale.code,409);
});
test('logout expires the session cookie and revokes the current provider session',async t => {
  credentials(t);
  const provider = t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.match(url,/logout\?scope=local$/);
    assert.equal(opts.headers.authorization,'Bearer fixture.access.token');
    return new Response(null,{status:204});
  });
  const output = res();
  await session(req('POST',{action:'logout'},'relay_session=fixture.access.token'),output);
  assert.match(output.headers['Set-Cookie'],/Max-Age=0/);
  assert.equal(provider.mock.callCount(),1);
});
test('CRM assistants accept scoped facts, run with configured inference, and label fallback',async t => {
  let respond = true;
  t.mock.method(globalThis,'fetch',async () => respond ? Response.json({choices:[{message:{content:'Review the current checklist.'}}]}) : new Response(null,{status:503}));
  for (const [kind,facts] of [
    ['overview',{conversations:5,pending:1,resolved:2}],
    ['review',{reason:'refund_review',priority:'Normal',status:'Open'}],
    ['onboarding',{type:'Client',remaining:['Set up workspace']}],
    ['knowledge',{title:'Invoices',text:'Use Billing Settings.'}]
  ]) {
    assert.equal(validAssist(kind,facts),true);
    assert.equal(validAssist(kind,{...facts,customerEmail:'person@example.test'}),false);
    assert.equal((await assist(kind,facts,true)).mode,'openai');
    assert.equal((await assist(kind,facts,false)).mode,'rules');
  }
  respond = false;
  const result = await assist('onboarding',{type:'Client',remaining:['Set up workspace']},true);
  assert.equal(result.mode,'fallback');
  assert.equal(result.fallbackReason,'provider_unavailable');
});
