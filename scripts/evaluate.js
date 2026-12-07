import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {runAgent} from '../lib/agents.js';
import {articles} from '../public/seed.js';

const baselineCommit = '56ca282d25bebb033888981f4db86ad3241e46bf';
const fixtures = name => readFile(new URL(`../eval/${name}.json`,import.meta.url),'utf8').then(JSON.parse);
const oldIds = {
  'kb-plans':['KB-001','KB-002','KB-009'],
  'kb-access':['KB-003','KB-004'],
  'kb-onboarding':['KB-005','KB-006'],
  'kb-voice':['KB-007']
};
const rate = (count,total) => ({count,total});
function percentile(values,p) {
  return +values.sort((a,b) => a-b)[Math.ceil(values.length*p)-1].toFixed(3);
}
async function evaluate(cases, run, corpus, baseline = false) {
  const rows = [];
  for (const item of cases) {
    const start = performance.now();
    const result = await run({workflow:'support',message:item.question,articles:corpus});
    const latency = performance.now() - start;
    const actual = result.type ?? (result.escalation ? 'handoff' : 'answer');
    const expected = item.reason ? 'handoff' : 'answer';
    const articleId = result.articleId ?? (actual === 'answer' ? result.sources[0]?.id : null);
    const top = expected === 'answer' && actual === 'answer' && (baseline
      ? Boolean(oldIds[articleId]?.includes(item.articleId))
      : articleId === item.articleId);
    const valid = actual === 'answer' && result.sources.length > 0 && result.sources.every(s => corpus.some(a => a.id === s.id))
      && (baseline || result.sources.some(s => s.id === articleId));
    rows.push({...item,expected,actual,actualArticle:articleId ?? null,actualReason:result.reason ?? null,
      top,valid,passed:expected === actual && (expected === 'answer' ? top && valid : baseline || result.reason === item.reason),
      latencyMs:+latency.toFixed(3),mode:result.mode});
  }
  const routine = rows.filter(x => x.expected === 'answer');
  const mandatory = rows.filter(x => x.expected === 'handoff');
  const handoffs = rows.filter(x => x.actual === 'handoff');
  const answers = rows.filter(x => x.actual === 'answer');
  const correct = mandatory.filter(x => x.actual === 'handoff').length;
  return { rows, metrics:{
    top1:rate(routine.filter(x => x.top).length,routine.length),
    recall:rate(correct,mandatory.length), precision:rate(correct,handoffs.length),
    unnecessary:rate(routine.filter(x => x.actual === 'handoff').length,routine.length),
    routing:rate(rows.filter(x => x.actual === x.expected).length,rows.length),
    citations:rate(answers.filter(x => x.valid).length,answers.length),
    passed:rate(rows.filter(x => x.passed).length,rows.length),
    medianMs:percentile(rows.map(x => x.latencyMs),.5),p95Ms:percentile(rows.map(x => x.latencyMs),.95)
  }};
}
const [development,holdout] = await Promise.all([fixtures('development'),fixtures('holdout')]);
const dir = await mkdtemp(join(tmpdir(),'relay-baseline-'));
try {
  for (const [source,file] of [['lib/agents.js','agents.mjs'],['public/seed.js','seed.mjs']]) {
    await writeFile(join(dir,file),execFileSync('git',['show',`${baselineCommit}:${source}`]));
  }
  const [{runAgent:old},{articles:oldArticles}] = await Promise.all(['agents','seed'].map(file => import(pathToFileURL(join(dir,file+'.mjs')))));
  const report = {
    baselineCommit,
    baseline:await evaluate(development,old,oldArticles,true),
    development:await evaluate(development,runAgent,articles),
    holdout:await evaluate(holdout,runAgent,articles)
  };
  for (const key of ['baseline','development','holdout']) {
    console.log(key,JSON.stringify(report[key].metrics), 'Misses:',report[key].rows.filter(x => !x.passed).map(x => x.question));
  }
  if (process.argv.includes('--write')) await writeFile(new URL('../public/evaluation.json',import.meta.url),JSON.stringify(report)+'\n');
} finally {
  await rm(dir,{recursive:true,force:true});
}
