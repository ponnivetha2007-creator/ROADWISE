export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  mobile: string | null;
  role: 'user' | 'officer' | string;
  officer?: OfficerRecord | null;
}

export interface OfficerRecord {
  id: number;
  userId?: number;
  badgeNumber: string;
  stationName: string;
  rank: string;
  zone: string;
  isActive: boolean;
  email?: string;
  fullName?: string;
  createdAt?: string;
}

export interface AccidentZone {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  severity: 'high' | 'medium' | 'low' | string;
  accidentCount: number;
  historySummary: string;
  alternativeRoute: string | null;
  sourceLabel: string;
  isVerified: boolean;
  createdAt?: string;
}

export interface SharpBend {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  advisorySpeedKmh: number | null;
  bendDirection: string;
  warningMessage: string;
  sourceLabel: string;
  isVerified: boolean;
}

export interface RoadworkItem {
  id: number;
  title: string;
  address: string;
  latitude: number;
  longitude: number;
  closureStatus: 'full' | 'partial' | 'lane_restricted' | string;
  diversionInfo: string;
  expectedCompletion: string;
  description: string;
  sourceLabel: string;
  isVerified: boolean;
}

export interface SchoolZone {
  id: number;
  schoolName: string;
  address: string;
  latitude: number;
  longitude: number;
  speedLimitKmh: number | null;
  activeTimings: string;
  hasCrossing: boolean;
  sourceLabel: string;
  isVerified: boolean;
}

export interface SpeedLimitItem {
  id: number;
  roadName: string;
  address: string;
  latitude: number;
  longitude: number;
  limitKmh: number;
  vehicleCategory: string;
  verificationRef: string;
  sourceLabel: string;
  isVerified: boolean;
}

export interface AccidentHistoryItem {
  id: number;
  locationName: string;
  address: string;
  latitude: number;
  longitude: number;
  year: number;
  month: number;
  incidentCount: number;
  fatalCount: number;
  injuryCount: number;
  severity: 'high' | 'medium' | 'low' | string;
  causeSummary: string | null;
  sourceLabel: string;
}

export interface ComplaintItem {
  id: number;
  referenceNumber: string;
  userId?: number | null;
  complainantName: string;
  mobileNumber?: string;
  category: string;
  address: string;
  latitude: number;
  longitude: number;
  description: string;
  status: string;
  officerNote: string | null;
  rejectionReason: string | null;
  aiQualityScore: number | null;
  aiDetectedIssue: string | null;
  aiCategoryMatch: string | null;
  aiDuplicateFlag: boolean;
  aiConfidence: number | null;
  aiFlagForReview: boolean;
  aiSummary: string | null;
  imageDataUrl?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface SosAlertItem {
  id: number;
  alertCode: string;
  userName: string;
  latitude: number;
  longitude: number;
  address: string;
  triggerSource: string;
  status: 'countdown' | 'active' | 'cancelled' | 'safe_confirmed' | 'resolved' | string;
  isDemo: boolean;
  countdownEndsAt: string;
  notificationStatus: string;
  responseStatus: string;
  activatedAt: string;
  resolvedAt?: string | null;
}

export interface EmergencyContactItem {
  id: number;
  name: string;
  relationship: string;
  phoneNumber: string;
  notifyChannel: string;
}

export interface AccidentDetectionEvent {
  id: number;
  detectedAt: string;
  peakAccelG: number;
  peakGyroDps: number;
  speedKmh: number;
  latitude: number;
  longitude: number;
  sensitivity: string;
  outcome: string;
  isSimulated: boolean;
  notes: string | null;
}

export interface RoadSafetyRule {
  id: number;
  topic: string;
  title: string;
  summary: string;
  details: string;
  signCode: string | null;
  sortOrder: number;
}

export interface NewsItem {
  id: number;
  title: string;
  category: string;
  summary: string;
  sourceName: string;
  publishedDate: string;
  isDemo: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  createdAt: string;
}

export interface MapBootstrapData {
  accidentZones: AccidentZone[];
  sharpBends: SharpBend[];
  roadwork: RoadworkItem[];
  schoolZones: SchoolZone[];
  speedLimits: SpeedLimitItem[];
  accidentHistory: AccidentHistoryItem[];
  news: NewsItem[];
  rules: RoadSafetyRule[];
  notifications: NotificationItem[];
}

export interface WeatherData {
  source: 'google_weather_api' | 'demo_fallback';
  locationLabel: string;
  conditionText: string;
  temperatureC: number;
  humidityPercent: number;
  windKmh: number;
  visibilityKm: number;
  rainProbabilityPercent: number;
  alerts: { level: 'info' | 'warning' | 'danger'; title: string; advice: string }[];
  observedAt: string;
  note?: string;
}

export interface AiAnalysisResult {
  qualityScore: number;
  detectedIssue: string;
  categoryMatch: string;
  possibleDuplicateRisk: boolean;
  confidenceScore: number;
  flagForManualReview: boolean;
  summary: string;
  disclaimer: string;
  modelUsed: string;
}
