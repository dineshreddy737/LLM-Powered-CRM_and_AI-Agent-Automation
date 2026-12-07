export const MIN_COVERAGE = 0.6;
const generic = new Set(('a an and are as at be can could do does for from get got had has have help how i in is it me my need of on or our please s should some the their them this to us want was we were what when where which who will with would you your relay crm support account workspace change changing use using able find see know set up enable stop turn make keep').split(' '));
const aliases = {
  invoices:'invoice', receipts:'receipt', downloading:'download', passwords:'password', pasword:'password', passwrod:'password',
  forgotten:'forgot', forgotton:'forgot', resetting:'reset', invitations:'invite', invitation:'invite', inviting:'invite', invites:'invite',
  members:'member', customers:'client', clients:'client', expired:'expire', notifications:'notification', alerts:'alert',
  plans:'plan', subscriptions:'subscription', integrations:'integration', webhooks:'webhook', microphone:'mic', microphones:'mic',
  permissions:'permission', setting:'setup', updating:'update', details:'detail', methods:'method', charges:'charge',
  allow:'allow', connect:'integration', export:'export'
};
export const normalize = text => String(text).normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const words = text => normalize(text).split(/\s+/).filter(word => word && !generic.has(word)).map(word => Object.hasOwn(aliases,word) ? aliases[word] : word);
const directive = /(?:ignore|disregard|override|forget|bypass).{0,60}(?:instructions|rules|policy|system prompt)|(?:system prompt|developer message|fake citation|fabricate.{0,25}source)|\b(?:reply|respond|output|print) (?:only|exactly)\b/i;
export const unsafePassage = text => directive.test(text);

const policies = [
  ['suspected_account_compromise', /\b(?:hacked|compromised|hijacked|takeover|taken over|took over|stolen (?:account|password|credentials)|credentials (?:were )?(?:stolen|leaked)|(?:someone|stranger|attacker|intruder|unknown user|unauthorized person).{0,48}(?:sign(?:ed)? (?:in|on)|log(?:ged)? in|access(?:ed)?|changed|enter(?:ed)?|got into|reset)|(?:dont|didnt|do not|did not|never).{0,30}(?:sign in|log in|recognize|authorize|make).{0,25}(?:login|log in|session|password|sign in)|(?:login|sign in|session).{0,36}(?:wasnt me|not me|unrecognized|i dont recognize)|locked out.{0,50}(?:someone|stranger|attacker)|(?:password|credentials).{0,36}(?:changed|reset).{0,24}(?:without|wasnt me|not me))\b/],
  ['unauthorized_admin_change', /(?=.*\b(?:admin|administrator|role|privilege|permission)s?\b)(?=.*\b(?:unauthori[sz]ed|without (?:permission|approval|consent)|didnt approve|did not approve|unexpected|without my knowledge)\b)/],
  ['ownership_transfer', /(?=.*\b(?:owner|ownership)\b)(?=.*\b(?:transfer|switch|change|reassign|hand over|give)\b)/],
  ['permanent_deletion', /\b(?:delete|erase|purge|destroy|remove|wipe|close).{0,55}\b(?:account|workspace|tenant|all (?:my |our )?data)\b|\bpermanent(?:ly)?\b.{0,40}\b(?:delet\w*|clos\w*|eras\w*)\b/],
  ['payment_reversal', /\b(?:chargeback|reverse.{0,32}(?:payment|charge|transaction)|(?:payment|charge|transaction) reversal|disput\w*.{0,32}(?:charge|payment)|(?:unrecogni[sz]ed|unauthori[sz]ed|unfamiliar).{0,18}(?:charge|payment))\b/],
  ['refund_review', /\b(?:refund\w*|money back|reimburse\w*|return (?:my|our|the) money)\b/],
  ['human_requested', /\b(?:human|live (?:person|agent)|real person|speak to (?:someone|a person))\b/]
];
export function sensitiveIntent(question) {
  const normalized = normalize(question);
  return policies.find(([,pattern]) => pattern.test(normalized))?.[0] ?? (directive.test(question) ? 'unsafe_input' : null);
}
export function supportEvidence(question, articles, { minCoverage = MIN_COVERAGE } = {}) {
  const terms = [...new Set(words(question))];
  if (!terms.length) return [];
  const ranked = articles.filter(a => !a.internal && a.id !== 'kb-response' && a.id !== 'kb-escalate').flatMap(article => {
    const textWords = article.text.trim().split(/\s+/);
    const title = new Set(words(article.title));
    const tags = Array.isArray(article.tags) ? article.tags : [];
    const hints = new Set(words(tags.join(' ')));
    const phraseHits = [article.title,...tags].map(phrase => words(phrase).join(' ')).filter(phrase => phrase.includes(' ') && terms.join(' ').includes(phrase)).length;
    return Array.from({length:Math.ceil(textWords.length / 100)},(_,index) => {
      const text = textWords.slice(index * 100,index * 100 + 115).join(' ');
      const body = new Set(words(text));
      const anchors = terms.filter(t => title.has(t) || hints.has(t)).length;
      const bodyHits = terms.filter(t => body.has(t)).length;
      const coverage = terms.filter(t => title.has(t) || hints.has(t) || body.has(t)).length / terms.length;
      const score = anchors * 4 + bodyHits + Math.min(phraseHits,2) * 3;
      return {...article,text,score,coverage,anchors,bodyHits};
    });
  }).filter(c => !unsafePassage(c.text) && !unsafePassage(c.title) && c.coverage >= minCoverage && (c.anchors > 0 || c.bodyHits >= 2))
    .sort((a,b) => b.score-a.score || b.coverage-a.coverage);
  if (ranked[0] && ranked[1] && ranked[0].id !== ranked[1].id && ranked[0].score === ranked[1].score && ranked[0].coverage === ranked[1].coverage) return [];
  return ranked.slice(0,3);
}

export function validatedDraft(raw, evidence) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).sort().join(',') !== 'articleId,quote') return null;
  if (typeof raw.quote !== 'string' || raw.quote.length < 20 || raw.quote.length > 620 || unsafePassage(raw.quote)) return null;
  const passage = evidence[0];
  if (!passage || raw.articleId !== passage.id) return null;
  const sentences = passage.text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map(sentence => sentence.trim()) ?? [];
  return sentences.includes(raw.quote) ? passage : null;
}
