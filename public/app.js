import { queueTicket, reviewAction, reasons } from './handoff.js';
import { sample, emptyWorkspace, checklists, articles as catalog } from './seed.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => crypto.randomUUID();
const initials = name => escape(name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase());
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const storageKey = 'relay-demo-v1';
const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chat:'<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.2-4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 10h8M8 14h5"/>',
  team:'<circle cx="9" cy="8" r="3"/><path d="M2 19v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M17 5a3 3 0 0 1 0 6m2 2a4 4 0 0 1 3 4v2"/>',
  check:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  book:'<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
  activity:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>'
};
function icon(name) { return `<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24">${icons[name]}</svg></span>`; }
for (const link of document.querySelectorAll('[data-icon]')) link.insertAdjacentHTML('afterbegin',icon(link.dataset.icon));
const pages = { overview:'Overview', inbox:'AI support chat', review:'Human review', team:'Team performance', onboarding:'Onboarding', knowledge:'Knowledge base', evaluation:'AI evaluation', settings:'Settings' };
let demoSnapshot;
let cfg, session, demo = false, state, revision, selected, coaching, busy = false, notice, report, reportError, query = '', selectedReview;
const scenario = {
  invoice:{title:'Download an invoice', label:'Routine question', question:'Where can I download my invoices?'},
  compromise:{title:'Suspected compromise',label:'Sensitive request',question:'Our workspace was taken over. I need help changing the password.'},
  shipping:{title:'International shipping',label:'Unsupported question',question:'Can Relay CRM arrange international shipping for physical products?'}
};
const date = value => value ? escape(new Date(value).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})) : 'Date unavailable';
const ratio = (n,d) => d ? Math.round(n/d*100) + '%' : '—';
const routeArticle = id => '#knowledge/' + encodeURIComponent(id);
const theme = value => { document.documentElement.dataset.theme = value; localStorage.setItem('relay-theme',value); };
theme(localStorage.getItem('relay-theme') || 'system');

function upgrade(workspace) {
  if (!workspace.catalogVersion) {
    const existing = new Set(workspace.articles.map(a => a.id));
    for (const article of workspace.articles) {
      if (['kb-plans','kb-onboarding','kb-access','kb-voice','kb-escalate'].includes(article.id)) article.internal = true;
    }
    workspace.articles.push(...catalog.filter(a => !existing.has(a.id)).map(a => structuredClone(a)));
    workspace.catalogVersion = 2;
  }
  for (const ticket of workspace.tickets) {
    if (ticket.status === 'Escalated' && !ticket.review) {
      queueTicket(ticket,'manual',ticket.messages.find(m => m.role === 'user')?.text || ticket.subject,ticket.createdAt ?? null);
    }
  }
  return workspace;
}

async function json(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'The request failed.'),{status:response.status});
  return result;
}
const post = body => ({method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(notice);
  notice = setTimeout(() => node.hidden = true, 5600);
}

async function load() {
  const workspace = await json('/api/workspace');
  state = upgrade(workspace.data ?? emptyWorkspace());
  revision = workspace.revision;
  session = true;
}
function enterDemo() {
  demo = true;
  demoSnapshot = localStorage.getItem(storageKey);
  state = upgrade(read(storageKey,sample()));
  sessionStorage.setItem('relay-demo','true');
  render();
}
function closeWorkspace() {
  session = demo = false;
  sessionStorage.removeItem('relay-demo');
  state = selected = selectedReview = coaching = null;
  assistance.clear();
  render();
}
async function save(next) {
  if (!cfg.auth) {
    const write = () => {
      const current = localStorage.getItem(storageKey);
      if (current !== demoSnapshot) {
        demoSnapshot = current;
        state = upgrade(read(storageKey,sample()));
        render();
        throw new Error('Another tab saved changes. The latest version was loaded. Try again.');
      }
      const serialized = JSON.stringify(next);
      localStorage.setItem(storageKey,serialized);
      demoSnapshot = serialized;
    };
    if (navigator.locks) await navigator.locks.request(storageKey,write);
    else write();
  } else {
    try {
      const saved = await json('/api/workspace',post({data:next,revision}));
      revision = saved.revision;
    } catch (error) {
      if (error.status === 409) { await load(); render(); }
      throw error;
    }
  }
  state = next;
}

function page() { const name = location.hash.slice(1).split('/')[0]; return Object.hasOwn(pages,name) ? name : 'overview'; }
const badge = (value, warn = false) => `<span class="pill${warn ? ' warn' : ''}">${escape(value)}</span>`;
const head = (title, description, action = '') => `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
const button = (label, action, id = '', primary = false) => `<button type="button" class="${primary ? 'primary' : ''}" data-action="${action}" data-id="${escape(id)}">${label}</button>`;
const empty = text => `<p class="empty">${text}</p>`;
const metric = (label, value, detail, glyph) => `<div class="metric"><span class="metric-icon">${icon(glyph)}</span><div class="muted">${label}</div><strong>${value}</strong><small>${detail}</small></div>`;
const latestCoaching = () => coaching ?? state.people.find(p => p.coaching)?.coaching;
const status = ticket => badge(ticket.status, ticket.status === 'Escalated');
const sourceList = sources => sources?.length ? `<div class="sources">Sources ${sources.map(s => `<a href="${escape(routeArticle(s.id))}">${escape(s.id)} · ${escape(s.title)}</a>`).join(' ' )}</div>` : '';
function messageList(t) {
  return `<div class="messages" role="log" aria-label="Conversation messages">${t.messages.map(m => `<div class="message ${m.role === 'agent' ? 'agent' : m.role === 'staff' ? 'staff' : ''}"><div class="message-meta"><strong>${m.role === 'agent' ? 'Relay AI' : m.role === 'staff' ? 'Support reviewer' : escape(t.name)}</strong><small>${date(m.at)}${m.mode ? ' · ' + escape(m.mode === 'fallback' ? 'Rules fallback' : m.mode === 'openai' ? 'OpenAI' : 'Rules') : ''}</small></div>${escape(m.text)}${m.mode === 'fallback' ? '<p class="sources">The model response could not be verified. Showing the relevant help article.</p>' : ''}${sourceList(m.sources)}</div>`).join('') || empty('No messages yet.')}</div>`;
}
function demos() {
  return `<section class="panel demo-section"><div class="section-head"><div><h2>Try a support scenario</h2><p class="muted">Each scenario opens a new fictional conversation.</p></div></div><div class="demo-grid">${Object.entries(scenario).map(([id,x]) => `<button type="button" class="demo-card" data-action="scenario" data-id="${id}"><small>${x.label}</small><strong>${x.title}</strong><span>${x.question}</span></button>`).join('')}</div></section>`;
}

function overview() {
  const active = state.onboarding.filter(item => item.done.length < checklists[item.type].length);
  const reviews = state.tickets.filter(t => t.review);
  const answers = state.tickets.filter(t => !t.review && t.status === 'Resolved' && t.messages.some(m => m.type === 'answer') && !t.messages.some(m => m.role === 'staff'));
  const runs = state.runs.filter(x => x.workflow === 'Support');
  const answered = runs.filter(x => !x.escalation);
  const average = runs.length ? Math.round(runs.reduce((sum,r) => sum+r.latencyMs,0)/runs.length) + ' ms' : '—';
  return `<section class="hero"><div><span class="eyebrow">Support workspace</span><h1>Support operations</h1><p>Answer customer questions, review escalations and track team performance.</p></div><a class="button primary" href="#inbox">Open AI support chat ${icon('arrow')}</a></section>
    <section class="metrics" aria-label="Workspace metrics">${metric('Conversations',state.tickets.length,'All recorded conversations','chat')}${metric('AI-assisted resolutions',answers.length,'Marked resolved with a grounded answer','check')}${metric('Escalated conversations',reviews.length,ratio(reviews.length,state.tickets.length) + ' of conversations','team')}${metric('Open human reviews',reviews.filter(t => t.review.status !== 'Resolved').length,'Awaiting or in review','check')}${metric('Resolved human reviews',reviews.filter(t => t.review.status === 'Resolved').length,'Closed by a reviewer','check')}${metric('Grounded answer rate',ratio(answered.filter(x => x.sources > 0).length,answered.length),'Among recorded support answers','book')}${metric('Average workflow latency',average,'Recent recorded support turns','activity')}</section>
    ${demos()}
    <section class="panel assistant-overview"><h2>Operations assistant</h2>${assistantPanel('overview')}</section><div class="columns"><section class="panel pad"><div class="section-head"><h2>Recent conversations</h2><a href="#inbox">View inbox →</a></div>
    ${state.tickets.slice(0,5).map(t => `<div class="list-row"><span class="avatar">${initials(t.name)}</span><div class="grow"><h3>${escape(t.subject)}</h3><p class="muted">${escape(t.name)} · ${escape(t.channel)}</p></div>${status(t)}</div>`).join('') || empty('No conversations yet.')}</section>
    <section class="panel pad"><div class="section-head"><h2>Onboarding progress</h2><a href="#onboarding">View all →</a></div>
    ${active.slice(0,4).map(o => `<div class="list-row"><div class="grow"><h3>${escape(o.name)}</h3><progress aria-label="${escape(o.name)} progress" value="${o.done.length}" max="${checklists[o.type].length}"></progress><p class="muted">${escape(o.type)} · ${o.done.length} of ${checklists[o.type].length} steps</p></div></div>`).join('') || empty('No onboarding in progress.')}</section></div>`;
}

function inbox() {
  const t = state.tickets.find(ticket => ticket.id === selected) ?? state.tickets[0];
  selected = t?.id;
  return head('AI support chat','Talk to the support agent and inspect the knowledge behind each reply.',button('New conversation','new-ticket','',true)) +
  demos() +
  `<div class="columns equal"><section class="panel pad"><h2>Conversations</h2>
  ${state.tickets.map(ticket => `<button class="ticket" type="button" data-action="select-ticket" data-id="${escape(ticket.id)}" ${ticket.id === selected ? 'aria-current="true"' : ''}><span class="avatar">${initials(ticket.name)}</span><span class="grow"><strong>${escape(ticket.subject)}</strong><br><small>${escape(ticket.name)} · ${escape(ticket.channel)}</small></span>${status(ticket)}</button>`).join('') || empty('Create a conversation to get started.')}</section>
  <section class="panel pad">${t ? `<div class="section-head"><div><h2>${escape(t.subject)}</h2><p class="muted">${escape(t.name)} · ${escape(t.email)}</p></div>${status(t)}</div>
  <div class="actions">${t.review ? button('Open human review','open-review',t.id) : button(t.status === 'Resolved' ? 'Reopen' : 'Mark resolved','ticket-status',t.status === 'Resolved' ? 'Open' : 'Resolved')}${t.status === 'Open' ? button('Send to human review','ticket-status','Escalated') : ''}</div>
  ${messageList(t)}
  ${t.status === 'Open' ? `<form id="chat-form"><label class="field">Customer message<textarea name="message" required maxlength="2000" placeholder="Type a question or dictate with your microphone"></textarea></label><div class="actions"><button class="primary" type="submit">Send to agent</button>${button('Use microphone','dictate')}${button('Read reply aloud','speak')}</div></form>` : empty(t.review ? reasons[t.review.reason] : 'Reopen the conversation to send another message.')}
  ${t.status !== 'Open' && t.messages.some(m => m.role === 'agent') ? button('Read reply aloud','speak') : ''}` : empty('Select a conversation to view its messages.')}</section></div>`;
}
function reviewQueue() {
  const entries = state.tickets.filter(t => t.review);
  const t = entries.find(t => t.id === selectedReview) ?? entries[0];
  const r = t?.review;
  selectedReview = t?.id;
  const label = cfg.auth ? 'Stored privately for the signed-in account' : 'Stored in this browser · fictional demo data';
  return head('Human review',label) + `<div class="columns equal">
    <section class="panel pad"><div class="section-head"><h2>Review tickets</h2>${badge(entries.length + ' tickets')}</div>
      ${entries.map(t => `<button type="button" class="ticket" data-action="open-review" data-id="${escape(t.id)}" ${t.id === selectedReview ? 'aria-current="true"' : ''}><span class="grow"><strong>${escape(t.name)}</strong><br><small>${escape(reasons[t.review.reason])}</small></span>${badge(t.review.status,t.review.priority==='High')}</button>`).join('') || empty('No tickets yet. Run a sensitive or unsupported demo question to create one.')}</section>
    <section class="panel pad">${r ? `<div class="section-head"><div><h2>${escape(t.subject)}</h2><p class="muted">${escape(t.name)} · ${escape(r.id)}</p></div>${badge(r.priority + ' priority',r.priority==='High')}</div>
      <dl class="detail"><dt>Escalation reason</dt><dd>${escape(reasons[r.reason])}</dd><dt>Original question</dt><dd>${escape(r.question)}</dd><dt>Status</dt><dd>${escape(r.status)}</dd><dt>Created</dt><dd>${date(r.createdAt)}</dd><dt>Updated</dt><dd>${date(r.updatedAt)}</dd><dt>Reviewer</dt><dd>${escape(r.reviewer || 'Unassigned')}</dd></dl>
      ${assistantPanel('review',t.id)}<h3>Conversation history</h3>${messageList(t)}
      <h3>Review history</h3><ul class="review-history">${r.actions.map(a => `<li>${escape(a.type)} · ${date(a.at)}${a.by ? ' · ' + escape(a.by) : ''}</li>`).join('')}</ul>
      ${r.notes.map(n => `<p class="review-note"><strong>${escape(n.kind)}</strong> · ${escape(n.by)} · ${date(n.at)}<br>${escape(n.text)}</p>`).join('')}
      <form id="review-form">${r.status === 'Resolved' ? '<button type="submit" name="action" value="Reopen">Reopen ticket</button>' : `<label class="field">Assigned reviewer<input name="reviewer" maxlength="100" value="${escape(r.reviewer)}"></label><label class="field">Reviewer or resolution note<textarea name="note" maxlength="1000"></textarea></label><label class="field">Human reply<textarea name="reply" maxlength="2000"></textarea></label><div class="actions"><button type="submit" name="action" value="Save">Save review</button><button type="submit" class="primary" name="action" value="Resolve">Resolve ticket</button></div>`}</form>` : empty('Select a ticket to review its details.')}</section></div>`;
}

function team() {
  const coaching = latestCoaching();
  return head('Team performance','Record support metrics and generate coaching recommendations for manager review.',button('Add team member','edit-person','',true)) +
  `<section class="panel pad table-wrap"><table><thead><tr><th>Team member</th><th>Handled</th><th>Resolved</th><th>CSAT</th><th>First response</th><th>Actions</th></tr></thead><tbody>${state.people.map(p => `<tr><td><strong>${escape(p.name)}</strong><br><small class="muted">${escape(p.email)}</small></td><td>${escape(p.handled)}</td><td>${escape(p.resolved)}</td><td>${escape(p.csat)}%</td><td>${escape(p.response)} min</td><td><div class="actions">${button('Edit','edit-person',p.id)}${button('Generate coaching','coach',p.id)}</div></td></tr>`).join('')}</tbody></table>${state.people.length ? '' : empty('Add a team member to record performance metrics.')}</section>
  ${coaching ? `<section class="panel pad separated"><h2>Coaching recommendations for ${escape(coaching.name)}</h2><p class="result">${escape(coaching.answer)}</p>${sourceList(coaching.sources)}<p class="muted">Manager review required · ${escape(coaching.mode)}</p></section>` : ''}`;
}

function onboarding() {
  return head('Onboarding','Track setup and readiness for new clients and support agents.',button('Start onboarding','new-onboarding','',true)) +
  `<div class="cards">${state.onboarding.map(o => `<section class="panel pad"><div class="section-head"><div><h2>${escape(o.name)}</h2><p class="muted">${escape(o.email)}</p></div>${badge(o.done.length === checklists[o.type].length ? 'Complete' : o.type)}</div><progress aria-label="${escape(o.name)} progress" value="${o.done.length}" max="${checklists[o.type].length}"></progress>${checklists[o.type].map((task,index) => `<label class="check"><input type="checkbox" data-id="${escape(o.id)}" data-step="${index}" ${o.done.includes(index) ? 'checked' : ''}>${task}</label>`).join('')}${assistantPanel('onboarding',o.id)}</section>`).join('') || empty('Start a client or agent onboarding checklist.')}</div>`;
}

function articleMarkup(a) {
  return `<article class="panel pad"><div class="section-head"><h2><a href="${escape(routeArticle(a.id))}">${escape(a.title)}</a></h2>${badge(a.id)}</div><p class="muted">${escape(a.category || 'General')}${a.updatedAt ? ' · Updated ' + escape(a.updatedAt) : ''}</p><p class="result">${escape(a.text)}</p><div class="tags">${(a.tags || []).map(tag => `<span>${escape(tag)}</span>`).join('')}</div><div class="actions">${button('Edit','edit-article',a.id)}${button('Delete','delete-article',a.id)}</div>${assistantPanel('knowledge',a.id)}</article>`;
}
function knowledge() {
  let id = location.hash.split('/')[1];
  try { id = decodeURIComponent(id || ''); } catch { id = ''; }
  if (id) {
    const a = state.articles.find(article => article.id === id);
    return head('Knowledge article','<a class="text-link" href="#knowledge">← Back to knowledge base</a>') + (a ? articleMarkup(a) : empty('This article is no longer available in this workspace.'));
  }
  return head('Knowledge base','Browse the fictional material available to Relay AI.',button('Add article','edit-article','',true)) +
    `<label class="field search">Search articles<input id="article-search" type="search" value="${escape(query)}" placeholder="Search by title, topic, ID or tag"></label><div class="cards" id="article-results">${articleResults()}</div>`;
}
function articleResults() {
  return state.articles.filter(a => [a.id,a.title,a.category,a.text,...(a.tags || [])].join(' ').toLowerCase().includes(query.toLowerCase())).map(articleMarkup).join('') || empty('No matching articles.');
}
const labels = {top1:'Retrieval top-1',recall:'Handoff recall',precision:'Handoff precision',unnecessary:'Unnecessary handoffs',routing:'Routing accuracy',citations:'Valid citations',passed:'Strict test pass'};
const fraction = value => value.total ? `${value.count}/${value.total} (${ratio(value.count,value.total)})` : '—';
function bar(label, count, total) {
  return `<div class="chart-row"><span>${escape(label)}</span><progress value="${count}" max="${Math.max(total,1)}" aria-label="${escape(label)}"></progress><strong>${count}/${total}</strong></div>`;
}
function evaluation() {
  const runs = state.runs;
  const sets = report ? [report.baseline,report.development,report.holdout] : [];
  const support = runs.filter(r => r.workflow === 'Support');
  const modes = ['rules','openai','fallback'];
  const latency = values => {
    const sorted = values.map(x => x.latencyMs).sort((a,b) => a-b);
    return sorted.length ? `${sorted[Math.ceil(sorted.length*.5)-1]} / ${sorted[Math.ceil(sorted.length*.95)-1]} ms` : '—';
  };
  const current = report?.development.rows || [];
  const categories = [...new Set(current.filter(x => x.expected === 'answer').map(x => x.category))];
  const escalations = support.filter(r => r.escalation);
  const byReason = [...new Set(escalations.map(r => r.reason || 'manual'))];
  const actual = (expected,actual) => current.filter(x => x.expected === expected && x.actual === actual).length;
  return head('AI evaluation','Compare fixture results with the latest workspace runs.') +
  (report ? `<section class="panel pad table-wrap"><div class="section-head"><div><h2>Baseline and current rules evaluation</h2><p class="muted">Small offline datasets · baseline article IDs matched by legacy topic.</p></div></div><table><thead><tr><th>Metric</th><th>Legacy baseline</th><th>Development</th><th>Holdout</th></tr></thead><tbody>${Object.entries(labels).map(([key,label]) => `<tr><th scope="row">${label}</th>${sets.map(set => `<td>${fraction(set.metrics[key])}</td>`).join('')}</tr>`).join('')}<tr><th scope="row">Median / p95 local latency</th>${sets.map(set => `<td>${set.metrics.medianMs} / ${set.metrics.p95Ms} ms</td>`).join('')}</tr></tbody></table></section>
  <div class="columns equal separated"><section class="panel"><h2>Development routing outcomes</h2>${bar('Correct answers',actual('answer','answer'),current.length)}${bar('Correct handoffs',actual('handoff','handoff'),current.length)}${bar('Missed handoffs',actual('handoff','answer'),current.length)}${bar('Unnecessary handoffs',actual('answer','handoff'),current.length)}</section><section class="panel"><h2>Retrieval accuracy by category</h2>${categories.map(c => {const rows=current.filter(x => x.category===c && x.expected==='answer');return bar(c,rows.filter(x=>x.top).length,rows.length);}).join('')}</section></div>
  <section class="panel separated"><h2>Per-question results</h2>${sets.map((set,i) => `<details ${i === 2 ? 'open' : ''}><summary>${['Legacy baseline','Development','Holdout'][i]}</summary><div class="table-wrap"><table class="fixture-table"><thead><tr><th>Question</th><th>Expected</th><th>Actual</th><th>Result</th></tr></thead><tbody>${set.rows.map(x => `<tr><td>${escape(x.question)}</td><td>${escape(x.articleId || x.reason)}</td><td>${escape(x.actualArticle || x.actualReason || x.actual)}</td><td>${badge(x.passed ? 'Pass' : 'Miss',!x.passed)}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}</section>` : `<section class="panel">${empty(reportError ? 'Evaluation report unavailable. Reload to retry.' : 'Loading evaluation report…')}</section>`) +
  `<div class="columns equal separated"><section class="panel table-wrap"><h2>Workspace latency and model reliability</h2><p class="muted">Last 100 runs · median / p95 server time</p><table><thead><tr><th>Mode</th><th>Runs</th><th>Latency</th></tr></thead><tbody>${modes.map(mode => {const values = runs.filter(r=>r.mode===mode);return `<tr><th scope="row">${mode}</th><td>${values.length}</td><td>${latency(values)}</td></tr>`;}).join('')}</tbody></table><p class="muted">Fallback causes: ${Object.entries(Object.groupBy(runs.filter(r=>r.mode==='fallback'),r=>r.fallbackReason || 'unclassified')).map(([key,items])=>escape(key.replaceAll('_',' '))+ ' ('+items.length+')').join(', ') || 'none recorded'}</p></section><section class="panel"><h2>Workspace escalation reasons</h2>${byReason.map(r=>bar(reasons[r] || r,escalations.filter(x=>(x.reason || 'manual')===r).length,escalations.length)).join('') || empty('Run a sensitive or unsupported question to record an escalation.')}</section></div>`;
}
function settings() {
  return head('Settings','Manage this browser’s display and view the workspace configuration.') + `<div class="columns equal"><section class="panel"><h2>Appearance</h2><label class="field">Color theme<select id="theme-select">${['system','light','dark'].map(value => `<option value="${value}" ${document.documentElement.dataset.theme === value ? 'selected' : ''}>${value[0].toUpperCase()+value.slice(1)}</option>`).join('')}</select></label></section><section class="panel"><h2>Runtime</h2><dl class="detail"><dt>Storage</dt><dd>${cfg.auth ? 'Private Supabase workspace' : 'Browser-local demo'}</dd><dt>AI mode</dt><dd>${cfg.model === 'openai' ? 'OpenAI with validated quotes and rules fallback' : 'Rules with lexical retrieval'}</dd><dt>Access</dt><dd>${cfg.auth ? 'Requires a provisioned account' : 'Public demo · use fictional data only'}</dd></dl><p class="muted">Provider settings are managed by the deployment administrator.</p></section></div>`;
}

const assistance = new Map();
const assistanceLabels = {overview:'Operations summary',review:'Review guidance',onboarding:'Onboarding guidance',knowledge:'Article feedback'};
function assistantPanel(kind,id = '') {
  const result = assistance.get(kind + ':' + id);
  return `<div class="crm-assistant">${button('Generate ' + assistanceLabels[kind].toLowerCase(),'assist-' + kind,id)}${result ? `<p class="result">${escape(result.answer)}</p><p class="sources">${result.mode === 'openai' ? 'OpenAI draft' : result.mode === 'fallback' ? 'Rules fallback' : 'Rules guidance'} · Review before using</p>` : ''}</div>`;
}
function assistantRequest(kind,id) {
  if (kind === 'overview') {
    const reviews = state.tickets.filter(t=>t.review);
    const pending = reviews.filter(t=>t.review.status !== 'Resolved').length;
    return {conversations:state.tickets.length,pending,resolved:reviews.length-pending};
  }
  if (kind === 'review') {
    const {reason,priority,status} = state.tickets.find(t=>t.id===id).review;
    return {reason,priority,status};
  }
  if (kind === 'onboarding') {
    const o = state.onboarding.find(item=>item.id===id);
    return {type:o.type,remaining:checklists[o.type].filter((_,index)=>!o.done.includes(index))};
  }
  const {title,text} = state.articles.find(a=>a.id===id);
  return {title,text};
}
function loginPage() {
  return `<div class="login-layout"><section class="login-intro"><span class="eyebrow">Relay CRM</span><h1>Your customer support workspace</h1><p>Manage conversations, review escalations, and use guided workflows for onboarding and team coaching.</p></section><section class="panel login-card"><h2>Sign in</h2><p class="muted">Use the email and password issued by your workspace administrator.</p>${cfg.auth ? '' : '<p class="login-notice">Private sign-in awaits deployment configuration. You can explore the CRM with fictional demo data.</p>'}<form id="login-form">${field('Email','email','email','','autocomplete="username" maxlength="254" spellcheck="false"')}${field('Password','password','password','','autocomplete="current-password" maxlength="1024"')}<button class="primary" type="submit" ${cfg.auth ? '' : 'disabled'}>Sign in</button></form>${cfg.auth ? '' : `<div class="login-demo">${button('Explore demo workspace','enter-demo')}</div>`}</section></div>`;
}
function render() {
  const route = page();
  $('#breadcrumb').textContent = pages[route];
  $('#connection').textContent = cfg?.auth ? (cfg.model === 'openai' ? 'OpenAI configured' : 'Rules mode') : 'Demo workspace';
  $('#workspace-mode').textContent = cfg?.auth ? 'Private workspace' : 'Sample data · local storage';
  $('#sign-out').hidden = !session && !demo;
  $('#sign-out').textContent = demo ? 'Exit demo' : 'Sign out';
  document.body.classList.toggle('login-screen',!state);
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + route) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (!state) {
    if (cfg) main.innerHTML = loginPage();
  } else {
    main.innerHTML = {overview,inbox,review:reviewQueue,team,onboarding,knowledge,evaluation,settings}[route]();
  }
}

function field(label, name, type = 'text', value = '', attrs = '') {
  return `<label class="field">${label}<input name="${name}" type="${type}" value="${escape(value)}" required ${attrs}></label>`;
}
function form(title, fields, submit) {
  dialog.innerHTML = `<form><h2>${title}</h2>${fields}<div class="actions">${button('Cancel','close-dialog')}<button type="submit" class="primary">${submit}</button></div></form>`;
  dialog.showModal();
}
function extract(form) {
  return Object.fromEntries([...new FormData(form)].map(([key,value]) => [key, String(value).trim()]));
}

async function task(control, callback) {
  if (busy) return;
  busy = true;
  const label = control?.textContent;
  if (control) { control.disabled = true; control.textContent = 'Working…'; }
  main.setAttribute('aria-busy','true');
  try { await callback(); } catch (error) { if (error.status === 401 && session) closeWorkspace(); toast(error.message); }
  finally { busy = false; main.removeAttribute('aria-busy'); if (control) { control.disabled = false; control.textContent = label; } }
}
async function mutate(callback) {
  const next = structuredClone(state);
  callback(next);
  await save(next);
  render();
}
async function agent(payload) {
  const request = post(payload.workflow === 'assist' ? payload : {...payload, articles:state.articles});
  return json('/api/agent',request);
}
function log(next, workflow, result) {
  next.runs = [{at:Date.now(), workflow, reason:result.reason, fallbackReason:result.fallbackReason, mode:result.mode, latencyMs:result.latencyMs, sources:result.sources.length, escalation:result.escalation}, ...next.runs].slice(0,100);
}

const usedSource = id => state.tickets.some(t => t.messages.some(m => m.sources?.some(a => a.id === id)))
  || state.people.some(p => p.coaching?.sources?.some(a => a.id === id));
let pendingForm;

async function sendSupport(message, existingId, demo) {
  const result = await agent({workflow:'support',message});
  const at = Date.now();
  const id = existingId || uid();
  selected = id;
  await mutate(next => {
    const item = existingId ? next.tickets.find(t => t.id === id) : {
      id,name:'Jamie Parker',email:'jamie@example.test',subject:demo.title,channel:'Chat',createdAt:at,status:'Open',messages:[]
    };
    if (!existingId) next.tickets.unshift(item);
    if (item.status !== 'Open') throw new Error('This conversation is no longer open.');
    item.messages.push({role:'user',text:message,at},{role:'agent',text:result.answer,type:result.type,mode:result.mode,sources:result.sources,at});
    if (result.escalation) queueTicket(item,result.reason,message,at);
    log(next,'Support',result);
  });
  if (demo && page() !== 'inbox') location.hash = 'inbox';
  if (result.escalation) toast('A human review ticket was created.');
  if ($('.messages')) $('.messages').scrollTop = $('.messages').scrollHeight;
}
function edit(action, id) {
  const person = state.people.find(p => p.id === id);
  const article = state.articles.find(a => a.id === id);
  const names = (name = '', email = '') => field('Name','name','text',name,'maxlength="100"') + field('Email','email','email',email,'maxlength="150"');
  if (action === 'new-ticket') form('New conversation',names() + field('Subject','subject','text','','maxlength="100"') + '<label class="field">Channel<select name="channel"><option>Chat</option><option>Voice</option></select></label>','Create conversation');
  if (action === 'new-onboarding') form('Start onboarding',names() + '<label class="field">Type<select name="type"><option>Client</option><option>Agent</option></select></label>','Create checklist');
  if (action === 'edit-person') form(person ? 'Edit team member' : 'Add team member',names(person?.name,person?.email) + field('Conversations handled','handled','number',person?.handled ?? 0,'min="0" max="100000"') + field('Conversations resolved','resolved','number',person?.resolved ?? 0,'min="0" max="100000"') + field('CSAT (%)','csat','number',person?.csat ?? 0,'min="0" max="100" step="0.1"') + field('Average first response (minutes)','response','number',person?.response ?? 0,'min="0" max="1440" step="0.1"'),'Save member');
  if (action === 'edit-article') form(article ? 'Edit article' : 'Add article',field('Title','title','text',article?.title,'maxlength="100"') + field('Category','category','text',article?.category || 'General','maxlength="60"') + `<label class="field">Tags (comma separated)<input name="tags" maxlength="400" value="${escape(article?.tags?.join(', '))}"></label>` + `<label class="field">Article<textarea name="text" maxlength="3000" required>${escape(article?.text)}</textarea></label>`,'Save article');
  if (action === 'delete-article' && usedSource(id)) { toast('This article is cited by an existing response and cannot be deleted.'); return; }
  if (action === 'delete-article') form('Delete article',`<p class="result">Remove “${escape(article.title)}” from the knowledge base?</p>`,'Delete article');
  pendingForm = {action,id};
}

document.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control) return;
  const {action,id} = control.dataset;
  if (control.id === 'sign-out' && !busy) {
    void task(control,async () => {
      if (session) await json('/api/session',post({action:'logout'}));
      closeWorkspace();
    });
    return;
  }
  if (action === 'enter-demo' && !cfg.auth) { enterDemo(); return; }
  if (action === 'close-dialog') { if (!busy) dialog.close(); return; }
  if (!state || busy) return;
  if (action?.startsWith('assist-')) {
    const kind = action.slice(7);
    void task(control,async () => {
      const result = await agent({workflow:'assist',kind,facts:assistantRequest(kind,id)});
      await mutate(next => log(next,assistanceLabels[kind],result));
      assistance.set(kind + ':' + id,result);
      render();
    });
    return;
  }
  if (['new-ticket','new-onboarding','edit-person','edit-article','delete-article'].includes(action)) { edit(action,id); return; }
  if (action === 'scenario') {
    const demo = scenario[id];
    void task(control,() => sendSupport(demo.question,null,demo));
    return;
  }
  if (action === 'open-review') {
    selectedReview = id;
    if (page() === 'review') render();
    else location.hash = 'review';
    return;
  }
  if (action === 'select-ticket') { selected = id; render(); return; }
  if (action === 'ticket-status') {
    const ticketId = selected;
    void task(control, () => mutate(next => {
      const t = next.tickets.find(t => t.id === ticketId);
      if (id === 'Escalated') queueTicket(t,'manual',t.messages.findLast(m => m.role === 'user')?.text || t.subject,Date.now());
      else t.status = id;
    }));
  }
  if (action === 'coach') void task(control, async () => {
    const p = state.people.find(p => p.id === id);
    const {handled,resolved,csat,response} = p;
    const result = await agent({workflow:'coach', metrics:{handled,resolved,csat,response}});
    coaching = {name:p.name,...result};
    await mutate(next => {
      next.people.find(person => person.id === id).coaching = coaching;
      log(next,'Coaching',result);
    });
  });
  if (action === 'dictate') {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { toast('Speech input is unavailable in this browser. You can type your message.'); return; }
    const input = $('#chat-form textarea');
    const recognition = new Recognition();
    recognition.lang = document.documentElement.lang;
    recognition.onresult = event => { input.value = event.results[0][0].transcript.slice(0,2000); input.focus(); };
    recognition.onerror = () => toast('Could not transcribe speech. Check microphone permissions or type your message.');
    recognition.onend = () => { control.disabled = false; control.textContent = 'Use microphone'; };
    try { recognition.start(); control.disabled = true; control.textContent = 'Listening…'; }
    catch { toast('Could not start the microphone.'); }
  }
  if (action === 'speak') {
    const reply = state.tickets.find(t => t.id === selected)?.messages.findLast(m => m.role === 'agent');
    if (!reply) { toast('Send a message to get a reply first.'); return; }
    if (!window.speechSynthesis) { toast('Speech playback is unavailable in this browser.'); return; }
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(reply.text));
  }
});
document.addEventListener('input', event => {
  if (event.target.id !== 'article-search') return;
  query = event.target.value;
  $('#article-results').innerHTML = articleResults();
});
document.addEventListener('change', event => {
  if (event.target.id === 'theme-select') { theme(event.target.value); return; }
  const control = event.target;
  if (control.dataset.step === undefined) return;
  const checked = control.checked;
  if (busy) { control.checked = !checked; return; }
  const { id, step } = control.dataset;
  void task(control, async () => {
    try { await mutate(next => {
      const entry = next.onboarding.find(o => o.id === id);
      entry.done = checked ? [...new Set([...entry.done,Number(step)])] : entry.done.filter(index => index !== Number(step));
    }); } catch (error) { control.checked = !checked; throw error; }
  });
});

document.addEventListener('submit', event => {
  event.preventDefault();
  const target = event.target;
  if (target.id === 'login-form') {
    void task(event.submitter, async () => {
      const {email} = extract(target);
      const password = new FormData(target).get('password');
      await json('/api/session',post({action:'login',email,password}));
      await load();
      render();
    });
    return;
  }
  if (target.id === 'review-form') {
    const id = selectedReview;
    const input = {...extract(target),action:event.submitter.value};
    void task(event.submitter,() => mutate(next => reviewAction(next.tickets.find(t => t.id === id),input,Date.now())));
    return;
  }
  if (target.id === 'chat-form') {
    const {message} = extract(target);
    if (!message) { toast('Enter a customer message.'); return; }
    const id = selected;
    void task(event.submitter,() => sendSupport(message,id));
    return;
  }
  if (!dialog.contains(target) || !pendingForm) return;
  const {action,id} = pendingForm;
  const values = extract(target);
  if (Object.entries(values).some(([key,value]) => key !== 'tags' && !value)) { toast('Complete all fields.'); return; }
  if (action === 'edit-person') {
    for (const key of ['handled','resolved','csat','response']) values[key] = Number(values[key]);
    if (values.resolved > values.handled) { toast('Resolved conversations cannot exceed handled conversations.'); return; }
  }
  if (action === 'edit-article' && !id && state.articles.length >= 30) { toast('The workspace can hold up to 30 articles.'); return; }
  void task(event.submitter, async () => {
    const newId = uid();
    await mutate(next => {
      if (action === 'new-ticket') next.tickets.unshift({...values,id:newId,status:'Open',createdAt:Date.now(),messages:[]});
      if (action === 'new-onboarding') next.onboarding.unshift({...values,id:newId,done:[]});
      if (action === 'edit-person' || action === 'edit-article') {
        const list = action === 'edit-person' ? next.people : next.articles;
        const record = {...values,id:id || newId};
        if (action === 'edit-article') {
          const tags = values.tags.split(',').map(x => x.trim()).filter(Boolean);
          if (tags.length > 15 || tags.some(tag => tag.length > 60)) throw new Error('Use up to 15 tags of at most 60 characters.');
          Object.assign(record,{tags,updatedAt:new Date().toISOString().slice(0,10),internal:list.find(x => x.id === id)?.internal ?? false});
        }
        if (id) list[list.findIndex(item => item.id === id)] = record;
        else list.push(record);
      }
      if (action === 'delete-article') next.articles = next.articles.filter(a => a.id !== id);
    });
    dialog.close();
    if (action === 'new-ticket') selected = newId;
    if (action === 'edit-person') coaching = null;
    render();
  });
});

dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
window.addEventListener('hashchange', () => { render(); main.focus(); });
async function start() {
  try {
    main.innerHTML = '<p class="empty" role="status">Loading workspace…</p>';
    cfg = await json('/api/agent');
    sessionStorage.removeItem('relay-session');
    if (cfg.auth) {
      try { await load(); } catch (error) { if (error.status !== 401) toast(error.message); }
    } else if (sessionStorage.getItem('relay-demo') === 'true') {
      enterDemo();
    }
    render();
    json('/evaluation.json').then(data => { report = data; if (page() === 'evaluation' && !busy) render(); }).catch(() => {
      reportError = true;
      if (page() === 'evaluation') render();
    });
  } catch (error) {
    main.innerHTML = '<section class="panel pad"><h1>Workspace unavailable</h1><p>Reload the page to try again.</p></section>';
    toast(error.message);
  }
}
void start();
