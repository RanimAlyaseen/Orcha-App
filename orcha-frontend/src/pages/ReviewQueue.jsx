// Review Queue: agent replies held back by guardrails (or by agents that review
// everything). Split view: queue on the left, the draft with its full
// conversation and the decision controls on the right.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { reviewQueueApi } from '../api/reviewQueueApi';
import { conversationApi } from '../api/conversationApi';
import { useToast } from '../context/ToastContext';
import ConversationThread, { FlagChips } from '../components/ConversationThread';
import Icon from '../components/Icon';

const FILTERS = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'SENT', label: 'Sent' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
];

const STATUS_PILL = {
  PENDING: 'pill pill--amber', APPROVED: 'pill pill--green', EDITED: 'pill pill--green',
  SENT: 'pill pill--blue', REJECTED: 'pill pill--red',
};
const STATUS_LABEL = { PENDING: 'Waiting', APPROVED: 'Approved', EDITED: 'Edited', SENT: 'Sent', REJECTED: 'Rejected' };

const fmtT = (d) => new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function ReviewQueue() {
  const toast = useToast();
  const [status, setStatus] = useState('PENDING');
  const [items, setItems] = useState(null);
  const [selected, setSelected] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [mode, setMode] = useState(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await reviewQueueApi.getAll(1, status);
      setItems(res.data.data);
    } catch { setItems((i) => i || []); }
  }, [status]);

  useEffect(() => { setItems(null); setSelected(null); load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  // Keep a valid selection: default to the first item in the list.
  useEffect(() => {
    if (!items) return;
    if (!selected || !items.some((i) => i.id === selected.id)) setSelected(items[0] || null);
    else setSelected(items.find((i) => i.id === selected.id));
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedId = selected?.id;
  const selectedConversationId = selected?.conversationId;
  useEffect(() => {
    setMode(null); setNote('');
    setText(selected?.editedOutput || selected?.originalOutput || '');
    setConversation(null);
    if (selectedConversationId) {
      conversationApi.getOne(selectedConversationId).then((r) => setConversation(r.data.data)).catch(() => {});
    }
  }, [selectedId, selectedConversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn, message) => {
    setBusy(true);
    try { await fn(); toast(message); setMode(null); window.dispatchEvent(new Event('orcha:counts')); await load(); }
    catch (e) { toast(e.response?.data?.error?.message || 'Action failed.', 'error'); }
    finally { setBusy(false); }
  };
  const isChat = Boolean(selected?.conversationId);

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Review Queue</div>
          <div className="topbar-sub">Replies your agents held back for a person to check</div>
        </div>
        <Link to="/conversations" className="btn btn-ghost"><Icon name="chat" size={15} /> Conversations</Link>
      </div>

      <div className="inbox">
        <div className="inbox-list">
          <div className="seg">
            {FILTERS.map((f) => (
              <button key={f.label} className={`seg-btn${status === f.value ? ' active' : ''}`} onClick={() => setStatus(f.value)}>{f.label}</button>
            ))}
          </div>
          {items === null ? <div className="loading"><div className="spinner" /></div>
            : items.length === 0 ? (
              <div className="inbox-empty">
                <Icon name="check" size={28} />
                <p>{status === 'PENDING' ? 'All caught up. Nothing is waiting for review.' : 'Nothing here yet.'}</p>
              </div>
            ) : items.map((i) => (
              <button key={i.id} className={`inbox-item${i.id === selected?.id ? ' active' : ''}`} onClick={() => setSelected(i)}>
                <div className="inbox-item-main">
                  <div className="inbox-item-top">
                    <span className="inbox-name">{i.agent?.name}</span>
                    <span className={STATUS_PILL[i.status]}>{STATUS_LABEL[i.status]}</span>
                  </div>
                  <div className="inbox-preview">{i.editedOutput || i.originalOutput}</div>
                  <div className="inbox-agent">{i.flagReason ? i.flagReason.split(' · ')[0] : (i.conversationId ? 'Web chat' : 'Webhook event')} · {fmtT(i.createdAt)}</div>
                </div>
              </button>
            ))}
        </div>

        <div className="inbox-detail">
          {!selected ? (
            <div className="inbox-placeholder">
              <Icon name="review" size={34} />
              <h3>Nothing selected</h3>
              <p>When an agent holds a reply, it appears here with the reason and the full conversation.</p>
            </div>
          ) : (
            <div className="review-detail">
              <div className="inbox-detail-head">
                <div>
                  <div className="inbox-detail-title">{selected.agent?.name}</div>
                  <div className="inbox-detail-sub">
                    {isChat && conversation ? <>Reply to <Link to={`/conversations?id=${selected.conversationId}`}>{conversation.visitorName}</Link> · </> : null}
                    {fmtT(selected.createdAt)}
                  </div>
                </div>
                <span className={STATUS_PILL[selected.status]}>{STATUS_LABEL[selected.status]}</span>
              </div>

              <div className="review-body">
                <section className="review-card">
                  <div className="review-card-label"><Icon name="sparkles" size={14} /> Draft reply</div>
                  {mode === 'edit' ? (
                    <textarea className="review-textarea" rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edited reply" />
                  ) : (
                    <div className="review-draft">{selected.editedOutput || selected.originalOutput}</div>
                  )}
                  {selected.editedOutput && selected.editedOutput !== selected.originalOutput && mode !== 'edit' && (
                    <details className="review-original"><summary>Original draft</summary>{selected.originalOutput}</details>
                  )}
                  <FlagChips reason={selected.flagReason} />
                  {selected.reviewNote && <p className="review-hint">Reviewer note: {selected.reviewNote}</p>}

                  {selected.status === 'PENDING' && (
                    mode === 'reject' ? (
                      <div className="review-inline">
                        <input className="review-input" placeholder="Reason (optional, internal)" value={note} onChange={(e) => setNote(e.target.value)} />
                        {isChat && <p className="review-hint">The visitor will be told a team member will follow up.</p>}
                        <div className="review-actions">
                          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act(() => reviewQueueApi.reject(selected.id, note), 'Reply rejected.')}>Reject reply</button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : mode === 'edit' ? (
                      <div className="review-actions">
                        <button className="btn btn-primary btn-sm" disabled={busy || !text.trim()}
                          onClick={() => act(() => reviewQueueApi.edit(selected.id, text), isChat ? 'Edited reply sent to the visitor.' : 'Edit saved.')}>
                          <Icon name="send" size={14} /> {isChat ? 'Send edited reply' : 'Save edit'}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>Cancel</button>
                      </div>
                    ) : (
                      <div className="review-actions">
                        <button className="btn btn-primary btn-sm" disabled={busy}
                          onClick={() => act(() => reviewQueueApi.approve(selected.id), isChat ? 'Reply sent to the visitor.' : 'Approved.')}>
                          <Icon name="check" size={14} /> {isChat ? 'Approve & send' : 'Approve'}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setMode('edit')}><Icon name="edit" size={14} /> Edit</button>
                        <button className="btn btn-danger btn-sm" onClick={() => setMode('reject')}><Icon name="x" size={14} /> Reject</button>
                      </div>
                    )
                  )}
                  {!isChat && ['APPROVED', 'EDITED'].includes(selected.status) && (
                    <div className="review-actions">
                      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => reviewQueueApi.markSent(selected.id), 'Marked as sent.')}>Mark as sent</button>
                    </div>
                  )}
                </section>

                {isChat ? (
                  <section className="review-context">
                    <div className="review-card-label"><Icon name="chat" size={14} /> Conversation</div>
                    {conversation ? <ConversationThread conversation={conversation} highlightMessageId={selected.messageId} />
                      : <div className="loading"><div className="spinner" /></div>}
                  </section>
                ) : (
                  <p className="review-hint">This item came from an external agent through Orcha's webhook, so there is no chat transcript. After approving, your system delivers it and you can mark it as sent.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
