const updatedAt = '2026-12-07';
const article = (id,title,category,tags,text) => ({id,title,category,tags,text,updatedAt});
export const articles = [
  article('KB-001','Download invoices','Billing',['invoice','download','receipt'], 'Open Settings → Billing → Invoices. Select the billing month and choose Download PDF. Only billing administrators can download workspace invoices.'),
  article('KB-002','Update billing details','Billing',['billing details','payment method','billing address','credit card'], 'Open Settings → Billing → Payment details. A billing administrator can edit the billing address or update the payment method through the secure billing page.'),
  article('KB-003','Reset your password','Account access',['forgot password','password reset','sign in','forgotten password'], 'On the Relay sign-in page, choose Forgot password and enter your registered email address. Follow the reset link from your inbox. Do not share verification codes.'),
  article('KB-004','Invite team members','Account access',['invite','invitation','expired invite','team member'], 'Open Settings → Team and select Invite member. Enter their work email and choose a role. If an invitation expired, a workspace admin can send a fresh invite from the pending invitations list.'),
  article('KB-005','Onboard a new client','Getting started',['client onboarding','customer onboarding','checklist'], 'Open Onboarding and start a Client checklist. Confirm the primary contact, configure the workspace, run a handoff call, and confirm readiness.'),
  article('KB-006','Set up a workspace','Getting started',['workspace setup','create workspace','new workspace','timezone'], 'Open Settings → Workspace and select Create workspace. Give it a fictional company name, choose the default timezone, and save. Add team members from Settings → Team.'),
  article('KB-007','Allow microphone access','Channels',['microphone','dictation','voice support','mic permission'], 'Open your browser site permissions and allow microphone access for your Relay workspace. Return to the conversation, select Use microphone, and review your transcript before sending.'),
  article('KB-008','Manage notification preferences','Preferences',['notification','alert','email notification','mute'], 'Open Settings → Notifications. Turn off email notifications or choose the daily digest. Save your changes before leaving the page.'),
  article('KB-009','Compare subscription plans','Billing',['plan','subscription','pricing','tier'], 'The fictional Starter plan supports five seats. The Team plan supports 25 seats and includes reporting. Both plans use monthly billing.'),
  article('KB-010','Supported integrations','Integrations',['integration','slack','webhook','csv export'], 'Relay supports fictional Slack notifications, outbound webhooks, and CSV exports. Manage these connections in Settings → Integrations.'),
  {...article('kb-response','Support team coaching guide','Internal',['coaching','resolution','satisfaction'], 'Aim for customer satisfaction of at least 90%, first response under 10 minutes, and resolution of at least 80%. Review sample conversations and agree on one measurable coaching goal.'),internal:true}
];

export const checklists = {
  Client: ['Confirm primary contact', 'Configure workspace', 'Run handoff call', 'Confirm readiness'],
  Agent: ['Verify account', 'Assign training', 'Shadow conversation', 'Confirm readiness']
};
export function sample() {
  return {
    catalogVersion:2,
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
  return { catalogVersion:2, people:[], onboarding:[], tickets:[], articles:structuredClone(articles), runs:[] };
}
