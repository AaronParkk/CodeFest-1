import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { getNeighborhoodRanking, getNeighborhoodStats } from '@/lib/housing-stats';

export async function GET(req: NextRequest) {
  const name = new URL(req.url).searchParams.get('name');
  try {
    // ?name=WEST_POPLAR → the same computed stats the AI is given, for the detail panel
    if (name) {
      const [stats, ranking] = await Promise.all([getNeighborhoodStats(name), getNeighborhoodRanking()]);
      return Response.json({ stats, total_ranked: ranking.ranked.length });
    }

    const rows = await query(`
      SELECT id, name, vacant_count, violation_count, eviction_count, avg_blight_score, risk_tier, ai_summary, geojson
      FROM neighborhoods
      ORDER BY avg_blight_score DESC
    `);
    return Response.json({ neighborhoods: rows });
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 500 });
  }
}
