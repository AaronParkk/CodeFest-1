import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { cityFacts, describeNeighborhood, FLAGGED_DEFINITION, getNeighborhoodRanking, getNeighborhoodStats, RISK_SCALE_NOTE } from '@/lib/housing-stats';

export async function POST(req: NextRequest) {
  try {
    const { neighborhood } = await req.json();

    const facts: string[] = [RISK_SCALE_NOTE, FLAGGED_DEFINITION];
    const city = await cityFacts().catch(() => '');
    if (city) facts.push(city);
    if (neighborhood) {
      const [stats, ranking] = await Promise.all([
        getNeighborhoodStats(neighborhood).catch(() => null),
        getNeighborhoodRanking().catch(() => null),
      ]);
      if (stats) facts.push(describeNeighborhood(stats, ranking?.ranked.length ?? 0));
    }
    const statsStr = `\n\n--- Database facts (authoritative) ---\n${facts.join('\n')}\n---`;

    const prompt = `Generate a structured policy brief for Philadelphia${neighborhood ? ` focusing on ${neighborhood}` : ' citywide'}.${statsStr}

Format as:
## Executive Summary
(2-3 sentences on the housing situation, using only the database facts above)

## Top 3 Recommended Interventions
For each: name, what it is designed to do, a realistic timeline, and a precedent from a comparable city (Detroit Land Bank, Baltimore Vacants to Value, Cleveland Land Reutilization Program). Do not predict or quantify outcomes.

## Implementation Priorities
Quick wins (0-6 months), medium-term (6-18 months), long-term structural change.

## Key Stakeholders
Which city agencies, nonprofits, and community organizations should lead.

Be specific, actionable, and grounded in Philadelphia's existing programs and political context.`;

    return await streamHolmesText({
      messages: [
        { role: 'system', content: HOLMES_SYSTEM_PROMPT + HOLMES_GROUNDING_PROMPT },
        { role: 'user', content: prompt },
      ],
      maxTokens: 1500,
      temperature: 0.65,
    });
  } catch (error) {
    return new Response(formatAiError(error), {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
