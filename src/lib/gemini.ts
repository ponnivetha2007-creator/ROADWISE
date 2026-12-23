import { GoogleGenAI } from '@google/genai';
import type { AiAnalysisResult } from '../types.ts';

const apiKey = process.env['GEMINI_API_KEY'];

const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const ANALYSIS_MODEL = 'gemini-helium';

export async function analyzeComplaintImage(params: {
  imageDataUrl: string;
  selectedCategory: string;
  description: string;
  recentSameCategoryCount: number;
}): Promise<AiAnalysisResult> {
  if (!ai) {
    throw new Error(
      'AI image verification service is not configured. Please verify GEMINI_API_KEY in Settings > Secrets, or submit for manual officer review.',
    );
  }

  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i.exec(params.imageDataUrl.trim());
  if (!match) {
    throw new Error('Unsupported image format. Upload a JPEG, PNG, or WebP photograph.');
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2];

  const prompt = [
    `You are assisting a civic road-safety complaint triage desk in Chennai, India.`,
    `Selected complaint category: "${params.selectedCategory}".`,
    `Citizen description: "${params.description}".`,
    `Number of recent open complaints in this same category nearby: ${params.recentSameCategoryCount}.`,
    `Analyze the attached image carefully. Evaluate:`,
    `1. Image quality (blur, lighting, framing) from 0-100.`,
    `2. Any possible visible road hazard or infrastructure issue.`,
    `3. Whether the visible scene appears consistent with "${params.selectedCategory}".`,
    `4. Whether manual police review should be flagged (low light, blurry, mismatch, ambiguous, or unrelated image).`,
    `5. A calibrated confidence score (0-100) for your visual assessment.`,
    `Critical policy: Never claim an image is conclusively genuine or conclusively fake/AI-generated/edited. Use cautious, advisory wording only.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: ANALYSIS_MODEL,
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    system_instruction:
      'You are an objective road-safety triage analyst. Return concise structured JSON only. Never declare an image conclusively genuine or fake.',
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          qualityScore: { type: 'integer' },
          detectedIssue: { type: 'string' },
          categoryMatch: { type: 'string' },
          confidenceScore: { type: 'integer' },
          flagForManualReview: { type: 'boolean' },
          summary: { type: 'string' },
        },
        required: [
          'qualityScore',
          'detectedIssue',
          'categoryMatch',
          'confidenceScore',
          'flagForManualReview',
          'summary',
        ],
      },
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim() ?? '';
  if (!rawText) {
    throw new Error('AI image analysis returned an empty response. Please try again or submit for manual review.');
  }

  let parsed: {
    qualityScore?: number;
    detectedIssue?: string;
    categoryMatch?: string;
    confidenceScore?: number;
    flagForManualReview?: boolean;
    summary?: string;
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Unable to parse AI image analysis response.');
  }

  const clampPct = (val: unknown, fallback = 50) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
    return Math.max(0, Math.min(100, n));
  };

  return {
    qualityScore: clampPct(parsed.qualityScore, 65),
    detectedIssue: String(parsed.detectedIssue ?? 'Manual inspection advised').slice(0, 240),
    categoryMatch: String(parsed.categoryMatch ?? 'Uncertain match — verify manually').slice(0, 200),
    possibleDuplicateRisk: params.recentSameCategoryCount >= 3,
    confidenceScore: clampPct(parsed.confidenceScore, 55),
    flagForManualReview:
      Boolean(parsed.flagForManualReview) || params.recentSameCategoryCount >= 3 || clampPct(parsed.qualityScore, 65) < 55,
    summary: String(
      parsed.summary ??
        'Visual triage completed with advisory indicators. Human officer verification is required before action.',
    ).slice(0, 500),
    disclaimer:
      'Advisory AI triage only: automated analysis cannot conclusively prove whether an image is genuine or altered.',
    modelUsed: ANALYSIS_MODEL,
  };
}
