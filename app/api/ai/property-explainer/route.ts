import { NextRequest } from 'next/server';
import { formatAiError, HOLMES_GROUNDING_PROMPT, HOLMES_SYSTEM_PROMPT, streamHolmesText } from '@/lib/ai';
import { blightTier, FLAGGED_DEFINITION, RISK_SCALE_NOTE } from '@/lib/housing-stats';
import { retrieveContext, formatRagContext } from '@/lib/rag';

export async function POST(req: NextRequest) {
  try {
    const { property } = await req.json();

    if (!property) {
      return Response.json({ error: 'property required' }, { status: 400 });
    }

    const blightScore = Number(property.blight_score) || 0;
    const riskTier = blightTier(blightScore);

    // Retrieve similar properties and neighborhood context from RAG
    const ragQuery = `flagged property ${property.address} blight score ${blightScore} ${riskTier} risk ${property.zip_code || ''} violations`;
    const ragChunks = await retrieveContext(ragQuery, 5);
    const ragContext = formatRagContext(ragChunks);

    // owner_type is a category computed server-side; raw owner names are never sent.
    const prompt = `Explain this Philadelphia property's blight risk in 2-3 sentences, then list 2-3 interventions worth exploring as short bullets.

--- Database facts (authoritative) ---
${RISK_SCALE_NOTE}
${FLAGGED_DEFINITION}
- Address: ${property.address}
- Owner category: ${property.owner_type || 'Unknown'}
- Market Value: ${property.market_value ? `$${parseInt(property.market_value).toLocaleString()}` : 'Unknown'}
- Blight Score: ${blightScore}/100 (${riskTier} risk)
- Category: ${property.category || 'Unknown'}
- Violations: ${property.violations?.length || 0} recorded
---`;

    return await streamHolmesText({
      messages: [
        { role: 'system', content: HOLMES_SYSTEM_PROMPT + HOLMES_GROUNDING_PROMPT + ragContext },
        { role: 'user', content: prompt },
      ],
      maxTokens: 500,
      temperature: 0.3,
    });
  } catch (error) {
    return new Response(formatAiError(error), {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
