import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  LayoutDashboard,
  AlertTriangle,
  CornerUpRight,
  Construction,
  GraduationCap,
  Gauge,
  History,
  FileWarning,
  ScanEye,
  Siren,
  BookOpen,
  Newspaper,
  Users,
  BadgeCheck,
  BarChart3,
  ClipboardList,
  LogIn,
  LogOut,
  Menu,
  X,
  Trash2,
  Check,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type {
  AppUser,
  AuditLogItem,
  ComplaintItem,
  MapBootstrapData,
  OfficerRecord,
  SosAlertItem,
} from '../types.ts';
import { authFetch } from '../lib/firebase.ts';
import { BrandLogo } from './BrandLogo.tsx';

type PoliceTab =
  | 'dashboard'
  | 'accident_zones'
  | 'sharp_bends'
  | 'roadwork'
  | 'school_zones'
  | 'speed_limits'
  | 'history'
  | 'complaints'
  | 'ai_review'
  | 'sos'
  | 'rules'
  | 'news'
  | 'users'
  | 'officers'
  | 'analytics'
  | 'audit';

interface PolicePortalProps {
  data: MapBootstrapData;
  user: AppUser | null;
  hasAnyOfficer: boolean;
  accessCodeRequired: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onGoHome: () => void;
  onGoUserPortal: () => void;
  onRefreshAuth: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const SIDEBAR_GROUPS: {
  heading: string;
  items: { id: PoliceTab; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    heading: 'Command',
    items: [
      { id: 'dashboard', label: 'Command Overview', icon: LayoutDashboard },
      { id: 'analytics', label: 'Reports & Analytics', icon: BarChart3 },
    ],
  },
  {
    heading: 'Road Hazards',
    items: [
      { id: 'accident_zones', label: 'Accident Zones', icon: AlertTriangle },
      { id: 'sharp_bends', label: 'Sharp Bends', icon: CornerUpRight },
      { id: 'roadwork', label: 'Roadwork', icon: Construction },
      { id: 'school_zones', label: 'School Zones', icon: GraduationCap },
      { id: 'speed_limits', label: 'Speed Limits', icon: Gauge },
      { id: 'history', label: 'Accident History', icon: History },
    ],
  },
  {
    heading: 'Citizen & Emergency',
    items: [
      { id: 'complaints', label: 'Complaints Desk', icon: FileWarning },
      { id: 'ai_review', label: 'AI Image Review', icon: ScanEye },
      { id: 'sos', label: 'SOS Monitoring', icon: Siren },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { id: 'rules', label: 'Safety Rules', icon: BookOpen },
      { id: 'news', label: 'News & Advisories', icon: Newspaper },
      { id: 'users', label: 'Users', icon: Users },
      { id: 'officers', label: 'Officers', icon: BadgeCheck },
      { id: 'audit', label: 'Audit Logs', icon: ClipboardList },
    ],
  },
];

export function PolicePortal({
  data,
  user,
  hasAnyOfficer,
  accessCodeRequired,
  onSignIn,
  onSignOut,
  onGoHome,
  onGoUserPortal,
  onRefreshAuth,
  onRefreshBootstrap,
  onToast,
}: PolicePortalProps) {
  const [tab, setTab] = useState<PoliceTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Enrollment form
  const [badgeNumber, setBadgeNumber] = useState('TN-TRF-104');
  const [stationName, setStationName] = useState('Chennai Traffic Control HQ');
  const [rank, setRank] = useState('Inspector');
  const [zone, setZone] = useState('Chennai South');
  const [accessCode, setAccessCode] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  // Officer backend data
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [recentActivity, setRecentActivity] = useState<AuditLogItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlertItem[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<
    { id: number; email: string; fullName: string; role: string; createdAt: string }[]
  >([]);
  const [officersList, setOfficersList] = useState<OfficerRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Shared modal/inline editing state
  const [selectedComplaint, setSelectedComplaint] = useState<ComplaintItem | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  // Quick-add forms
  const [formState, setFormState] = useState<Record<string, string>>({
    lat: '13.0405',
    lng: '80.2337',
    severity: 'high',
    closureStatus: 'lane_restricted',
    publishedDate: '2026-12-22',
    year: '2026',
    month: '12',
    count: '1',
  });

  const isAuthorizedOfficer = Boolean(user && user.role === 'officer' && user.officer?.isActive);

  const loadOfficerData = async () => {
    if (!isAuthorizedOfficer) return;
    try {
      const [dash, comp, sos, usrs, offs, logs] = await Promise.all([
        authFetch('/api/officer/dashboard').then((r) => (r.ok ? r.json() : null)),
        authFetch('/api/officer/complaints').then((r) => (r.ok ? r.json() : { complaints: [] })),
        authFetch('/api/officer/sos').then((r) => (r.ok ? r.json() : { alerts: [] })),
        authFetch('/api/officer/users').then((r) => (r.ok ? r.json() : { users: [] })),
        authFetch('/api/officer/officers').then((r) => (r.ok ? r.json() : { officers: [] })),
        authFetch('/api/officer/audit-logs').then((r) => (r.ok ? r.json() : { logs: [] })),
      ]);
      if (dash) {
        setStats(dash.stats);
        setRecentActivity(dash.recentActivity ?? []);
      }
      setComplaints(comp.complaints ?? []);
      setSosAlerts(sos.alerts ?? []);
      setRegisteredUsers(usrs.users ?? []);
      setOfficersList(offs.officers ?? []);
      setAuditLogs(logs.logs ?? []);
    } catch {
      onToast('Could not refresh police dashboard records.', 'err');
    }
  };

  useEffect(() => {
    if (isAuthorizedOfficer) {
      void loadOfficerData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorizedOfficer]);

  const handleEnrollOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setEnrolling(true);
    try {
      const res = await authFetch('/api/officers/enroll', {
        method: 'POST',
        body: JSON.stringify({
          badgeNumber,
          stationName,
          rank,
          zone,
          accessCode: accessCode || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? 'Officer authorization denied.', 'err');
        return;
      }
      onToast('Police Officer portal access authorized.');
      await onRefreshAuth();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Enrollment failed.', 'err');
    } finally {
      setEnrolling(false);
    }
  };

  const setField = (key: string, value: string) =>
    setFormState((prev) => ({ ...prev, [key]: value }));

  const handleComplaintStatus = async (c: ComplaintItem, status: string) => {
    try {
      const res = await authFetch(`/api/officer/complaints/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          officerNote: noteInput || `Updated to ${status} by traffic desk.`,
          rejectionReason: status === 'Rejected' ? rejectReason || 'Insufficient evidence.' : '',
        }),
      });
      if (!res.ok) {
        onToast('Failed to update complaint.', 'err');
        return;
      }
      onToast(`${c.referenceNumber} updated to ${status}.`);
      setSelectedComplaint(null);
      setNoteInput('');
      setRejectReason('');
      await loadOfficerData();
    } catch {
      onToast('Update failed.', 'err');
    }
  };

  const handleSosStatus = async (alert: SosAlertItem, status: string, responseStatus: string) => {
    try {
      const res = await authFetch(`/api/officer/sos/${alert.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, responseStatus }),
      });
      if (res.ok) {
        onToast(`SOS ${alert.alertCode} updated.`);
        await loadOfficerData();
      }
    } catch {
      onToast('Could not update SOS alert.', 'err');
    }
  };

  const handleGenericCreate = async (endpoint: string, payload: Record<string, unknown>, label: string) => {
    try {
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(json.error ?? `Failed to add ${label}.`, 'err');
        return;
      }
      onToast(`${label} saved and synced to Public Portal.`);
      await Promise.all([onRefreshBootstrap(), loadOfficerData()]);
    } catch {
      onToast(`Error saving ${label}.`, 'err');
    }
  };

  const handleGenericDelete = async (endpoint: string, label: string) => {
    try {
      const res = await authFetch(endpoint, { method: 'DELETE' });
      if (!res.ok) {
        onToast(`Could not delete ${label}.`, 'err');
        return;
      }
      onToast(`${label} removed.`);
      await Promise.all([onRefreshBootstrap(), loadOfficerData()]);
    } catch {
      onToast(`Error deleting ${label}.`, 'err');
    }
  };

  // Protected Login / Enrollment Gate
  if (!user || !isAuthorizedOfficer) {
    return (
      <div className="min-h-screen bg-navy-950 bg-navy-grid text-white flex flex-col justify-center items-center p-6">
        <div className="w-full max-w-lg rounded-2xl bg-navy-900 border border-white/10 shadow-2xl p-8 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <BrandLogo variant="dark" size="sm" />
            <button
              type="button"
              onClick={onGoHome}
              className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
          </div>
          <div className="inline-flex items-center gap-2 text-blue-300 text-xs font-mono uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            Authorized Police Officer Portal
          </div>

          {!user ? (
            <div className="space-y-4">
              <h1 className="text-2xl font-bold">Officer Sign-In Required</h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                This management portal is restricted to verified traffic police officers. Sign in
                with your Google account to verify your officer authorization.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
              >
                <LogIn className="h-4 w-4" />
                Sign In with Google
              </button>
              <button
                type="button"
                onClick={onGoUserPortal}
                className="w-full rounded-lg border border-slate-700 px-5 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Continue to Public User Portal
              </button>
            </div>
          ) : (
            <form onSubmit={handleEnrollOfficer} className="space-y-4">
              <div>
                <h1 className="text-xl font-bold">
                  {hasAnyOfficer
                    ? 'Officer Access Authorization'
                    : 'First-Run Officer Setup'}
                </h1>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Signed in as <span className="font-mono text-white">{user.email}</span>.{' '}
                  {hasAnyOfficer
                    ? accessCodeRequired
                      ? 'Enter the server-configured officer access code or request authorization from an active officer.'
                      : 'An active officer must authorize your email from Officer Management.'
                    : 'No officer accounts exist yet. Complete this one-time setup to initialize the Police Officer Portal and lock public bootstrap.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-slate-300">
                  Badge Number
                  <input
                    required
                    value={badgeNumber}
                    onChange={(e) => setBadgeNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Rank
                  <input
                    required
                    value={rank}
                    onChange={(e) => setRank(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>

              <label className="block text-xs text-slate-300">
                Station Name
                <input
                  required
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="block text-xs text-slate-300">
                Traffic Zone
                <input
                  required
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>

              {hasAnyOfficer && accessCodeRequired && (
                <label className="block text-xs text-slate-300">
                  Officer Access Code
                  <input
                    type="password"
                    required
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={enrolling}
                className="w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {enrolling ? 'Authorizing...' : 'Activate Officer Access'}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="w-full text-xs text-slate-400 hover:text-white pt-1"
              >
                Sign out
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const flaggedComplaints = complaints.filter((c) => c.aiFlagForReview || c.aiDuplicateFlag);
  const analyticsData = [
    { name: 'Accident Zones', count: data.accidentZones.length },
    { name: 'Sharp Bends', count: data.sharpBends.length },
    { name: 'Roadwork', count: data.roadwork.length },
    { name: 'School Zones', count: data.schoolZones.length },
    { name: 'Speed Limits', count: data.speedLimits.length },
    { name: 'Complaints', count: complaints.length },
  ];

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] text-slate-900">
      {/* Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-navy-900 text-slate-200 border-r border-navy-800 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="hover:opacity-90 transition-opacity text-left"
          >
            <BrandLogo variant="dark" size="sm" />
          </button>
          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-300">Police</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto sidebar-scroll">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-0.5">
              <div className="px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400/80 mb-1.5">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-300 hover:bg-white/6 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2 shrink-0">
          <button
            type="button"
            onClick={onGoUserPortal}
            className="w-full rounded-lg border border-white/15 bg-navy-850 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-navy-800 transition-colors"
          >
            Open Public User Portal
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy-950/65 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 bg-navy-900 text-slate-200 flex flex-col h-full p-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <BrandLogo variant="dark" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4 sidebar-scroll">
              {SIDEBAR_GROUPS.map((group) => (
                <div key={group.heading} className="space-y-0.5">
                  <div className="px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400/80 mb-1">
                    {group.heading}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium ${
                          tab === item.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/6'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-navy-950 truncate">
                {user.officer?.stationName}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Badge {user.officer?.badgeNumber} · {user.officer?.zone}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadOfficerData()}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* COMMAND OVERVIEW */}
          {tab === 'dashboard' && (
            <>
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Police Traffic Desk · Shared PostgreSQL Sync
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-navy-950 mt-0.5">
                  Police Traffic Command Dashboard
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Live metrics from the shared PostgreSQL database. Every change writes to the audit
                  log and syncs to the Public User Portal.
                </p>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Registered Users', val: stats?.totalUsers ?? 0, icon: Users, tone: 'bg-slate-100 text-slate-700' },
                  { label: 'Total Complaints', val: stats?.totalComplaints ?? 0, icon: FileWarning, tone: 'bg-blue-50 text-blue-700' },
                  { label: 'Pending Review', val: stats?.pendingComplaints ?? 0, icon: ClipboardList, tone: 'bg-amber-50 text-amber-700' },
                  { label: 'Approved / Active', val: stats?.approvedComplaints ?? 0, icon: ShieldCheck, tone: 'bg-sky-50 text-sky-700' },
                  { label: 'Resolved Complaints', val: stats?.resolvedComplaints ?? 0, icon: Check, tone: 'bg-emerald-50 text-emerald-700' },
                  { label: 'Active SOS Alerts', val: stats?.activeSos ?? 0, icon: Siren, tone: 'bg-red-50 text-red-600' },
                  { label: 'Accident Records', val: stats?.totalAccidentRecords ?? 0, icon: History, tone: 'bg-slate-100 text-slate-700' },
                  {
                    label: 'Mapped Hazards',
                    val:
                      (stats?.accidentZones ?? 0) +
                      (stats?.sharpBends ?? 0) +
                      (stats?.roadwork ?? 0) +
                      (stats?.schoolZones ?? 0),
                    icon: AlertTriangle,
                    tone: 'bg-blue-50 text-blue-700',
                  },
                ].map((k) => {
                  const KIcon = k.icon;
                  return (
                    <div key={k.label} className="surface-card p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500">{k.label}</span>
                        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${k.tone}`}>
                          <KIcon className="h-3.5 w-3.5" />
                        </span>
                      </div>
                      <div className="font-mono text-2xl font-bold text-navy-950 tabular-nums mt-2">
                        {k.val}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 surface-card p-5">
                  <h2 className="text-sm font-bold text-navy-950 mb-4">Records by Category</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#0B162C" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 surface-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-navy-950">
                    Recent Officer Activity
                  </div>
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto panel-scroll">
                    {recentActivity.length === 0 ? (
                      <div className="p-5 text-xs text-slate-500">No logged officer actions yet.</div>
                    ) : (
                      recentActivity.map((log) => (
                        <div key={log.id} className="px-5 py-3 text-xs">
                          <div className="font-semibold text-slate-900">{log.action}</div>
                          <div className="text-slate-600 mt-0.5">{log.details}</div>
                          <div className="text-slate-400 font-mono mt-0.5 text-[11px]">
                            {log.actorEmail} · {new Date(log.createdAt).toLocaleString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ACCIDENT ZONES */}
          {tab === 'accident_zones' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Accident Zone Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/accident-zones',
                    {
                      name: formState.name ?? '',
                      address: formState.address ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      severity: formState.severity ?? 'high',
                      accidentCount: Number(formState.count ?? 1),
                      historySummary: formState.summary ?? '',
                      alternativeRoute: formState.alt ?? '',
                      isVerified: true,
                    },
                    'Accident Zone',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Zone Name
                  <input
                    required
                    placeholder="e.g., Guindy Flyover Curve"
                    onChange={(e) => setField('name', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Address / Area
                  <input
                    required
                    placeholder="e.g., Mount Road, Guindy"
                    onChange={(e) => setField('address', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Severity
                  <select
                    value={formState.severity}
                    onChange={(e) => setField('severity', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="high">High severity</option>
                    <option value="medium">Medium severity</option>
                    <option value="low">Low severity</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Latitude
                  <input
                    value={formState.lat}
                    onChange={(e) => setField('lat', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Longitude
                  <input
                    value={formState.lng}
                    onChange={(e) => setField('lng', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Recorded Incidents
                  <input
                    type="number"
                    min={0}
                    value={formState.count}
                    onChange={(e) => setField('count', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 md:col-span-2">
                  History Summary
                  <input
                    placeholder="Brief verified incident note"
                    onChange={(e) => setField('summary', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
                >
                  Add Verified Zone
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.accidentZones.map((z) => (
                  <div key={z.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="font-semibold text-slate-900">{z.name}</div>
                      <div className="text-xs text-slate-500">
                        {z.address} · {z.severity} · {z.accidentCount} incidents · {z.sourceLabel}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/officer/accident-zones/${z.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isVerified: !z.isVerified }),
                          });
                          onToast('Verification status updated.');
                          await Promise.all([onRefreshBootstrap(), loadOfficerData()]);
                        }}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <Check className="h-3 w-3" />
                        {z.isVerified ? 'Mark Demo' : 'Verify'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGenericDelete(`/api/officer/accident-zones/${z.id}`, 'zone')}
                        className="text-slate-400 hover:text-red-600 p-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SHARP BENDS */}
          {tab === 'sharp_bends' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Sharp Bend Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/sharp-bends',
                    {
                      name: formState.bName ?? '',
                      address: formState.bAddr ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      advisorySpeedKmh: formState.bSpeed ? Number(formState.bSpeed) : null,
                      bendDirection: formState.bDir ?? 'Sharp curve',
                      warningMessage: formState.bMsg ?? '',
                      isVerified: true,
                    },
                    'Sharp Bend',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Bend Location Name
                  <input required placeholder="e.g., Kathipara Entry Curve" onChange={(e) => setField('bName', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Address
                  <input required placeholder="Corridor / landmark" onChange={(e) => setField('bAddr', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Verified Advisory (km/h, optional)
                  <input placeholder="Leave blank if unposted" onChange={(e) => setField('bSpeed', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Latitude
                  <input value={formState.lat} onChange={(e) => setField('lat', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Longitude
                  <input value={formState.lng} onChange={(e) => setField('lng', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Add Sharp Bend
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.sharpBends.map((b) => (
                  <div key={b.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{b.name}</div>
                      <div className="text-xs text-slate-500">
                        {b.bendDirection} · {b.advisorySpeedKmh ? `${b.advisorySpeedKmh} km/h` : 'Unposted'} · {b.sourceLabel}
                      </div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/sharp-bends/${b.id}`, 'sharp bend')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ROADWORK */}
          {tab === 'roadwork' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Roadwork Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/roadwork',
                    {
                      title: formState.rTitle ?? '',
                      address: formState.rAddr ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      closureStatus: formState.closureStatus ?? 'lane_restricted',
                      diversionInfo: formState.rDiv ?? '',
                      expectedCompletion: formState.rDate ?? '2027-03-31',
                      description: formState.rDesc ?? '',
                      isVerified: true,
                    },
                    'Roadwork',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Roadwork Title
                  <input required placeholder="e.g., Metro Rail Pier Work" onChange={(e) => setField('rTitle', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Address
                  <input required placeholder="Corridor / junction" onChange={(e) => setField('rAddr', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Closure Status
                  <select value={formState.closureStatus} onChange={(e) => setField('closureStatus', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
                    <option value="lane_restricted">Lane restricted</option>
                    <option value="partial">Partial closure</option>
                    <option value="full">Full closure</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Diversion Info
                  <input placeholder="Suggested alternate route" onChange={(e) => setField('rDiv', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Expected Completion
                  <input type="date" onChange={(e) => setField('rDate', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Add Roadwork
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.roadwork.map((r) => (
                  <div key={r.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{r.title}</div>
                      <div className="text-xs text-slate-500">{r.address} · {r.closureStatus} · {r.expectedCompletion} · {r.sourceLabel}</div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/roadwork/${r.id}`, 'roadwork')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SCHOOL ZONES */}
          {tab === 'school_zones' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">School Zone Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/school-zones',
                    {
                      schoolName: formState.scName ?? '',
                      address: formState.scAddr ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      speedLimitKmh: formState.scSpeed ? Number(formState.scSpeed) : null,
                      activeTimings: formState.scTime ?? '07:30-09:00, 14:30-16:30',
                      hasCrossing: true,
                      isVerified: true,
                    },
                    'School Zone',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  School Name
                  <input required placeholder="School name" onChange={(e) => setField('scName', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Address
                  <input required placeholder="Street / area" onChange={(e) => setField('scAddr', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Verified Speed Limit (km/h, optional)
                  <input placeholder="Leave blank if unposted" onChange={(e) => setField('scSpeed', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700 md:col-span-2">
                  Active School Timings
                  <input placeholder="07:30-09:00, 14:30-16:30" onChange={(e) => setField('scTime', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Add School Zone
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.schoolZones.map((s) => (
                  <div key={s.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{s.schoolName}</div>
                      <div className="text-xs text-slate-500">{s.activeTimings} · {s.speedLimitKmh ? `${s.speedLimitKmh} km/h` : 'No verified limit'} · {s.sourceLabel}</div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/school-zones/${s.id}`, 'school zone')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SPEED LIMITS */}
          {tab === 'speed_limits' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Verified Speed Limit Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/speed-limits',
                    {
                      roadName: formState.spRoad ?? '',
                      address: formState.spAddr ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      limitKmh: Number(formState.spLimit ?? 50),
                      vehicleCategory: formState.spCat ?? 'All motor vehicles',
                      verificationRef: formState.spRef ?? '',
                      isVerified: true,
                    },
                    'Speed Limit',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Road Name
                  <input required placeholder="Road name" onChange={(e) => setField('spRoad', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Segment Address
                  <input required placeholder="Start – end landmark" onChange={(e) => setField('spAddr', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Verified Limit (km/h)
                  <input required type="number" placeholder="e.g., 50" onChange={(e) => setField('spLimit', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700 md:col-span-2">
                  Gazette / Signage Reference
                  <input placeholder="Notification or signage ID" onChange={(e) => setField('spRef', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Save Speed Limit
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.speedLimits.map((sp) => (
                  <div key={sp.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{sp.roadName} — {sp.limitKmh} km/h</div>
                      <div className="text-xs text-slate-500">{sp.vehicleCategory} · Ref: {sp.verificationRef || '—'} · {sp.sourceLabel}</div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/speed-limits/${sp.id}`, 'speed limit')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ACCIDENT HISTORY */}
          {tab === 'history' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Accident History Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/accident-history',
                    {
                      locationName: formState.hLoc ?? '',
                      address: formState.hAddr ?? '',
                      latitude: Number(formState.lat),
                      longitude: Number(formState.lng),
                      year: Number(formState.year ?? 2026),
                      month: Number(formState.month ?? 12),
                      incidentCount: Number(formState.count ?? 1),
                      fatalCount: Number(formState.hFatal ?? 0),
                      injuryCount: Number(formState.hInj ?? 0),
                      severity: formState.severity ?? 'medium',
                      causeSummary: formState.hCause ?? '',
                      sourceLabel: 'VERIFIED',
                    },
                    'Accident History Record',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Location Name
                  <input required placeholder="Location name" onChange={(e) => setField('hLoc', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Address
                  <input required placeholder="Address" onChange={(e) => setField('hAddr', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Year
                  <input type="number" value={formState.year} onChange={(e) => setField('year', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Month (1–12)
                  <input type="number" min={1} max={12} value={formState.month} onChange={(e) => setField('month', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Incidents
                  <input type="number" min={1} value={formState.count} onChange={(e) => setField('count', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Injuries
                  <input type="number" min={0} placeholder="0" onChange={(e) => setField('hInj', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Cause Summary
                  <input placeholder="Brief cause note" onChange={(e) => setField('hCause', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Record Incident
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Incidents</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.accidentHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="px-4 py-2.5 font-medium">{h.locationName}</td>
                        <td className="px-4 py-2.5 font-mono text-xs">{h.year}-{String(h.month).padStart(2, '0')}</td>
                        <td className="px-4 py-2.5 text-right font-mono">{h.incidentCount}</td>
                        <td className="px-4 py-2.5 capitalize text-xs">{h.severity}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{h.sourceLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* COMPLAINTS & AI REVIEW */}
          {(tab === 'complaints' || tab === 'ai_review') && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">
                  {tab === 'ai_review' ? 'AI Image Verification Review Queue' : 'Complaint Management'}
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  {tab === 'ai_review'
                    ? 'Submissions flagged for manual review due to low image quality, category uncertainty, or duplicate risk. AI results are advisory only.'
                    : 'Approve, reject with reasons, or advance complaint statuses. Citizen mobile numbers are visible only to authorized officers.'}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {(tab === 'ai_review' ? flaggedComplaints : complaints).length === 0 ? (
                    <div className="p-6 text-sm text-slate-500">No complaints in this queue.</div>
                  ) : (
                    (tab === 'ai_review' ? flaggedComplaints : complaints).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedComplaint(c);
                          setNoteInput(c.officerNote ?? '');
                          setRejectReason(c.rejectionReason ?? '');
                        }}
                        className={`w-full px-5 py-4 text-left hover:bg-slate-50 transition-colors ${
                          selectedComplaint?.id === c.id ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div className="flex justify-between gap-3 text-xs font-mono">
                          <span className="font-semibold text-slate-900">{c.referenceNumber}</span>
                          <span className="text-blue-700">{c.status}</span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-1">{c.category} — {c.address}</div>
                        <div className="text-xs text-slate-500 mt-1">
                          {c.complainantName} · {c.mobileNumber} · AI confidence {c.aiConfidence ?? '—'}%
                          {c.aiFlagForReview ? ' · Flagged for manual review' : ''}
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="lg:col-span-5">
                  {selectedComplaint ? (
                    <div className="surface-card p-5 space-y-4 sticky top-20">
                      <div>
                        <div className="font-mono text-xs text-slate-500">{selectedComplaint.referenceNumber}</div>
                        <h2 className="text-lg font-bold text-navy-950">{selectedComplaint.category}</h2>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{selectedComplaint.description}</p>
                        <p className="text-xs text-slate-500 mt-1.5">
                          Reporter: <span className="font-medium text-slate-800">{selectedComplaint.complainantName}</span> ({selectedComplaint.mobileNumber})
                        </p>
                      </div>

                      {selectedComplaint.imageDataUrl && (
                        <img
                          src={selectedComplaint.imageDataUrl}
                          alt="Complaint evidence"
                          className="w-full h-44 object-cover rounded-lg border border-slate-200"
                        />
                      )}

                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-2.5">
                        <div className="font-semibold text-navy-950">Advisory AI Triage Summary</div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Quality</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {selectedComplaint.aiQualityScore ?? '—'}/100
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${Math.min(100, Math.max(0, selectedComplaint.aiQualityScore ?? 0))}%` }}
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Confidence</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {selectedComplaint.aiConfidence ?? '—'}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{ width: `${Math.min(100, Math.max(0, selectedComplaint.aiConfidence ?? 0))}%` }}
                              />
                            </div>
                          </div>
                        </div>
                        <div className="text-slate-800 font-medium">{selectedComplaint.aiDetectedIssue || 'No automated detection data.'}</div>
                        <div className="text-slate-600 leading-relaxed">{selectedComplaint.aiSummary}</div>
                      </div>

                      <label className="block text-xs font-medium text-slate-700">
                        Officer Note (visible to complainant)
                        <textarea
                          rows={2}
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder="Add review or dispatch note..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        Rejection Reason (if rejecting)
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="State clear reason if rejecting"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button type="button" onClick={() => void handleComplaintStatus(selectedComplaint, 'Approved')} className="rounded-lg bg-blue-700 hover:bg-blue-800 px-3 py-2 text-xs font-semibold text-white transition-colors">Approve</button>
                        <button type="button" onClick={() => void handleComplaintStatus(selectedComplaint, 'Action in progress')} className="rounded-lg bg-navy-900 hover:bg-navy-800 px-3 py-2 text-xs font-semibold text-white transition-colors">In Progress</button>
                        <button type="button" onClick={() => void handleComplaintStatus(selectedComplaint, 'Resolved')} className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-semibold text-white transition-colors">Resolve</button>
                        <button type="button" onClick={() => void handleComplaintStatus(selectedComplaint, 'Rejected')} className="rounded-lg bg-red-700 hover:bg-red-800 px-3 py-2 text-xs font-semibold text-white transition-colors">Reject</button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                      Select a complaint from the list to inspect details, photos, AI triage notes, and update status.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SOS MONITORING */}
          {tab === 'sos' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">SOS Emergency Monitoring & History</h1>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {sosAlerts.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500">No SOS alerts logged.</div>
                ) : (
                  sosAlerts.map((s) => (
                    <div key={s.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1 text-xs">
                        <div className="font-mono font-bold text-slate-900">
                          {s.alertCode} · {s.status.toUpperCase()} {s.isDemo ? '· DEMO' : ''}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{s.userName}</div>
                        <div className="text-slate-600">
                          {s.address} ({s.latitude.toFixed(4)}, {s.longitude.toFixed(4)})
                        </div>
                        <div className="text-slate-500">{s.notificationStatus}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSosStatus(s, 'active', 'Officer reviewing emergency contact alert')}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                        >
                          Mark Reviewing
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSosStatus(s, 'resolved', 'Resolved by traffic control desk')}
                          className="rounded-md bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ROAD SAFETY RULES */}
          {tab === 'rules' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Road Safety Rules Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/rules',
                    {
                      topic: formState.ruTopic ?? 'Traffic signs',
                      title: formState.ruTitle ?? '',
                      summary: formState.ruSummary ?? '',
                      details: formState.ruDetails ?? '',
                      signCode: formState.ruCode ?? '',
                    },
                    'Safety Rule',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-2 gap-4"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Topic
                  <input required placeholder="e.g., Helmet safety" onChange={(e) => setField('ruTopic', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Rule Title
                  <input required placeholder="Concise guideline title" onChange={(e) => setField('ruTitle', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Short Summary
                  <input required placeholder="Key takeaway sentence" onChange={(e) => setField('ruSummary', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Detailed Guidance
                  <input required placeholder="Actionable safety explanation" onChange={(e) => setField('ruDetails', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white md:col-span-2 transition-colors">
                  Publish Safety Rule
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.rules.map((r) => (
                  <div key={r.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{r.title}</div>
                      <div className="text-xs text-slate-500">{r.topic}</div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/rules/${r.id}`, 'rule')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* NEWS PUBLISHING */}
          {tab === 'news' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Road Safety News & Advisories</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/news',
                    {
                      title: formState.nTitle ?? '',
                      category: formState.nCat ?? 'Advisory',
                      summary: formState.nSummary ?? '',
                      sourceName: formState.nSource ?? user.officer?.stationName ?? 'Traffic Police',
                      publishedDate: formState.publishedDate ?? '2026-12-22',
                    },
                    'Announcement',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700 md:col-span-2">
                  Advisory Headline
                  <input required placeholder="Headline" onChange={(e) => setField('nTitle', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Published Date
                  <input type="date" value={formState.publishedDate} onChange={(e) => setField('publishedDate', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Category
                  <input required placeholder="Road Closure, Advisory..." onChange={(e) => setField('nCat', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700 md:col-span-2">
                  Source Name
                  <input required placeholder="Official department / desk" onChange={(e) => setField('nSource', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700 md:col-span-3">
                  Announcement Summary
                  <textarea required rows={2} placeholder="Public advisory details" onChange={(e) => setField('nSummary', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white md:col-span-3 transition-colors">
                  Publish Public Advisory
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {data.news.map((n) => (
                  <div key={n.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{n.title}</div>
                      <div className="text-xs text-slate-500">{n.category} · {n.sourceName} · {n.publishedDate}</div>
                    </div>
                    <button type="button" onClick={() => void handleGenericDelete(`/api/officer/news/${n.id}`, 'announcement')} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-950">Registered Users</h1>
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Name</th>
                      <th className="px-5 py-3">Email</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registeredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="px-5 py-3 font-medium">{u.fullName}</td>
                        <td className="px-5 py-3 font-mono text-xs">{u.email}</td>
                        <td className="px-5 py-3 capitalize text-xs">{u.role}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{new Date(u.createdAt).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* OFFICERS */}
          {tab === 'officers' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Officer Management</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenericCreate(
                    '/api/officer/officers',
                    {
                      email: formState.offEmail ?? '',
                      badgeNumber: formState.offBadge ?? '',
                      stationName: formState.offStation ?? 'Chennai Traffic HQ',
                      rank: formState.offRank ?? 'Inspector',
                      zone: formState.offZone ?? 'Chennai North',
                    },
                    'Officer Authorization',
                  );
                }}
                className="surface-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
              >
                <label className="block text-xs font-medium text-slate-700">
                  Registered User Email
                  <input required type="email" placeholder="officer@example.com" onChange={(e) => setField('offEmail', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Badge Number
                  <input required placeholder="TN-TRF-205" onChange={(e) => setField('offBadge', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Station Name
                  <input required placeholder="Station name" onChange={(e) => setField('offStation', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Rank
                  <input required placeholder="Inspector" onChange={(e) => setField('offRank', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Traffic Zone
                  <input required placeholder="Chennai North" onChange={(e) => setField('offZone', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
                </label>
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-sm font-semibold text-white transition-colors">
                  Authorize Officer
                </button>
              </form>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {officersList.map((o) => (
                  <div key={o.id} className="px-5 py-3 flex justify-between items-center text-sm">
                    <div>
                      <div className="font-semibold">{o.fullName} · {o.rank} ({o.badgeNumber})</div>
                      <div className="text-xs text-slate-500">{o.email} · {o.stationName} · {o.zone}</div>
                    </div>
                    <span className="text-xs font-mono text-emerald-700">{o.isActive ? 'Active' : 'Inactive'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ANALYTICS */}
          {tab === 'analytics' && (
            <div className="space-y-6">
              <h1 className="text-2xl font-bold text-slate-950">Reports & Analytics</h1>
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* AUDIT LOGS */}
          {tab === 'audit' && (
            <div className="space-y-4">
              <h1 className="text-2xl font-bold text-slate-950">Officer Audit Logs</h1>
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider font-semibold text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                          {new Date(l.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-mono">{l.actorEmail}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{l.action}</td>
                        <td className="px-4 py-2.5 text-slate-700">{l.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
