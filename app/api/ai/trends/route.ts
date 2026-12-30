import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { cityFacts, FLAGGED_DEFINITION, RISK_SCALE_NOTE } from '@/lib/housing-stats';
import { query } from '@/lib/db/index';
import { retrieveContext, formatRagContext } from '@/lib/rag';

export async function POST(req: NextRequest) {
  try {
    const { question } = await req.json();

    // There is no historical series in the database, so the default asks for a snapshot, not trends.
    const q = question || 'Summarize what the current Philadelphia housing data shows, its key patterns, and its limits.';

    // Same per-address facts the chat uses, so counts here match the map, chart, and chat.
    const [city, evictStats, ragChunks] = await Promise.all([
      cityFacts().catch(() => ''),
      query<{ total: string; avg_amount: string }>(
        `SELECT COUNT(*) as total, AVG(amount) as avg_amount FROM evictions`
      ).catch(() => []),
      retrieveContext(q, 6),
    ]);

    const ev = evictStats[0] ?? {};
    const ragContext = formatRagContext(ragChunks);

    const dataContext = `

--- Database facts (authoritative) ---
${RISK_SCALE_NOTE}
${FLAGGED_DEFINITION}
${city}${
      Number(ev.total) > 0
        ? `\nEviction filings: ${ev.total} (avg judgment: $${Math.round(parseFloat(ev.avg_amount || '0'))})`
        : ''
    }
The database holds a single snapshot with no history, so do not describe changes over time. Violation records carry only a notice type, not a category such as structural or electrical, so do not characterize violations by category.
---`;

    return await streamHolmesText({
      messages: [
        { role: 'system', content: HOLMES_SYSTEM_PROMPT + HOLMES_GROUNDING_PROMPT + ragContext + dataContext },
        { role: 'user', content: q },
      ],
      maxTokens: 700,
      temperature: 0.4,
    });
  } catch (error) {
    return new Response(formatAiError(error), {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
