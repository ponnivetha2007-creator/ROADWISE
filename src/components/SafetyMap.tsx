import { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Layers, Navigation, LocateFixed, AlertTriangle, Search, ShieldAlert } from 'lucide-react';
import type {
  AccidentHistoryItem,
  AccidentZone,
  RoadworkItem,
  SchoolZone,
  SharpBend,
  SpeedLimitItem,
} from '../types.ts';
import { CHENNAI_CENTER, CHENNAI_LANDMARKS, haversineKm } from '../lib/geo.ts';
import { speakWarning } from '../lib/voice.ts';

interface MapPolylineLike {
  setOptions: (opts: Record<string, unknown>) => void;
  setMap: (map: unknown) => void;
}

interface MapCircleLike {
  setMap: (map: unknown) => void;
}

interface MapPlacePredictionLike {
  placeId?: string;
  text: { text: string };
  toPlace: () => {
    fetchFields: (opts: { fields: string[] }) => Promise<void>;
    displayName?: string;
    formattedAddress?: string;
    location?: { lat: number | (() => number); lng: number | (() => number) };
  };
}

interface AutocompleteSuggestionLike {
  placePrediction?: MapPlacePredictionLike;
}

interface ComputedRouteLike {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
  createPolylines: () => MapPolylineLike[];
}

function getGoogleMapsCircleCtor():
  | (new (opts: Record<string, unknown>) => MapCircleLike)
  | null {
  const g = (window as Window & { google?: { maps?: { Circle?: new (opts: Record<string, unknown>) => MapCircleLike } } }).google;
  return g?.maps?.Circle ?? null;
}

export interface RouteSummaryInfo {
  distanceKm: number;
  durationMins: number;
  nearbyHazards: {
    accidentZones: number;
    sharpBends: number;
    roadwork: number;
    schoolZones: number;
  };
  explanation: string;
  isDemoEstimate: boolean;
}

interface SafetyMapProps {
  apiKeyAvailable: boolean;
  quotaExceeded: boolean;
  accidentZones: AccidentZone[];
  sharpBends: SharpBend[];
  roadwork: RoadworkItem[];
  schoolZones: SchoolZone[];
  speedLimits: SpeedLimitItem[];
  accidentHistory: AccidentHistoryItem[];
  userLocation: { lat: number; lng: number } | null;
  focusPoint?: { lat: number; lng: number; label?: string } | null;
  destination?: { lat: number; lng: number; label: string } | null;
  showHeatmapDefault?: boolean;
  heightClass?: string;
  voiceEnabled?: boolean;
  voiceVolume?: number;
  onRouteComputed?: (summary: RouteSummaryInfo | null) => void;
  onLocateUser?: () => void;
  onDestinationSelect?: (dest: { lat: number; lng: number; label: string } | null) => void;
}

interface MarkerItem {
  id: string;
  kind: 'accident' | 'bend' | 'roadwork' | 'school' | 'speed';
  title: string;
  subtitle: string;
  detail: string;
  extra?: string;
  sourceLabel: string;
  isVerified: boolean;
  lat: number;
  lng: number;
  color: string;
  glyph: string;
}

function buildRouteExplanation(
  distKm: number,
  nearby: RouteSummaryInfo['nearbyHazards'],
  isDemo: boolean,
): string {
  const parts: string[] = [];
  if (nearby.accidentZones > 0) parts.push(`${nearby.accidentZones} recorded accident zone(s)`);
  if (nearby.roadwork > 0) parts.push(`${nearby.roadwork} roadwork zone(s)`);
  if (nearby.schoolZones > 0) parts.push(`${nearby.schoolZones} school zone(s)`);
  if (nearby.sharpBends > 0) parts.push(`${nearby.sharpBends} sharp bend(s)`);

  const prefix = isDemo ? 'Estimated route (demo corridor)' : 'Computed Google Maps route';
  if (parts.length === 0) {
    return `${prefix} (${distKm.toFixed(1)} km) passes no currently logged hazard pins within 800m. Always remain alert—no route can be guaranteed accident-free.`;
  }
  return `${prefix} (${distKm.toFixed(1)} km) comes near ${parts.join(', ')}. Consider slowing down near flagged corridors or using posted diversions. No route can be guaranteed accident-free.`;
}

function RouteAndHeatmapLayer({
  origin,
  destination,
  accidentHistory,
  showHeatmap,
  accidentZones,
  sharpBends,
  roadwork,
  schoolZones,
  focusPoint,
  onRouteComputed,
}: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number; label: string } | null;
  accidentHistory: AccidentHistoryItem[];
  showHeatmap: boolean;
  accidentZones: AccidentZone[];
  sharpBends: SharpBend[];
  roadwork: RoadworkItem[];
  schoolZones: SchoolZone[];
  focusPoint?: { lat: number; lng: number; label?: string } | null;
  onRouteComputed?: (summary: RouteSummaryInfo | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as
    | {
        Route: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{ routes?: ComputedRouteLike[] }>;
        };
      }
    | null;
  const polylinesRef = useRef<MapPolylineLike[]>([]);
  const circlesRef = useRef<MapCircleLike[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const onRouteRef = useRef(onRouteComputed);

  useEffect(() => {
    onRouteRef.current = onRouteComputed;
  });

  // Focus camera when a user clicks a list item
  const focusLat = focusPoint?.lat ?? null;
  const focusLng = focusPoint?.lng ?? null;
  useEffect(() => {
    if (!map || focusLat === null || focusLng === null) return;
    map.panTo({ lat: focusLat, lng: focusLng });
    map.setZoom(15);
  }, [map, focusLat, focusLng]);

  // Draw historical risk heatmap circles using imperative google.maps.Circle (no WebGL dependency)
  useEffect(() => {
    circlesRef.current.forEach((c) => c.setMap(null));
    circlesRef.current = [];
    if (!map || !showHeatmap) return;

    const CircleCtor = getGoogleMapsCircleCtor();
    if (!CircleCtor) return;

    const aggregated: Record<string, { lat: number; lng: number; count: number; severity: string }> = {};
    for (const h of accidentHistory) {
      const k = `${h.latitude.toFixed(3)}:${h.longitude.toFixed(3)}`;
      if (!aggregated[k]) {
        aggregated[k] = {
          lat: h.latitude,
          lng: h.longitude,
          count: 0,
          severity: h.severity,
        };
      }
      aggregated[k].count += h.incidentCount;
      if (h.severity === 'high') aggregated[k].severity = 'high';
    }

    const nextCircles: MapCircleLike[] = [];
    for (const pt of Object.values(aggregated)) {
      const isHigh = pt.count >= 12 || pt.severity === 'high';
      const isMed = pt.count >= 6 || pt.severity === 'medium';
      const color = isHigh ? '#DC2626' : isMed ? '#EA580C' : '#EAB308';
      const radius = Math.min(1100, 280 + pt.count * 35);

      nextCircles.push(
        new CircleCtor({
          map,
          center: { lat: pt.lat, lng: pt.lng },
          radius,
          strokeColor: color,
          strokeOpacity: 0.45,
          strokeWeight: 1,
          fillColor: color,
          fillOpacity: isHigh ? 0.28 : isMed ? 0.22 : 0.18,
          clickable: false,
        }),
      );
    }
    circlesRef.current = nextCircles;

    return () => {
      circlesRef.current.forEach((c) => c.setMap(null));
      circlesRef.current = [];
    };
  }, [map, showHeatmap, accidentHistory]);

  // Modern Routes API computation via routesLib.Route.computeRoutes()
  const originKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}`;
  const destKey = destination ? `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}` : '';

  useEffect(() => {
    if (!map || !routesLib || !destination || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      if (!destination) onRouteRef.current?.(null);
      return;
    }

    const reqKey = `${originKey}->${destKey}`;
    if (lastKeyRef.current === reqKey) return;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const request: Record<string, unknown> = {
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        lastKeyRef.current = reqKey;
        const primary = routes?.[0];
        if (!primary) return;

        const lines = primary.createPolylines();
        lines.forEach((pl) => {
          pl.setOptions({ strokeColor: '#1D4ED8', strokeWeight: 6, strokeOpacity: 0.9 });
          pl.setMap(map);
        });
        polylinesRef.current = lines;
        if (primary.viewport) {
          map.fitBounds(primary.viewport);
        }

        const distKm = (primary.distanceMeters ?? 0) / 1000;
        const durationMins = Math.max(1, Math.round((primary.durationMillis ?? 0) / 60000));

        const checkNear = (lat: number, lng: number) => {
          const midLat = (origin.lat + destination.lat) / 2;
          const midLng = (origin.lng + destination.lng) / 2;
          return (
            haversineKm(lat, lng, origin.lat, origin.lng) < 1.2 ||
            haversineKm(lat, lng, destination.lat, destination.lng) < 1.2 ||
            haversineKm(lat, lng, midLat, midLng) < 1.5
          );
        };

        const nearby = {
          accidentZones: accidentZones.filter((z) => checkNear(z.latitude, z.longitude)).length,
          sharpBends: sharpBends.filter((z) => checkNear(z.latitude, z.longitude)).length,
          roadwork: roadwork.filter((z) => checkNear(z.latitude, z.longitude)).length,
          schoolZones: schoolZones.filter((z) => checkNear(z.latitude, z.longitude)).length,
        };

        onRouteRef.current?.({
          distanceKm: distKm,
          durationMins,
          nearbyHazards: nearby,
          explanation: buildRouteExplanation(distKm, nearby, false),
          isDemoEstimate: false,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        lastKeyRef.current = reqKey;
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const estKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng) * 1.28;
        const nearby = {
          accidentZones: accidentZones.filter(
            (z) => haversineKm(z.latitude, z.longitude, destination.lat, destination.lng) < 2,
          ).length,
          sharpBends: sharpBends.filter(
            (z) => haversineKm(z.latitude, z.longitude, destination.lat, destination.lng) < 2,
          ).length,
          roadwork: roadwork.filter(
            (z) => haversineKm(z.latitude, z.longitude, destination.lat, destination.lng) < 2,
          ).length,
          schoolZones: schoolZones.filter(
            (z) => haversineKm(z.latitude, z.longitude, destination.lat, destination.lng) < 2,
          ).length,
        };
        onRouteRef.current?.({
          distanceKm: estKm,
          durationMins: Math.max(4, Math.round((estKm / 28) * 60)),
          nearbyHazards: nearby,
          explanation: buildRouteExplanation(estKm, nearby, true),
          isDemoEstimate: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, destination, origin.lat, origin.lng, accidentZones, sharpBends, roadwork, schoolZones]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function PlacesDestinationInput({
  onSelect,
}: {
  onSelect: (dest: { lat: number; lng: number; label: string }) => void;
}) {
  const placesLib = useMapsLibrary('places') as
    | {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (
            req: Record<string, unknown>,
          ) => Promise<{ suggestions?: AutocompleteSuggestionLike[] }>;
        };
      }
    | null;
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionLike[]>([]);
  const [open, setOpen] = useState(false);
  const sessionRef = useRef<unknown>(null);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }
    if (lastKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastKeyRef.current = trimmed;
      if (!sessionRef.current) {
        sessionRef.current = new placesLib.AutocompleteSessionToken();
      }
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionRef.current,
        includedRegionCodes: ['in'],
        locationBias: {
          center: CHENNAI_CENTER,
          radius: 30000,
        },
      })
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions ?? []);
            setOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query]);

  const pickPrediction = async (s: AutocompleteSuggestionLike) => {
    if (!s.placePrediction) return;
    try {
      const place = s.placePrediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
      if (place.location) {
        const lat = typeof place.location.lat === 'function' ? place.location.lat() : place.location.lat;
        const lng = typeof place.location.lng === 'function' ? place.location.lng() : place.location.lng;
        const label = place.displayName || place.formattedAddress || s.placePrediction.text.text;
        onSelect({ lat, lng, label });
        setQuery(label);
        setOpen(false);
        sessionRef.current = null;
        lastKeyRef.current = null;
      }
    } catch {
      setOpen(false);
    }
  };

  return (
    <div className="relative flex-1 min-w-[220px]">
      <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 180)}
        placeholder="Search destination in Chennai..."
        className="w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-shadow"
      />
      {open && (suggestions.length > 0 || query.length < 3) && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-slate-200 bg-white shadow-xl max-h-60 overflow-y-auto panel-scroll">
          {suggestions.length > 0
            ? suggestions.map((s) => {
                const p = s.placePrediction;
                if (!p) return null;
                return (
                  <button
                    key={p.placeId || p.text.text}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void pickPrediction(s)}
                    className="w-full text-left px-3.5 py-2.5 text-sm text-slate-800 hover:bg-blue-50/80 border-b border-slate-100 last:border-b-0 transition-colors"
                  >
                    {p.text.text}
                  </button>
                );
              })
            : CHENNAI_LANDMARKS.map((lm) => (
                <button
                  key={lm.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery(lm.label);
                    setOpen(false);
                    onSelect({ lat: lm.lat, lng: lm.lng, label: lm.label });
                  }}
                  className="w-full text-left px-3.5 py-2.5 text-sm text-slate-700 hover:bg-blue-50/80 border-b border-slate-100 last:border-b-0 flex items-center justify-between transition-colors"
                >
                  <span className="truncate">{lm.label}</span>
                  <span className="text-[11px] text-slate-400 font-mono shrink-0 ml-2">Sample</span>
                </button>
              ))}
        </div>
      )}
    </div>
  );
}

// Clearly labeled fallback interactive demo map (SVG projection of Chennai corridor)
function DemoVectorMap({
  markers,
  showHeatmap,
  accidentHistory,
  userLocation,
  destination,
  onMarkerClick,
  selectedMarker,
}: {
  markers: MarkerItem[];
  showHeatmap: boolean;
  accidentHistory: AccidentHistoryItem[];
  userLocation: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number; label: string } | null;
  onMarkerClick: (m: MarkerItem | null) => void;
  selectedMarker: MarkerItem | null;
}) {
  const minLat = 12.88;
  const maxLat = 13.17;
  const minLng = 80.17;
  const maxLng = 80.31;

  const project = (lat: number, lng: number) => {
    const x = ((lng - minLng) / (maxLng - minLng)) * 900 + 50;
    const y = ((maxLat - lat) / (maxLat - minLat)) * 420 + 40;
    return { x: Math.max(25, Math.min(975, x)), y: Math.max(25, Math.min(475, y)) };
  };

  const originPt = userLocation ? project(userLocation.lat, userLocation.lng) : null;
  const destPt = destination ? project(destination.lat, destination.lng) : null;

  return (
    <div className="relative w-full h-full bg-[#EDF2F7] overflow-hidden select-none">
      <div className="absolute top-3 left-3 z-10 rounded-md bg-navy-900/90 backdrop-blur-xs text-white px-2.5 py-1 text-[11px] font-mono tracking-wide border border-white/10 shadow-xs">
        DEMO MAP · Chennai Corridor Sample Data
      </div>

      <svg viewBox="0 0 1000 500" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id="pinShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.28" />
          </filter>
          <linearGradient id="bayWater" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#CBE3F8" />
            <stop offset="100%" stopColor="#B8D8F4" />
          </linearGradient>
        </defs>

        {/* Base land */}
        <rect x="0" y="0" width="1000" height="500" fill="#EFF3F8" />

        {/* Subtle urban block grid */}
        <g stroke="#E2E8F0" strokeWidth="1">
          <line x1="0" y1="100" x2="820" y2="100" />
          <line x1="0" y1="200" x2="800" y2="200" />
          <line x1="0" y1="300" x2="780" y2="300" />
          <line x1="0" y1="400" x2="760" y2="400" />
          <line x1="160" y1="0" x2="160" y2="500" />
          <line x1="340" y1="0" x2="340" y2="500" />
          <line x1="520" y1="0" x2="520" y2="500" />
          <line x1="700" y1="0" x2="700" y2="500" />
        </g>

        {/* Green park zones */}
        <path d="M 410 310 Q 455 290 485 325 Q 470 365 420 355 Z" fill="#DCFCE7" opacity="0.85" />
        <path d="M 605 335 Q 645 325 660 365 Q 625 385 595 360 Z" fill="#DCFCE7" opacity="0.65" />

        {/* Bay of Bengal coastline */}
        <path d="M 815 0 L 1000 0 L 1000 500 L 725 500 Q 775 335 808 175 Z" fill="url(#bayWater)" />
        <path d="M 815 0 Q 808 175 725 500" fill="none" stroke="#93C5FD" strokeWidth="2.5" />

        {/* Cooum & Adyar river curves */}
        <path
          d="M 0 185 Q 190 198 355 182 T 665 198 T 802 182"
          fill="none"
          stroke="#BFDBFE"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M 20 355 Q 240 342 420 330 T 768 318"
          fill="none"
          stroke="#BFDBFE"
          strokeWidth="8"
          strokeLinecap="round"
        />

        {/* Secondary road connectors */}
        <g stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" opacity="0.9">
          <line x1="120" y1="115" x2="770" y2="108" />
          <line x1="145" y1="240" x2="755" y2="232" />
          <line x1="175" y1="415" x2="720" y2="395" />
          <line x1="365" y1="55" x2="405" y2="465" />
          <line x1="590" y1="65" x2="625" y2="475" />
        </g>

        {/* Arterial corridors (casings + inner line) */}
        <g stroke="#CBD5E1" strokeWidth="9" strokeLinecap="round">
          <line x1="250" y1="35" x2="290" y2="470" />
          <line x1="110" y1="175" x2="775" y2="160" />
          <line x1="185" y1="292" x2="735" y2="270" />
          <line x1="478" y1="55" x2="538" y2="475" />
          <line x1="648" y1="95" x2="704" y2="465" />
        </g>
        <g stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round">
          <line x1="250" y1="35" x2="290" y2="470" />
          <line x1="110" y1="175" x2="775" y2="160" />
          <line x1="185" y1="292" x2="735" y2="270" />
          <line x1="478" y1="55" x2="538" y2="475" />
          <line x1="648" y1="95" x2="704" y2="465" />
        </g>
        <g stroke="#94A3B8" strokeWidth="1" strokeDasharray="5 7" opacity="0.55">
          <line x1="250" y1="35" x2="290" y2="470" />
          <line x1="478" y1="55" x2="538" y2="475" />
        </g>

        {/* Neighborhood labels */}
        <g fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11" fontWeight="600" fill="#64748B" letterSpacing="0.06em">
          <text x="200" y="135">KOYAMBEDU</text>
          <text x="415" y="218">T. NAGAR</text>
          <text x="645" y="220">MYLAPORE</text>
          <text x="275" y="325">GUINDY</text>
          <text x="595" y="352">ADYAR</text>
          <text x="530" y="445">OMR CORRIDOR</text>
          <text x="720" y="145" fill="#475569">MARINA</text>
          <text x="845" y="248" fill="#1E3A8A" opacity="0.55" fontSize="12" letterSpacing="0.12em">
            BAY OF
          </text>
          <text x="842" y="266" fill="#1E3A8A" opacity="0.55" fontSize="12" letterSpacing="0.12em">
            BENGAL
          </text>
        </g>

        {/* Heatmap overlay */}
        {showHeatmap &&
          accidentHistory.map((h) => {
            const p = project(h.latitude, h.longitude);
            const r = Math.min(58, 20 + h.incidentCount * 3);
            const fill =
              h.severity === 'high' ? '#DC2626' : h.severity === 'medium' ? '#EA580C' : '#EAB308';
            return <circle key={h.id} cx={p.x} cy={p.y} r={r} fill={fill} opacity={0.22} />;
          })}

        {/* Active route preview */}
        {originPt && destPt && (
          <>
            <line
              x1={originPt.x}
              y1={originPt.y}
              x2={destPt.x}
              y2={destPt.y}
              stroke="#FFFFFF"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <line
              x1={originPt.x}
              y1={originPt.y}
              x2={destPt.x}
              y2={destPt.y}
              stroke="#1D4ED8"
              strokeWidth="4.5"
              strokeDasharray="10 6"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Hazard markers */}
        {markers.map((m) => {
          const p = project(m.lat, m.lng);
          const active = selectedMarker?.id === m.id;
          return (
            <g
              key={m.id}
              transform={`translate(${p.x}, ${p.y})`}
              className="cursor-pointer"
              filter="url(#pinShadow)"
              onClick={() => onMarkerClick(m)}
            >
              {active && <circle r="20" fill={m.color} opacity="0.22" />}
              <circle
                r={active ? 14 : 11}
                fill={m.color}
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
              <text
                y="3.5"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                {m.glyph}
              </text>
            </g>
          );
        })}

        {/* Origin marker */}
        {originPt && (
          <g transform={`translate(${originPt.x}, ${originPt.y})`}>
            <circle r="13" fill="#2563EB" opacity="0.2" />
            <circle r="7" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="2.5" />
          </g>
        )}

        {/* Destination marker */}
        {destPt && (
          <g transform={`translate(${destPt.x}, ${destPt.y})`} filter="url(#pinShadow)">
            <circle r="11" fill="#0B162C" stroke="#FFFFFF" strokeWidth="2.5" />
            <text y="3.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
              B
            </text>
          </g>
        )}
      </svg>

      {selectedMarker && (
        <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-80 rounded-xl bg-white border border-slate-200 shadow-xl p-4 z-20">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span
                className="mt-1 h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedMarker.color }}
              />
              <div>
                <p className="text-[11px] font-medium text-slate-500">
                  {selectedMarker.subtitle} · {selectedMarker.sourceLabel}
                </p>
                <h4 className="text-sm font-bold text-slate-950 mt-0.5">{selectedMarker.title}</h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onMarkerClick(null)}
              className="text-xs font-medium text-slate-400 hover:text-slate-900 px-1.5 py-0.5 rounded-md hover:bg-slate-100 transition-colors"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">{selectedMarker.detail}</p>
          {selectedMarker.extra && (
            <p className="text-xs text-blue-800 mt-2 pt-2 border-t border-slate-100 font-medium">
              {selectedMarker.extra}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function SafetyMap({
  apiKeyAvailable,
  quotaExceeded,
  accidentZones,
  sharpBends,
  roadwork,
  schoolZones,
  speedLimits,
  accidentHistory,
  userLocation,
  focusPoint,
  destination,
  showHeatmapDefault = false,
  heightClass = 'h-[480px]',
  voiceEnabled = false,
  voiceVolume = 0.85,
  onRouteComputed,
  onLocateUser,
  onDestinationSelect,
}: SafetyMapProps) {
  const [layers, setLayers] = useState({
    accident: true,
    bend: true,
    roadwork: true,
    school: true,
    speed: true,
    heatmap: showHeatmapDefault,
  });
  const [selectedMarker, setSelectedMarker] = useState<MarkerItem | null>(null);

  const origin = userLocation ?? CHENNAI_CENTER;
  const useLiveGoogleMap = apiKeyAvailable && !quotaExceeded;

  const markers: MarkerItem[] = [
    ...(layers.accident
      ? accidentZones.map((z) => ({
          id: `acc-${z.id}`,
          kind: 'accident' as const,
          title: z.name,
          subtitle: `Accident Zone (${z.severity.toUpperCase()})`,
          detail: `${z.historySummary} Recorded incidents: ${z.accidentCount}.`,
          extra: z.alternativeRoute ? `Alternative: ${z.alternativeRoute}` : undefined,
          sourceLabel: z.sourceLabel,
          isVerified: z.isVerified,
          lat: z.latitude,
          lng: z.longitude,
          color: z.severity === 'high' ? '#DC2626' : '#EA580C',
          glyph: '!',
        }))
      : []),
    ...(layers.bend
      ? sharpBends.map((b) => ({
          id: `bend-${b.id}`,
          kind: 'bend' as const,
          title: b.name,
          subtitle: `Sharp Bend (${b.bendDirection})`,
          detail: b.warningMessage || 'Exercise caution and stay within lane markings.',
          extra:
            b.advisorySpeedKmh !== null
              ? `Advisory speed: ${b.advisorySpeedKmh} km/h`
              : 'No verified advisory speed posted.',
          sourceLabel: b.sourceLabel,
          isVerified: b.isVerified,
          lat: b.latitude,
          lng: b.longitude,
          color: '#D97706',
          glyph: 'C',
        }))
      : []),
    ...(layers.roadwork
      ? roadwork.map((r) => ({
          id: `work-${r.id}`,
          kind: 'roadwork' as const,
          title: r.title,
          subtitle: `Roadwork (${r.closureStatus.replace('_', ' ')})`,
          detail: r.diversionInfo || r.description,
          extra: r.expectedCompletion ? `Expected completion: ${r.expectedCompletion}` : undefined,
          sourceLabel: r.sourceLabel,
          isVerified: r.isVerified,
          lat: r.latitude,
          lng: r.longitude,
          color: '#0F172A',
          glyph: 'W',
        }))
      : []),
    ...(layers.school
      ? schoolZones.map((s) => ({
          id: `sch-${s.id}`,
          kind: 'school' as const,
          title: s.schoolName,
          subtitle: 'School Zone',
          detail: `Active timings: ${s.activeTimings}. ${
            s.hasCrossing ? 'Marked pedestrian crossing present.' : 'Watch for pedestrians.'
          }`,
          extra:
            s.speedLimitKmh !== null
              ? `Speed restriction: ${s.speedLimitKmh} km/h`
              : 'No verified speed restriction posted.',
          sourceLabel: s.sourceLabel,
          isVerified: s.isVerified,
          lat: s.latitude,
          lng: s.longitude,
          color: '#1D4ED8',
          glyph: 'S',
        }))
      : []),
    ...(layers.speed
      ? speedLimits.map((sp) => ({
          id: `spd-${sp.id}`,
          kind: 'speed' as const,
          title: sp.roadName,
          subtitle: 'Speed Limit Sign',
          detail: `Limit: ${sp.limitKmh} km/h (${sp.vehicleCategory}).`,
          extra: sp.verificationRef ? `Ref: ${sp.verificationRef}` : undefined,
          sourceLabel: sp.sourceLabel,
          isVerified: sp.isVerified,
          lat: sp.latitude,
          lng: sp.longitude,
          color: '#0284C7',
          glyph: String(sp.limitKmh),
        }))
      : []),
  ];

  const handleMarkerClick = (m: MarkerItem | null) => {
    setSelectedMarker(m);
    if (m) {
      speakWarning(`${m.subtitle}: ${m.title}. ${m.extra ?? ''}`, voiceEnabled, voiceVolume, false);
    }
  };

  return (
    <div className="surface-card overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 border-b border-slate-200 bg-slate-50/80">
        {onDestinationSelect && (
          useLiveGoogleMap ? (
            <PlacesDestinationInput onSelect={(d) => onDestinationSelect(d)} />
          ) : (
            <select
              value={destination?.label ?? ''}
              onChange={(e) => {
                const lm = CHENNAI_LANDMARKS.find((l) => l.label === e.target.value);
                onDestinationSelect(lm ? { lat: lm.lat, lng: lm.lng, label: lm.label } : null);
              }}
              className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="">Choose destination landmark (Chennai)...</option>
              {CHENNAI_LANDMARKS.map((lm) => (
                <option key={lm.label} value={lm.label}>
                  {lm.label}
                </option>
              ))}
            </select>
          )
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'accident', label: 'Accident Zones', dot: '#DC2626' },
            { key: 'bend', label: 'Sharp Bends', dot: '#D97706' },
            { key: 'roadwork', label: 'Roadwork', dot: '#0F172A' },
            { key: 'school', label: 'Schools', dot: '#1D4ED8' },
            { key: 'speed', label: 'Speed Limits', dot: '#0284C7' },
            { key: 'heatmap', label: 'Risk Heatmap', dot: '#EA580C' },
          ].map((item) => {
            const active = layers[item.key as keyof typeof layers];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  setLayers((prev) => ({
                    ...prev,
                    [item.key]: !prev[item.key as keyof typeof prev],
                  }))
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? item.dot : '#CBD5E1' }}
                />
                {item.label}
              </button>
            );
          })}
        </div>

        {onLocateUser && (
          <button
            type="button"
            onClick={onLocateUser}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0 transition-colors"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            My GPS
          </button>
        )}
      </div>

      {/* Map Viewport (explicit height prevents collapse) */}
      <div className={`w-full relative ${heightClass}`}>
        {useLiveGoogleMap ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={CHENNAI_CENTER}
            defaultZoom={12}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="w-full h-full"
          >
            <RouteAndHeatmapLayer
              origin={origin}
              destination={destination ?? null}
              accidentHistory={accidentHistory}
              showHeatmap={layers.heatmap}
              accidentZones={accidentZones}
              sharpBends={sharpBends}
              roadwork={roadwork}
              schoolZones={schoolZones}
              focusPoint={focusPoint}
              onRouteComputed={onRouteComputed}
            />

            {userLocation && (
              <AdvancedMarker position={userLocation} title="Your current location">
                <div className="h-4 w-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
              </AdvancedMarker>
            )}

            {destination && (
              <AdvancedMarker
                position={{ lat: destination.lat, lng: destination.lng }}
                title={destination.label}
              >
                <div className="rounded-md bg-slate-900 text-white px-2 py-1 text-[11px] font-semibold shadow-md whitespace-nowrap">
                  {destination.label}
                </div>
              </AdvancedMarker>
            )}

            {markers.map((m) => (
              <AdvancedMarker
                key={m.id}
                position={{ lat: m.lat, lng: m.lng }}
                title={`${m.subtitle}: ${m.title}`}
                onClick={() => handleMarkerClick(m)}
              >
                <div
                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow-md text-white text-[10px] font-mono font-bold cursor-pointer transition-transform hover:scale-110"
                  style={{ backgroundColor: m.color }}
                >
                  {m.glyph}
                </div>
              </AdvancedMarker>
            ))}

            {selectedMarker && (
              <InfoWindow
                position={{ lat: selectedMarker.lat, lng: selectedMarker.lng }}
                maxWidth={280}
                onCloseClick={() => setSelectedMarker(null)}
              >
                <div className="p-1 text-slate-900">
                  <div className="text-[11px] font-medium text-slate-500">
                    {selectedMarker.subtitle} · {selectedMarker.sourceLabel}
                  </div>
                  <div className="text-sm font-semibold mt-0.5">{selectedMarker.title}</div>
                  <p className="text-xs text-slate-600 mt-1">{selectedMarker.detail}</p>
                  {selectedMarker.extra && (
                    <p className="text-xs text-blue-800 font-medium mt-1">{selectedMarker.extra}</p>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        ) : (
          <DemoVectorMap
            markers={markers}
            showHeatmap={layers.heatmap}
            accidentHistory={accidentHistory}
            userLocation={userLocation}
            destination={destination ?? null}
            onMarkerClick={handleMarkerClick}
            selectedMarker={selectedMarker}
          />
        )}
      </div>

      {/* Quiet Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-200 bg-white text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
            Accident Zone
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">({accidentZones.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            Sharp Bend
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">({sharpBends.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Navigation className="h-3.5 w-3.5 text-slate-900" />
            Roadwork
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">({roadwork.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono font-bold text-blue-700">S</span>
            School Zone
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">({schoolZones.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono font-bold text-sky-700">50</span>
            Speed Limit
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">({speedLimits.length})</span>
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-slate-500">
          <Layers className="h-3.5 w-3.5 text-slate-400" />
          Sample Chennai hazards are labeled DEMO DATA until officer-verified.
        </span>
      </div>
    </div>
  );
}
