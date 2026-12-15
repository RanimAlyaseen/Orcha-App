// Team-side transcript of a conversation. Held agent replies show their flag
// reasons and, when onReview is given, inline Approve / Edit / Reject controls.
import { useState } from 'react';
import Icon from './Icon';

const fmtTime = (d) => new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function FlagChips({ reason }) {
  if (!reason) return null;
  return (
    <div className="flag-chips">
      {reason.split(' · ').map((r) => <span key={r} className="flag-chip"><Icon name="flag" size={11} /> {r}</span>)}
    </div>
  );
}

function PendingControls({ message, onReview }) {
  const [mode, setMode] = useState(null);
  const [text, setText] = useState(message.content);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action, payload) => {
    setBusy(true);
    try { await onReview(message.review.id, action, payload); } finally { setBusy(false); setMode(null); }
  };

  if (mode === 'edit') {
    return (
      <div className="review-inline">
        <textarea className="review-textarea" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edited reply" />
        <div className="review-actions">
          <button className="btn btn-primary btn-sm" disabled={busy || !text.trim()} onClick={() => run('edit', text)}><Icon name="send" size={14} /> Send edited reply</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Cancel</button>
        </div>
      </div>
    );
  }
  if (mode === 'reject') {
    return (
      <div className="review-inline">
        <input className="review-input" placeholder="Reason (optional, internal)" value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="review-hint">The visitor will be told a team member will follow up, and the chat is handed to your team.</p>
        <div className="review-actions">
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run('reject', note)}>Reject reply</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="review-actions">
      <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run('approve')}><Icon name="check" size={14} /> Approve &amp; send</button>
      <button className="btn btn-ghost btn-sm" onClick={() => setMode('edit')}><Icon name="edit" size={14} /> Edit</button>
      <button className="btn btn-danger btn-sm" onClick={() => setMode('reject')}><Icon name="x" size={14} /> Reject</button>
    </div>
  );
}

export default function ConversationThread({ conversation, onReview, highlightMessageId }) {
  return (
    <div className="thread">
      {conversation.messages.map((m) => {
        const isCustomer = m.role === 'CUSTOMER';
        const held = m.status === 'PENDING_REVIEW';
        const rejected = m.status === 'REJECTED';
        const label = isCustomer ? conversation.visitorName
          : m.role === 'HUMAN' ? (m.source || 'Team')
          : `${conversation.agent?.name || 'Agent'}${m.source === 'GEMINI' ? ' · Gemini' : m.source === 'SCRIPTED' ? ' · scripted' : ''}`;
        return (
          <div key={m.id} className={`thread-row ${isCustomer ? 'thread-row--in' : 'thread-row--out'}`}>
            <div className={[
              'thread-bubble',
              isCustomer ? 'thread-bubble--customer' : m.role === 'HUMAN' ? 'thread-bubble--human' : 'thread-bubble--agent',
              held ? 'thread-bubble--held' : '', rejected ? 'thread-bubble--rejected' : '',
              highlightMessageId === m.id ? 'thread-bubble--focus' : '',
            ].join(' ')}>
              <div className="thread-meta">
                <span>{label}</span>
                <span>{fmtTime(m.createdAt)}</span>
              </div>
              {held && <div className="thread-state thread-state--held"><Icon name="clock" size={12} /> Held for review · not visible to the visitor</div>}
              {rejected && <div className="thread-state thread-state--rejected"><Icon name="x" size={12} /> Rejected · never sent</div>}
              {m.review?.status === 'SENT' && m.review.originalOutput !== m.content && (
                <div className="thread-state"><Icon name="edit" size={12} /> Edited by reviewer before sending</div>
              )}
              <div className="thread-text">{m.content}</div>
              {(held || rejected) && <FlagChips reason={m.review?.flagReason} />}
              {held && onReview && m.review && <PendingControls message={m} onReview={onReview} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
