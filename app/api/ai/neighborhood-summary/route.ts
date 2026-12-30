import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { describeNeighborhood, formatNeighborhoodName, getNeighborhoodRanking, getNeighborhoodStats, RISK_SCALE_NOTE } from '@/lib/housing-stats';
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
      retrieveContext(`${displayName} neighborhood Philadelphia blight vacancy violations`, 5),
    ]);
    const ragContext = formatRagContext(ragChunks);

    const facts = stats
      ? describeNeighborhood(stats, ranking?.ranked.length ?? 0)
      : `${displayName}: no tracked properties found in the database.`;

    const prompt = `Summarize the housing situation in ${displayName}, Philadelphia in 3-4 sentences.

--- Database facts (authoritative) ---
${RISK_SCALE_NOTE}
${facts}
---

${stats ? `State the risk level exactly as "${stats.tier.toLowerCase()} risk" (${stats.avgBlight}/100).` : ''} Explain what is driving the numbers and name one intervention worth exploring. Use only the numbers above. Plain prose, no headings or tables.`;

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
