import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  CheckSquare,
  Compass,
  FilePlus2,
  GitCompareArrows,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PackageCheck,
  SearchCheck,
  Settings,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import { AppNotification, UserRole } from '../types/domain.ts';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/recovery-rooms', label: 'Recovery Hub', icon: MessageSquare },
  { to: '/app/report-lost', label: 'Report Lost Item', icon: FilePlus2 },
  { to: '/app/report-found', label: 'Report Found Item', icon: Sparkles },
  { to: '/app/matches', label: 'Intelligent Matches', icon: GitCompareArrows },
  { to: '/app/investigations', label: 'Investigations', icon: SearchCheck },
  { to: '/app/verifications', label: 'Verification Queue', icon: CheckSquare },
  { to: '/app/recoveries', label: 'Recovery Workflow', icon: PackageCheck },
  { to: '/app/notifications', label: 'Notifications', icon: Bell },
  { to: '/app/organizations', label: 'Organizations', icon: Building2 },
  { to: '/app/admin', label: 'Admin & Audit', icon: Shield, adminOnly: true },
  { to: '/app/profile', label: 'Profile & Settings', icon: Settings },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeDrawerButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const focusTimer = window.setTimeout(() => {
      closeDrawerButtonRef.current?.focus();
    }, 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    apiRequest<{ notifications: AppNotification[] }>('/notifications')
      .then((res) => {
        if (active) {
          setUnreadCount(res.notifications.filter((n) => !n.read).length);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, location.pathname]);

  if (!user) return null;

  const isAdmin = user.role === UserRole.ORG_ADMIN || user.role === UserRole.PLATFORM_ADMIN;
  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const isRecoveryHubRoute =
    location.pathname.startsWith('/app/recovery-rooms/') ||
    location.pathname.startsWith('/app/recovery-hub/');

  const currentSection =
    location.pathname.startsWith('/app/recovery-hub')
      ? 'Recovery Hub'
      : location.pathname.startsWith('/app/settings')
        ? 'Profile & Settings'
        : visibleNav.find((item) =>
            item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
          )?.label || 'Workspace';

  const closeMobileDrawer = () => {
    setMobileOpen(false);
    window.setTimeout(() => menuButtonRef.current?.focus(), 0);
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#4F46E5] focus:text-white focus:rounded-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary workspace navigation"
        className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200"
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
          <Link to="/" className="flex items-center gap-2 font-display font-bold text-base tracking-tight text-[#0F172A] whitespace-nowrap">
            <span className="w-7 h-7 rounded-lg bg-[#0F172A] text-white flex items-center justify-center text-xs font-extrabold">
              F
            </span>
            <span>FINDLY AI</span>
          </Link>
          <Link
            to="/"
            title="Community Feed"
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Feed</span>
          </Link>
        </div>

        <nav aria-label="Workspace links" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const forceHubActive =
              item.to === '/app/recovery-rooms' && location.pathname.startsWith('/app/recovery-hub');
            const forceProfileActive =
              item.to === '/app/profile' && location.pathname.startsWith('/app/settings');
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive || forceHubActive || forceProfileActive
                      ? 'bg-[#0F172A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`
                }
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.to === '/app/notifications' && unreadCount > 0 && (
                  <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <Link to="/app/profile" className="flex items-center gap-2.5 min-w-0 group">
              {user.profileImageUrl ? (
                <img
                  src={user.profileImageUrl}
                  alt={user.name}
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                  {user.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate group-hover:text-[#4F46E5]">
                  {user.name}
                </p>
                <p className="text-xs text-slate-600 truncate">
                  {user.userType || 'Individual'} · {user.role.replace(/_/g, ' ')}
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={closeMobileDrawer}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile navigation drawer"
            className="relative w-72 max-w-full bg-white border-r border-slate-200 flex flex-col z-10"
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display font-bold text-base text-[#0F172A]">FINDLY AI</span>
              <button
                ref={closeDrawerButtonRef}
                type="button"
                onClick={closeMobileDrawer}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile workspace links" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-[#0F172A] text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.to === '/app/notifications' && unreadCount > 0 && (
                      <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                        {unreadCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-100 text-sm font-medium text-slate-900 hover:bg-slate-200"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 bg-white/95 backdrop-blur-sm flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="text-sm text-slate-600 truncate">
              <ol className="flex items-center gap-2">
                <li>
                  <Link to="/" className="hover:text-slate-900 font-medium">FINDLY AI</Link>
                </li>
                <li aria-hidden="true" className="text-slate-300">/</li>
                <li aria-current="page" className="text-slate-900 font-semibold truncate">
                  {currentSection}
                </li>
              </ol>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors"
            >
              Community Feed
            </Link>
            <Link
              to="/app/notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#4F46E5] text-[10px] font-mono-tabular font-semibold text-white flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/app/report-lost"
              className="px-3.5 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors shadow-xs"
            >
              Report Lost Item
            </Link>
          </div>
        </header>

        <main
          id="main-content"
          className={`flex-1 w-full mx-auto ${
            isRecoveryHubRoute ? 'p-4 sm:p-5 max-w-[1600px]' : 'p-4 sm:p-8 max-w-7xl'
          }`}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
