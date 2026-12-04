export const articles = [
  { id: 'kb-plans', title: 'Plans and billing', text: 'Relay plans are billed monthly. Workspace admins can download invoices from Settings → Billing. To change billing details, contact the account owner. Refund requests require a human review.' },
  { id: 'kb-onboarding', title: 'Workspace onboarding', text: 'To onboard a client, confirm the primary contact, configure the workspace, run a handoff call, and confirm readiness. To onboard a support agent, verify their account, assign training, shadow a conversation, and confirm readiness.' },
  { id: 'kb-access', title: 'Account access and passwords', text: 'For a forgotten password, use the password reset link on the workspace sign-in page if provided by your identity provider. Ask your workspace admin for a fresh invite if the original has expired. Never share credentials or reset codes in chat.' },
  { id: 'kb-voice', title: 'Using voice support', text: 'Voice support uses your browser microphone to transcribe a turn. Review the transcript before sending. The agent can read its response aloud when speech synthesis is supported. Allow microphone access on the trusted workspace origin.' },
  { id: 'kb-response', title: 'Support team coaching guide', text: 'Aim for customer satisfaction of at least 90%, first response under 10 minutes, and resolution of at least 80% of handled conversations. Review sample conversations with the agent and agree on one measurable coaching goal. Managers make final decisions.' },
  { id: 'kb-escalate', title: 'When to escalate', text: 'Route suspected fraud, security concerns, refund requests and requests for a human to the support team. Include the customer’s stated issue and avoid collecting payment details, passwords or sensitive account information.' }
];
export const checklists = {
  Client: ['Confirm primary contact', 'Configure workspace', 'Run handoff call', 'Confirm readiness'],
  Agent: ['Verify account', 'Assign training', 'Shadow conversation', 'Confirm readiness']
};
export function sample() {
  return {
    people: [
      {id:'p1', name:'Maya Patel', email:'maya@example.test', handled:48, resolved:45, csat:97, response:4},
      {id:'p2', name:'Jordan Lee', email:'jordan@example.test', handled:39, resolved:32, csat:91, response:8},
      {id:'p3', name:'Sam Rivera', email:'sam@example.test', handled:31, resolved:22, csat:86, response:12}
    ],
    onboarding: [
      {id:'o1', name:'Northstar Studio', email:'hello@northstar.example', type:'Client', done:[0,1,2]},
      {id:'o2', name:'Avery Morgan', email:'avery@example.test', type:'Agent', done:[0,1]},
      {id:'o3', name:'Fieldwork Co.', email:'ops@fieldwork.example', type:'Client', done:[]}
    ],
    tickets: [
      {id:'t1', name:'Alex Chen', email:'alex@example.test', subject:'Invoice download', channel:'Chat', status:'Open', messages:[{ role:'user', text:'Where can I download our invoices?' }]},
      {id:'t2', name:'Taylor Brooks', email:'taylor@example.test', subject:'Workspace invitation', channel:'Voice', status:'Open', messages:[{ role:'user', text:'My invite has expired. What should I do?' }]},
      {id:'t3', name:'Casey Wilson', email:'casey@example.test', subject:'Plan refund', channel:'Chat', status:'Escalated', messages:[{ role:'user', text:'I need help getting a refund.' }, {role:'agent',text:'I’ve flagged this for the support team. Please avoid sharing payment details here.'}]}
    ],
    articles: structuredClone(articles),
    runs: []
  };
}
export function emptyWorkspace() {
  return { people:[], onboarding:[], tickets:[], articles:structuredClone(articles), runs:[] };
}
