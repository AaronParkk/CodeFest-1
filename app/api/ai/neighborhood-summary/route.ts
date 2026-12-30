import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { describeNeighborhood, FLAGGED_DEFINITION, formatNeighborhoodName, getNeighborhoodRanking, getNeighborhoodStats, RISK_SCALE_NOTE } from '@/lib/housing-stats';
import { retrieveContext, formatRagContext } from '@/lib/rag';

export async function POST(req: NextRequest) {
  try {
    const { neighborhood } = await req.json();

    if (!neighborhood) {
      return Response.json({ error: 'neighborhood required' }, { status: 400 });
    }

    const displayName = formatNeighborhoodName(neighborhood);
    const [stats, ranking, ragChunks] = await Promise.all([
      getNeighborhoodStats(neighborhood).catch(() => null),
      getNeighborhoodRanking().catch(() => null),
      retrieveContext(`${displayName} neighborhood Philadelphia blight flagged properties violations`, 5),
    ]);
    const ragContext = formatRagContext(ragChunks);

    const facts = stats
      ? describeNeighborhood(stats, ranking?.ranked.length ?? 0)
      : `${displayName}: no flagged properties found in the database.`;

    // The panel renders the score, tier, rank and counts from the database directly,
    // so the model only interprets them and never restates (or misstates) a number.
    const prompt = `Write 2-3 sentences about ${displayName}, Philadelphia for a panel that already displays its blight score, risk tier, rank, and property counts.

--- Database facts (authoritative, for your understanding only) ---
${RISK_SCALE_NOTE}
${FLAGGED_DEFINITION}
${facts}
---

Do not restate any number, score, rank, count, or risk tier, and do not compare it to other neighborhoods. Explain in plain words what this kind of score reflects here, then name one existing Philadelphia program worth exploring (Land Bank, LandCare, Act 135 conservatorship, or a CLT) and what it is designed to do. Plain prose, no headings or tables, and do not add the screening-estimate sentence (the panel shows it).

`;

    return await streamHolmesText({
      messages: [
        { role: 'system', content: HOLMES_SYSTEM_PROMPT + HOLMES_GROUNDING_PROMPT + ragContext },
        { role: 'user', content: prompt },
      ],
      maxTokens: 400,
      temperature: 0.3,
    });
  } catch (error) {
    return new Response(formatAiError(error), {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
