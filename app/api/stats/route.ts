import { query } from '@/lib/db';

export async function GET() {
  try {
    const stats = await query<{
      vacant_buildings: string;
      vacant_land: string;
      violations: string;
      evictions: string;
      neighborhoods: string;
      tracts: string;
      tier_critical: string;
      tier_high: string;
      tier_medium: string;
      tier_low: string;
      first_violation: string | null;
      last_violation: string | null;
      last_ingestion: string;
    }>(`
      -- Flagged properties are counted once per address (highest score kept), matching lib/housing-stats.
      WITH flagged AS (SELECT address, MAX(blight_score) AS score FROM vacant_buildings GROUP BY address)
      SELECT
        (SELECT COUNT(*) FROM flagged) as vacant_buildings,
        (SELECT COUNT(*) FROM vacant_land) as vacant_land,
        (SELECT COUNT(*) FROM violations) as violations,
        (SELECT COUNT(*) FROM evictions) as evictions,
        (SELECT COUNT(*) FROM neighborhoods) as neighborhoods,
        (SELECT COUNT(*) FROM connectivity_tracts) as tracts,
        (SELECT COUNT(*) FROM flagged WHERE score >= 80) as tier_critical,
        (SELECT COUNT(*) FROM flagged WHERE score >= 60 AND score < 80) as tier_high,
        (SELECT COUNT(*) FROM flagged WHERE score >= 40 AND score < 60) as tier_medium,
        (SELECT COUNT(*) FROM flagged WHERE score < 40) as tier_low,
        (SELECT MIN(violation_date) FROM violations) as first_violation,
        (SELECT MAX(violation_date) FROM violations) as last_violation,
        (SELECT MAX(ingested_at) FROM ingestion_log
         WHERE status='success'
           AND source IN ('vacant_buildings','blighted_properties','low_value_properties','violations')) as last_ingestion
    `);
    return Response.json(stats[0] || {});
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 500 });
  }
}
