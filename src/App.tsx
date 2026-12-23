import { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { AppUser, MapBootstrapData, SosAlertItem } from './types.ts';
import { Homepage } from './components/Homepage.tsx';
import { UserPortal } from './components/UserPortal.tsx';
import { PolicePortal } from './components/PolicePortal.tsx';
import { SosModal } from './components/SosModal.tsx';
import { CHENNAI_CENTER } from './lib/geo.ts';

type PortalView = 'home' | 'user' | 'police';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';
const HAS_MAPS_KEY = Boolean(MAPS_API_KEY && MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY');

const EMPTY_DATA: MapBootstrapData = {
  accidentZones: [],
  sharpBends: [],
  roadwork: [],
  schoolZones: [],
  speedLimits: [],
  accidentHistory: [],
  news: [],
  rules: [],
  notifications: [],
};

export default function App() {
  const [view, setView] = useState<PortalView>('home');
  const [data, setData] = useState<MapBootstrapData>(EMPTY_DATA);
  const [user, setUser] = useState<AppUser | null>(null);
  const [hasAnyOfficer, setHasAnyOfficer] = useState(true);
  const [accessCodeRequired, setAccessCodeRequired] = useState(false);

  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceVolume, setVoiceVolume] = useState(0.85);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [activeSos, setActiveSos] = useState<SosAlertItem | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Listen for Google Maps Platform quota/auth events
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const json = (await res.json()) as MapBootstrapData;
      setData(json);
    } catch {
      showToast('Unable to reach road-safety database right now.', 'err');
    }
  }, [showToast]);

  const fetchAuthMe = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const json = (await res.json()) as {
        user: AppUser;
        hasAnyOfficer: boolean;
        accessCodeRequired: boolean;
      };
      setUser(json.user);
      setHasAnyOfficer(json.hasAnyOfficer);
      setAccessCodeRequired(json.accessCodeRequired);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        void fetchAuthMe();
      } else {
        setUser(null);
      }
    });
    return () => unsub();
  }, [fetchAuthMe]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      await fetchAuthMe();
      showToast('Signed in successfully.');
    } catch {
      showToast('Sign-in was cancelled or blocked.', 'err');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUser(null);
    setView('home');
    showToast('Signed out.');
  };

  const handleLocateUser = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setUserLocation(CHENNAI_CENTER);
      showToast('GPS unavailable; centered on Chennai default coordinates.', 'err');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        showToast('GPS location updated.');
      },
      () => {
        setUserLocation(CHENNAI_CENTER);
        showToast('Location permission denied; using Chennai demo center.', 'err');
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleTriggerSos = async (
    source: 'manual' | 'accident_detection' | 'test_demo',
    isDemo: boolean,
  ) => {
    const loc = userLocation ?? CHENNAI_CENTER;
    if (!user) {
      // Allow local preview countdown when not signed in, clearly marked demo
      setActiveSos({
        id: -1,
        alertCode: `SOS-DEMO-${Math.floor(1000 + Math.random() * 9000)}`,
        userName: 'Guest Driver (Sign in to save)',
        latitude: loc.lat,
        longitude: loc.lng,
        address: 'Chennai Demo Location (GPS not saved)',
        triggerSource: source,
        status: 'countdown',
        isDemo: true,
        countdownEndsAt: new Date(Date.now() + 30_000).toISOString(),
        notificationStatus: 'Demo preview — sign in to save SOS history and notify contacts',
        responseStatus: 'Waiting for Cancel or Safe confirmation',
        activatedAt: new Date().toISOString(),
      });
      return;
    }

    try {
      const res = await authFetch('/api/sos/trigger', {
        method: 'POST',
        body: JSON.stringify({
          latitude: loc.lat,
          longitude: loc.lng,
          address: `Chennai Corridor (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`,
          triggerSource: source,
          isDemo,
        }),
      });
      const json = (await res.json()) as { alert?: SosAlertItem; error?: string };
      if (!res.ok || !json.alert) {
        showToast(json.error ?? 'Could not activate SOS alert.', 'err');
        return;
      }
      setActiveSos(json.alert);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'SOS activation failed.', 'err');
    }
  };

  const handleSosAction = async (action: 'cancel' | 'safe' | 'finalize') => {
    if (!activeSos) return;
    if (activeSos.id < 0) {
      setActiveSos({
        ...activeSos,
        status: action === 'cancel' ? 'cancelled' : action === 'safe' ? 'safe_confirmed' : 'active',
        responseStatus:
          action === 'cancel'
            ? 'Cancelled by user (guest demo)'
            : action === 'safe'
              ? 'User confirmed safe (guest demo)'
              : 'Emergency contact notification preview triggered',
      });
      return;
    }

    try {
      const res = await authFetch(`/api/sos/${activeSos.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { alert?: SosAlertItem };
      if (res.ok && json.alert) {
        setActiveSos(json.alert);
      }
    } catch {
      showToast('Could not update SOS state on server.', 'err');
    }
  };

  const content = (
    <>
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {view === 'home' && (
        <Homepage
          data={data}
          onEnterUserPortal={() => setView('user')}
          onEnterPolicePortal={() => setView('police')}
          onOpenQuickSos={() => void handleTriggerSos('test_demo', true)}
        />
      )}

      {view === 'user' && (
        <UserPortal
          data={data}
          user={user}
          apiKeyAvailable={HAS_MAPS_KEY}
          quotaExceeded={quotaExceeded}
          voiceEnabled={voiceEnabled}
          voiceVolume={voiceVolume}
          userLocation={userLocation}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onChangeVoiceVolume={setVoiceVolume}
          onLocateUser={handleLocateUser}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onGoHome={() => setView('home')}
          onGoPolicePortal={() => setView('police')}
          onTriggerSos={(src, isDemo) => void handleTriggerSos(src, isDemo)}
          onToast={showToast}
          onRefreshBootstrap={fetchBootstrap}
        />
      )}

      {view === 'police' && (
        <PolicePortal
          data={data}
          user={user}
          hasAnyOfficer={hasAnyOfficer}
          accessCodeRequired={accessCodeRequired}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onGoHome={() => setView('home')}
          onGoUserPortal={() => setView('user')}
          onRefreshAuth={fetchAuthMe}
          onRefreshBootstrap={fetchBootstrap}
          onToast={showToast}
        />
      )}

      {activeSos && (
        <SosModal
          alert={activeSos}
          voiceEnabled={voiceEnabled}
          voiceVolume={voiceVolume}
          onCancel={() => handleSosAction('cancel')}
          onConfirmSafe={() => handleSosAction('safe')}
          onFinalize={() => handleSosAction('finalize')}
          onClose={() => setActiveSos(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-3 text-sm font-medium shadow-lg border ${
            toast.tone === 'err'
              ? 'bg-red-700 text-white border-red-800'
              : 'bg-slate-950 text-white border-slate-800'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </>
  );

  if (HAS_MAPS_KEY && !quotaExceeded) {
    return (
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        region="IN"
        libraries={['marker', 'routes', 'places']}
      >
        {content}
      </APIProvider>
    );
  }

  return content;
}
