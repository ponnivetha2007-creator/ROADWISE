import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('Citizen Driver'),
  mobile: text('mobile').default(''),
  role: text('role').notNull().default('user'), // 'user' | 'officer'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Officers
export const officers = pgTable('officers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  badgeNumber: text('badge_number').notNull().unique(),
  stationName: text('station_name').notNull(),
  rank: text('rank').notNull().default('Inspector'),
  zone: text('zone').notNull().default('Chennai Traffic North'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Accident_Zones
export const accidentZones = pgTable('accident_zones', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  severity: text('severity').notNull().default('medium'), // 'high' | 'medium' | 'low'
  accidentCount: integer('accident_count').notNull().default(0),
  historySummary: text('history_summary').notNull().default(''),
  alternativeRoute: text('alternative_route').default(''),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'), // 'DEMO DATA' | 'VERIFIED'
  isVerified: boolean('is_verified').notNull().default(false),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Sharp_Bends
export const sharpBends = pgTable('sharp_bends', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  advisorySpeedKmh: integer('advisory_speed_kmh'), // Null when unverified (never invent)
  bendDirection: text('bend_direction').notNull().default('Left curve'),
  warningMessage: text('warning_message').notNull().default(''),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Roadwork
export const roadwork = pgTable('roadwork', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  closureStatus: text('closure_status').notNull().default('lane_restricted'), // 'full' | 'partial' | 'lane_restricted'
  diversionInfo: text('diversion_info').notNull().default(''),
  expectedCompletion: text('expected_completion').notNull().default(''),
  description: text('description').notNull().default(''),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. School_Zones
export const schoolZones = pgTable('school_zones', {
  id: serial('id').primaryKey(),
  schoolName: text('school_name').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  speedLimitKmh: integer('speed_limit_kmh'), // Null unless verified
  activeTimings: text('active_timings').notNull().default('07:30-09:00, 14:30-16:30'),
  hasCrossing: boolean('has_crossing').notNull().default(true),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Speed_Limits
export const speedLimits = pgTable('speed_limits', {
  id: serial('id').primaryKey(),
  roadName: text('road_name').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  limitKmh: integer('limit_kmh').notNull(),
  vehicleCategory: text('vehicle_category').notNull().default('All motor vehicles'),
  verificationRef: text('verification_ref').notNull().default(''),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Complaints
export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  referenceNumber: text('reference_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  complainantName: text('complainant_name').notNull(),
  mobileNumber: text('mobile_number').notNull(), // Protected PII; never returned in public feeds
  category: text('category').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('Submitted'),
  officerNote: text('officer_note').default(''),
  rejectionReason: text('rejection_reason').default(''),
  aiQualityScore: integer('ai_quality_score'),
  aiDetectedIssue: text('ai_detected_issue').default(''),
  aiCategoryMatch: text('ai_category_match').default(''),
  aiDuplicateFlag: boolean('ai_duplicate_flag').notNull().default(false),
  aiConfidence: integer('ai_confidence'),
  aiFlagForReview: boolean('ai_flag_for_review').notNull().default(false),
  aiSummary: text('ai_summary').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Complaint_Images
export const complaintImages = pgTable('complaint_images', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id, { onDelete: 'cascade' })
    .notNull(),
  mimeType: text('mime_type').notNull(),
  dataUrl: text('data_url').notNull(),
  aiRawJson: text('ai_raw_json').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. SOS_Alerts
export const sosAlerts = pgTable('sos_alerts', {
  id: serial('id').primaryKey(),
  alertCode: text('alert_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userName: text('user_name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  address: text('address').notNull(),
  triggerSource: text('trigger_source').notNull().default('manual'), // 'manual' | 'accident_detection' | 'test_demo'
  status: text('status').notNull().default('countdown'), // 'countdown' | 'active' | 'cancelled' | 'safe_confirmed' | 'resolved'
  isDemo: boolean('is_demo').notNull().default(true),
  countdownEndsAt: timestamp('countdown_ends_at').notNull(),
  notificationStatus: text('notification_status').notNull().default('Queued for emergency contacts'),
  responseStatus: text('response_status').notNull().default('Awaiting contact confirmation'),
  activatedAt: timestamp('activated_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

// 11. Emergency_Contacts
export const emergencyContacts = pgTable('emergency_contacts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  relationship: text('relationship').notNull(),
  phoneNumber: text('phone_number').notNull(),
  notifyChannel: text('notify_channel').notNull().default('SMS & Push (Demo)'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Accident_Detection
export const accidentDetection = pgTable('accident_detection', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
  peakAccelG: doublePrecision('peak_accel_g').notNull(),
  peakGyroDps: doublePrecision('peak_gyro_dps').notNull(),
  speedKmh: doublePrecision('speed_kmh').notNull().default(0),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  sensitivity: text('sensitivity').notNull().default('medium'),
  outcome: text('outcome').notNull().default('test_event'), // 'cancelled' | 'safe_confirmed' | 'sos_triggered' | 'test_event'
  isSimulated: boolean('is_simulated').notNull().default(true),
  notes: text('notes').default(''),
});

// 13. Accident_History
export const accidentHistory = pgTable('accident_history', {
  id: serial('id').primaryKey(),
  locationName: text('location_name').notNull(),
  address: text('address').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  year: integer('year').notNull(),
  month: integer('month').notNull(), // 1-12
  incidentCount: integer('incident_count').notNull().default(1),
  fatalCount: integer('fatal_count').notNull().default(0),
  injuryCount: integer('injury_count').notNull().default(0),
  severity: text('severity').notNull().default('medium'), // 'high' | 'medium' | 'low'
  causeSummary: text('cause_summary').default(''),
  sourceLabel: text('source_label').notNull().default('DEMO DATA'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Road_Safety_Rules
export const roadSafetyRules = pgTable('road_safety_rules', {
  id: serial('id').primaryKey(),
  topic: text('topic').notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  details: text('details').notNull(),
  signCode: text('sign_code').default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 15. News
export const news = pgTable('news', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(), // 'Traffic Update' | 'Road Closure' | 'Construction' | 'Advisory' | 'Weather Warning' | 'Awareness Campaign'
  summary: text('summary').notNull(),
  sourceName: text('source_name').notNull(),
  publishedDate: text('published_date').notNull(), // YYYY-MM-DD
  isDemo: boolean('is_demo').notNull().default(true),
  createdByOfficerId: integer('created_by_officer_id').references(() => officers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }), // Null means public broadcast
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('advisory'), // 'advisory' | 'complaint' | 'sos' | 'hazard' | 'weather'
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. Audit_Logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  officerId: integer('officer_id').references(() => officers.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default(''),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
