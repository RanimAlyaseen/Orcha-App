// Public chat with a built-in agent. No login: the visitor gets a private token
// for their conversation, kept in localStorage so a reload continues the chat.
import { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { publicChatApi } from '../api/conversationApi';
import Icon from '../components/Icon';

const SUGGESTIONS = [
  'What are your opening hours?',
  'Do you accept AXA insurance?',
  'How much is a consultation?',
  "I'd like to book an appointment",
];

const storageKey = (agentId) => `orcha_chat_${agentId}`;
const fmtTime = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function Bubble({ m, teamName }) {
  if (m.role === 'CUSTOMER') {
    return (
      <div className="chat-row chat-row--me">
        <div className="chat-bubble chat-bubble--me">{m.content}<span className="chat-time">{fmtTime(m.createdAt)}</span></div>
      </div>
    );
  }
  if (m.status === 'PENDING_REVIEW') {
    return (
      <div className="chat-row">
        <div className="chat-bubble chat-bubble--pending">
          <Icon name="clock" size={15} />
          <span>A team member is checking this reply before it's sent…</span>
        </div>
      </div>
    );
  }
  return (
    <div className="chat-row">
      <div className={`chat-bubble ${m.role === 'HUMAN' ? 'chat-bubble--human' : 'chat-bubble--agent'}`}>
        {m.role === 'HUMAN' && <span className="chat-author"><Icon name="user" size={12} /> {teamName}</span>}
        {m.content}
        <span className="chat-time">{fmtTime(m.createdAt)}</span>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const { agentId: routeAgentId } = useParams();
  const [agent, setAgent] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [session, setSession] = useState(null);
  const [name, setName] = useState('');
  const [messages, setMessages] = useState([]);
  const [convStatus, setConvStatus] = useState('OPEN');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  // Resolve the agent ("featured" = the landing-page demo agent).
  useEffect(() => {
    const load = routeAgentId === 'featured' ? publicChatApi.featuredAgent() : publicChatApi.agent(routeAgentId);
    load.then((a) => {
      setAgent(a);
      document.title = `Chat with ${a.name} · Orcha`;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey(a.id)) || 'null');
        if (saved?.conversationId && saved?.visitorToken) setSession(saved);
      } catch { /* ignore broken storage */ }
    }).catch((e) => setLoadError(e.message));
  }, [routeAgentId]);

  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      const data = await publicChatApi.messages(session.conversationId, session.visitorToken);
      setMessages(data.messages);
      setConvStatus(data.status);
    } catch (e) {
      if (e.status === 404 || e.status === 401) { localStorage.removeItem(storageKey(agent.id)); setSession(null); }
    }
  }, [session, agent]);

  useEffect(() => { refresh(); }, [refresh]);

  // Poll quickly while a reply is under review or a person is handling the chat.
  const waiting = messages.some((m) => m.status === 'PENDING_REVIEW') || convStatus === 'HANDED_OFF';
  useEffect(() => {
    if (!session) return undefined;
    const t = setInterval(refresh, waiting ? 3000 : 10000);
    return () => clearInterval(t);
  }, [session, waiting, refresh]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, sending]);

  const start = async (e) => {
    e?.preventDefault();
    setError(null);
    try {
      const s = await publicChatApi.start(agent.id, name);
      localStorage.setItem(storageKey(agent.id), JSON.stringify(s));
      setSession(s);
      setMessages([]);
      setConvStatus('OPEN');
    } catch (err) { setError(err.message); }
  };

  const send = async (text) => {
    const content = (text ?? draft).trim();
    if (!content || sending) return;
    setDraft('');
    setError(null);
    setSending(true);
    // Show the visitor's message immediately.
    setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: 'CUSTOMER', content, status: 'DELIVERED', createdAt: new Date().toISOString() }]);
    try {
      const data = await publicChatApi.send(session.conversationId, session.visitorToken, content);
      setMessages(data.messages);
      setConvStatus(data.status);
    } catch (err) {
      setError(err.message);
      refresh();
    } finally { setSending(false); }
  };

  const newChat = () => {
    localStorage.removeItem(storageKey(agent.id));
    setSession(null); setMessages([]); setName('');
  };

  if (loadError) {
    return (
      <div className="chat-page"><div className="chat-shell chat-shell--center">
        <div className="chat-empty-title">This chat isn't available</div>
        <p className="chat-muted">{loadError}</p>
        <Link to="/" className="btn btn-primary">Back to Orcha</Link>
      </div></div>
    );
  }
  if (!agent) return <div className="chat-page"><div className="loading"><div className="spinner" /></div></div>;

  const initials = agent.name.split(' ').map((w) => w[0]).join('').slice(0, 2);

  return (
    <div className="chat-page">
      <div className="chat-layout">
        <section className="chat-shell" aria-label={`Chat with ${agent.name}`}>
          <header className="chat-header">
            <div className="chat-avatar">{initials}</div>
            <div className="chat-header-text">
              <div className="chat-agent-name">{agent.name}</div>
              <div className="chat-agent-sub">
                <span className="live-dot" /> {agent.organizationName} · {agent.aiPowered ? 'AI assistant' : 'Demo assistant'}
              </div>
            </div>
            {session && <button className="btn btn-ghost btn-sm" onClick={newChat}><Icon name="refresh" size={14} /> New chat</button>}
          </header>

          {!session ? (
            <form className="chat-start" onSubmit={start}>
              <div className="chat-start-icon"><Icon name="chat" size={26} /></div>
              <div className="chat-empty-title">Hi! I'm {agent.name}.</div>
              <p className="chat-muted">{agent.description || 'Ask me anything.'}</p>
              <label className="chat-label" htmlFor="visitor-name">Your name (optional)</label>
              <input id="visitor-name" className="chat-input" value={name} maxLength={60}
                placeholder="e.g. Layla" onChange={(e) => setName(e.target.value)} />
              <button className="btn btn-primary chat-start-btn" type="submit">Start chat <Icon name="arrowRight" size={16} /></button>
              {error && <div className="chat-error">{error}</div>}
            </form>
          ) : (
            <>
              <div className="chat-thread">
                {messages.length === 0 && !sending && (
                  <div className="chat-suggestions">
                    <p className="chat-muted">Try one of these:</p>
                    {SUGGESTIONS.map((s) => (
                      <button key={s} type="button" className="chat-chip" onClick={() => send(s)}>{s}</button>
                    ))}
                  </div>
                )}
                {messages.map((m) => <Bubble key={m.id} m={m} teamName={`${agent.organizationName} team`} />)}
                {sending && <div className="chat-row"><div className="chat-bubble chat-bubble--agent chat-typing"><span /><span /><span /></div></div>}
                {convStatus === 'HANDED_OFF' && <div className="chat-system">A member of the team has joined this conversation.</div>}
                {convStatus === 'CLOSED' && <div className="chat-system">This conversation has been closed.</div>}
                <div ref={endRef} />
              </div>
              {error && <div className="chat-error chat-error--inline">{error}</div>}
              <form className="chat-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <input className="chat-input" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000}
                  placeholder={convStatus === 'CLOSED' ? 'This conversation is closed' : 'Type your message…'}
                  disabled={convStatus === 'CLOSED'} aria-label="Message" />
                <button className="chat-send" type="submit" disabled={!draft.trim() || sending || convStatus === 'CLOSED'} aria-label="Send">
                  <Icon name="send" size={18} />
                </button>
              </form>
            </>
          )}
          <footer className="chat-footer">
            <Icon name="lock" size={12} /> Replies on sensitive topics are checked by the team before they're sent · Powered by <Link to="/">Orcha</Link>
          </footer>
        </section>

        <aside className="chat-explainer">
          <div className="chat-explainer-kicker">Live demo</div>
          <h2>You're talking to a real agent running on Orcha.</h2>
          <ol>
            <li><strong>You send a message.</strong> The agent drafts a reply{agent.aiPowered ? ' with Google Gemini' : ''}, using the instructions its team wrote.</li>
            <li><strong>Guardrails check it.</strong> Prices, medical advice or anything the AI is unsure about are held back.</li>
            <li><strong>A person reviews it.</strong> The team approves, edits or rejects it in Orcha's Review Queue, and the result appears here.</li>
          </ol>
          <p className="chat-muted">Ask "How much is a consultation?" to see a reply held for review.</p>
          <Link to="/login" className="btn btn-ghost">See the team's side <Icon name="arrowRight" size={15} /></Link>
        </aside>
      </div>
    </div>
  );
}
