// Dashboard: how the organisation's agents are performing. Headline numbers,
// how replies were handled per day, review outcomes and speed, why replies were
// held, per-agent performance, tasks and recent activity. Refreshes live.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, AreaChart, Area } from 'recharts';
import { dashboardApi } from '../api/dashboardApi';
import { useFetch } from '../hooks/useFetch';
import { useAuth } from '../context/AuthContext';
import Icon from '../components/Icon';
import ActivityFeed from '../components/ActivityFeed';

// Outcome colours: validated together for colour-vision deficiency (adjacent
// pairs) and always shown with labels/numbers, so colour is never the only cue.
const OUTCOMES = [
  { key: 'automatic', label: 'Sent automatically', color: '#1f9d55' },
  { key: 'reviewed', label: 'Sent after review', color: '#257de0' },
  { key: 'rejected', label: 'Rejected', color: '#ec4647' },
  { key: 'waiting', label: 'Waiting for review', color: '#f2a600' },
];
const REVIEW_OUTCOMES = [
  { key: 'approved', label: 'Approved as written', color: '#257de0' },
  { key: 'edited', label: 'Edited, then sent', color: '#84b9f3' },
  { key: 'rejected', label: 'Rejected', color: '#ec4647' },
  { key: 'waiting', label: 'Waiting', color: '#f2a600' },
];
const TASKS = [
  { key: 'TODO', label: 'To do', color: '#94a39a' },
  { key: 'IN_PROGRESS', label: 'In progress', color: '#257de0' },
  { key: 'DONE', label: 'Done', color: '#1f9d55' },
  { key: 'CANCELLED', label: 'Cancelled', color: '#d6ddd8' },
];
const RANGES = [7, 14, 30];

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
const fmtDay = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const fmtPct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
function fmtMinutes(m) {
  if (m === null || m === undefined) return '—';
  if (m < 60) return `${Math.round(m)} min`;
  return `${(m / 60).toFixed(1)} h`;
}

// Tooltip for the stacked daily chart: every outcome with its number, and the total.
function DailyTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const total = OUTCOMES.reduce((s, o) => s + row[o.key], 0);
  return (
    <div className="viz-tooltip">
      <div className="viz-tooltip-title">{fmtDay(label)}</div>
      {OUTCOMES.map((o) => (
        <div key={o.key} className="viz-tooltip-row">
          <span className="viz-swatch" style={{ background: o.color }} />
          <span>{o.label}</span>
          <strong>{row[o.key]}</strong>
        </div>
      ))}
      <div className="viz-tooltip-total"><span>Total replies</span><strong>{total}</strong></div>
      <div className="viz-tooltip-foot">{row.conversations} new conversations</div>
    </div>
  );
}

function SimpleTooltip({ active, payload, label, unit, labelFormat = (l) => l }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="viz-tooltip">
      <div className="viz-tooltip-title">{labelFormat(label)}</div>
      <div className="viz-tooltip-row"><span>{unit}</span><strong>{payload[0].value}</strong></div>
    </div>
  );
}

// A 100% bar split into labelled parts, with a legend that carries the numbers.
function SegmentedBar({ parts, total, ariaLabel }) {
  return (
    <div>
      <div className="seg-bar" role="img" aria-label={ariaLabel}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.key} className="seg-bar-part" title={`${p.label}: ${p.value}`}
            style={{ flexGrow: p.value, background: p.color }} />
        ))}
        {total === 0 && <span className="seg-bar-part seg-bar-part--empty" style={{ flexGrow: 1 }} />}
      </div>
      <ul className="seg-legend">
        {parts.map((p) => (
          <li key={p.key}>
            <span className="viz-swatch" style={{ background: p.color }} />
            <span className="seg-legend-label">{p.label}</span>
            <span className="seg-legend-value">{p.value}</span>
            <span className="seg-legend-pct">{total ? `${Math.round((p.value / total) * 100)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function KpiTile({ icon, tone, label, value, sub, onClick, alert, children }) {
  return (
    <button className={`kpi${alert ? ' kpi--alert' : ''}`} onClick={onClick}>
      <div className="kpi-top">
        <span className={`kpi-icon kpi-icon--${tone}`}><Icon name={icon} size={16} /></span>
        <span className="kpi-label">{label}</span>
      </div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">{sub}</div>
      {children}
    </button>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [days, setDays] = useState(14);
  const [tableView, setTableView] = useState(false);
  const { data: a, loading, refetch: refetchAnalytics } = useFetch(() => dashboardApi.analytics(days), [days]);
  const { data: summary, refetch: refetchSummary } = useFetch(() => dashboardApi.summary());
  const { data: tasksByStatus } = useFetch(() => dashboardApi.tasksByStatus());
  const { data: recentActivity, refetch: refetchActivity } = useFetch(() => dashboardApi.recentActivity());

  // Keep everything live.
  useEffect(() => {
    const t = setInterval(() => { refetchSummary(); refetchActivity(); refetchAnalytics(); }, 15000);
    return () => clearInterval(t);
  }, [refetchSummary, refetchActivity, refetchAnalytics]);

  const firstName = user?.name?.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(' ')?.[0] || 'there';
  const pending = summary?.pendingReviews ?? 0;
  const t = a?.totals;
  const reviewParts = REVIEW_OUTCOMES.map((o) => ({ ...o, value: a?.reviews?.[o.key] ?? 0 }));
  const taskParts = TASKS.map((o) => ({ ...o, value: tasksByStatus?.[o.key] ?? 0 }));
  const taskTotal = taskParts.reduce((s, p) => s + p.value, 0);
  const maxReason = Math.max(1, ...(a?.flagReasons || []).map((r) => r.count));

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">{getGreeting()}, {firstName}</div>
          <div className="topbar-sub">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · Live <span className="live-dot" />
          </div>
        </div>
        <div className="topbar-actions">
          <a className="btn btn-ghost" href="/chat/featured" target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Open test chat</a>
          <button className="btn btn-primary" onClick={() => navigate('/conversations')}><Icon name="chat" size={15} /> Conversations</button>
        </div>
      </div>

      <div className="page-body dash">
        {pending > 0 && (
          <button className="attention-banner" onClick={() => navigate('/review-queue')}>
            <Icon name="clock" size={18} />
            <span><strong>{pending} {pending === 1 ? 'reply is' : 'replies are'} waiting for review.</strong> Visitors see "a team member is checking" until someone decides.</span>
            <span className="attention-cta">Review now <Icon name="arrowRight" size={14} /></span>
          </button>
        )}

        <div className="dash-toolbar">
          <div>
            <h2 className="dash-h2">Agent performance</h2>
            <p className="dash-caption">{a ? `${fmtDay(a.since)} – today` : 'Loading…'}</p>
          </div>
          <div className="seg seg--inline" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button key={r} className={`seg-btn${days === r ? ' active' : ''}`} onClick={() => setDays(r)}>{r} days</button>
            ))}
          </div>
        </div>

        {loading && !a ? <div className="loading"><div className="spinner" /></div> : a && (
          <>
            <div className="kpi-row">
              <KpiTile icon="chat" tone="green" label="Conversations" value={t.conversations}
                sub={`${t.visitorMessages} visitor messages`} onClick={() => navigate('/conversations')}>
                <div className="kpi-spark" aria-hidden="true">
                  <ResponsiveContainer width="100%" height={36}>
                    <AreaChart data={a.daily} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                      <defs>
                        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1f9d55" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="#1f9d55" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Area type="monotone" dataKey="conversations" stroke="#1f9d55" strokeWidth={2} fill="url(#spark)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </KpiTile>
              <KpiTile icon="sparkles" tone="blue" label="Handled automatically" value={fmtPct(t.automationRate)}
                sub={`${t.automatic} of ${t.replies - t.waiting} replies needed no review`} onClick={() => navigate('/agents')}>
                <div className="kpi-meter" aria-hidden="true"><span style={{ width: fmtPct(t.automationRate) === '—' ? 0 : fmtPct(t.automationRate) }} /></div>
              </KpiTile>
              <KpiTile icon="clock" tone="purple" label="Median review time" value={fmtMinutes(a.reviews.medianMinutes)}
                sub={`${a.reviews.total - a.reviews.waiting} replies reviewed`} onClick={() => navigate('/review-queue')} />
              <KpiTile icon="review" tone="amber" label="Waiting for review" value={pending} alert={pending > 0}
                sub={pending > 0 ? 'To approve, edit or reject' : 'All caught up'} onClick={() => navigate('/review-queue')} />
            </div>

            <div className="dash-grid">
              <section className="card dash-main">
                <div className="card-header">
                  <div>
                    <span className="card-title">How agent replies were handled</span>
                    <div className="card-sub">Every reply an agent drafted, by what happened to it</div>
                  </div>
                  <button className="link-btn" onClick={() => setTableView((v) => !v)}>{tableView ? 'Show chart' : 'Show as table'}</button>
                </div>
                <div className="card-body">
                  <ul className="viz-legend">
                    {OUTCOMES.map((o) => (
                      <li key={o.key}><span className="viz-swatch" style={{ background: o.color }} />{o.label} <strong>{t[o.key]}</strong></li>
                    ))}
                  </ul>
                  {tableView ? (
                    <div className="viz-table-wrap">
                      <table className="viz-table">
                        <thead><tr><th>Day</th><th>Conversations</th>{OUTCOMES.map((o) => <th key={o.key}>{o.label}</th>)}</tr></thead>
                        <tbody>
                          {a.daily.map((d) => (
                            <tr key={d.date}><td>{fmtDay(d.date)}</td><td>{d.conversations}</td>{OUTCOMES.map((o) => <td key={o.key}>{d[o.key]}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={a.daily} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap={days > 14 ? '20%' : '30%'}>
                        <CartesianGrid vertical={false} stroke="#EDF2EF" />
                        <XAxis dataKey="date" tickFormatter={fmtDay} tickLine={false} axisLine={{ stroke: '#D9E3DD' }}
                          tick={{ fontSize: 11, fill: '#6B8070' }} interval={days > 14 ? 3 : days > 7 ? 1 : 0} />
                        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#6B8070' }} />
                        <Tooltip content={<DailyTooltip />} cursor={{ fill: 'rgba(30,77,53,.06)' }} />
                        {OUTCOMES.map((o, i) => (
                          <Bar key={o.key} dataKey={o.key} stackId="r" fill={o.color} stroke="#fff" strokeWidth={1}
                            radius={i === OUTCOMES.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} maxBarSize={28} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <span className="card-title">Review outcomes</span>
                    <div className="card-sub">What people decided about held replies</div>
                  </div>
                </div>
                <div className="card-body">
                  <SegmentedBar parts={reviewParts} total={a.reviews.total} ariaLabel="Review outcomes" />
                </div>
                <div className="card-divider" />
                <div className="card-header card-header--flush">
                  <div>
                    <span className="card-title">Why replies were held</span>
                    <div className="card-sub">A reply can be held for more than one reason</div>
                  </div>
                </div>
                <div className="card-body">
                  {a.flagReasons.length === 0 ? <div className="empty">No replies were held in this period.</div> : (
                    <ul className="hbar-list">
                      {a.flagReasons.map((r) => (
                        <li key={r.reason} className="hbar" title={`${r.reason}: ${r.count}`}>
                          <div className="hbar-head"><span>{r.reason}</span><strong>{r.count}</strong></div>
                          <div className="hbar-track"><span style={{ width: `${(r.count / maxReason) * 100}%` }} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>

            <section className="card dash-section">
              <div className="card-header">
                <div>
                  <span className="card-title">Agents</span>
                  <div className="card-sub">Performance over the selected period</div>
                </div>
                <Link to="/agents" className="link-btn">All agents <Icon name="arrowRight" size={13} /></Link>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Agent</th><th>Channel</th><th className="num">Conversations</th><th className="num">Replies</th><th>Handled automatically</th><th className="num">Waiting</th></tr>
                  </thead>
                  <tbody>
                    {a.agents.map((ag) => (
                      <tr key={ag.id} onClick={() => navigate(`/agents/${ag.id}`)} className="row-link">
                        <td>
                          <div className="cell-entity">
                            <span className="entity-avatar">{ag.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</span>
                            <span><strong>{ag.name}</strong>{ag.reviewRequired && <small>Reviews every reply</small>}</span>
                          </div>
                        </td>
                        <td className="muted">{ag.channel || '—'}</td>
                        <td className="num">{ag.conversations}</td>
                        <td className="num">{ag.replies}</td>
                        <td>
                          {ag.automationRate === null ? <span className="muted">No replies yet</span> : (
                            <div className="inline-meter">
                              <div className="inline-meter-track"><span style={{ width: fmtPct(ag.automationRate) }} /></div>
                              <span>{fmtPct(ag.automationRate)}</span>
                            </div>
                          )}
                        </td>
                        <td className="num">{ag.waiting > 0 ? <span className="pill pill--amber">{ag.waiting}</span> : <span className="muted">0</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="dash-grid dash-grid--bottom">
              <section className="card">
                <div className="card-header">
                  <div>
                    <span className="card-title">Tasks</span>
                    <div className="card-sub">{taskTotal} tasks across all agents</div>
                  </div>
                  <Link to="/tasks" className="link-btn">Open tasks <Icon name="arrowRight" size={13} /></Link>
                </div>
                <div className="card-body">
                  <SegmentedBar parts={taskParts} total={taskTotal} ariaLabel="Tasks by status" />
                </div>
                <div className="card-divider" />
                <div className="card-header card-header--flush">
                  <span className="card-title">New conversations per day</span>
                </div>
                <div className="card-body">
                  <ResponsiveContainer width="100%" height={140}>
                    <AreaChart data={a.daily} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="convs" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1f9d55" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#1f9d55" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#EDF2EF" />
                      <XAxis dataKey="date" tickFormatter={fmtDay} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#6B8070' }} interval="preserveStartEnd" minTickGap={30} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#6B8070' }} />
                      <Tooltip content={<SimpleTooltip unit="Conversations" labelFormat={fmtDay} />} cursor={{ stroke: '#94a39a', strokeDasharray: '3 3' }} />
                      <Area type="monotone" dataKey="conversations" stroke="#1f9d55" strokeWidth={2} fill="url(#convs)"
                        dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <span className="card-title">Recent activity</span>
                  <Link to="/activity-logs" className="link-btn">View all <Icon name="arrowRight" size={13} /></Link>
                </div>
                <ActivityFeed logs={recentActivity?.slice(0, 8)} empty="No recent activity." />
              </section>
            </div>
          </>
        )}
      </div>
    </>
  );
}
