// "Live chat" panel on an agent's page: the public chat link, an embed snippet,
// how the agent behaves, and its most recent conversations.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { conversationApi, publicChatApi } from '../api/conversationApi';
import Icon from './Icon';

const timeAgo = (d) => {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

export default function AgentLiveChat({ agent }) {
  const [copied, setCopied] = useState(null);
  const [recent, setRecent] = useState(null);
  const [aiPowered, setAiPowered] = useState(null);
  const url = `${window.location.origin}/chat/${agent.id}`;
  const embed = `<iframe src="${url}" title="${agent.name}" style="width:400px;height:620px;border:0;border-radius:16px"></iframe>`;

  useEffect(() => { publicChatApi.agent(agent.id).then((a) => setAiPowered(a.aiPowered)).catch(() => {}); }, [agent.id]);

  useEffect(() => {
    let alive = true;
    const load = () => conversationApi.list({ agentId: agent.id, limit: 5 })
      .then((r) => { if (alive) setRecent(r.data.data); }).catch(() => alive && setRecent([]));
    load();
    const t = setInterval(load, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [agent.id]);

  const copy = async (text, key) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1800); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="live-chat-grid">
      <section className="card live-chat-card">
        <div className="card-header">
          <span className="card-title"><Icon name="chat" size={16} /> Live chat</span>
          <span className="pill pill--green"><span className="live-dot" /> Online</span>
        </div>
        <div className="card-body live-chat-body">
          <label className="field-label" htmlFor="chat-url">Public chat link</label>
          <div className="copy-row">
            <input id="chat-url" className="copy-input" readOnly value={url} onFocus={(e) => e.target.select()} />
            <button className="btn btn-ghost btn-sm" onClick={() => copy(url, 'url')}><Icon name="copy" size={14} /> {copied === 'url' ? 'Copied' : 'Copy'}</button>
            <a className="btn btn-primary btn-sm" href={`/chat/${agent.id}`} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Open</a>
          </div>
          <details className="embed-details">
            <summary>Embed on a website</summary>
            <div className="copy-row">
              <code className="embed-code">{embed}</code>
              <button className="btn btn-ghost btn-sm" onClick={() => copy(embed, 'embed')}><Icon name="copy" size={14} /> {copied === 'embed' ? 'Copied' : 'Copy'}</button>
            </div>
          </details>
          <ul className="behaviour-list">
            <li><Icon name="sparkles" size={14} /> {aiPowered === false
              ? 'Demo mode: keyword replies. Add a GEMINI_API_KEY to the server for real AI replies'
              : `Replies with Gemini using this agent's instructions (${agent.language || 'English'})`}</li>
            <li><Icon name="flag" size={14} /> {agent.reviewRequired
              ? 'Every reply waits for a person to approve it'
              : 'Replies about prices, medical advice or uncertain topics wait for review'}</li>
            <li><Icon name="hand" size={14} /> Your team can take over any conversation</li>
          </ul>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <span className="card-title">Recent conversations</span>
          <Link to={`/conversations?agentId=${agent.id}`} className="link-btn">Open inbox <Icon name="arrowRight" size={13} /></Link>
        </div>
        <div className="recent-list">
          {recent === null ? <div className="loading"><div className="spinner" /></div>
            : recent.length === 0 ? <div className="empty">No chats yet. Open the chat link and say hello.</div>
            : recent.map((c) => (
              <Link key={c.id} to={`/conversations?id=${c.id}`} className="recent-item">
                <span className="inbox-avatar inbox-avatar--sm">{c.visitorName.slice(0, 1).toUpperCase()}</span>
                <span className="recent-main">
                  <span className="recent-name">{c.visitorName}</span>
                  <span className="recent-preview">{c.lastMessage?.status === 'PENDING_REVIEW' ? 'Reply waiting for review' : c.lastMessage?.content || 'No messages yet'}</span>
                </span>
                <span className="recent-side">
                  {c.pendingReviews > 0 && <span className="count-badge">{c.pendingReviews}</span>}
                  <span className="inbox-time">{timeAgo(c.lastMessageAt)}</span>
                </span>
              </Link>
            ))}
        </div>
      </section>
    </div>
  );
}
