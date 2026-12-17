// Activity timeline used on the dashboard, the Activity Log and agent pages.
import Icon from './Icon';

const ICON = {
  CONVERSATION_STARTED: 'chat', CONVERSATION_UPDATED: 'hand', AGENT_REPLIED: 'sparkles', HUMAN_REPLIED: 'user',
  REVIEW_REQUESTED: 'clock', REVIEW_APPROVED: 'check', REVIEW_EDITED: 'edit', REVIEW_REJECTED: 'x',
  TASK_CREATED: 'tasks', TASK_STARTED: 'tasks', TASK_STATUS_CHANGED: 'tasks', TASK_COMPLETED: 'check',
  AGENT_CREATED: 'agents', MESSAGE_RECEIVED: 'inbox', MESSAGE_SENT: 'send', OUTPUT_GENERATED: 'sparkles',
  AGENT_EVENT_RECEIVED: 'bolt', AGENT_EVENT_SIMULATED: 'bolt', ERROR: 'flag', TASK_FAILED: 'flag',
};
const TONE = {
  REVIEW_REQUESTED: 'amber', REVIEW_REJECTED: 'red', ERROR: 'red', TASK_FAILED: 'red',
  REVIEW_APPROVED: 'blue', REVIEW_EDITED: 'blue', HUMAN_REPLIED: 'blue', CONVERSATION_UPDATED: 'blue',
};
const label = (type) => (type || '').toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function timeAgo(d) {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function ActivityFeed({ logs, showAgent = true, showType = false, empty = 'No activity yet.' }) {
  if (!logs?.length) return <div className="empty">{empty}</div>;
  return (
    <ul className="timeline">
      {logs.map((log) => (
        <li key={log.id} className="timeline-item">
          <span className={`timeline-icon timeline-icon--${TONE[log.eventType] || 'green'}`}>
            <Icon name={ICON[log.eventType] || 'bolt'} size={13} />
          </span>
          <div className="timeline-body">
            <div className="timeline-text">{log.message}</div>
            <div className="timeline-meta">
              {showType && <span className="timeline-type">{label(log.eventType)}</span>}
              {showAgent && log.agent?.name ? `${log.agent.name} · ` : ''}
              <time dateTime={log.createdAt} title={new Date(log.createdAt).toLocaleString()}>{timeAgo(log.createdAt)}</time>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
