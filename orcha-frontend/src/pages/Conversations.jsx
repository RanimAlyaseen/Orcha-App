// Team inbox: every live chat with Orcha's agents, updated every few seconds.
// Reviewers can approve held replies inline, reply as a person (takes the chat
// over from the agent), hand it back, or close it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { conversationApi } from '../api/conversationApi';
import { reviewQueueApi } from '../api/reviewQueueApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConversationThread from '../components/ConversationThread';
import Icon from '../components/Icon';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'review', label: 'Needs review' },
  { id: 'HANDED_OFF', label: 'With team' },
  { id: 'CLOSED', label: 'Closed' },
];

const STATUS_PILL = {
  OPEN: { label: 'Agent handling', cls: 'pill pill--green' },
  HANDED_OFF: { label: 'Team handling', cls: 'pill pill--blue' },
  CLOSED: { label: 'Closed', cls: 'pill pill--grey' },
};

function timeAgo(d) {
  const s = Math.max(1, Math.round((Date.now() - new Date(d)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export default function Conversations() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const agentFilter = params.get('agentId') || '';
  const [filter, setFilter] = useState('all');
  const [list, setList] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadList = useCallback(async () => {
    const query = {};
    if (agentFilter) query.agentId = agentFilter;
    if (filter === 'HANDED_OFF' || filter === 'CLOSED') query.status = filter;
    try {
      const res = await conversationApi.list(query);
      const rows = res.data.data;
      setList(filter === 'review' ? rows.filter((c) => c.pendingReviews > 0) : rows);
    } catch { setList((l) => l || []); }
  }, [filter, agentFilter]);

  const loadConversation = useCallback(async () => {
    if (!selectedId) { setConversation(null); return; }
    try { setConversation((await conversationApi.getOne(selectedId)).data.data); }
    catch { setConversation(null); }
  }, [selectedId]);

  useEffect(() => { loadList(); const t = setInterval(loadList, 5000); return () => clearInterval(t); }, [loadList]);
  useEffect(() => { loadConversation(); const t = setInterval(loadConversation, 4000); return () => clearInterval(t); }, [loadConversation]);
  const messageCount = conversation?.messages.length;
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }); }, [selectedId, messageCount]);

  const select = (id) => { const next = new URLSearchParams(params); next.set('id', id); setParams(next); };

  const onReview = async (reviewId, action, payload) => {
    try {
      if (action === 'approve') await reviewQueueApi.approve(reviewId);
      if (action === 'edit') await reviewQueueApi.edit(reviewId, payload);
      if (action === 'reject') await reviewQueueApi.reject(reviewId, payload);
      toast(action === 'reject' ? 'Reply rejected. The visitor was told your team will follow up.' : 'Reply sent to the visitor.');
      loadConversation(); loadList(); window.dispatchEvent(new Event('orcha:counts'));
    } catch (e) { toast(e.response?.data?.error?.message || 'Action failed.', 'error'); }
  };

  const sendReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      setConversation((await conversationApi.reply(selectedId, reply)).data.data);
      setReply('');
      loadList();
    } catch (err) { toast(err.response?.data?.error?.message || 'Could not send.', 'error'); }
    finally { setSending(false); }
  };

  const setStatus = async (status) => {
    try { setConversation((await conversationApi.setStatus(selectedId, status)).data.data); loadList(); window.dispatchEvent(new Event('orcha:counts')); }
    catch (err) { toast(err.response?.data?.error?.message || 'Could not update.', 'error'); }
  };

  const pill = conversation ? STATUS_PILL[conversation.status] : null;

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Conversations</div>
          <div className="topbar-sub">Live chats between visitors and your agents</div>
        </div>
        <a className="btn btn-ghost" href="/chat/featured" target="_blank" rel="noreferrer">
          <Icon name="external" size={15} /> Open a test chat
        </a>
      </div>

      <div className="inbox">
        <div className="inbox-list">
          <div className="seg">
            {FILTERS.map((f) => (
              <button key={f.id} className={`seg-btn${filter === f.id ? ' active' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
            ))}
          </div>
          {agentFilter && (
            <div className="inbox-filter-note">
              Filtered to one agent · <button className="link-btn" onClick={() => { const n = new URLSearchParams(params); n.delete('agentId'); setParams(n); }}>show all</button>
            </div>
          )}
          {list === null ? <div className="loading"><div className="spinner" /></div>
            : list.length === 0 ? (
              <div className="inbox-empty">
                <Icon name="inbox" size={28} />
                <p>No conversations here yet.</p>
                <a href="/chat/featured" target="_blank" rel="noreferrer" className="link-btn">Start one from the public chat</a>
              </div>
            ) : list.map((c) => (
              <button key={c.id} className={`inbox-item${c.id === selectedId ? ' active' : ''}`} onClick={() => select(c.id)}>
                <div className="inbox-avatar">{c.visitorName.slice(0, 1).toUpperCase()}</div>
                <div className="inbox-item-main">
                  <div className="inbox-item-top">
                    <span className="inbox-name">{c.visitorName}</span>
                    <span className="inbox-time">{timeAgo(c.lastMessageAt)}</span>
                  </div>
                  <div className="inbox-agent">{c.agent.name}</div>
                  <div className="inbox-preview">
                    {c.lastMessage ? (c.lastMessage.status === 'PENDING_REVIEW' ? 'Reply waiting for review' : c.lastMessage.content) : 'No messages yet'}
                  </div>
                </div>
                {c.pendingReviews > 0 && <span className="count-badge" title="Replies waiting for review">{c.pendingReviews}</span>}
              </button>
            ))}
        </div>

        <div className="inbox-detail">
          {!selectedId ? (
            <div className="inbox-placeholder">
              <Icon name="chat" size={34} />
              <h3>Select a conversation</h3>
              <p>Approve held replies, jump in as a person, or hand the chat back to the agent.</p>
            </div>
          ) : !conversation ? <div className="loading"><div className="spinner" /></div> : (
            <>
              <div className="inbox-detail-head">
                <div>
                  <div className="inbox-detail-title">{conversation.visitorName}</div>
                  <div className="inbox-detail-sub">
                    with <Link to={`/agents/${conversation.agent.id}`}>{conversation.agent.name}</Link> · Web chat · started {timeAgo(conversation.createdAt)} ago
                  </div>
                </div>
                <div className="inbox-detail-actions">
                  {pill && <span className={pill.cls}>{pill.label}</span>}
                  {conversation.status === 'OPEN' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('HANDED_OFF')}><Icon name="hand" size={14} /> Take over</button>}
                  {conversation.status === 'HANDED_OFF' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus('OPEN')}><Icon name="agents" size={14} /> Hand back to agent</button>}
                  {conversation.status !== 'CLOSED'
                    ? <button className="btn btn-ghost btn-sm" onClick={() => setStatus('CLOSED')}>Close</button>
                    : <button className="btn btn-ghost btn-sm" onClick={() => setStatus('OPEN')}>Reopen</button>}
                </div>
              </div>
              <div className="inbox-thread">
                <ConversationThread conversation={conversation} onReview={onReview} />
                <div ref={bottomRef} />
              </div>
              {conversation.status !== 'CLOSED' && (
                <form className="inbox-composer" onSubmit={sendReply}>
                  <input className="chat-input" value={reply} onChange={(e) => setReply(e.target.value)}
                    placeholder={`Reply as ${user?.name || 'yourself'}${conversation.status === 'OPEN' ? ' (pauses the agent)' : ''}…`} aria-label="Reply" />
                  <button className="btn btn-primary" disabled={sending || !reply.trim()}><Icon name="send" size={15} /> Send</button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
