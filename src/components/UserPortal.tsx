import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Navigation,
  AlertTriangle,
  Flame,
  CloudRain,
  FileWarning,
  PhoneCall,
  Activity,
  BookOpen,
  Newspaper,
  Shield,
  Volume2,
  VolumeX,
  Bell,
  Search,
  LogIn,
  LogOut,
  Menu,
  X,
  Camera,
  Trash2,
  MapPin,
  CheckCircle2,
  LocateFixed,
  ChevronRight,
  Construction,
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
  AccidentDetectionEvent,
  AiAnalysisResult,
  AppUser,
  ComplaintItem,
  EmergencyContactItem,
  MapBootstrapData,
  NotificationItem,
  SosAlertItem,
  WeatherData,
} from '../types.ts';
import { SafetyMap, type RouteSummaryInfo } from './SafetyMap.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { CHENNAI_CENTER, haversineKm } from '../lib/geo.ts';
import { speakWarning } from '../lib/voice.ts';
import { authFetch } from '../lib/firebase.ts';

type UserTab =
  | 'overview'
  | 'navigation'
  | 'hazards'
  | 'heatmap'
  | 'weather'
  | 'complaints'
  | 'sos'
  | 'detection'
  | 'rules'
  | 'news'
  | 'privacy';

interface UserPortalProps {
  data: MapBootstrapData;
  user: AppUser | null;
  apiKeyAvailable: boolean;
  quotaExceeded: boolean;
  voiceEnabled: boolean;
  voiceVolume: number;
  userLocation: { lat: number; lng: number } | null;
  onToggleVoice: () => void;
  onChangeVoiceVolume: (v: number) => void;
  onLocateUser: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onGoHome: () => void;
  onGoPolicePortal: () => void;
  onTriggerSos: (source: 'manual' | 'accident_detection' | 'test_demo', isDemo: boolean) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onRefreshBootstrap: () => Promise<void>;
}

const COMPLAINT_CATEGORIES = [
  'Potholes',
  'Damaged roads',
  'Dangerous bends',
  'Missing traffic signs',
  'Broken traffic signals',
  'Open manholes',
  'Road construction problems',
  'Poor street lighting',
  'Damaged pedestrian crossings',
];

const NAV_GROUPS: {
  heading: string;
  items: { id: UserTab; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    heading: 'Navigate',
    items: [
      { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'navigation', label: 'Navigation & Speed', icon: Navigation },
      { id: 'hazards', label: 'Road Hazards', icon: AlertTriangle },
      { id: 'heatmap', label: 'Risk Heatmap', icon: Flame },
    ],
  },
  {
    heading: 'Safety & Alerts',
    items: [
      { id: 'weather', label: 'Weather Alerts', icon: CloudRain },
      { id: 'sos', label: 'Smart SOS', icon: PhoneCall },
      { id: 'detection', label: 'Crash Detection', icon: Activity },
    ],
  },
  {
    heading: 'Citizen Desk',
    items: [{ id: 'complaints', label: 'Complaints & AI', icon: FileWarning }],
  },
  {
    heading: 'Learn & Account',
    items: [
      { id: 'rules', label: 'Safety Rules', icon: BookOpen },
      { id: 'news', label: 'Safety News', icon: Newspaper },
      { id: 'privacy', label: 'Privacy & Data', icon: Shield },
    ],
  },
];

export function UserPortal({
  data,
  user,
  apiKeyAvailable,
  quotaExceeded,
  voiceEnabled,
  voiceVolume,
  userLocation,
  onToggleVoice,
  onChangeVoiceVolume,
  onLocateUser,
  onSignIn,
  onSignOut,
  onGoHome,
  onGoPolicePortal,
  onTriggerSos,
  onToast,
}: UserPortalProps) {
  const [tab, setTab] = useState<UserTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Map & Navigation state
  const [destination, setDestination] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lng: number; label?: string } | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummaryInfo | null>(null);
  const [hazardFilter, setHazardFilter] = useState<'all' | 'accident' | 'bend' | 'roadwork' | 'school' | 'speed'>('all');

  // Speed limit monitor state (never invents speed limits — strictly picks nearest verified/demo posted record)
  const [demoSpeedKmh, setDemoSpeedKmh] = useState(38);
  const [gpsSpeedKmh, setGpsSpeedKmh] = useState<number | null>(null);
  const [selectedLimitId, setSelectedLimitId] = useState<number | null>(data.speedLimits[0]?.id ?? null);
  const lastSpeedAlertRef = useRef(0);

  // Weather
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // User authenticated records
  const [myComplaints, setMyComplaints] = useState<ComplaintItem[]>([]);
  const [contacts, setContacts] = useState<EmergencyContactItem[]>([]);
  const [sosHistory, setSosHistory] = useState<SosAlertItem[]>([]);
  const [detectionEvents, setDetectionEvents] = useState<AccidentDetectionEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(data.notifications);

  // Complaint Form + AI Analysis
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cCategory, setCCategory] = useState(COMPLAINT_CATEGORIES[0]);
  const [cAddress, setCAddress] = useState('');
  const [cLat, setCLat] = useState(String(CHENNAI_CENTER.lat));
  const [cLng, setCLng] = useState(String(CHENNAI_CENTER.lng));
  const [cDesc, setCDesc] = useState('');
  const [cImageUrl, setCImageUrl] = useState<string>('');
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [cSubmitting, setCSubmitting] = useState(false);

  // Complaint tracker
  const [trackRef, setTrackRef] = useState('');
  const [trackedComplaint, setTrackedComplaint] = useState<Partial<ComplaintItem> | null>(null);
  const [trackError, setTrackError] = useState('');

  // Emergency contact form
  const [ctName, setCtName] = useState('');
  const [ctRel, setCtRel] = useState('Family');
  const [ctPhone, setCtPhone] = useState('');

  // Accident detection controls
  const [detectEnabled, setDetectEnabled] = useState(false);
  const [sensitivity, setSensitivity] = useState<'low' | 'medium' | 'high'>('medium');
  const [sensorStatus, setSensorStatus] = useState('Sensors paused (enable to listen where supported)');

  // Filters for Rules & News & Heatmap
  const [ruleTopicFilter, setRuleTopicFilter] = useState('All');
  const [newsCategoryFilter, setNewsCategoryFilter] = useState('All');
  const [heatmapYear, setHeatmapYear] = useState<'all' | '2026' | '2025'>('all');

  // Privacy profile form
  const [profileName, setProfileName] = useState(user?.fullName ?? '');
  const [profileMobile, setProfileMobile] = useState(user?.mobile ?? '');

  useEffect(() => {
    if (user) {
      setCName((prev) => prev || user.fullName);
      setCMobile((prev) => prev || user.mobile || '');
      setProfileName(user.fullName);
      setProfileMobile(user.mobile ?? '');
    }
  }, [user]);

  useEffect(() => {
    if (userLocation) {
      setCLat(userLocation.lat.toFixed(5));
      setCLng(userLocation.lng.toFixed(5));
    }
  }, [userLocation]);

  // Load weather
  useEffect(() => {
    const loc = userLocation ?? CHENNAI_CENTER;
    setWeatherLoading(true);
    fetch(`/api/weather?lat=${loc.lat}&lng=${loc.lng}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: WeatherData | null) => {
        if (json) setWeather(json);
      })
      .catch(() => {})
      .finally(() => setWeatherLoading(false));
  }, [userLocation]);

  // Load private user records when signed in
  const loadUserRecords = async () => {
    if (!user) return;
    try {
      const [cr, cts, sr, dr, nr] = await Promise.all([
        authFetch('/api/complaints/mine').then((r) => (r.ok ? r.json() : { complaints: [] })),
        authFetch('/api/contacts').then((r) => (r.ok ? r.json() : { contacts: [] })),
        authFetch('/api/sos/mine').then((r) => (r.ok ? r.json() : { alerts: [] })),
        authFetch('/api/detection/events').then((r) => (r.ok ? r.json() : { events: [] })),
        authFetch('/api/notifications').then((r) => (r.ok ? r.json() : { notifications: data.notifications })),
      ]);
      setMyComplaints(cr.complaints ?? []);
      setContacts(cts.contacts ?? []);
      setSosHistory(sr.alerts ?? []);
      setDetectionEvents(dr.events ?? []);
      setNotifications(nr.notifications ?? data.notifications);
    } catch {
      // Keep UI responsive
    }
  };

  useEffect(() => {
    void loadUserRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Live GPS speed watch (only when user enables GPS)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation || tab !== 'navigation') return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.speed !== null && Number.isFinite(pos.coords.speed)) {
          setGpsSpeedKmh(Math.round(pos.coords.speed * 3.6));
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [tab]);

  // Optional DeviceMotion listener when Accident Detection is toggled on
  useEffect(() => {
    if (!detectEnabled || typeof window === 'undefined') return;
    const threshold = sensitivity === 'high' ? 22 : sensitivity === 'medium' ? 30 : 40;
    const handler = (event: DeviceMotionEvent) => {
      const a = event.accelerationIncludingGravity;
      if (!a) return;
      const mag = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2);
      if (mag > threshold) {
        setSensorStatus(`Unusual motion spike detected (${(mag / 9.81).toFixed(1)} g). Starting confirmation countdown.`);
        onTriggerSos('accident_detection', true);
      }
    };
    window.addEventListener('devicemotion', handler);
    setSensorStatus('Listening for browser accelerometer events (foreground only; native app needed for locked background monitoring).');
    return () => window.removeEventListener('devicemotion', handler);
  }, [detectEnabled, sensitivity, onTriggerSos]);

  const activeSpeedLimit = useMemo(
    () => data.speedLimits.find((s) => s.id === selectedLimitId) ?? null,
    [data.speedLimits, selectedLimitId],
  );
  const currentSpeed = gpsSpeedKmh ?? demoSpeedKmh;
  const speedExceeded = activeSpeedLimit !== null && currentSpeed > activeSpeedLimit.limitKmh;

  useEffect(() => {
    if (tab === 'navigation' && speedExceeded && activeSpeedLimit) {
      const now = Date.now();
      if (now - lastSpeedAlertRef.current > 8000) {
        lastSpeedAlertRef.current = now;
        speakWarning(
          `Speed limit alert. Current speed ${currentSpeed} kilometers per hour exceeds ${activeSpeedLimit.limitKmh}.`,
          voiceEnabled,
          voiceVolume,
        );
      }
    }
  }, [tab, speedExceeded, currentSpeed, activeSpeedLimit, voiceEnabled, voiceVolume]);

  // Monthly accident history aggregation for Recharts
  const chartData = useMemo(() => {
    const filtered = data.accidentHistory.filter(
      (h) => heatmapYear === 'all' || String(h.year) === heatmapYear,
    );
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const buckets = months.map((name, idx) => ({ month: name, incidents: 0, injuries: 0, idx: idx + 1 }));
    for (const h of filtered) {
      if (h.month >= 1 && h.month <= 12) {
        buckets[h.month - 1].incidents += h.incidentCount;
        buckets[h.month - 1].injuries += h.injuryCount;
      }
    }
    return buckets;
  }, [data.accidentHistory, heatmapYear]);

  // Nearby hazards sorted by distance
  const refLoc = userLocation ?? CHENNAI_CENTER;
  const nearbyList = useMemo(() => {
    const list = [
      ...data.accidentZones.map((z) => ({
        id: `a-${z.id}`,
        type: 'Accident Zone',
        title: z.name,
        subtitle: `${z.severity.toUpperCase()} · ${z.accidentCount} sample incidents · ${z.sourceLabel}`,
        distKm: haversineKm(refLoc.lat, refLoc.lng, z.latitude, z.longitude),
        lat: z.latitude,
        lng: z.longitude,
      })),
      ...data.roadwork.map((w) => ({
        id: `w-${w.id}`,
        type: 'Roadwork',
        title: w.title,
        subtitle: `${w.closureStatus.replace('_', ' ')} · ${w.sourceLabel}`,
        distKm: haversineKm(refLoc.lat, refLoc.lng, w.latitude, w.longitude),
        lat: w.latitude,
        lng: w.longitude,
      })),
      ...data.schoolZones.map((s) => ({
        id: `s-${s.id}`,
        type: 'School Zone',
        title: s.schoolName,
        subtitle: `${s.activeTimings} · ${s.sourceLabel}`,
        distKm: haversineKm(refLoc.lat, refLoc.lng, s.latitude, s.longitude),
        lat: s.latitude,
        lng: s.longitude,
      })),
    ];
    return list.sort((a, b) => a.distKm - b.distKm).slice(0, 6);
  }, [data, refLoc.lat, refLoc.lng]);

  const handleImagePick = (file: File | null) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onToast('Image must be smaller than 4 MB.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCImageUrl(reader.result);
        setAiResult(null);
        setAiError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeImage = async () => {
    if (!cImageUrl) {
      onToast('Upload a road hazard photograph first.', 'err');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/complaints/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: cImageUrl,
          category: cCategory,
          description: cDesc,
        }),
      });
      const json = (await res.json()) as { analysis?: AiAnalysisResult; error?: string };
      if (!res.ok || !json.analysis) {
        setAiError(json.error ?? 'AI image verification unavailable right now.');
        return;
      }
      setAiResult(json.analysis);
      onToast('Advisory AI image triage completed.');
    } catch {
      setAiError('Network error while analyzing image. You can still submit for manual review.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    setCSubmitting(true);
    try {
      const res = await authFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          complainantName: cName,
          mobileNumber: cMobile,
          category: cCategory,
          address: cAddress,
          latitude: Number(cLat) || CHENNAI_CENTER.lat,
          longitude: Number(cLng) || CHENNAI_CENTER.lng,
          description: cDesc,
          imageDataUrl: cImageUrl || undefined,
          aiAnalysis: aiResult
            ? {
                qualityScore: aiResult.qualityScore,
                detectedIssue: aiResult.detectedIssue,
                categoryMatch: aiResult.categoryMatch,
                possibleDuplicateRisk: aiResult.possibleDuplicateRisk,
                confidenceScore: aiResult.confidenceScore,
                flagForManualReview: aiResult.flagForManualReview,
                summary: aiResult.summary,
              }
            : undefined,
        }),
      });
      const json = (await res.json()) as { complaint?: ComplaintItem; error?: string };
      if (!res.ok || !json.complaint) {
        onToast(json.error ?? 'Failed to submit complaint.', 'err');
        return;
      }
      onToast(`Complaint submitted! Reference: ${json.complaint.referenceNumber}`);
      setTrackRef(json.complaint.referenceNumber);
      setCAddress('');
      setCDesc('');
      setCImageUrl('');
      setAiResult(null);
      await loadUserRecords();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submission error.', 'err');
    } finally {
      setCSubmitting(false);
    }
  };

  const handleTrackComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedComplaint(null);
    if (!trackRef.trim()) return;
    try {
      const res = await fetch(`/api/complaints/track/${encodeURIComponent(trackRef.trim())}`);
      const json = (await res.json()) as { complaint?: Partial<ComplaintItem>; error?: string };
      if (!res.ok || !json.complaint) {
        setTrackError(json.error ?? 'Reference number not found.');
        return;
      }
      setTrackedComplaint(json.complaint);
    } catch {
      setTrackError('Unable to check complaint status right now.');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    try {
      const res = await authFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: ctName,
          relationship: ctRel,
          phoneNumber: ctPhone,
        }),
      });
      const json = (await res.json()) as { contact?: EmergencyContactItem; error?: string };
      if (!res.ok || !json.contact) {
        onToast(json.error ?? 'Failed to save contact.', 'err');
        return;
      }
      setContacts((prev) => [json.contact!, ...prev]);
      setCtName('');
      setCtPhone('');
      onToast('Emergency contact saved.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save contact.', 'err');
    }
  };

  const handleDeleteContact = async (id: number) => {
    try {
      const res = await authFetch(`/api/contacts/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setContacts((prev) => prev.filter((c) => c.id !== id));
        onToast('Contact removed.');
      }
    } catch {
      onToast('Could not remove contact.', 'err');
    }
  };

  const handleSimulateCrash = async () => {
    if (!user) {
      onToast('Sign in first to test crash detection and log the SOS event.', 'err');
      onSignIn();
      return;
    }
    const loc = userLocation ?? CHENNAI_CENTER;
    try {
      const res = await authFetch('/api/detection/events', {
        method: 'POST',
        body: JSON.stringify({
          peakAccelG: sensitivity === 'high' ? 3.2 : sensitivity === 'medium' ? 4.4 : 5.1,
          peakGyroDps: 245,
          speedKmh: currentSpeed,
          latitude: loc.lat,
          longitude: loc.lng,
          sensitivity,
          outcome: 'test_event',
          isSimulated: true,
          notes: 'Manual test spike triggered from Accident Detection module.',
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { event: AccidentDetectionEvent };
        setDetectionEvents((prev) => [json.event, ...prev]);
      }
    } catch {
      // Proceed to countdown
    }
    onTriggerSos('accident_detection', true);
  };

  const handleJumpToMap = (lat: number, lng: number, label: string) => {
    setFocusPoint({ lat, lng, label });
    setTab('overview');
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const res = await authFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profileName, mobile: profileMobile }),
      });
      if (res.ok) {
        onToast('Profile updated.');
      } else {
        onToast('Failed to update profile.', 'err');
      }
    } catch {
      onToast('Failed to update profile.', 'err');
    }
  };

  const handleDeletePersonalData = async () => {
    if (!user) return;
    const confirmed = window.confirm(
      'Delete all your saved complaints, emergency contacts, SOS logs, and crash detection history?',
    );
    if (!confirmed) return;
    try {
      const res = await authFetch('/api/account/data', { method: 'DELETE' });
      if (res.ok) {
        setMyComplaints([]);
        setContacts([]);
        setSosHistory([]);
        setDetectionEvents([]);
        onToast('Your personal safety records have been permanently removed.');
      }
    } catch {
      onToast('Could not remove records.', 'err');
    }
  };

  const ruleTopics = ['All', ...Array.from(new Set(data.rules.map((r) => r.topic)))];
  const newsCategories = ['All', ...Array.from(new Set(data.news.map((n) => n.category)))];

  const searchLower = globalSearch.trim().toLowerCase();

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-navy-900 text-slate-200 border-r border-navy-800 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="hover:opacity-90 transition-opacity text-left"
          >
            <BrandLogo variant="dark" size="sm" />
          </button>
          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-300">Public</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto sidebar-scroll">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1">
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
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors text-left ${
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
            onClick={onGoPolicePortal}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-navy-850 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-navy-800 transition-colors"
          >
            <Shield className="h-3.5 w-3.5 text-blue-300" />
            Switch to Police Portal
          </button>
          <a
            href="tel:112"
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call 112 Emergency
          </a>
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
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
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
              {NAV_GROUPS.map((group) => (
                <div key={group.heading} className="space-y-1">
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
                        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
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
            <div className="pt-3 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGoPolicePortal();
                }}
                className="w-full rounded-lg border border-white/15 bg-navy-850 px-3 py-2 text-xs font-semibold text-white"
              >
                Police Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative hidden sm:block w-full max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search hazards, schools, or advisories..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? 'Disable voice warnings' : 'Enable voice warnings'}
              className={`rounded-lg border px-2.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                voiceEnabled
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden md:inline">{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Bell className="h-4 w-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">Recent Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-3.5 text-xs">
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <p className="text-slate-600 mt-1">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onTriggerSos('manual', true)}
              className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              SOS
            </button>

            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{user.fullName.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Public User Portal · Chennai, Tamil Nadu (DEMO DATA)
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-navy-950 mt-0.5">
                    {user ? `Welcome back, ${user.fullName.split(' ')[0]}` : 'Road-Safety Command Map'}
                  </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('complaints')}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-800 transition-colors"
                  >
                    Report Road Hazard
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerSos('test_demo', true)}
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 transition-colors"
                  >
                    Trigger SOS (30s Demo)
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setHazardFilter('accident');
                    setTab('hazards');
                  }}
                  className="surface-card p-4 text-left hover:border-blue-300 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Accident Zones</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
                      <AlertTriangle className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
                    {data.accidentZones.length}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                    <span>{data.accidentZones.filter((z) => z.isVerified).length} officer-verified</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setHazardFilter('roadwork');
                    setTab('hazards');
                  }}
                  className="surface-card p-4 text-left hover:border-blue-300 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Active Roadwork</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                      <Construction className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
                    {data.roadwork.length}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                    <span>Diversions logged</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('complaints')}
                  className="surface-card p-4 text-left hover:border-blue-300 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">My Complaints</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                      <FileWarning className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="font-mono text-2xl font-bold text-blue-700 tabular-nums mt-2">
                    {user ? myComplaints.length : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                    <span>{user ? 'Synced with police desk' : 'Sign in to submit/track'}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                  </div>
                </button>

                <div className="surface-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Current Location</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                      <MapPin className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-3">
                    {userLocation
                      ? `${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`
                      : 'Chennai Default'}
                  </div>
                  <button
                    type="button"
                    onClick={onLocateUser}
                    className="text-[11px] font-semibold text-blue-700 hover:underline mt-1"
                  >
                    Use GPS coordinates
                  </button>
                </div>
              </div>

              <SafetyMap
                apiKeyAvailable={apiKeyAvailable}
                quotaExceeded={quotaExceeded}
                accidentZones={data.accidentZones}
                sharpBends={data.sharpBends}
                roadwork={data.roadwork}
                schoolZones={data.schoolZones}
                speedLimits={data.speedLimits}
                accidentHistory={data.accidentHistory}
                userLocation={userLocation}
                focusPoint={focusPoint}
                destination={destination}
                voiceEnabled={voiceEnabled}
                voiceVolume={voiceVolume}
                onLocateUser={onLocateUser}
                onDestinationSelect={setDestination}
                onRouteComputed={setRouteSummary}
              />

              {routeSummary && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-blue-900">
                      Safe Route Advisory · {routeSummary.distanceKm.toFixed(1)} km · ~{routeSummary.durationMins} mins
                    </div>
                    <p className="text-sm text-slate-800 mt-1">{routeSummary.explanation}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDestination(null)}
                    className="text-xs font-semibold text-blue-900 hover:underline shrink-0"
                  >
                    Clear Route
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 surface-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-950">Nearby Road Hazards</h2>
                    <button
                      type="button"
                      onClick={() => setTab('hazards')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {nearbyList.map((item) => {
                      const dotColor =
                        item.type === 'Accident Zone'
                          ? '#DC2626'
                          : item.type === 'Roadwork'
                            ? '#0F172A'
                            : '#1D4ED8';
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFocusPoint({ lat: item.lat, lng: item.lng, label: item.title })}
                          className="w-full px-5 py-3.5 text-left hover:bg-slate-50 flex items-center justify-between gap-4 transition-colors group"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-500">{item.type}</div>
                              <div className="text-sm font-semibold text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                                {item.title}
                              </div>
                              <div className="text-xs text-slate-600 truncate mt-0.5">{item.subtitle}</div>
                            </div>
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0 inline-flex items-center gap-1">
                            {item.distKm.toFixed(1)} km
                            <ChevronRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 surface-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-950">Weather & Quick Access</h2>
                    <button
                      type="button"
                      onClick={() => setTab('weather')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Details
                    </button>
                  </div>
                  <div className="p-5 space-y-4">
                    {weather ? (
                      <div className="rounded-xl bg-navy-900 bg-navy-grid text-white p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-blue-300">
                            {weather.source === 'demo_fallback' ? 'DEMO WEATHER' : 'Live Google Weather'}
                          </span>
                          <CloudRain className="h-4 w-4 text-blue-300" />
                        </div>
                        <div className="mt-2 flex items-baseline justify-between gap-3">
                          <div className="font-mono text-3xl font-bold tabular-nums">
                            {weather.temperatureC}°C
                          </div>
                          <div className="text-sm font-medium text-slate-200">
                            {weather.conditionText}
                          </div>
                        </div>
                        <p className="text-xs text-slate-300 mt-2.5 pt-2.5 border-t border-white/10">
                          Rain {weather.rainProbabilityPercent}% · Visibility {weather.visibilityKm} km · Wind {weather.windKmh} km/h
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                        Loading weather advisory...
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: 'navigation' as UserTab, label: 'Speed Monitor', icon: Navigation },
                        { id: 'heatmap' as UserTab, label: 'Risk Heatmap', icon: Flame },
                        { id: 'detection' as UserTab, label: 'Crash Detection', icon: Activity },
                        { id: 'rules' as UserTab, label: 'Safety Rules', icon: BookOpen },
                      ].map((q) => {
                        const QIcon = q.icon;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => setTab(q.id)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-3 text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-900 transition-colors flex items-center gap-2 text-left"
                          >
                            <QIcon className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                            <span>{q.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* NAVIGATION, SAFE ROUTE & SPEED LIMIT MONITOR */}
          {tab === 'navigation' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">
                  Navigation, Speed Monitor & Voice Alerts
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Search any destination in Chennai to compute a route and inspect nearby hazards.
                  Speed alerts strictly use verified posted records—never invented from road width.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-4">
                  {/* Speed Monitor Card with Radial SVG Gauge */}
                  <div
                    className={`rounded-xl border p-5 transition-colors shadow-xs ${
                      speedExceeded
                        ? 'border-red-300 bg-red-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-950">Speed Limit Monitor</h2>
                      <span className="text-[11px] font-mono text-slate-500">
                        {gpsSpeedKmh !== null ? 'Live GPS' : 'Demo slider'}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-col items-center">
                      <div className="relative w-48 h-28 flex items-end justify-center">
                        <svg viewBox="0 0 200 112" className="w-full h-full">
                          <path
                            d="M 20 100 A 80 80 0 0 1 180 100"
                            fill="none"
                            stroke="#E2E8F0"
                            strokeWidth="14"
                            strokeLinecap="round"
                          />
                          <path
                            d="M 20 100 A 80 80 0 0 1 180 100"
                            fill="none"
                            stroke={speedExceeded ? '#DC2626' : '#1D4ED8'}
                            strokeWidth="14"
                            strokeLinecap="round"
                            strokeDasharray={`${Math.min(100, currentSpeed) * 2.513} 251.3`}
                            className="transition-all duration-300"
                          />
                          {activeSpeedLimit && (
                            <circle
                              cx={
                                100 -
                                80 * Math.cos((Math.min(100, activeSpeedLimit.limitKmh) / 100) * Math.PI)
                              }
                              cy={
                                100 -
                                80 * Math.sin((Math.min(100, activeSpeedLimit.limitKmh) / 100) * Math.PI)
                              }
                              r="5"
                              fill="#0B162C"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                            />
                          )}
                        </svg>
                        <div className="absolute bottom-1 text-center">
                          <div
                            className={`font-mono text-4xl font-bold tabular-nums leading-none ${
                              speedExceeded ? 'text-red-700' : 'text-navy-950'
                            }`}
                          >
                            {currentSpeed}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 mt-1">
                            km/h · Limit {activeSpeedLimit ? `${activeSpeedLimit.limitKmh}` : '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {speedExceeded && activeSpeedLimit && (
                      <div className="mt-3 rounded-lg bg-red-700 text-white px-3 py-2 text-xs font-semibold">
                        Speed limit exceeded on {activeSpeedLimit.roadName}. Slow down safely.
                      </div>
                    )}

                    <div className="mt-4 space-y-3">
                      <label className="block text-xs font-medium text-slate-700">
                        Select posted road limit record
                        <select
                          value={selectedLimitId ?? ''}
                          onChange={(e) => setSelectedLimitId(Number(e.target.value) || null)}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <option value="">No limit selected (unverified road)</option>
                          {data.speedLimits.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.roadName} — {s.limitKmh} km/h ({s.sourceLabel})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-xs font-medium text-slate-700">
                        Simulate vehicle speed ({demoSpeedKmh} km/h)
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={demoSpeedKmh}
                          onChange={(e) => {
                            setGpsSpeedKmh(null);
                            setDemoSpeedKmh(Number(e.target.value));
                          }}
                          className="mt-1 w-full accent-blue-700"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Voice Warning Controls */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-950">Voice Warning System</h2>
                      <button
                        type="button"
                        onClick={onToggleVoice}
                        className={`rounded-md px-3 py-1 text-xs font-semibold ${
                          voiceEnabled ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {voiceEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                    <label className="block text-xs font-medium text-slate-700">
                      Announcement volume ({Math.round(voiceVolume * 100)}%)
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={voiceVolume}
                        onChange={(e) => onChangeVoiceVolume(Number(e.target.value))}
                        className="mt-1 w-full accent-blue-700"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        speakWarning(
                          'Approaching sample accident zone ahead. Please reduce speed and watch for pedestrian crossings.',
                          true,
                          voiceVolume,
                          true,
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      Test Voice Announcement
                    </button>
                  </div>

                  {routeSummary && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-slate-800 space-y-1.5">
                      <div className="font-semibold text-blue-900">
                        Route Analysis: {routeSummary.distanceKm.toFixed(1)} km · ~{routeSummary.durationMins} min
                      </div>
                      <p>{routeSummary.explanation}</p>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-8">
                  <SafetyMap
                    apiKeyAvailable={apiKeyAvailable}
                    quotaExceeded={quotaExceeded}
                    accidentZones={data.accidentZones}
                    sharpBends={data.sharpBends}
                    roadwork={data.roadwork}
                    schoolZones={data.schoolZones}
                    speedLimits={data.speedLimits}
                    accidentHistory={data.accidentHistory}
                    userLocation={userLocation}
                    destination={destination}
                    heightClass="h-[540px]"
                    voiceEnabled={voiceEnabled}
                    voiceVolume={voiceVolume}
                    onLocateUser={onLocateUser}
                    onDestinationSelect={setDestination}
                    onRouteComputed={setRouteSummary}
                  />
                </div>
              </div>
            </div>
          )}

          {/* HAZARDS DIRECTORY */}
          {tab === 'hazards' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-950">Road Hazard Directory</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Verified police records and clearly labeled Chennai DEMO DATA.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'accident', label: 'Accident Zones' },
                    { id: 'bend', label: 'Sharp Bends' },
                    { id: 'roadwork', label: 'Roadwork' },
                    { id: 'school', label: 'School Zones' },
                    { id: 'speed', label: 'Speed Limits' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHazardFilter(f.id as typeof hazardFilter)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        hazardFilter === f.id
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(hazardFilter === 'all' || hazardFilter === 'accident') && (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-950">
                    Accident Zones
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider font-semibold text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-5 py-3">Location</th>
                          <th className="px-5 py-3">Severity</th>
                          <th className="px-5 py-3 text-right">Incidents</th>
                          <th className="px-5 py-3">Source</th>
                          <th className="px-5 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.accidentZones
                          .filter(
                            (z) =>
                              !searchLower ||
                              z.name.toLowerCase().includes(searchLower) ||
                              z.address.toLowerCase().includes(searchLower),
                          )
                          .map((z) => (
                            <tr key={z.id} className="hover:bg-slate-50">
                              <td className="px-5 py-3">
                                <div className="font-medium text-slate-900">{z.name}</div>
                                <div className="text-xs text-slate-500">{z.address}</div>
                              </td>
                              <td className="px-5 py-3 text-xs font-medium capitalize text-slate-700">
                                {z.severity}
                              </td>
                              <td className="px-5 py-3 text-right font-mono tabular-nums">
                                {z.accidentCount}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">{z.sourceLabel}</td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleJumpToMap(z.latitude, z.longitude, z.name)}
                                  className="text-xs font-semibold text-blue-700 hover:underline"
                                >
                                  Locate on Map
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {(hazardFilter === 'all' || hazardFilter === 'bend') && (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-950">
                    Sharp Bends
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.sharpBends.map((b) => (
                      <div key={b.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="font-medium text-slate-900">{b.name}</div>
                          <div className="text-xs text-slate-500">
                            {b.bendDirection} · {b.sourceLabel} ·{' '}
                            {b.advisorySpeedKmh !== null
                              ? `Advisory ${b.advisorySpeedKmh} km/h`
                              : 'No verified advisory speed'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleJumpToMap(b.latitude, b.longitude, b.name)}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Locate on Map
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {(hazardFilter === 'all' || hazardFilter === 'roadwork') && (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-950">
                    Roadwork & Diversions
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.roadwork.map((w) => (
                      <div key={w.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                        <div className="max-w-2xl">
                          <div className="font-medium text-slate-900">{w.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {w.address} · Status: {w.closureStatus.replace('_', ' ')} · Est. completion: {w.expectedCompletion}
                          </div>
                          <p className="text-xs text-slate-700 mt-1">{w.diversionInfo}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleJumpToMap(w.latitude, w.longitude, w.title)}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Locate on Map
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {(hazardFilter === 'all' || hazardFilter === 'school') && (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-950">
                    School Zones
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.schoolZones.map((s) => (
                      <div key={s.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="font-medium text-slate-900">{s.schoolName}</div>
                          <div className="text-xs text-slate-500">
                            Timings: {s.activeTimings} ·{' '}
                            {s.speedLimitKmh !== null
                              ? `Limit ${s.speedLimitKmh} km/h`
                              : 'No verified limit posted'}{' '}
                            · {s.sourceLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleJumpToMap(s.latitude, s.longitude, s.schoolName)}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Locate on Map
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {(hazardFilter === 'all' || hazardFilter === 'speed') && (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-950">
                    Recorded Speed Limits
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.speedLimits.map((sp) => (
                      <div key={sp.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="font-medium text-slate-900">{sp.roadName}</div>
                          <div className="text-xs text-slate-500">
                            {sp.vehicleCategory} · Ref: {sp.verificationRef || '—'} · {sp.sourceLabel}
                          </div>
                        </div>
                        <span className="font-mono text-lg font-bold text-blue-700 tabular-nums">
                          {sp.limitKmh} km/h
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* HEATMAP & HISTORY */}
          {tab === 'heatmap' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-950">
                    Accident History & Risk Heatmap
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Red indicates high historical concentration, orange indicates moderate, yellow
                    indicates lower sample counts. Historical concentration is not a guarantee of
                    future accidents.
                  </p>
                </div>
                <div className="flex gap-1 p-1 rounded-lg bg-slate-200/70">
                  {(['all', '2026', '2025'] as const).map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => setHeatmapYear(y)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                        heatmapYear === y ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {y === 'all' ? 'All Years' : y}
                    </button>
                  ))}
                </div>
              </div>

              <SafetyMap
                apiKeyAvailable={apiKeyAvailable}
                quotaExceeded={quotaExceeded}
                accidentZones={data.accidentZones}
                sharpBends={[]}
                roadwork={[]}
                schoolZones={[]}
                speedLimits={[]}
                accidentHistory={data.accidentHistory.filter(
                  (h) => heatmapYear === 'all' || String(h.year) === heatmapYear,
                )}
                userLocation={userLocation}
                showHeatmapDefault={true}
                heightClass="h-[420px]"
              />

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-slate-950 mb-4">
                  Recorded Incidents by Month ({heatmapYear === 'all' ? '2025–2026 Sample' : heatmapYear})
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="incidents" fill="#1D4ED8" name="Incidents" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="injuries" fill="#EA580C" name="Injuries" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* WEATHER */}
          {tab === 'weather' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">Weather-Based Road Warnings</h1>
                <p className="text-sm text-slate-600 mt-1">
                  Rain, fog, low visibility, and coastal wind safety guidance.
                </p>
              </div>
              {weatherLoading && !weather ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
                  Checking weather service...
                </div>
              ) : weather ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 rounded-xl bg-navy-900 bg-navy-grid text-white p-6 space-y-5 shadow-xs">
                    <div>
                      <div className="text-xs text-blue-300">
                        {weather.source === 'google_weather_api'
                          ? 'Google Maps Platform Weather API'
                          : 'DEMO DATA FALLBACK'}
                      </div>
                      <h2 className="text-xl font-bold mt-1">{weather.locationLabel}</h2>
                      <div className="font-mono text-5xl font-bold mt-4 tabular-nums">
                        {weather.temperatureC}°C
                      </div>
                      <div className="text-sm text-slate-300 mt-1">{weather.conditionText}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-400">Rain chance</span>
                        <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
                          {weather.rainProbabilityPercent}%
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Visibility</span>
                        <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
                          {weather.visibilityKm} km
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Wind speed</span>
                        <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
                          {weather.windKmh} km/h
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-400">Humidity</span>
                        <div className="font-mono text-base font-semibold tabular-nums mt-0.5">
                          {weather.humidityPercent}%
                        </div>
                      </div>
                    </div>
                    {weather.note && <p className="text-xs text-slate-400">{weather.note}</p>}
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    {weather.alerts.map((al, i) => (
                      <div
                        key={i}
                        className={`rounded-xl border p-5 ${
                          al.level === 'danger'
                            ? 'border-red-200 bg-red-50'
                            : al.level === 'warning'
                              ? 'border-amber-200 bg-amber-50'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-950">{al.title}</div>
                        <p className="text-sm text-slate-700 mt-1">{al.advice}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* COMPLAINTS & AI IMAGE VERIFICATION */}
          {tab === 'complaints' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">
                  Road Hazard Complaint & AI Image Verification
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Submit a report with a photograph for advisory Gemini AI triage. Automated checks
                  cannot conclusively prove whether an image is genuine or altered—all submissions go
                  through manual police review.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleSubmitComplaint}
                  className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-xs font-medium text-slate-700">
                      Full Name
                      <input
                        required
                        value={cName}
                        onChange={(e) => setCName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        placeholder="Your name"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Mobile Number (kept private)
                      <input
                        required
                        value={cMobile}
                        onChange={(e) => setCMobile(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        placeholder="+91-9XXXXXXXXX"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-xs font-medium text-slate-700">
                      Complaint Category
                      <select
                        value={cCategory}
                        onChange={(e) => {
                          setCCategory(e.target.value);
                          setAiResult(null);
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {COMPLAINT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Address / Landmark
                      <input
                        required
                        value={cAddress}
                        onChange={(e) => setCAddress(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        placeholder="e.g., Anna Salai near Saidapet"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-3 items-end">
                    <label className="block text-xs font-medium text-slate-700">
                      Latitude
                      <input
                        value={cLat}
                        onChange={(e) => setCLat(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Longitude
                      <input
                        value={cLng}
                        onChange={(e) => setCLng(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={onLocateUser}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 inline-flex items-center justify-center gap-1"
                    >
                      <LocateFixed className="h-3.5 w-3.5" />
                      Use GPS
                    </button>
                  </div>

                  <label className="block text-xs font-medium text-slate-700">
                    Description
                    <textarea
                      required
                      rows={3}
                      value={cDesc}
                      onChange={(e) => setCDesc(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      placeholder="Describe the hazard, traffic impact, and exact position."
                    />
                  </label>

                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 rounded-lg bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-100">
                        <Camera className="h-4 w-4 text-blue-700" />
                        Upload Hazard Photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => handleImagePick(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={!cImageUrl || aiLoading}
                        onClick={() => void handleAnalyzeImage()}
                        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors"
                      >
                        {aiLoading ? 'Analyzing Image...' : 'Run AI Image Triage'}
                      </button>
                    </div>

                    {cImageUrl && (
                      <img
                        src={cImageUrl}
                        alt="Uploaded hazard preview"
                        className="h-40 w-full object-cover rounded-lg border border-slate-200"
                      />
                    )}

                    {aiError && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                        {aiError}
                      </div>
                    )}

                    {aiResult && (
                      <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-xs shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                          <span>Advisory AI Assessment ({aiResult.modelUsed})</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {aiResult.flagForManualReview ? 'Manual Review Flagged' : 'Advisory Ready'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Image Quality</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {aiResult.qualityScore}/100
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  aiResult.qualityScore >= 70
                                    ? 'bg-emerald-600'
                                    : aiResult.qualityScore >= 40
                                      ? 'bg-amber-500'
                                      : 'bg-red-600'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, aiResult.qualityScore))}%` }}
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>Confidence</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {aiResult.confidenceScore}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600 transition-all"
                                style={{ width: `${Math.min(100, Math.max(0, aiResult.confidenceScore))}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-1">
                          <p className="text-slate-700">
                            <span className="font-semibold text-slate-900">Possible issue:</span> {aiResult.detectedIssue}
                          </p>
                          <p className="text-slate-700">
                            <span className="font-semibold text-slate-900">Category check:</span> {aiResult.categoryMatch}
                          </p>
                          <p className="text-slate-700">
                            <span className="font-semibold text-slate-900">Duplicate check:</span>{' '}
                            {aiResult.possibleDuplicateRisk
                              ? 'Multiple recent reports in this category — flagged for manual review'
                              : 'No elevated duplicate pattern detected'}
                          </p>
                          <p className="text-slate-600 leading-relaxed">{aiResult.summary}</p>
                        </div>

                        {aiResult.flagForManualReview && (
                          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 font-semibold text-amber-900">
                            Flagged for manual police review before verification.
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                          {aiResult.disclaimer}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={cSubmitting}
                    className="w-full rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
                  >
                    {cSubmitting
                      ? 'Submitting Complaint...'
                      : user
                        ? 'Submit Complaint to Police Desk'
                        : 'Sign In & Submit Complaint'}
                  </button>
                </form>

                <div className="lg:col-span-5 space-y-6">
                  {/* Status Tracker */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h2 className="text-base font-bold text-slate-950">Track Complaint Reference</h2>
                    <form onSubmit={handleTrackComplaint} className="flex gap-2">
                      <input
                        value={trackRef}
                        onChange={(e) => setTrackRef(e.target.value)}
                        placeholder="e.g., SR-2026-DEMO1"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Track
                      </button>
                    </form>
                    {trackError && <p className="text-xs text-red-700">{trackError}</p>}
                    {trackedComplaint && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
                        <div className="flex justify-between font-semibold text-slate-900">
                          <span className="font-mono">{trackedComplaint.referenceNumber}</span>
                          <span>{trackedComplaint.status}</span>
                        </div>
                        <p className="text-slate-600">{trackedComplaint.category} · {trackedComplaint.address}</p>
                        {trackedComplaint.officerNote && (
                          <p className="text-blue-800">Officer note: {trackedComplaint.officerNote}</p>
                        )}
                        {trackedComplaint.rejectionReason && (
                          <p className="text-red-700">Reason: {trackedComplaint.rejectionReason}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* My Submissions */}
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-950">
                      My Submitted Complaints
                    </div>
                    {!user ? (
                      <div className="p-5 text-xs text-slate-500">
                        Sign in to view and manage your private complaint history.
                      </div>
                    ) : myComplaints.length === 0 ? (
                      <div className="p-5 text-xs text-slate-500">
                        You have not submitted any complaints yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {myComplaints.map((c) => (
                          <div key={c.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                            <div className="text-xs min-w-0">
                              <div className="font-mono font-semibold text-slate-900">
                                {c.referenceNumber} · {c.status}
                              </div>
                              <div className="text-slate-600 truncate mt-0.5">
                                {c.category} — {c.address}
                              </div>
                              {c.officerNote && (
                                <div className="text-blue-700 mt-1">{c.officerNote}</div>
                              )}
                            </div>
                            <button
                              type="button"
                              title="Delete my complaint"
                              onClick={async () => {
                                const res = await authFetch(`/api/complaints/${c.id}`, { method: 'DELETE' });
                                if (res.ok) {
                                  setMyComplaints((p) => p.filter((x) => x.id !== c.id));
                                  onToast('Complaint deleted.');
                                }
                              }}
                              className="text-slate-400 hover:text-red-600 p-1"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SMART SOS */}
          {tab === 'sos' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">Smart SOS Emergency Response</h1>
                <p className="text-sm text-slate-600 mt-1">
                  Activates a server-timestamped 30-second countdown with voice announcements before
                  notifying saved emergency contacts. Official police or ambulance dispatch requires
                  authorized 112 integration.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <a
                  href="tel:112"
                  className="rounded-xl bg-slate-950 text-white p-6 flex items-center justify-between hover:bg-slate-900 transition-colors"
                >
                  <div>
                    <div className="text-xs text-slate-400">Official Emergency Line (India)</div>
                    <div className="text-2xl font-bold mt-1">Call 112 Immediately</div>
                    <p className="text-xs text-slate-300 mt-1">No waiting for countdowns.</p>
                  </div>
                  <PhoneCall className="h-8 w-8 text-red-400 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() => onTriggerSos('test_demo', true)}
                  className="rounded-xl bg-red-700 text-white p-6 text-left flex items-center justify-between hover:bg-red-800 transition-colors"
                >
                  <div>
                    <div className="text-xs text-red-200">Server-backed 30s Demo</div>
                    <div className="text-2xl font-bold mt-1">Activate SOS Countdown</div>
                    <p className="text-xs text-red-100 mt-1">
                      Includes voice alerts, Cancel SOS, and I Am Safe controls.
                    </p>
                  </div>
                  <MapPin className="h-8 w-8 text-white/90 shrink-0" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <h2 className="text-base font-bold text-slate-950">Emergency Contacts</h2>
                  <form onSubmit={handleAddContact} className="space-y-3">
                    <input
                      required
                      value={ctName}
                      onChange={(e) => setCtName(e.target.value)}
                      placeholder="Contact name"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        value={ctRel}
                        onChange={(e) => setCtRel(e.target.value)}
                        placeholder="Relationship"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        value={ctPhone}
                        onChange={(e) => setCtPhone(e.target.value)}
                        placeholder="+91-9XXXXXXXXX"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Save Emergency Contact
                    </button>
                  </form>
                  <div className="divide-y divide-slate-100 pt-2">
                    {contacts.map((c) => (
                      <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {c.name} · {c.relationship}
                          </div>
                          <div className="font-mono text-slate-600">{c.phoneNumber}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteContact(c.id)}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-950">
                    My SOS Alert History
                  </div>
                  <div className="divide-y divide-slate-100">
                    {sosHistory.length === 0 ? (
                      <div className="p-5 text-xs text-slate-500">
                        {user ? 'No SOS alerts recorded yet.' : 'Sign in to see your SOS alert log.'}
                      </div>
                    ) : (
                      sosHistory.map((s) => (
                        <div key={s.id} className="px-5 py-3.5 text-xs space-y-1">
                          <div className="flex justify-between font-semibold text-slate-900">
                            <span className="font-mono">{s.alertCode}</span>
                            <span className="capitalize">{s.status.replace('_', ' ')}</span>
                          </div>
                          <div className="text-slate-600">
                            {s.address} · {new Date(s.activatedAt).toLocaleString()}
                          </div>
                          <div className="text-slate-500">{s.notificationStatus}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* AUTOMATIC ACCIDENT DETECTION */}
          {tab === 'detection' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">Automatic Accident Detection</h1>
                <p className="text-sm text-slate-600 mt-1">
                  Uses accelerometer, gyroscope, and GPS readings where supported by the browser.
                  Sensor spikes never confirm an accident automatically—they start a 30-second SOS
                  confirmation countdown.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-slate-950">Foreground Sensor Monitor</div>
                    <p className="text-xs text-slate-600 mt-1">{sensorStatus}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDetectEnabled((v) => !v)}
                      className={`rounded-lg px-4 py-2 text-xs font-semibold ${
                        detectEnabled ? 'bg-slate-900 text-white' : 'bg-blue-700 text-white'
                      }`}
                    >
                      {detectEnabled ? 'Disable Sensors' : 'Enable Detection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSimulateCrash()}
                      className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Simulate Impact Test
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium text-slate-600">Sensitivity:</span>
                  {(['low', 'medium', 'high'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSensitivity(lvl)}
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize ${
                        sensitivity === lvl
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                  Background deployment note: Mobile browsers suspend motion listeners when the
                  screen is locked. Reliable always-on crash detection requires a dedicated native
                  Android/iOS companion service with explicit OS sensor permissions.
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-950">
                  Detection Event History
                </div>
                <div className="divide-y divide-slate-100">
                  {detectionEvents.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500">
                      No events recorded yet. Run &ldquo;Simulate Impact Test&rdquo; to preview the
                      30-second countdown workflow.
                    </div>
                  ) : (
                    detectionEvents.map((ev) => (
                      <div key={ev.id} className="px-5 py-3 text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {ev.peakAccelG.toFixed(1)} g · {ev.peakGyroDps.toFixed(0)} deg/s
                          </span>
                          <span className="text-slate-500 ml-2">
                            {ev.isSimulated ? 'Simulated' : 'Sensor'} · Sensitivity {ev.sensitivity}
                          </span>
                        </div>
                        <span className="font-mono text-slate-500">
                          {new Date(ev.detectedAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ROAD SAFETY RULES */}
          {tab === 'rules' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-7">
                  <h1 className="text-2xl font-bold text-slate-950">Road Safety Rules & Education</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Essential guidelines covering traffic signs, helmet use, seat belts, speed
                    limits, pedestrian crossings, school zones, and emergency driving.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {ruleTopics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setRuleTopicFilter(topic)}
                        className={`rounded-md border px-3 py-1 text-xs font-medium ${
                          ruleTopicFilter === topic
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                        }`}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="lg:col-span-5 h-44 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src="/src/assets/images/safety_helmet_editorial_1797949204558.jpg"
                    alt="Matte navy motorcycle safety helmet"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.rules
                  .filter((r) => ruleTopicFilter === 'All' || r.topic === ruleTopicFilter)
                  .map((r) => (
                    <article key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
                      <div className="text-xs text-blue-700 font-medium">
                        {r.topic} {r.signCode ? `· ${r.signCode}` : ''}
                      </div>
                      <h3 className="text-base font-bold text-slate-950 mt-1.5">{r.title}</h3>
                      <p className="text-sm text-slate-700 mt-2">{r.summary}</p>
                      <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                        {r.details}
                      </p>
                    </article>
                  ))}
              </div>
            </div>
          )}

          {/* NEWS */}
          {tab === 'news' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-950">Road Safety News & Advisories</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Traffic updates, road closures, weather warnings, and campaigns with source and
                    date.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {newsCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNewsCategoryFilter(cat)}
                      className={`rounded-md border px-3 py-1 text-xs font-medium ${
                        newsCategoryFilter === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {data.news
                  .filter((n) => newsCategoryFilter === 'All' || n.category === newsCategoryFilter)
                  .map((n) => (
                    <article key={n.id} className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="text-xs text-slate-500">
                        {n.category} · {n.sourceName} ·{' '}
                        <span className="font-mono">{n.publishedDate}</span>
                      </div>
                      <h2 className="text-lg font-bold text-slate-950 mt-1">{n.title}</h2>
                      <p className="text-sm text-slate-700 mt-2">{n.summary}</p>
                    </article>
                  ))}
              </div>
            </div>
          )}

          {/* PRIVACY & DATA CONTROLS */}
          {tab === 'privacy' && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-950">Profile, Privacy & Data Controls</h1>
                <p className="text-sm text-slate-600 mt-1">
                  Mobile numbers and emergency coordinates are never exposed in public feeds.
                </p>
              </div>
              {!user ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <p className="text-sm text-slate-700">Sign in to manage your profile and data.</p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Sign In with Google
                  </button>
                </div>
              ) : (
                <>
                  <form
                    onSubmit={handleUpdateProfile}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                  >
                    <h2 className="text-base font-bold text-slate-950">Account Details</h2>
                    <div className="text-xs text-slate-500">Signed in as {user.email}</div>
                    <label className="block text-xs font-medium text-slate-700">
                      Full Name
                      <input
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Mobile Number
                      <input
                        value={profileMobile}
                        onChange={(e) => setProfileMobile(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Save Profile
                    </button>
                  </form>

                  <div className="rounded-xl border border-red-200 bg-red-50/70 p-6 space-y-3">
                    <h2 className="text-base font-bold text-red-950">Data Retention & Deletion</h2>
                    <p className="text-xs text-red-900">
                      Permanently delete your personal complaints, emergency contacts, SOS logs, and
                      crash detection events stored in PostgreSQL.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDeletePersonalData()}
                      className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                    >
                      Delete My Personal Records
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
