export const reasons = {
  suspected_account_compromise:'Suspected account compromise', unauthorized_admin_change:'Unauthorized admin change',
  ownership_transfer:'Workspace ownership transfer', permanent_deletion:'Permanent account deletion', payment_reversal:'Payment reversal',
  refund_review:'Refund review', human_requested:'Human support requested', insufficient_evidence:'Insufficient knowledge evidence',
  unsafe_input:'Attempt to override support policy', manual:'Escalated by reviewer'
};
const high = new Set(['suspected_account_compromise','unauthorized_admin_change','payment_reversal','permanent_deletion','ownership_transfer']);
export function queueTicket(conversation, reason, question, at) {
  if (conversation.review) return conversation.review;
  conversation.review = {
    id:'REV-' + conversation.id,
    question, reason, priority:high.has(reason) ? 'High' : 'Normal',
    status:'Open', createdAt:at, updatedAt:at, reviewer:'', notes:[], actions:[{type:'Opened',at}]
  };
  conversation.status = 'Escalated';
  return conversation.review;
}
export function reviewAction(conversation, input, at) {
  const review = conversation.review;
  if (!review) throw new Error('This conversation has no review ticket.');
  const { action, reviewer, note, reply } = input;
  if (review.status === 'Resolved' && action !== 'Reopen') throw new Error('Reopen this review before adding an action.');
  if (action === 'Resolve' && !note) throw new Error('Enter a resolution note.');
  if (action === 'Save' && !reviewer && !note && !reply) throw new Error('Enter a reviewer, note or customer reply.');
  if (reviewer) review.reviewer = reviewer;
  if (note) review.notes.push({text:note,at,by:review.reviewer || 'Support reviewer',kind:action === 'Resolve' ? 'Resolution' : 'Note'});
  if (reply) conversation.messages.push({role:'staff',text:reply,at});
  if (action === 'Resolve') {
    review.status = 'Resolved';
    conversation.status = 'Resolved';
  } else if (action === 'Reopen') {
    review.status = 'Open';
    conversation.status = 'Escalated';
  } else {
    review.status = 'In review';
  }
  review.actions.push({type:reply && action === 'Save' ? 'Replied' : action === 'Save' ? 'Reviewed' : action,at,by:review.reviewer || 'Support reviewer'});
  review.updatedAt = at;
}
