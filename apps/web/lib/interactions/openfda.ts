/**
 * OpenFDA Drug Interaction Checker
 * Queries the FDA drug label endpoint for interaction text,
 * then uses Claude (Haiku) to extract structured severity and
 * bilingual mechanism/consequence/recommendation.
 */

import type { InteractionResult } from '@triaji/shared/types';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MODEL_LIGHT } from '@triaji/shared/constants';

// ─── Anthropic Client ────────────────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });

// ─── OpenFDA Lookup ──────────────────────────────────────────────────────────

/** FDA labels use the American names; our medicine list uses the ones Egyptian doctors know. */
const FDA_NAME: Record<string, string> = {
  paracetamol: 'Acetaminophen',
  salbutamol: 'Albuterol',
  mesalazine: 'Mesalamine',
};
const fdaName = (drug: string) => FDA_NAME[drug.trim().toLowerCase()] ?? drug;

export async function checkOpenFDA(
  drugAName: string,
  drugBName: string
): Promise<InteractionResult | null> {
  try {
    const response = await fetch(
      `https://api.fda.gov/drug/label.json?` +
        `search=openfda.generic_name:"${encodeURIComponent(fdaName(drugAName))}"` +
        `+AND+drug_interactions:"${encodeURIComponent(fdaName(drugBName))}"` +
        `&limit=1`,
      { signal: AbortSignal.timeout(8000) }
    );

    if (!response.ok) return null;
    const data = await response.json();

    if (!data.results?.length) return null;
    const interactionText = data.results[0].drug_interactions?.[0];
    if (!interactionText) return null;

    const found = await parseInteractionWithClaude(interactionText, fdaName(drugAName), fdaName(drugBName));
    return found && { ...found, drugA: drugAName, drugB: drugBName };
  } catch {
    return null; // Graceful degradation
  }
}

const SEVERITIES = ['contraindicated', 'major', 'moderate', 'minor'];

/** The 2,000 characters around the drug's first mention; labels are often far longer. */
function aroundMention(text: string, drug: string): string {
  const at = text.toLowerCase().indexOf(drug.toLowerCase());
  const start = Math.max(0, at - 1000);
  return text.slice(start, start + 2000);
}

// ─── Claude Extraction ───────────────────────────────────────────────────────

async function parseInteractionWithClaude(
  fdaText: string,
  drugA: string,
  drugB: string
): Promise<InteractionResult | null> {
  try {
    const response = await anthropic.messages.create({
      model: CLAUDE_MODEL_LIGHT,
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: `You are a clinical pharmacology assistant.
Extract the drug interaction between ${drugA} and ${drugB} from this FDA drug label text.

FDA text: "${aroundMention(fdaText, drugB)}"

Respond ONLY with JSON (no markdown):
{
  "severity": "contraindicated" | "major" | "moderate" | "minor" | "none",
  "mechanism_en": "brief mechanism in one sentence",
  "consequence_en": "clinical consequence",
  "recommendation_en": "what prescriber should do",
  "mechanism_ar": "الآلية بالعربي",
  "consequence_ar": "العاقبة بالعربي",
  "recommendation_ar": "التوصية بالعربي",
  "confidence": 0.0-1.0
}

If no clinically significant interaction between these two drugs: {"severity": "none"}`,
        },
      ],
    });

    // The answer usually comes inside a code fence, so take the JSON out of it.
    const block = response.content.find((b) => b.type === 'text');
    const json = (block?.type === 'text' ? block.text : '').match(/\{[\s\S]*\}/)?.[0];
    if (!json) throw new Error(`no JSON in the answer, stop_reason: ${response.stop_reason}`);
    const result = JSON.parse(json);

    if (result.severity === 'none' || result.confidence < 0.7) return null;
    if (!SEVERITIES.includes(result.severity)) {
      throw new Error(`unknown severity: ${String(result.severity)}`);
    }

    return {
      drugA,
      drugB,
      severity: result.severity,
      mechanismAr: result.mechanism_ar,
      mechanismEn: result.mechanism_en,
      consequenceAr: result.consequence_ar,
      consequenceEn: result.consequence_en,
      recommendationAr: result.recommendation_ar,
      recommendationEn: result.recommendation_en,
      source: 'openfda',
    };
  } catch (err) {
    // Null reads as "no interaction" to the doctor, so never fail silently.
    console.error('[openfda] Could not read the interaction answer:', err);
    return null;
  }
}
