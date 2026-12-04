import test from 'node:test';
import assert from 'node:assert/strict';
import { articles } from '../public/seed.js';
import { retrieve, runAgent } from '../lib/agents.js';
import handler from '../api/agent.js';

test('billing retrieval ranks the relevant policy first', () => {
  assert.equal(retrieve('Where are our invoices?', articles)[0].id, 'kb-plans');
});
test('retrieval can match a section beyond the first chunk', () => {
  const sources = retrieve('warranty', [{id:'1',title:'Guide',text:'generic '.repeat(150) + 'Warranty lasts two years.'}]);
  assert.match(sources[0].text, /two years/);
});
test('demo returns grounded policy and timing', async () => {
  const run = await runAgent({workflow:'support',message:'My invitation expired',articles});
  assert.match(run.answer, /fresh invite/);
  assert.equal(run.sources[0].id,'kb-access');
  assert.equal(run.mode,'rules');
  assert.equal(run.escalation,false);
  assert.ok(run.latencyMs > 0);
});
test('refund and unsupported requests go to a human', async () => {
  for (const message of ['Can I get a refund?', 'Whales on Neptune?', 'I want a human']) {
    const run = await runAgent({workflow:'support',message,articles});
    assert.equal(run.escalation,true);
    assert.match(run.answer, /support team/);
  }
});
test('coaching uses numerical thresholds', async () => {
  const { answer } = await runAgent({workflow:'coach',articles,metrics:{handled:20,resolved:10,csat:82,response:15}});
  assert.match(answer,/50%/);
  assert.match(answer,/82%/);
  assert.match(answer,/15 min/);
});
test('zero handled conversations do not give a percentage', async () => {
  const {answer} = await runAgent({workflow:'coach',articles,metrics:{handled:0,resolved:0,csat:90,response:0}});
  assert.match(answer,/Collect conversation volume/);
  assert.doesNotMatch(answer,/NaN/);
});
test('REST handler rejects inconsistent metrics and malformed article data', async () => {
  for (const body of [
    {workflow:'coach',metrics:{handled:2,resolved:4,csat:88,response:3}},
    {workflow:'support',message:'Billing',articles:[null]},
    {workflow:'support',message:'   '}
  ]) {
    const res = {setHeader(){}, status(code){this.code=code; return this;}, json(data){this.data=data;}};
    await handler({method:'POST',body},res);
    assert.equal(res.code,400);
    assert.ok(res.data.error);
  }
});
