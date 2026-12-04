import { sample, emptyWorkspace, checklists } from './seed.js';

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
const pages = { overview:'Overview', inbox:'Inbox', team:'Team performance', onboarding:'Onboarding', knowledge:'Knowledge base', evaluation:'AI evaluation' };
let cfg, session, state, revision, selected, coaching, busy = false, notice;

async function json(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error_description || result.message || result.error || 'The request failed.');
  return result;
}
const post = body => ({method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
function supabase(path, options = {}) {
  const headers = { apikey:cfg.auth.key, ...(session && { Authorization:`Bearer ${session.access_token}` }), ...options.headers };
  return json(cfg.auth.url + path, { ...options, headers });
}
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(notice);
  notice = setTimeout(() => node.hidden = true, 5600);
}

async function load() {
  const rows = await supabase('/rest/v1/workspaces?select=data,revision');
  state = rows[0]?.data ?? emptyWorkspace();
  revision = rows[0]?.revision ?? null;
}
async function save(next) {
  if (!cfg.auth) localStorage.setItem(storageKey, JSON.stringify(next));
  else {
    const body = { data:next, revision:(revision ?? -1) + 1 };
    const options = post(body);
    options.headers.Prefer = 'return=representation';
    let rows;
    if (revision === null) {
      try { rows = await supabase('/rest/v1/workspaces', options); }
      catch (error) {
        const current = await supabase('/rest/v1/workspaces?select=revision');
        if (!current.length) throw error;
        await load();
        render();
        throw new Error('Another tab created the workspace. The latest version was loaded. Try again.');
      }
    } else {
      rows = await supabase(`/rest/v1/workspaces?revision=eq.${revision}`, {...options, method:'PATCH'});
    }
    if (!rows.length) {
      await load();
      render();
      throw new Error('Another tab updated this workspace. The latest version was loaded. Try again.');
    }
    revision = rows[0].revision;
  }
  state = next;
}

function page() { const name = location.hash.slice(1); return Object.hasOwn(pages,name) ? name : 'overview'; }
const badge = (value, warn = false) => `<span class="pill${warn ? ' warn' : ''}">${escape(value)}</span>`;
const head = (title, description, action = '') => `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
const button = (label, action, id = '', primary = false) => `<button type="button" class="${primary ? 'primary' : ''}" data-action="${action}" data-id="${escape(id)}">${label}</button>`;
const empty = text => `<p class="empty">${text}</p>`;
const metric = (label, value, detail, glyph) => `<div class="metric"><span class="metric-icon">${icon(glyph)}</span><div class="muted">${label}</div><strong>${value}</strong><small>${detail}</small></div>`;
const latestCoaching = () => coaching ?? state.people.find(p => p.coaching)?.coaching;
const status = ticket => badge(ticket.status, ticket.status === 'Escalated');
const sourceList = sources => sources?.length ? `<div class="sources">Knowledge sources · ${sources.map(s => escape(s.title)).join(' · ')}</div>` : '';

function overview() {
  const active = state.onboarding.filter(item => item.done.length < checklists[item.type].length);
  const open = state.tickets.filter(ticket => ticket.status !== 'Resolved');
  const average = state.people.length ? Math.round(state.people.reduce((sum,p) => sum + p.csat,0) / state.people.length) + '%' : '—';
  return `<section class="hero"><div><span class="eyebrow">Workspace overview</span><h1>Support operations</h1><p>Track customer conversations, team performance and onboarding.</p></div><a class="button primary" href="#inbox">Open inbox ${icon('arrow')}</a></section>
    <section class="metrics" aria-label="Workspace metrics">${metric('Active conversations',open.length,'Open and escalated','chat')}${metric('Average team CSAT',average,'Across recorded team metrics','activity')}${metric('People in onboarding',active.length,'Agents and clients in progress','check')}${metric('Knowledge articles',state.articles.length,'Available to the support agent','book')}</section>
    <div class="columns"><section class="panel pad"><div class="section-head"><h2>Recent conversations</h2><a href="#inbox">View inbox →</a></div>
    ${state.tickets.slice(0,5).map(t => `<div class="list-row"><span class="avatar">${initials(t.name)}</span><div class="grow"><h3>${escape(t.subject)}</h3><p class="muted">${escape(t.name)} · ${escape(t.channel)}</p></div>${status(t)}</div>`).join('') || empty('No conversations yet.')}</section>
    <section class="panel pad"><div class="section-head"><h2>Onboarding progress</h2><a href="#onboarding">View all →</a></div>
    ${active.slice(0,4).map(o => `<div class="list-row"><div class="grow"><h3>${escape(o.name)}</h3><progress aria-label="${escape(o.name)} progress" value="${o.done.length}" max="${checklists[o.type].length}"></progress><p class="muted">${escape(o.type)} · ${o.done.length} of ${checklists[o.type].length} steps</p></div></div>`).join('') || empty('No onboarding in progress.')}</section></div>`;
}

function inbox() {
  const t = state.tickets.find(ticket => ticket.id === selected) ?? state.tickets[0];
  selected = t?.id;
  return head('Inbox','Manage support conversations and route requests to your team.',button('New conversation','new-ticket','',true)) +
  `<div class="columns equal"><section class="panel pad"><h2>Conversations</h2>
  ${state.tickets.map(ticket => `<button class="ticket" type="button" data-action="select-ticket" data-id="${escape(ticket.id)}" ${ticket.id === selected ? 'aria-current="true"' : ''}><span class="avatar">${initials(ticket.name)}</span><span class="grow"><strong>${escape(ticket.subject)}</strong><br><small>${escape(ticket.name)} · ${escape(ticket.channel)}</small></span>${status(ticket)}</button>`).join('') || empty('Create a conversation to get started.')}</section>
  <section class="panel pad">${t ? `<div class="section-head"><div><h2>${escape(t.subject)}</h2><p class="muted">${escape(t.name)} · ${escape(t.email)}</p></div>${status(t)}</div>
  <div class="actions">${button(t.status === 'Resolved' ? 'Reopen' : 'Resolve','ticket-status',t.status === 'Resolved' ? 'Open' : 'Resolved')}${t.status === 'Open' ? button('Escalate','ticket-status','Escalated') : ''}</div>
  <div class="messages" role="log" aria-label="Conversation messages">${t.messages.map(m => `<div class="message ${m.role === 'agent' ? 'agent' : ''}"><strong>${m.role === 'agent' ? 'Support agent' : m.role === 'staff' ? 'Support team' : escape(t.name)}</strong>${escape(m.text)}${sourceList(m.sources)}</div>`).join('') || empty('No messages yet.')}</div>
  ${t.status !== 'Open' ? empty('Reopen this conversation before sending another AI turn.').replace('</p>', `</p>${t.status === 'Escalated' ? button('Reopen','ticket-status','Open') + '<form id="staff-form"><label class="field">Human reply<textarea name="message" maxlength="2000" required></textarea></label><button class="primary" type="submit">Save human reply</button></form>' : ''}`) : `<form id="chat-form"><label class="field">Customer message<textarea name="message" required maxlength="2000" placeholder="Type a question or dictate with your microphone"></textarea></label><div class="actions"><button class="primary" type="submit">Send to agent</button>${button('Use microphone','dictate')}${button('Read reply aloud','speak')}</div></form>`}
  ${t.status !== 'Open' && t.messages.some(m => m.role === 'agent') ? button('Read reply aloud','speak') : ''}` : empty('Select a conversation to view its messages.')}</section></div>`;
}

function team() {
  const coaching = latestCoaching();
  return head('Team performance','Record support metrics and generate coaching recommendations for manager review.',button('Add team member','edit-person','',true)) +
  `<section class="panel pad table-wrap"><table><thead><tr><th>Team member</th><th>Handled</th><th>Resolved</th><th>CSAT</th><th>First response</th><th>Actions</th></tr></thead><tbody>${state.people.map(p => `<tr><td><strong>${escape(p.name)}</strong><br><small class="muted">${escape(p.email)}</small></td><td>${escape(p.handled)}</td><td>${escape(p.resolved)}</td><td>${escape(p.csat)}%</td><td>${escape(p.response)} min</td><td><div class="actions">${button('Edit','edit-person',p.id)}${button('Generate coaching','coach',p.id)}</div></td></tr>`).join('')}</tbody></table>${state.people.length ? '' : empty('Add a team member to record performance metrics.')}</section>
  ${coaching ? `<section class="panel pad separated"><h2>Coaching recommendations for ${escape(coaching.name)}</h2><p class="result">${escape(coaching.answer)}</p>${sourceList(coaching.sources)}<p class="muted">Manager review required · ${escape(coaching.mode)}</p></section>` : ''}`;
}

function onboarding() {
  return head('Onboarding','Track setup and readiness for new clients and support agents.',button('Start onboarding','new-onboarding','',true)) +
  `<div class="cards">${state.onboarding.map(o => `<section class="panel pad"><div class="section-head"><div><h2>${escape(o.name)}</h2><p class="muted">${escape(o.email)}</p></div>${badge(o.done.length === checklists[o.type].length ? 'Complete' : o.type)}</div><progress aria-label="${escape(o.name)} progress" value="${o.done.length}" max="${checklists[o.type].length}"></progress>${checklists[o.type].map((task,index) => `<label class="check"><input type="checkbox" data-id="${escape(o.id)}" data-step="${index}" ${o.done.includes(index) ? 'checked' : ''}>${task}</label>`).join('')}</section>`).join('') || empty('Start a client or agent onboarding checklist.')}</div>`;
}

function knowledge() {
  return head('Knowledge base','Manage the material the support agent retrieves when answering customers.',button('Add article','edit-article','',true)) +
  `<div class="cards">${state.articles.map(a => `<article class="panel pad"><h2>${escape(a.title)}</h2><p class="result">${escape(a.text)}</p><div class="actions">${button('Edit','edit-article',a.id)}${button('Delete','delete-article',a.id)}</div></article>`).join('') || empty('Add an article to give the support agent a source.')}</div>`;
}

function evaluation() {
  const runs = state.runs;
  const latencies = runs.map(x => x.latencyMs).sort((a,b) => a-b);
  const p95 = latencies.length ? latencies[Math.ceil(latencies.length * .95) - 1] + ' ms' : '—';
  return head('AI evaluation','Inspect latency, grounding and escalations for the last 100 successful requests.') +
  `<div class="metrics">${metric('Recorded runs',runs.length,'Support and coaching','activity')}${metric('p95 latency',p95,'Server workflow time','activity')}${metric('Runs with sources',runs.filter(x => x.sources > 0).length,'Retrieved at least one article','book')}${metric('Escalated runs',runs.filter(x => x.escalation).length,'Flagged by the support agent','chat')}</div>
  <section class="panel pad table-wrap"><h2>Run history</h2><table><thead><tr><th>Time</th><th>Workflow</th><th>Mode</th><th>Latency</th><th>Sources</th><th>Escalated</th></tr></thead><tbody>${runs.slice(0,20).map(r => `<tr><td>${escape(new Date(r.at).toLocaleString())}</td><td>${escape(r.workflow)}</td><td>${escape(r.mode)}</td><td>${escape(r.latencyMs)} ms</td><td>${escape(r.sources)}</td><td>${r.escalation ? 'Yes' : 'No'}</td></tr>`).join('')}</tbody></table>${runs.length ? '' : empty('Run a support or coaching workflow to see its results here.')}</section>`;
}

function render() {
  const route = page();
  $('#breadcrumb').textContent = pages[route];
  $('#connection').textContent = cfg?.auth ? (cfg.model === 'openai' ? 'OpenAI configured' : 'Rules mode') : 'Demo workspace';
  $('#workspace-mode').textContent = cfg?.auth ? 'Private workspace' : 'Sample data · local storage';
  $('#sign-out').hidden = !session;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + route) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (cfg?.auth && !session) {
    main.innerHTML = `<section class="panel pad auth"><h1>Sign in</h1><p class="muted">Use the account issued by your workspace administrator.</p><form id="login-form">${field('Email','email','email')}${field('Password','password','password')}<button class="primary" type="submit">Sign in</button></form></section>`;
  } else if (state) {
    main.innerHTML = {overview,inbox,team,onboarding,knowledge,evaluation}[route]();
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
  if (control) control.disabled = true;
  try { await callback(); } catch (error) { toast(error.message); }
  finally { busy = false; if (control) control.disabled = false; }
}
async function mutate(callback) {
  const next = structuredClone(state);
  callback(next);
  await save(next);
  render();
}
async function agent(payload) {
  const request = post({...payload, articles:state.articles});
  if (session) request.headers.Authorization = `Bearer ${session.access_token}`;
  return json('/api/agent',request);
}
function log(next, workflow, result) {
  next.runs = [{at:Date.now(), workflow, mode:result.mode, latencyMs:result.latencyMs, sources:result.sources.length, escalation:result.escalation}, ...next.runs].slice(0,100);
}

let pendingForm;
function edit(action, id) {
  const person = state.people.find(p => p.id === id);
  const article = state.articles.find(a => a.id === id);
  const names = (name = '', email = '') => field('Name','name','text',name,'maxlength="100"') + field('Email','email','email',email,'maxlength="150"');
  if (action === 'new-ticket') form('New conversation',names() + field('Subject','subject','text','','maxlength="100"') + '<label class="field">Channel<select name="channel"><option>Chat</option><option>Voice</option></select></label>','Create conversation');
  if (action === 'new-onboarding') form('Start onboarding',names() + '<label class="field">Type<select name="type"><option>Client</option><option>Agent</option></select></label>','Create checklist');
  if (action === 'edit-person') form(person ? 'Edit team member' : 'Add team member',names(person?.name,person?.email) + field('Conversations handled','handled','number',person?.handled ?? 0,'min="0" max="100000"') + field('Conversations resolved','resolved','number',person?.resolved ?? 0,'min="0" max="100000"') + field('CSAT (%)','csat','number',person?.csat ?? 0,'min="0" max="100" step="0.1"') + field('Average first response (minutes)','response','number',person?.response ?? 0,'min="0" max="1440" step="0.1"'),'Save member');
  if (action === 'edit-article') form(article ? 'Edit article' : 'Add article',field('Title','title','text',article?.title,'maxlength="100"') + `<label class="field">Article<textarea name="text" maxlength="3000" required>${escape(article?.text)}</textarea></label>`,'Save article');
  if (action === 'delete-article') form('Delete article',`<p class="result">Remove “${escape(article.title)}” from the knowledge base?</p>`,'Delete article');
  pendingForm = {action,id};
}

document.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control) return;
  const {action,id} = control.dataset;
  if (control.id === 'sign-out' && !busy) {
    session = null;
    sessionStorage.removeItem('relay-session');
    state = null;
    selected = coaching = null;
    render();
    return;
  }
  if (action === 'close-dialog') { if (!busy) dialog.close(); return; }
  if (!state || busy) return;
  if (['new-ticket','new-onboarding','edit-person','edit-article','delete-article'].includes(action)) { edit(action,id); return; }
  if (action === 'select-ticket') { selected = id; render(); return; }
  if (action === 'ticket-status') {
    const ticketId = selected;
    void task(control, () => mutate(next => next.tickets.find(t => t.id === ticketId).status = id));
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
document.addEventListener('change', event => {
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
      session = await supabase('/auth/v1/token?grant_type=password',post({email,password}));
      try { await load(); }
      catch (error) { session = null; throw error; }
      sessionStorage.setItem('relay-session',JSON.stringify({access_token:session.access_token,expires_at:session.expires_at}));
      render();
    });
    return;
  }
  if (target.id === 'staff-form') {
    const {message} = extract(target);
    if (!message) { toast('Enter a human reply.'); return; }
    const ticketId = selected;
    void task(event.submitter, () => mutate(next => {
      next.tickets.find(t => t.id === ticketId).messages.push({role:'staff',text:message});
    }));
    return;
  }
  if (target.id === 'chat-form') {
    const {message} = extract(target);
    if (!message) { toast('Enter a customer message.'); return; }
    void task(event.submitter, async () => {
      const ticket = state.tickets.find(t => t.id === selected);
      const history = ticket.messages.filter(m => m.role !== 'staff').slice(-6).map(({role,text}) => ({role,text:text.slice(0,2000)}));
      const result = await agent({workflow:'support',message,history});
      await mutate(next => {
        const item = next.tickets.find(t => t.id === ticket.id);
        item.messages.push({role:'user',text:message},{role:'agent',text:result.answer,sources:result.sources});
        if (result.escalation) item.status = 'Escalated';
        log(next,'Support',result);
      });
      if (result.escalation) toast('Conversation flagged for human review.');
      if ($('.messages')) $('.messages').scrollTop = $('.messages').scrollHeight;
    });
    return;
  }
  if (!dialog.contains(target) || !pendingForm) return;
  const {action,id} = pendingForm;
  const values = extract(target);
  if (Object.values(values).some(value => !value)) { toast('Complete all fields.'); return; }
  if (action === 'edit-person') {
    for (const key of ['handled','resolved','csat','response']) values[key] = Number(values[key]);
    if (values.resolved > values.handled) { toast('Resolved conversations cannot exceed handled conversations.'); return; }
  }
  if (action === 'edit-article' && !id && state.articles.length >= 30) { toast('The workspace can hold up to 30 articles.'); return; }
  void task(event.submitter, async () => {
    const newId = uid();
    await mutate(next => {
      if (action === 'new-ticket') next.tickets.unshift({...values,id:newId,status:'Open',messages:[]});
      if (action === 'new-onboarding') next.onboarding.unshift({...values,id:newId,done:[]});
      if (action === 'edit-person' || action === 'edit-article') {
        const list = action === 'edit-person' ? next.people : next.articles;
        const record = {...values,id:id || newId};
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
    cfg = await json('/api/agent');
    if (cfg.auth) {
      const previous = JSON.parse(sessionStorage.getItem('relay-session') || 'null');
      if (previous && previous.expires_at > Date.now() / 1000) {
        session = previous;
        try { await load(); } catch (error) { session = null; toast(error.message); }
      }
    } else {
      state = read(storageKey,sample());
    }
    render();
  } catch (error) {
    main.innerHTML = '<section class="panel pad"><h1>Workspace unavailable</h1><p>Reload the page to try again.</p></section>';
    toast(error.message);
  }
}
void start();
