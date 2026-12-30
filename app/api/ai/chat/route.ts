import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_BEHAVIOR_PROMPT, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { query } from '@/lib/db';
import {
  blightTier,
  cityFacts,
  describeNeighborhood,
  FLAGGED_DEFINITION,
  getNeighborhoodRanking,
  getNeighborhoodStats,
  ownerType,
  RISK_SCALE_NOTE,
} from '@/lib/housing-stats';
import { retrieveContext, formatRagContext } from '@/lib/rag';

const OWNER_KEYS = new Set(['owner', 'owner_1', 'owner_2', 'owner_name']);

// Drop any raw owner names the client may have included before the context reaches the model.
function stripOwners(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripOwners);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !OWNER_KEYS.has(key))
        .map(([key, v]) => [key, stripOwners(v)])
    );
  }
  return value;
}

function formatUiContext(context: unknown): string {
  if (!context) return '';
  if (typeof context === 'string') return `\n\nCurrent UI context:\n${context}`;
  try {
    return `\n\nCurrent UI context:\n${JSON.stringify(stripOwners(context), null, 2)}`;
  } catch {
    return '';
  }
}

async function propertyFacts(parcelId: string): Promise<string> {
  const rows = await query<{
    address: string; owner: string; zip_code: string; blight_score: number;
    market_value: string; category: string; violation_count: string;
  }>(
    `SELECT vb.address, vb.owner, vb.zip_code, vb.blight_score, vb.market_value, vb.category,
            (SELECT COUNT(*) FROM violations v WHERE v.address = vb.address) AS violation_count
     FROM vacant_buildings vb WHERE vb.parcel_id = $1 LIMIT 1`,
    [parcelId]
  );
  const p = rows[0];
  if (!p) return '';
  const score = Number(p.blight_score) || 0;
  const value = p.market_value ? `$${Math.round(Number(p.market_value)).toLocaleString()}` : 'unknown';
  return `Selected flagged property ${p.address}${p.zip_code ? ` (ZIP ${p.zip_code})` : ''}: blight score ${score}/100 (${blightTier(score)} risk), owner category ${ownerType(p.owner)}, assessed market value ${value}, category ${p.category || 'unknown'}, ${p.violation_count} recorded L&I violations.`;
}

async function buildDatabaseFacts(context: Record<string, unknown> | undefined): Promise<string> {
  const lines: string[] = [RISK_SCALE_NOTE, FLAGGED_DEFINITION];

  const [city, ranking] = await Promise.all([
    cityFacts().catch(() => ''),
    getNeighborhoodRanking().catch(() => null),
  ]);
  if (city) lines.push(city);

  if (ranking && ranking.ranked.length) {
    const total = ranking.ranked.length;
    lines.push(
      `Neighborhood ranking by average blight score (${total} neighborhoods with at least ${ranking.minPropertiesToRank} flagged properties; #1 = highest/worst):`,
      'Highest:',
      ...ranking.ranked.slice(0, 10).map(n => `  #${n.rank} ${describeNeighborhood(n, total)}`),
      'Lowest:',
      ...ranking.ranked.slice(-5).map(n => `  #${n.rank} ${describeNeighborhood(n, total)}`),
    );
  }

  const selectedNeighborhood = typeof context?.selected_neighborhood === 'string' ? context.selected_neighborhood : null;
  if (selectedNeighborhood && ranking) {
    const n = await getNeighborhoodStats(selectedNeighborhood);
    if (n) lines.push(`Neighborhood open in the panel: ${describeNeighborhood(n, ranking.ranked.length)}`);
  }

  const selectedProperty = context?.selected_property as { parcel_id?: string } | null | undefined;
  if (selectedProperty?.parcel_id) {
    const facts = await propertyFacts(selectedProperty.parcel_id).catch(() => '');
    if (facts) lines.push(facts);
  }

  return `\n\n--- Database facts (authoritative) ---\n${lines.join('\n')}\n---`;
}

export async function POST(req: NextRequest) {
  try {
    const { messages, context } = await req.json();

    // Last user message is the query we use for RAG retrieval
    const lastUserMsg: string = messages.findLast((m: { role: string; content: string }) => m.role === 'user')?.content ?? '';
    const uiContext = formatUiContext(context);

    // Retrieve relevant context from Pinecone — embed only the user message to keep the
    // embedding input small. retrieveContext has a built-in 4s timeout.
    const [ragChunks, databaseFacts] = await Promise.all([
      retrieveContext(lastUserMsg, 4),
      buildDatabaseFacts(context && typeof context === 'object' ? context : undefined),
    ]);
    const ragContext = formatRagContext(ragChunks);

    const systemPrompt =
      HOLMES_SYSTEM_PROMPT +
      HOLMES_BEHAVIOR_PROMPT +
      HOLMES_GROUNDING_PROMPT +
      databaseFacts +
      ragContext +
      uiContext;

    return await streamHolmesText({
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages,
      ],
      maxTokens: 900,
      temperature: 0.3,
    });
  } catch (error) {
    return new Response(formatAiError(error), {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
