// Main dashboard — shows summary stats, event/task charts, and recent activity feed
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { dashboardApi } from '../api/dashboardApi';
import { useFetch } from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import { useEffect } from 'react';
import Icon from '../components/Icon';

const STATUS_COLORS = { TODO: '#6366F1', IN_PROGRESS: '#B7770D', DONE: '#1E4D35', CANCELLED: '#aaa' };
const EVENT_COLORS = {
  MESSAGE_RECEIVED: '#1E4D35', MESSAGE_SENT: '#2E6B4A', TASK_STARTED: '#6366F1',
  TASK_COMPLETED: '#059669', TASK_FAILED: '#EF4444', OUTPUT_GENERATED: '#8B5CF6',
  ERROR: '#EF4444', CUSTOM: '#888',
};
const EVENT_BADGE_CLASS = {
  MESSAGE_RECEIVED: 'log-event log-event-green', MESSAGE_SENT: 'log-event log-event-green',
  TASK_STARTED: 'log-event log-event-blue', TASK_COMPLETED: 'log-event log-event-green',
  TASK_FAILED: 'log-event log-event-red', OUTPUT_GENERATED: 'log-event log-event-purple',
  ERROR: 'log-event log-event-red', STATUS_CHANGED: 'log-event log-event-amber',
};
const EVENT_DOT_CLASS = {
  ERROR: 'log-dot log-dot-error', TASK_FAILED: 'log-dot log-dot-error',
  STATUS_CHANGED: 'log-dot log-dot-status',
};

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function fmtT(d) {
  return new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const TooltipStyle = { background: '#fff', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 };

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: summary, loading: sLoading, refetch: refetchSummary } = useFetch(() => dashboardApi.summary());
  const { data: tasksByStatus } = useFetch(() => dashboardApi.tasksByStatus());
  const { data: eventsByType } = useFetch(() => dashboardApi.eventsByType());
  const { data: recentActivity, refetch: refetchActivity } = useFetch(() => dashboardApi.recentActivity());

  // Keep the numbers and the activity feed live.
  useEffect(() => {
    const t = setInterval(() => { refetchSummary(); refetchActivity(); }, 10000);
    return () => clearInterval(t);
  }, [refetchSummary, refetchActivity]);

  const taskChartData = tasksByStatus
    ? Object.entries(tasksByStatus).map(([status, count]) => ({ name: status.replace(/_/g, ' '), status, count }))
    : [];

  const eventChartData = Array.isArray(eventsByType)
    ? eventsByType.map(e => ({ name: e.type.replace(/_/g, ' '), type: e.type, count: e.count }))
    : [];

  const pendingCount = summary?.pendingReviews ?? 0;
  // Skip titles such as "Dr." so the greeting uses the person's name.
  const firstName = user?.name?.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(' ')?.[0] || 'there';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">{getGreeting()}, {firstName}</div>
          <div className="topbar-sub">{today}</div>
        </div>
        <div className="topbar-actions">
          <a className="btn btn-ghost" href="/chat/featured" target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Open test chat</a>
          <button className="btn btn-primary" onClick={() => navigate('/conversations')}><Icon name="chat" size={15} /> Conversations</button>
        </div>
      </div>

      <div className="page-body">
        {sLoading && !summary ? (
          <div className="loading"><div className="spinner" /></div>
        ) : (
          <>
            {pendingCount > 0 && (
              <button className="attention-banner" onClick={() => navigate('/review-queue')}>
                <Icon name="clock" size={18} />
                <span><strong>{pendingCount} {pendingCount === 1 ? 'reply is' : 'replies are'} waiting for review.</strong> Visitors are waiting until someone approves, edits or rejects them.</span>
                <span className="attention-cta">Review now <Icon name="arrowRight" size={14} /></span>
              </button>
            )}

            <div className="stats-row">
              <button className="stat-tile" onClick={() => navigate('/conversations')}>
                <span className="stat-tile-icon stat-tile-icon--green"><Icon name="chat" size={18} /></span>
                <span className="stat-tile-label">Open conversations</span>
                <span className="stat-tile-value">{summary?.openConversations ?? 0}</span>
                <span className="stat-tile-sub">{summary?.conversationsToday ?? 0} started today</span>
              </button>
              <button className={`stat-tile${pendingCount > 0 ? ' stat-tile--alert' : ''}`} onClick={() => navigate('/review-queue')}>
                <span className="stat-tile-icon stat-tile-icon--amber"><Icon name="review" size={18} /></span>
                <span className="stat-tile-label">Waiting for review</span>
                <span className="stat-tile-value">{pendingCount}</span>
                <span className="stat-tile-sub">{pendingCount > 0 ? 'Needs a person' : 'All clear'}</span>
              </button>
              <button className="stat-tile" onClick={() => navigate('/activity-logs')}>
                <span className="stat-tile-icon stat-tile-icon--blue"><Icon name="bolt" size={18} /></span>
                <span className="stat-tile-label">Events today</span>
                <span className="stat-tile-value">{summary?.eventsToday ?? 0}</span>
                <span className="stat-tile-sub">Messages, replies and reviews</span>
              </button>
              <button className="stat-tile" onClick={() => navigate('/agents')}>
                <span className="stat-tile-icon stat-tile-icon--purple"><Icon name="agents" size={18} /></span>
                <span className="stat-tile-label">Active agents</span>
                <span className="stat-tile-value">{summary?.connectedAgents ?? 0}</span>
                <span className="stat-tile-sub">{summary?.members ?? 0} team {summary?.members === 1 ? 'member' : 'members'}</span>
              </button>
            </div>

            {/* Charts */}
            <div className="dashboard-charts">
              <div className="card">
                <div className="card-header">
                  <span className="card-title">Events by Type</span>
                  <span className="card-meta">{eventChartData.reduce((a, b) => a + b.count, 0)} total</span>
                </div>
                <div className="card-body" style={{ paddingTop: 8 }}>
                  {eventChartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={eventChartData} margin={{ top: 4, right: 4, left: -20, bottom: 24 }}>
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" interval={0} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <Tooltip contentStyle={TooltipStyle} cursor={{ fill: 'var(--bg)' }} />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                          {eventChartData.map((entry, i) => (
                            <Cell key={i} fill={EVENT_COLORS[entry.type] || '#C8DDD1'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="empty">
                      No events yet.{' '}
                      <span style={{ color: 'var(--green-dark)', cursor: 'pointer' }} onClick={() => navigate('/event-simulator')}>
                        Simulate one →
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <span className="card-title">Tasks by Status</span>
                  <span className="card-meta">{taskChartData.reduce((a, b) => a + b.count, 0)} total</span>
                </div>
                <div className="card-body" style={{ paddingTop: 8 }}>
                  {taskChartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={taskChartData} margin={{ top: 4, right: 4, left: -20, bottom: 24 }}>
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" interval={0} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <Tooltip contentStyle={TooltipStyle} cursor={{ fill: 'var(--bg)' }} />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                          {taskChartData.map((entry, i) => (
                            <Cell key={i} fill={STATUS_COLORS[entry.status] || '#C8DDD1'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="empty">No tasks yet.</div>
                  )}
                </div>
              </div>
            </div>

            {/* Recent Activity */}
            <div className="card" style={{ marginTop: 20 }}>
              <div className="card-header">
                <span className="card-title">Recent Activity</span>
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/activity-logs')}>View all →</button>
              </div>
              <div className="log-list">
                {!recentActivity?.length ? (
                  <div className="empty">No recent activity.</div>
                ) : (
                  recentActivity.slice(0, 10).map(log => (
                    <div key={log.id} className="log-item">
                      <div className={EVENT_DOT_CLASS[log.eventType] || 'log-dot'} style={{ marginTop: 6 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className={EVENT_BADGE_CLASS[log.eventType] || 'log-event'}>{log.eventType?.replace(/_/g, ' ')}</span>
                          {log.agent && <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 600 }}>{log.agent.name}</span>}
                          <span className="log-time" style={{ marginTop: 0, marginLeft: 'auto' }}>{fmtT(log.createdAt)}</span>
                        </div>
                        <div className="log-message">{log.message}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
