import {
  PhoneCall,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Camera,
  BellRing,
  CheckCircle2,
  Navigation,
  Activity,
} from 'lucide-react';
import type { MapBootstrapData } from '../types.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface HomepageProps {
  data: MapBootstrapData | null;
  onEnterUserPortal: () => void;
  onEnterPolicePortal: () => void;
  onOpenQuickSos: () => void;
}

export function Homepage({
  data,
  onEnterUserPortal,
  onEnterPolicePortal,
  onOpenQuickSos,
}: HomepageProps) {
  const totalHazards =
    (data?.accidentZones.length ?? 0) +
    (data?.sharpBends.length ?? 0) +
    (data?.roadwork.length ?? 0) +
    (data?.schoolZones.length ?? 0);

  const totalIncidents =
    data?.accidentHistory.reduce((acc, r) => acc + r.incidentCount, 0) ?? 0;

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo variant="light" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#about"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#features"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#emergency"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Emergency
            </a>
          </nav>

          <button
            type="button"
            onClick={onEnterUserPortal}
            className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm whitespace-nowrap shrink-0"
          >
            Open Portal
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="relative overflow-hidden bg-gradient-to-b from-slate-50/90 via-white to-white border-b border-slate-200/80">
          <div className="absolute inset-0 bg-civic-grid opacity-60 pointer-events-none" />
          <div className="relative max-w-7xl mx-auto px-6 pt-12 pb-12 lg:pt-16 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold tracking-wide text-blue-700">
                  Public User Portal · Police Traffic Portal · Chennai Demo Dataset
                </p>
                <h1 className="mt-4 text-4xl sm:text-5xl font-bold tracking-tight text-slate-950 leading-[1.08] [text-wrap:balance]">
                  Intelligent Road-Safety and Accident-Risk Warning System
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
                  Navigate arterial corridors with live hazard warnings, submit road-damage
                  complaints with advisory AI image review, and connect verified police advisories
                  directly to drivers on one shared PostgreSQL platform.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onEnterUserPortal}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 transition-colors"
                  >
                    Launch Public Portal
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onEnterPolicePortal}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-900 shadow-xs hover:bg-slate-50 hover:border-slate-400 transition-colors"
                  >
                    <ShieldCheck className="h-4 w-4 text-navy-900" />
                    Police Officer Login
                  </button>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-blue-700" />
                    Google Maps Routes & Weather
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-blue-700" />
                    Role-based officer audit logs
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-blue-700" />
                    Sample records labeled DEMO DATA
                  </span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[300px] lg:min-h-[410px] rounded-2xl overflow-hidden bg-navy-950 border border-slate-200 shadow-xl shadow-slate-900/10">
                  <img
                    src="/src/assets/images/hero_chennai_highway_1797949202205.jpg"
                    alt="Elevated urban arterial flyover in Chennai at twilight"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-950/25 to-transparent" />
                  <div className="absolute bottom-6 left-6 right-6 text-white space-y-2">
                    <div className="text-xs font-medium text-blue-200">
                      Google Maps Platform · Shared Civic Database
                    </div>
                    <p className="text-lg sm:text-xl font-semibold leading-snug">
                      Every officer-verified hazard, closure, and speed limit updates commuter maps
                      in real time
                    </p>
                    <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-300 font-mono">
                      <span>13.0405° N, 80.2337° E</span>
                      <span>·</span>
                      <span>Chennai Corridor</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4-column Architectural KPI Strip */}
            <div className="mt-12 rounded-2xl border border-slate-200 bg-white shadow-sm grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div className="p-6">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Mapped Hazards</span>
                  <MapPin className="h-4 w-4 text-blue-700" />
                </div>
                <div className="font-mono text-3xl font-bold text-slate-950 tabular-nums mt-2">
                  {totalHazards}
                </div>
                <div className="text-xs text-slate-500 mt-1">Accident zones, bends, work & schools</div>
              </div>
              <div className="p-6">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Historical Incidents</span>
                  <Activity className="h-4 w-4 text-amber-600" />
                </div>
                <div className="font-mono text-3xl font-bold text-slate-950 tabular-nums mt-2">
                  {totalIncidents}
                </div>
                <div className="text-xs text-slate-500 mt-1">Sample Chennai heatmap records</div>
              </div>
              <div className="p-6">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Database Schema</span>
                  <Navigation className="h-4 w-4 text-navy-900" />
                </div>
                <div className="font-mono text-3xl font-bold text-slate-950 tabular-nums mt-2">17</div>
                <div className="text-xs text-slate-500 mt-1">PostgreSQL relational tables</div>
              </div>
              <div className="p-6">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>SOS Countdown</span>
                  <BellRing className="h-4 w-4 text-red-600" />
                </div>
                <div className="font-mono text-3xl font-bold text-blue-700 tabular-nums mt-2">
                  30s
                </div>
                <div className="text-xs text-slate-500 mt-1">Server-backed safety confirmation</div>
              </div>
            </div>
          </div>
        </section>

        {/* About */}
        <section id="about" className="bg-slate-50/70 border-b border-slate-200 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-blue-700">Platform Architecture</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                One shared safety record from street report to live map warning
              </h2>
            </div>
            <div className="lg:col-span-7 space-y-4 text-slate-600 text-[15px] leading-relaxed">
              <p>
                Most navigation tools alert drivers only to traffic congestion. SafeRoute TN pairs
                two connected portals—a Public User Portal for everyday commuters and a
                role-protected Police Officer Portal for traffic officials—backed by a single
                relational database.
              </p>
              <p>
                When a citizen submits a pothole, damaged signal, or missing sign photograph, Gemini
                performs an advisory image check and flags uncertain submissions for manual review.
                Once an authorized officer approves a hazard or publishes a verified speed limit, it
                immediately appears on every commuter map with clear source labeling and audit
                history.
              </p>
            </div>
          </div>
        </section>

        {/* Asymmetric Features Showcase */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 max-w-none">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-blue-700">Capabilities</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
                Integrated safety modules
              </h2>
              <p className="mt-2 text-slate-600 text-sm sm:text-base">
                Built for practical civic evaluation without inventing unverified speed limits or
                exposing private citizen phone numbers.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterUserPortal}
              className="text-sm font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              Explore interactive modules
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs hover:shadow-md transition-shadow">
              <div className="h-64 bg-slate-200 overflow-hidden">
                <img
                  src="/src/assets/images/feature_aerial_intersection_1797949201900.jpg"
                  alt="Aerial view of a structured urban intersection"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-xl font-bold text-slate-950">
                    01. Google Maps Navigation & Safe Route Advisories
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Route calculation using the modern Routes API, Places Autocomplete, GPS location
                    tracking, toggleable hazard layers, historical concentration heatmaps, and voice
                    announcements for accident zones, sharp bends, roadwork, and speed alerts.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-slate-100 text-xs font-medium text-slate-500">
                  Routes API · Advanced Markers · Risk Heatmap · Voice Alerts
                </div>
              </div>
            </div>

            <div className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs hover:shadow-md transition-shadow">
              <div className="h-64 bg-slate-200 overflow-hidden">
                <img
                  src="/src/assets/images/feature_school_crossing_1797949203774.jpg"
                  alt="Marked zebra crossing outside a school entrance"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-bold text-slate-950">
                    02. School Zones & Speed Limits
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Active school-hour notifications, pedestrian crossing flags, and GPS speed
                    monitoring strictly against verified posted limits—never invented from road
                    type.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-slate-100 text-xs font-medium text-slate-500">
                  Time-based alerts · Crossing warnings
                </div>
              </div>
            </div>

            <div className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs hover:shadow-md transition-shadow">
              <div className="h-56 bg-slate-200 overflow-hidden">
                <img
                  src="/src/assets/images/feature_monsoon_roadwork_1797949202202.jpg"
                  alt="Rainy roadwork lane diversion with safety cones"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-6">
                <h3 className="text-lg font-bold text-slate-950">
                  03. Roadwork & Weather Advisories
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Track lane closures, diversion plans, expected completion dates, and monsoon
                  visibility alerts with driving safety advice.
                </p>
              </div>
            </div>

            <div className="md:col-span-2 rounded-2xl bg-navy-950 bg-navy-grid text-white p-8 flex flex-col justify-between border border-slate-800 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                <div>
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 ring-1 ring-inset ring-blue-400/25 text-blue-300">
                    <Camera className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold">04. AI Complaint Image Triage</h3>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                    Upload road damage photographs for automated quality scoring, category match
                    review, duplicate risk checks, and honest uncertainty flagging for officers.
                  </p>
                </div>
                <div>
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/15 ring-1 ring-inset ring-red-400/25 text-red-300">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold">05. Smart SOS & Motion Detection</h3>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                    Server-timestamped 30-second countdown with voice announcements, safe
                    confirmation, emergency-contact alerts, and instant 112 dialing.
                  </p>
                </div>
              </div>
              <div className="mt-8 pt-6 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-slate-400">
                  Authorized officers review flagged complaints and log every change in audit logs.
                </span>
                <button
                  type="button"
                  onClick={onEnterUserPortal}
                  className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-navy-950 hover:bg-blue-50 transition-colors"
                >
                  Open Dashboard
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="bg-slate-50 border-t border-b border-slate-200 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <p className="text-xs font-semibold text-blue-700">Workflow</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">How it works</h2>
            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                {
                  num: '01',
                  title: 'Sign in securely',
                  body: 'Authenticate using Google Sign-In to submit reports, save contacts, or enroll as an authorized officer.',
                },
                {
                  num: '02',
                  title: 'Monitor corridors',
                  body: 'Inspect verified and sample Chennai hazards, weather warnings, and historical risk heatmaps on the map.',
                },
                {
                  num: '03',
                  title: 'Report and verify',
                  body: 'Citizens upload hazard photos; Gemini runs advisory triage and officers approve or reject with reasons.',
                },
                {
                  num: '04',
                  title: 'Alert drivers live',
                  body: 'Approved hazards, closures, and advisories sync directly into the Public User Portal and voice alerts.',
                },
              ].map((item) => (
                <div key={item.num} className="border-t-2 border-slate-300 pt-5">
                  <div className="font-mono text-xs font-semibold text-blue-700">{item.num}</div>
                  <h3 className="mt-1.5 text-base font-bold text-slate-950">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Emergency Assistance */}
        <section id="emergency" className="max-w-7xl mx-auto px-6 py-16">
          <div className="rounded-2xl bg-gradient-to-br from-navy-950 via-navy-900 to-slate-900 border border-slate-800 text-white p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8 shadow-lg">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-red-300">Emergency Assistance</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight [text-wrap:balance]">
                Immediate access to India&apos;s emergency number 112
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                You never have to wait for an app countdown to reach official help. The Smart SOS
                feature notifies your saved emergency contacts in demo mode; official police or
                ambulance dispatch requires authorized 112 emergency integration.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="tel:112"
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3.5 text-sm font-semibold text-white hover:bg-red-700 transition-colors shadow-sm"
              >
                <PhoneCall className="h-4 w-4" />
                Call 112 Now
              </a>
              <button
                type="button"
                onClick={onOpenQuickSos}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <MapPin className="h-4 w-4 text-blue-300" />
                Test SOS Countdown
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-slate-600">
          <div className="space-y-1.5">
            <BrandLogo variant="light" size="sm" />
            <p className="text-slate-500">
              Intelligent Road-Safety and Accident-Risk Warning System · Chennai, Tamil Nadu (DEMO
              DATA)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-medium">
            <button type="button" onClick={onEnterUserPortal} className="hover:text-slate-950">
              Public Portal
            </button>
            <button type="button" onClick={onEnterPolicePortal} className="hover:text-slate-950">
              Police Portal
            </button>
            <a href="tel:112" className="text-red-700 hover:text-red-800">
              Emergency 112
            </a>
            <a
              href="https://cloud.google.com/maps-platform/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-950"
            >
              Maps Terms
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
