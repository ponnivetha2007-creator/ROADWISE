import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, gte, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  accidentDetection,
  accidentHistory,
  accidentZones,
  auditLogs,
  complaintImages,
  complaints,
  emergencyContacts,
  news,
  notifications,
  officers,
  roadSafetyRules,
  roadwork,
  schoolZones,
  sharpBends,
  sosAlerts,
  speedLimits,
  users,
} from './src/db/schema.ts';
import {
  optionalAuth,
  requireAuth,
  requireOfficer,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { analyzeComplaintImage } from './src/lib/gemini.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '10mb' }));

// Helper to record officer audit logs
async function logAudit(params: {
  officerId?: number | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details: string;
}) {
  try {
    await db.insert(auditLogs).values({
      officerId: params.officerId ?? null,
      actorEmail: params.actorEmail,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      details: params.details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

// Promote any expired SOS countdowns whose server-side deadline has passed
async function promoteExpiredSosAlerts() {
  try {
    const now = new Date();
    const expired = await db
      .select()
      .from(sosAlerts)
      .where(and(eq(sosAlerts.status, 'countdown'), sql`${sosAlerts.countdownEndsAt} <= ${now}`));

    for (const alert of expired) {
      await db
        .update(sosAlerts)
        .set({
          status: 'active',
          notificationStatus: alert.isDemo
            ? 'Demo notification dispatched to registered emergency contacts (NOT official police/ambulance dispatch)'
            : 'Emergency contact notification triggered (official dispatch requires authorized 112 integration)',
          responseStatus: 'Awaiting contact acknowledgement',
        })
        .where(eq(sosAlerts.id, alert.id));

      await db.insert(notifications).values({
        userId: alert.userId ?? null,
        title: alert.isDemo ? `Demo SOS Triggered (${alert.alertCode})` : `SOS Alert Triggered (${alert.alertCode})`,
        message: `30-second countdown elapsed at ${alert.address}. Emergency contact notification workflow activated.`,
        type: 'sos',
      });
    }
  } catch (err) {
    console.error('Error promoting expired SOS alerts:', err);
  }
}

function safeCompareSecret(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Error sanitizer helper
function handleDbError(res: Response, context: string, error: unknown) {
  console.error(`${context}:`, error);
  res.status(500).json({ error: `${context}. Please try again later.` });
}

// =========================================================================
// HEALTH & PUBLIC BOOTSTRAP
// =========================================================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'road-safety-system' });
});

app.get('/api/bootstrap', async (_req: Request, res: Response) => {
  try {
    const [zones, bends, works, schools, speeds, history, newsItems, rules, publicNotifs] =
      await Promise.all([
        db.select().from(accidentZones).orderBy(desc(accidentZones.isVerified), desc(accidentZones.accidentCount)),
        db.select().from(sharpBends).orderBy(desc(sharpBends.isVerified), desc(sharpBends.id)),
        db.select().from(roadwork).orderBy(desc(roadwork.isVerified), desc(roadwork.id)),
        db.select().from(schoolZones).orderBy(desc(schoolZones.isVerified), desc(schoolZones.id)),
        db.select().from(speedLimits).orderBy(desc(speedLimits.isVerified), desc(speedLimits.id)),
        db.select().from(accidentHistory).orderBy(desc(accidentHistory.year), desc(accidentHistory.month)),
        db.select().from(news).orderBy(desc(news.publishedDate), desc(news.id)),
        db.select().from(roadSafetyRules).orderBy(roadSafetyRules.sortOrder, roadSafetyRules.id),
        db
          .select()
          .from(notifications)
          .where(isNull(notifications.userId))
          .orderBy(desc(notifications.createdAt))
          .limit(12),
      ]);

    res.json({
      accidentZones: zones,
      sharpBends: bends,
      roadwork: works,
      schoolZones: schools,
      speedLimits: speeds,
      accidentHistory: history,
      news: newsItems,
      rules,
      notifications: publicNotifs,
    });
  } catch (error) {
    handleDbError(res, 'Failed to load road-safety data', error);
  }
});

// =========================================================================
// WEATHER PROXY (Google Maps Platform Weather API with transparent fallback)
// =========================================================================
app.get('/api/weather', async (req: Request, res: Response) => {
  const lat = Number(req.query['lat'] ?? 13.0827);
  const lng = Number(req.query['lng'] ?? 80.2707);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
    return;
  }

  const mapsKey = process.env['VITE_GOOGLE_MAPS_API_KEY'];
  if (mapsKey && mapsKey !== 'MY_GOOGLE_MAPS_API_KEY') {
    try {
      const url = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
      url.searchParams.append('key', mapsKey);
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('unitsSystem', 'METRIC');

      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (upstream.ok) {
        const data = (await upstream.json()) as {
          currentTime?: string;
          weatherCondition?: { description?: { text?: string }; type?: string };
          temperature?: { degrees?: number };
          relativeHumidity?: number;
          wind?: { speed?: { value?: number } };
          visibility?: { distance?: number };
          precipitation?: { probability?: { percent?: number } };
        };

        const temp = Math.round(data.temperature?.degrees ?? 29);
        const humidity = Math.round(data.relativeHumidity ?? 72);
        const windKmh = Math.round(data.wind?.speed?.value ?? 14);
        const visibilityKm = Number((data.visibility?.distance ?? 8).toFixed(1));
        const rainProb = Math.round(data.precipitation?.probability?.percent ?? 15);
        const cond = data.weatherCondition?.description?.text ?? 'Partly cloudy';

        const alerts: { level: 'info' | 'warning' | 'danger'; title: string; advice: string }[] = [];
        if (rainProb >= 60) {
          alerts.push({
            level: 'warning',
            title: 'Rain and wet asphalt caution',
            advice: 'Increase following distance, avoid sudden braking on painted lane markings, and watch for waterlogged stretches.',
          });
        }
        if (visibilityKm < 3) {
          alerts.push({
            level: 'danger',
            title: 'Low visibility / fog alert',
            advice: 'Use low-beam headlights or fog lamps, reduce speed well below posted limits, and avoid overtaking.',
          });
        }
        if (windKmh >= 35) {
          alerts.push({
            level: 'warning',
            title: 'Strong crosswind warning',
            advice: 'Keep both hands firmly on the wheel, especially on coastal stretches, flyovers, and two-wheelers.',
          });
        }
        if (alerts.length === 0) {
          alerts.push({
            level: 'info',
            title: 'Standard driving conditions',
            advice: 'Weather appears clear, though road hazards and local surface water may still exist.',
          });
        }

        res.json({
          source: 'google_weather_api',
          locationLabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          conditionText: cond,
          temperatureC: temp,
          humidityPercent: humidity,
          windKmh,
          visibilityKm,
          rainProbabilityPercent: rainProb,
          alerts,
          observedAt: data.currentTime ?? new Date().toISOString(),
        });
        return;
      }
    } catch {
      // Gracefully fall back to clearly labeled Chennai demo weather
    }
  }

  res.json({
    source: 'demo_fallback',
    locationLabel: 'Chennai, Tamil Nadu (DEMO WEATHER)',
    conditionText: 'Scattered coastal showers',
    temperatureC: 28,
    humidityPercent: 81,
    windKmh: 22,
    visibilityKm: 4.5,
    rainProbabilityPercent: 68,
    alerts: [
      {
        level: 'warning',
        title: 'Simulated rain alert (DEMO DATA)',
        advice: 'Wet road conditions increase stopping distance. Keep low beams on during rain and avoid submerged lanes.',
      },
      {
        level: 'info',
        title: 'Flood-spot caution (Chennai corridor demo)',
        advice: 'Sample advisories flag low-lying underpasses near Velachery and Saidapet during heavy rainfall. Verify live conditions locally.',
      },
      {
        level: 'info',
        title: 'Coastal breeze notice',
        advice: 'Gusts along ECR and Napier Bridge may affect tall vehicles and two-wheelers.',
      },
    ],
    observedAt: new Date().toISOString(),
    note: 'Live Google Weather API unavailable on current key; displaying clearly labeled DEMO DATA for Chennai.',
  });
});

// =========================================================================
// AUTH & OFFICER ENROLLMENT
// =========================================================================
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const existingOfficers = await db.select({ id: officers.id }).from(officers).limit(1);
    const accessCodeSet = Boolean(process.env['OFFICER_ACCESS_CODE']?.trim());
    res.json({
      user: req.appUser,
      hasAnyOfficer: existingOfficers.length > 0,
      accessCodeRequired: accessCodeSet,
    });
  } catch (error) {
    handleDbError(res, 'Failed to fetch account profile', error);
  }
});

app.patch('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      fullName: z.string().trim().min(2).max(120),
      mobile: z.string().trim().max(24).optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and mobile number.' });
    return;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        mobile: parsed.data.mobile ?? '',
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.appUser!.id))
      .returning();

    res.json({ user: { ...req.appUser, fullName: updated.fullName, mobile: updated.mobile } });
  } catch (error) {
    handleDbError(res, 'Failed to update profile', error);
  }
});

app.post('/api/officers/enroll', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      badgeNumber: z.string().trim().min(3).max(40),
      stationName: z.string().trim().min(3).max(120),
      rank: z.string().trim().min(2).max(60).default('Inspector'),
      zone: z.string().trim().min(2).max(80).default('Chennai Traffic Zone'),
      accessCode: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please fill in badge number, station name, rank, and zone.' });
    return;
  }

  try {
    const existingOfficers = await db.select({ id: officers.id }).from(officers).limit(1);
    const configuredCode = process.env['OFFICER_ACCESS_CODE']?.trim() ?? '';

    const isBootstrap = existingOfficers.length === 0;
    const isCodeValid =
      configuredCode.length > 0 &&
      typeof parsed.data.accessCode === 'string' &&
      safeCompareSecret(parsed.data.accessCode.trim(), configuredCode);

    // Allow enrollment if first-run bootstrap (no officers exist yet) OR valid server-side access code
    if (!isBootstrap && !isCodeValid) {
      res.status(403).json({
        error: configuredCode
          ? 'Invalid Police Officer access code. Contact your supervising administrator.'
          : 'An officer account already exists. Ask an active officer to authorize your email from Officer Management.',
      });
      return;
    }

    const [createdOfficer] = await db
      .insert(officers)
      .values({
        userId: req.appUser!.id,
        badgeNumber: parsed.data.badgeNumber,
        stationName: parsed.data.stationName,
        rank: parsed.data.rank,
        zone: parsed.data.zone,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: officers.userId,
        set: {
          badgeNumber: parsed.data.badgeNumber,
          stationName: parsed.data.stationName,
          rank: parsed.data.rank,
          zone: parsed.data.zone,
          isActive: true,
        },
      })
      .returning();

    await db
      .update(users)
      .set({ role: 'officer', updatedAt: new Date() })
      .where(eq(users.id, req.appUser!.id));

    await logAudit({
      officerId: createdOfficer.id,
      actorEmail: req.appUser!.email,
      action: isBootstrap ? 'OFFICER_BOOTSTRAP_ENROLL' : 'OFFICER_CODE_ENROLL',
      entityType: 'officers',
      entityId: createdOfficer.id,
      details: `Enrolled officer ${parsed.data.badgeNumber} at ${parsed.data.stationName}`,
    });

    res.status(201).json({ officer: createdOfficer, role: 'officer' });
  } catch (error) {
    handleDbError(res, 'Officer enrollment failed (badge number may already be in use)', error);
  }
});

// =========================================================================
// PUBLIC COMPLAINT STATUS TRACKER (No PII exposed)
// =========================================================================
app.get('/api/complaints/track/:ref', async (req: Request, res: Response) => {
  const ref = String(req.params['ref'] ?? '').trim().toUpperCase();
  if (!ref || ref.length < 4) {
    res.status(400).json({ error: 'Enter a valid complaint reference number.' });
    return;
  }

  try {
    const [row] = await db
      .select({
        referenceNumber: complaints.referenceNumber,
        category: complaints.category,
        address: complaints.address,
        status: complaints.status,
        officerNote: complaints.officerNote,
        rejectionReason: complaints.rejectionReason,
        aiQualityScore: complaints.aiQualityScore,
        aiCategoryMatch: complaints.aiCategoryMatch,
        aiConfidence: complaints.aiConfidence,
        aiFlagForReview: complaints.aiFlagForReview,
        aiSummary: complaints.aiSummary,
        createdAt: complaints.createdAt,
        updatedAt: complaints.updatedAt,
      })
      .from(complaints)
      .where(eq(complaints.referenceNumber, ref));

    if (!row) {
      res.status(404).json({ error: `No complaint found for reference number "${ref}".` });
      return;
    }

    res.json({ complaint: row });
  } catch (error) {
    handleDbError(res, 'Failed to track complaint', error);
  }
});

// =========================================================================
// AI IMAGE ANALYSIS (Server-side Gemini Interactions API)
// =========================================================================
app.post('/api/complaints/analyze-image', optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      imageDataUrl: z.string().min(40).max(8_000_000),
      category: z.string().trim().min(2).max(100),
      description: z.string().trim().max(1000).default(''),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please attach a valid image and select a complaint category.' });
    return;
  }

  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sameCategory = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(complaints)
      .where(
        and(eq(complaints.category, parsed.data.category), gte(complaints.createdAt, thirtyDaysAgo)),
      );

    const analysis = await analyzeComplaintImage({
      imageDataUrl: parsed.data.imageDataUrl,
      selectedCategory: parsed.data.category,
      description: parsed.data.description,
      recentSameCategoryCount: Number(sameCategory[0]?.count ?? 0),
    });

    res.json({ analysis });
  } catch (error) {
    console.error('Gemini complaint image analysis failed:', error);
    const message =
      error instanceof Error
        ? error.message
        : 'AI image verification failed. You can still submit your complaint for manual police review.';
    res.status(502).json({ error: message });
  }
});

// =========================================================================
// COMPLAINTS (User Portal)
// =========================================================================
app.get('/api/complaints/mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(complaints)
      .where(eq(complaints.userId, req.appUser!.id))
      .orderBy(desc(complaints.createdAt));
    res.json({ complaints: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load your complaints', error);
  }
});

const complaintCreateSchema = z.object({
  complainantName: z.string().trim().min(2).max(120),
  mobileNumber: z.string().trim().min(7).max(20),
  category: z.string().trim().min(2).max(80),
  address: z.string().trim().min(4).max(240),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  description: z.string().trim().min(8).max(1500),
  imageDataUrl: z.string().max(8_000_000).optional(),
  aiAnalysis: z
    .object({
      qualityScore: z.number().min(0).max(100),
      detectedIssue: z.string().max(240),
      categoryMatch: z.string().max(200),
      possibleDuplicateRisk: z.boolean(),
      confidenceScore: z.number().min(0).max(100),
      flagForManualReview: z.boolean(),
      summary: z.string().max(500),
    })
    .optional(),
});

app.post('/api/complaints', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = complaintCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required complaint fields accurately.' });
    return;
  }

  try {
    const refSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const referenceNumber = `SR-2026-${refSuffix}`;

    const initialStatus = parsed.data.aiAnalysis ? 'Under police review' : 'AI verification pending';

    const [created] = await db
      .insert(complaints)
      .values({
        referenceNumber,
        userId: req.appUser!.id,
        complainantName: parsed.data.complainantName,
        mobileNumber: parsed.data.mobileNumber,
        category: parsed.data.category,
        address: parsed.data.address,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        description: parsed.data.description,
        status: initialStatus,
        aiQualityScore: parsed.data.aiAnalysis?.qualityScore ?? null,
        aiDetectedIssue: parsed.data.aiAnalysis?.detectedIssue ?? '',
        aiCategoryMatch: parsed.data.aiAnalysis?.categoryMatch ?? '',
        aiDuplicateFlag: parsed.data.aiAnalysis?.possibleDuplicateRisk ?? false,
        aiConfidence: parsed.data.aiAnalysis?.confidenceScore ?? null,
        aiFlagForReview: parsed.data.aiAnalysis?.flagForManualReview ?? Boolean(parsed.data.imageDataUrl),
        aiSummary:
          parsed.data.aiAnalysis?.summary ??
          'Submitted without completed automated image check; queued for manual officer review.',
      })
      .returning();

    if (parsed.data.imageDataUrl && parsed.data.imageDataUrl.startsWith('data:image/')) {
      const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/i.exec(parsed.data.imageDataUrl);
      if (mimeMatch) {
        await db.insert(complaintImages).values({
          complaintId: created.id,
          mimeType: mimeMatch[1].toLowerCase(),
          dataUrl: parsed.data.imageDataUrl,
          aiRawJson: parsed.data.aiAnalysis ? JSON.stringify(parsed.data.aiAnalysis) : '',
        });
      }
    }

    await db.insert(notifications).values({
      userId: req.appUser!.id,
      title: `Complaint Logged (${referenceNumber})`,
      message: `Your ${parsed.data.category} report is now "${initialStatus}".`,
      type: 'complaint',
    });

    res.status(201).json({ complaint: created });
  } catch (error) {
    handleDbError(res, 'Failed to submit complaint', error);
  }
});

app.delete('/api/complaints/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }

  try {
    const [deleted] = await db
      .delete(complaints)
      .where(and(eq(complaints.id, id), eq(complaints.userId, req.appUser!.id)))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Complaint not found or access denied.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleDbError(res, 'Failed to delete complaint', error);
  }
});

// =========================================================================
// EMERGENCY CONTACTS & SOS SYSTEM (Server-side 30s countdown deadline)
// =========================================================================
app.get('/api/contacts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(emergencyContacts)
      .where(eq(emergencyContacts.userId, req.appUser!.id))
      .orderBy(desc(emergencyContacts.id));
    res.json({ contacts: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load emergency contacts', error);
  }
});

app.post('/api/contacts', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(100),
      relationship: z.string().trim().min(2).max(60),
      phoneNumber: z.string().trim().min(7).max(20),
      notifyChannel: z.string().trim().max(60).default('SMS & Push (Demo)'),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Enter valid contact name, relationship, and phone number.' });
    return;
  }

  try {
    const [created] = await db
      .insert(emergencyContacts)
      .values({
        userId: req.appUser!.id,
        name: parsed.data.name,
        relationship: parsed.data.relationship,
        phoneNumber: parsed.data.phoneNumber,
        notifyChannel: parsed.data.notifyChannel,
      })
      .returning();
    res.status(201).json({ contact: created });
  } catch (error) {
    handleDbError(res, 'Failed to save emergency contact', error);
  }
});

app.delete('/api/contacts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid contact ID.' });
    return;
  }
  try {
    const [deleted] = await db
      .delete(emergencyContacts)
      .where(and(eq(emergencyContacts.id, id), eq(emergencyContacts.userId, req.appUser!.id)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleDbError(res, 'Failed to remove contact', error);
  }
});

app.get('/api/sos/mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await promoteExpiredSosAlerts();
    const rows = await db
      .select()
      .from(sosAlerts)
      .where(eq(sosAlerts.userId, req.appUser!.id))
      .orderBy(desc(sosAlerts.activatedAt));
    res.json({ alerts: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load SOS history', error);
  }
});

app.post('/api/sos/trigger', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      address: z.string().trim().min(2).max(240),
      triggerSource: z.enum(['manual', 'accident_detection', 'test_demo']).default('test_demo'),
      isDemo: z.boolean().default(true),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Valid location details are required to start SOS countdown.' });
    return;
  }

  try {
    const code = `SOS-2026-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const countdownEndsAt = new Date(Date.now() + 30_000); // 30-second server-side deadline

    const [created] = await db
      .insert(sosAlerts)
      .values({
        alertCode: code,
        userId: req.appUser!.id,
        userName: req.appUser!.fullName,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        address: parsed.data.address,
        triggerSource: parsed.data.triggerSource,
        status: 'countdown',
        isDemo: parsed.data.isDemo,
        countdownEndsAt,
        notificationStatus: '30-second countdown running on server before notifying emergency contacts',
        responseStatus: 'Waiting for Cancel or Safe confirmation',
      })
      .returning();

    res.status(201).json({ alert: created });
  } catch (error) {
    handleDbError(res, 'Failed to activate SOS alert', error);
  }
});

app.patch('/api/sos/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = z
    .object({
      action: z.enum(['cancel', 'safe', 'finalize']),
    })
    .safeParse(req.body);

  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid SOS update request.' });
    return;
  }

  try {
    const [existing] = await db
      .select()
      .from(sosAlerts)
      .where(and(eq(sosAlerts.id, id), eq(sosAlerts.userId, req.appUser!.id)));

    if (!existing) {
      res.status(404).json({ error: 'SOS alert not found.' });
      return;
    }

    let nextStatus = existing.status;
    let nextNotif = existing.notificationStatus;
    let nextResp = existing.responseStatus;
    let resolvedAt: Date | null = existing.resolvedAt;

    if (parsed.data.action === 'cancel') {
      nextStatus = 'cancelled';
      nextNotif = 'Cancelled before emergency-contact notification';
      nextResp = 'Cancelled by user';
      resolvedAt = new Date();
    } else if (parsed.data.action === 'safe') {
      nextStatus = 'safe_confirmed';
      nextNotif = 'Safe confirmation logged — emergency contacts notified not to worry (demo)';
      nextResp = 'User confirmed safe';
      resolvedAt = new Date();
    } else if (parsed.data.action === 'finalize' && existing.status === 'countdown') {
      nextStatus = 'active';
      nextNotif = existing.isDemo
        ? 'Demo notification dispatched to registered emergency contacts (NOT official police/ambulance dispatch)'
        : 'Emergency contact notification triggered (official dispatch requires authorized 112 integration)';
      nextResp = 'Awaiting emergency contact response';
    }

    const [updated] = await db
      .update(sosAlerts)
      .set({
        status: nextStatus,
        notificationStatus: nextNotif,
        responseStatus: nextResp,
        resolvedAt,
      })
      .where(eq(sosAlerts.id, id))
      .returning();

    res.json({ alert: updated });
  } catch (error) {
    handleDbError(res, 'Failed to update SOS status', error);
  }
});

// =========================================================================
// ACCIDENT DETECTION EVENTS
// =========================================================================
app.get('/api/detection/events', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(accidentDetection)
      .where(eq(accidentDetection.userId, req.appUser!.id))
      .orderBy(desc(accidentDetection.detectedAt));
    res.json({ events: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load detection events', error);
  }
});

app.post('/api/detection/events', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      peakAccelG: z.number().min(0).max(50),
      peakGyroDps: z.number().min(0).max(3000),
      speedKmh: z.number().min(0).max(300).default(0),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      sensitivity: z.enum(['low', 'medium', 'high']).default('medium'),
      outcome: z.enum(['cancelled', 'safe_confirmed', 'sos_triggered', 'test_event']).default('test_event'),
      isSimulated: z.boolean().default(true),
      notes: z.string().max(400).default(''),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sensor event data.' });
    return;
  }

  try {
    const [created] = await db
      .insert(accidentDetection)
      .values({
        userId: req.appUser!.id,
        peakAccelG: parsed.data.peakAccelG,
        peakGyroDps: parsed.data.peakGyroDps,
        speedKmh: parsed.data.speedKmh,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        sensitivity: parsed.data.sensitivity,
        outcome: parsed.data.outcome,
        isSimulated: parsed.data.isSimulated,
        notes: parsed.data.notes,
      })
      .returning();
    res.status(201).json({ event: created });
  } catch (error) {
    handleDbError(res, 'Failed to log accident detection event', error);
  }
});

// =========================================================================
// NOTIFICATIONS & DATA RETENTION
// =========================================================================
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(or(eq(notifications.userId, req.appUser!.id), isNull(notifications.userId)))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json({ notifications: rows });
  } catch (error) {
    handleDbError(res, 'Failed to fetch notifications', error);
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.appUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to update notification', error);
  }
});

app.delete('/api/account/data', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(emergencyContacts).where(eq(emergencyContacts.userId, req.appUser!.id));
    await db.delete(accidentDetection).where(eq(accidentDetection.userId, req.appUser!.id));
    await db.delete(notifications).where(eq(notifications.userId, req.appUser!.id));
    await db.delete(complaints).where(eq(complaints.userId, req.appUser!.id));
    await db.delete(sosAlerts).where(eq(sosAlerts.userId, req.appUser!.id));
    res.json({ ok: true, message: 'Personal complaints, contacts, SOS logs, and sensor history removed.' });
  } catch (error) {
    handleDbError(res, 'Failed to delete personal data', error);
  }
});

// =========================================================================
// POLICE OFFICER PORTAL (Protected by requireOfficer + Audit Logging)
// =========================================================================
app.get('/api/officer/dashboard', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    await promoteExpiredSosAlerts();
    const [
      userCount,
      allComplaints,
      allSos,
      zoneCount,
      bendCount,
      workCount,
      schoolCount,
      speedCount,
      historyRows,
      recentLogs,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db.select({ status: complaints.status }).from(complaints),
      db.select({ status: sosAlerts.status }).from(sosAlerts),
      db.select({ count: sql<number>`count(*)::int` }).from(accidentZones),
      db.select({ count: sql<number>`count(*)::int` }).from(sharpBends),
      db.select({ count: sql<number>`count(*)::int` }).from(roadwork),
      db.select({ count: sql<number>`count(*)::int` }).from(schoolZones),
      db.select({ count: sql<number>`count(*)::int` }).from(speedLimits),
      db.select().from(accidentHistory),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(15),
    ]);

    const pendingComplaints = allComplaints.filter((c) =>
      ['Submitted', 'AI verification pending', 'Under police review'].includes(c.status),
    ).length;
    const approvedComplaints = allComplaints.filter((c) =>
      ['Approved', 'Action in progress'].includes(c.status),
    ).length;
    const resolvedComplaints = allComplaints.filter((c) => c.status === 'Resolved').length;
    const activeSos = allSos.filter((s) => ['countdown', 'active'].includes(s.status)).length;
    const totalAccidents = historyRows.reduce((acc, r) => acc + r.incidentCount, 0);

    res.json({
      stats: {
        totalUsers: Number(userCount[0]?.count ?? 0),
        totalComplaints: allComplaints.length,
        pendingComplaints,
        approvedComplaints,
        resolvedComplaints,
        activeSos,
        totalAccidentRecords: historyRows.length,
        totalAccidentIncidents: totalAccidents,
        accidentZones: Number(zoneCount[0]?.count ?? 0),
        sharpBends: Number(bendCount[0]?.count ?? 0),
        roadwork: Number(workCount[0]?.count ?? 0),
        schoolZones: Number(schoolCount[0]?.count ?? 0),
        speedLimits: Number(speedCount[0]?.count ?? 0),
      },
      recentActivity: recentLogs,
    });
  } catch (error) {
    handleDbError(res, 'Failed to load police dashboard metrics', error);
  }
});

app.get('/api/officer/complaints', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(complaints).orderBy(desc(complaints.createdAt));
    const images = await db.select().from(complaintImages);
    const imageMap: Record<number, string> = {};
    for (const img of images) {
      imageMap[img.complaintId] = img.dataUrl;
    }
    res.json({
      complaints: rows.map((c) => ({
        ...c,
        imageDataUrl: imageMap[c.id] ?? null,
      })),
    });
  } catch (error) {
    handleDbError(res, 'Failed to fetch complaints for review', error);
  }
});

app.patch('/api/officer/complaints/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = z
    .object({
      status: z.enum([
        'Submitted',
        'AI verification pending',
        'Under police review',
        'Approved',
        'Rejected',
        'Action in progress',
        'Resolved',
      ]),
      officerNote: z.string().trim().max(1000).optional(),
      rejectionReason: z.string().trim().max(1000).optional(),
    })
    .safeParse(req.body);

  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid complaint update payload.' });
    return;
  }

  try {
    const [updated] = await db
      .update(complaints)
      .set({
        status: parsed.data.status,
        officerNote: parsed.data.officerNote ?? '',
        rejectionReason: parsed.data.status === 'Rejected' ? parsed.data.rejectionReason ?? '' : '',
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    if (updated.userId) {
      await db.insert(notifications).values({
        userId: updated.userId,
        title: `Complaint ${updated.referenceNumber}: ${parsed.data.status}`,
        message:
          parsed.data.status === 'Rejected' && parsed.data.rejectionReason
            ? `Reason: ${parsed.data.rejectionReason}`
            : parsed.data.officerNote || `Status updated by ${req.appUser!.officer!.stationName}.`,
        type: 'complaint',
      });
    }

    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'UPDATE_COMPLAINT_STATUS',
      entityType: 'complaints',
      entityId: updated.id,
      details: `${updated.referenceNumber} -> ${parsed.data.status}`,
    });

    res.json({ complaint: updated });
  } catch (error) {
    handleDbError(res, 'Failed to update complaint status', error);
  }
});

app.get('/api/officer/sos', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    await promoteExpiredSosAlerts();
    const rows = await db.select().from(sosAlerts).orderBy(desc(sosAlerts.activatedAt));
    res.json({ alerts: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load SOS alerts', error);
  }
});

app.patch('/api/officer/sos/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = z
    .object({
      status: z.enum(['active', 'resolved', 'cancelled', 'safe_confirmed']),
      responseStatus: z.string().trim().min(2).max(200),
    })
    .safeParse(req.body);

  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid SOS update payload.' });
    return;
  }

  try {
    const [updated] = await db
      .update(sosAlerts)
      .set({
        status: parsed.data.status,
        responseStatus: parsed.data.responseStatus,
        resolvedAt: parsed.data.status === 'resolved' ? new Date() : null,
      })
      .where(eq(sosAlerts.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'SOS alert not found.' });
      return;
    }

    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'UPDATE_SOS_ALERT',
      entityType: 'sos_alerts',
      entityId: updated.id,
      details: `${updated.alertCode} -> ${parsed.data.status} (${parsed.data.responseStatus})`,
    });

    res.json({ alert: updated });
  } catch (error) {
    handleDbError(res, 'Failed to update SOS alert', error);
  }
});

// Hazard Management CRUD: Accident Zones
app.post('/api/officer/accident-zones', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      severity: z.enum(['high', 'medium', 'low']).default('medium'),
      accidentCount: z.number().int().min(0).max(10000).default(1),
      historySummary: z.string().max(600).default(''),
      alternativeRoute: z.string().max(300).optional(),
      isVerified: z.boolean().default(true),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid accident zone input.' });
    return;
  }
  try {
    const [created] = await db
      .insert(accidentZones)
      .values({
        ...parsed.data,
        alternativeRoute: parsed.data.alternativeRoute ?? '',
        sourceLabel: parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA',
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();

    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_ACCIDENT_ZONE',
      entityType: 'accident_zones',
      entityId: created.id,
      details: `Added ${created.name} (${created.sourceLabel})`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add accident zone', error);
  }
});

app.patch('/api/officer/accident-zones/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = z
    .object({
      isVerified: z.boolean().optional(),
      severity: z.enum(['high', 'medium', 'low']).optional(),
      accidentCount: z.number().int().min(0).optional(),
      historySummary: z.string().max(600).optional(),
    })
    .safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid update data.' });
    return;
  }
  try {
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.isVerified !== undefined) {
      updates['sourceLabel'] = parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA';
    }
    const [updated] = await db
      .update(accidentZones)
      .set(updates)
      .where(eq(accidentZones.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Zone not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'UPDATE_ACCIDENT_ZONE',
      entityType: 'accident_zones',
      entityId: id,
      details: `Updated ${updated.name} -> ${updated.sourceLabel}`,
    });
    res.json({ item: updated });
  } catch (error) {
    handleDbError(res, 'Failed to update accident zone', error);
  }
});

app.delete('/api/officer/accident-zones/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }
  try {
    const [deleted] = await db.delete(accidentZones).where(eq(accidentZones.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_ACCIDENT_ZONE',
      entityType: 'accident_zones',
      entityId: id,
      details: `Removed ${deleted.name}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete accident zone', error);
  }
});

// Sharp Bends
app.post('/api/officer/sharp-bends', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      advisorySpeedKmh: z.number().int().min(10).max(120).nullable().optional(),
      bendDirection: z.string().trim().max(80).default('Sharp curve'),
      warningMessage: z.string().max(400).default(''),
      isVerified: z.boolean().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sharp bend data.' });
    return;
  }
  try {
    const [created] = await db
      .insert(sharpBends)
      .values({
        name: parsed.data.name,
        address: parsed.data.address,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        advisorySpeedKmh: parsed.data.advisorySpeedKmh ?? null,
        bendDirection: parsed.data.bendDirection,
        warningMessage: parsed.data.warningMessage,
        isVerified: parsed.data.isVerified,
        sourceLabel: parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA',
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_SHARP_BEND',
      entityType: 'sharp_bends',
      entityId: created.id,
      details: `Added sharp bend ${created.name}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add sharp bend', error);
  }
});

app.delete('/api/officer/sharp-bends/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(sharpBends).where(eq(sharpBends.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_SHARP_BEND',
      entityType: 'sharp_bends',
      entityId: id,
      details: `Deleted sharp bend ${deleted.name}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete sharp bend', error);
  }
});

// Roadwork
app.post('/api/officer/roadwork', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      title: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      closureStatus: z.enum(['full', 'partial', 'lane_restricted']).default('lane_restricted'),
      diversionInfo: z.string().max(400).default(''),
      expectedCompletion: z.string().max(40).default(''),
      description: z.string().max(600).default(''),
      isVerified: z.boolean().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid roadwork data.' });
    return;
  }
  try {
    const [created] = await db
      .insert(roadwork)
      .values({
        ...parsed.data,
        sourceLabel: parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA',
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_ROADWORK',
      entityType: 'roadwork',
      entityId: created.id,
      details: `Added roadwork ${created.title}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add roadwork', error);
  }
});

app.delete('/api/officer/roadwork/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(roadwork).where(eq(roadwork.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_ROADWORK',
      entityType: 'roadwork',
      entityId: id,
      details: `Removed roadwork ${deleted.title}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete roadwork', error);
  }
});

// School Zones
app.post('/api/officer/school-zones', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      schoolName: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      speedLimitKmh: z.number().int().min(10).max(80).nullable().optional(),
      activeTimings: z.string().max(120).default('07:30-09:00, 14:30-16:30'),
      hasCrossing: z.boolean().default(true),
      isVerified: z.boolean().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid school zone data.' });
    return;
  }
  try {
    const [created] = await db
      .insert(schoolZones)
      .values({
        schoolName: parsed.data.schoolName,
        address: parsed.data.address,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        speedLimitKmh: parsed.data.speedLimitKmh ?? null,
        activeTimings: parsed.data.activeTimings,
        hasCrossing: parsed.data.hasCrossing,
        isVerified: parsed.data.isVerified,
        sourceLabel: parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA',
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_SCHOOL_ZONE',
      entityType: 'school_zones',
      entityId: created.id,
      details: `Added school zone ${created.schoolName}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add school zone', error);
  }
});

app.delete('/api/officer/school-zones/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(schoolZones).where(eq(schoolZones.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_SCHOOL_ZONE',
      entityType: 'school_zones',
      entityId: id,
      details: `Removed school zone ${deleted.schoolName}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete school zone', error);
  }
});

// Verified Speed Limits
app.post('/api/officer/speed-limits', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      roadName: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      limitKmh: z.number().int().min(10).max(140),
      vehicleCategory: z.string().max(80).default('All motor vehicles'),
      verificationRef: z.string().max(80).default(''),
      isVerified: z.boolean().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid speed limit data.' });
    return;
  }
  try {
    const [created] = await db
      .insert(speedLimits)
      .values({
        ...parsed.data,
        sourceLabel: parsed.data.isVerified ? 'VERIFIED' : 'DEMO DATA',
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_SPEED_LIMIT',
      entityType: 'speed_limits',
      entityId: created.id,
      details: `Added ${created.limitKmh} km/h limit on ${created.roadName}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add speed limit', error);
  }
});

app.delete('/api/officer/speed-limits/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(speedLimits).where(eq(speedLimits.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_SPEED_LIMIT',
      entityType: 'speed_limits',
      entityId: id,
      details: `Deleted speed limit on ${deleted.roadName}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete speed limit', error);
  }
});

// Accident History
app.post('/api/officer/accident-history', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      locationName: z.string().trim().min(2).max(160),
      address: z.string().trim().min(2).max(240),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      year: z.number().int().min(2000).max(2100),
      month: z.number().int().min(1).max(12),
      incidentCount: z.number().int().min(1).max(500),
      fatalCount: z.number().int().min(0).max(500).default(0),
      injuryCount: z.number().int().min(0).max(500).default(0),
      severity: z.enum(['high', 'medium', 'low']).default('medium'),
      causeSummary: z.string().max(400).default(''),
      sourceLabel: z.string().max(40).default('VERIFIED'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid accident history entry.' });
    return;
  }
  try {
    const [created] = await db.insert(accidentHistory).values(parsed.data).returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_ACCIDENT_HISTORY',
      entityType: 'accident_history',
      entityId: created.id,
      details: `Recorded ${created.incidentCount} incident(s) at ${created.locationName} (${created.year}-${created.month})`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add accident history record', error);
  }
});

// News / Public Advisories
app.post('/api/officer/news', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      title: z.string().trim().min(4).max(200),
      category: z.string().trim().min(2).max(60),
      summary: z.string().trim().min(8).max(1200),
      sourceName: z.string().trim().min(2).max(120),
      publishedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all announcement fields with a valid date.' });
    return;
  }
  try {
    const [created] = await db
      .insert(news)
      .values({
        ...parsed.data,
        isDemo: false,
        createdByOfficerId: req.appUser!.officer!.id,
      })
      .returning();

    await db.insert(notifications).values({
      userId: null,
      title: created.title,
      message: `${created.category} — ${created.summary.slice(0, 140)}`,
      type: 'advisory',
    });

    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'PUBLISH_NEWS',
      entityType: 'news',
      entityId: created.id,
      details: `Published advisory: ${created.title}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to publish announcement', error);
  }
});

app.delete('/api/officer/news/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(news).where(eq(news.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_NEWS',
      entityType: 'news',
      entityId: id,
      details: `Deleted announcement ${deleted.title}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete announcement', error);
  }
});

// Road Safety Rules
app.post('/api/officer/rules', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      topic: z.string().trim().min(2).max(80),
      title: z.string().trim().min(4).max(200),
      summary: z.string().trim().min(8).max(400),
      details: z.string().trim().min(8).max(1200),
      signCode: z.string().max(40).default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all safety rule fields.' });
    return;
  }
  try {
    const [created] = await db
      .insert(roadSafetyRules)
      .values({ ...parsed.data, sortOrder: 20 })
      .returning();
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'CREATE_RULE',
      entityType: 'road_safety_rules',
      entityId: created.id,
      details: `Added safety rule: ${created.title}`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleDbError(res, 'Failed to add safety rule', error);
  }
});

app.delete('/api/officer/rules/:id', requireOfficer, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const [deleted] = await db.delete(roadSafetyRules).where(eq(roadSafetyRules.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'DELETE_RULE',
      entityType: 'road_safety_rules',
      entityId: id,
      details: `Deleted rule ${deleted.title}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleDbError(res, 'Failed to delete rule', error);
  }
});

// Users & Officers & Audit Logs
app.get('/api/officer/users', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json({ users: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load registered users', error);
  }
});

app.get('/api/officer/officers', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: officers.id,
        userId: officers.userId,
        badgeNumber: officers.badgeNumber,
        stationName: officers.stationName,
        rank: officers.rank,
        zone: officers.zone,
        isActive: officers.isActive,
        createdAt: officers.createdAt,
        email: users.email,
        fullName: users.fullName,
      })
      .from(officers)
      .innerJoin(users, eq(officers.userId, users.id))
      .orderBy(desc(officers.createdAt));
    res.json({ officers: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load officers', error);
  }
});

app.post('/api/officer/officers', requireOfficer, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      email: z.string().email(),
      badgeNumber: z.string().trim().min(3).max(40),
      stationName: z.string().trim().min(3).max(120),
      rank: z.string().trim().min(2).max(60),
      zone: z.string().trim().min(2).max(80),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid registered user email and officer badge details.' });
    return;
  }
  try {
    const [targetUser] = await db.select().from(users).where(eq(users.email, parsed.data.email));
    if (!targetUser) {
      res.status(404).json({ error: 'No registered user found with that email. Have them sign in first.' });
      return;
    }
    const [created] = await db
      .insert(officers)
      .values({
        userId: targetUser.id,
        badgeNumber: parsed.data.badgeNumber,
        stationName: parsed.data.stationName,
        rank: parsed.data.rank,
        zone: parsed.data.zone,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: officers.userId,
        set: {
          badgeNumber: parsed.data.badgeNumber,
          stationName: parsed.data.stationName,
          rank: parsed.data.rank,
          zone: parsed.data.zone,
          isActive: true,
        },
      })
      .returning();

    await db.update(users).set({ role: 'officer' }).where(eq(users.id, targetUser.id));

    await logAudit({
      officerId: req.appUser!.officer!.id,
      actorEmail: req.appUser!.email,
      action: 'AUTHORIZE_OFFICER',
      entityType: 'officers',
      entityId: created.id,
      details: `Authorized ${parsed.data.email} (${parsed.data.badgeNumber})`,
    });
    res.status(201).json({ officer: created });
  } catch (error) {
    handleDbError(res, 'Failed to authorize officer', error);
  }
});

app.get('/api/officer/audit-logs', requireOfficer, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ logs: rows });
  } catch (error) {
    handleDbError(res, 'Failed to load audit logs', error);
  }
});

// =========================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVE
// =========================================================================
async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
