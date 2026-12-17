import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dashboardApi } from '../api/dashboardApi';
import Icon from './Icon';

function SidebarLink({ to, icon, label, end, onClick, count, countTone }) {
  return (
    <NavLink to={to} end={end} onClick={onClick} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
      <Icon name={icon} size={17} className="sidebar-icon" />
      <span className="sidebar-label">{label}</span>
      {count > 0 && <span className={`sidebar-count${countTone ? ` sidebar-count--${countTone}` : ''}`}>{count}</span>}
    </NavLink>
  );
}

export default function Sidebar({ isOpen, onClose }) {
  const { user, org, logout, isAdmin, canManage } = useAuth();
  const navigate = useNavigate();
  const [counts, setCounts] = useState({ pendingReviews: 0, openConversations: 0 });

  // Live badges for the two places that need attention.
  useEffect(() => {
    if (isAdmin) return undefined;
    let alive = true;
    const load = () => dashboardApi.summary()
      .then((r) => { if (alive) setCounts(r.data.data); })
      .catch(() => {});
    load();
    const t = setInterval(load, 15000);
    // Pages fire this after approving, rejecting or replying, so badges update at once.
    window.addEventListener('orcha:counts', load);
    return () => { alive = false; clearInterval(t); window.removeEventListener('orcha:counts', load); };
  }, [isAdmin]);

  const handleLogout = () => { logout(); navigate('/login'); };

  const initials = user?.name
    ? user.name.replace(/^(dr|mr|mrs|ms)\.?\s+/i, '').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()
    : user?.email?.[0]?.toUpperCase() || 'U';

  return (
    <aside className={`sidebar${isOpen ? ' sidebar--open' : ''}`}>
      <button className="sidebar-close-btn" onClick={onClose} aria-label="Close menu"><Icon name="x" size={18} /></button>
      <div className="sidebar-logo">
        <div className="sidebar-mark" aria-hidden="true">O</div>
        <div>
          <div className="name">Orcha</div>
          <div className="tagline">AI agent operations</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {isAdmin ? (
          <>
            <div className="sidebar-section">Platform</div>
            <SidebarLink to="/admin" icon="shield" label="Admin Panel" onClick={onClose} />
          </>
        ) : (
          <>
            <div className="sidebar-section">Workspace</div>
            <SidebarLink to="/dashboard" icon="dashboard" label="Dashboard" end onClick={onClose} />
            <SidebarLink to="/conversations" icon="chat" label="Conversations" onClick={onClose} count={counts.openConversations} />
            <SidebarLink to="/review-queue" icon="review" label="Review Queue" onClick={onClose} count={counts.pendingReviews} countTone="amber" />
            <SidebarLink to="/agents" icon="agents" label="Agents" onClick={onClose} />
            <SidebarLink to="/tasks" icon="tasks" label="Tasks" onClick={onClose} />
            <SidebarLink to="/customers" icon="user" label="Customers" onClick={onClose} />

            <div className="sidebar-section">Tools</div>
            <SidebarLink to="/event-simulator" icon="bolt" label="Webhook Simulator" onClick={onClose} />
            <SidebarLink to="/activity-logs" icon="logs" label="Activity Log" onClick={onClose} />
            {canManage && <SidebarLink to="/team" icon="team" label="Team" onClick={onClose} />}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <NavLink to="/profile" onClick={onClose} className="sidebar-user">
          <span className="sidebar-user-avatar">{initials}</span>
          <span className="sidebar-user-text">
            <strong>{user?.name || user?.email || 'User'}</strong>
            <small>{isAdmin ? 'Platform admin' : (org?.name || 'Orcha')}</small>
          </span>
          <Icon name="settings" size={16} className="sidebar-user-gear" />
        </NavLink>
        <button className="sidebar-logout" onClick={handleLogout}><Icon name="logout" size={15} /> Log out</button>
      </div>
    </aside>
  );
}
