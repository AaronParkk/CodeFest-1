/**
 * Deterministic housing numbers. Every score, tier, count, and ranking that the
 * UI shows or the AI explains comes from here, so the two can never disagree.
 */
import { query } from './db';

export type RiskTier = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export function blightTier(score: number): RiskTier {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 40) return 'MEDIUM';
  return 'LOW';
}

export type OwnerType = 'City-owned' | 'Company' | 'Private owner' | 'Unknown';

// Prefix match (no trailing \b) so truncated OPA names like "REDEVELOPMENT AUTHORITY O" still match.
const PUBLIC_OWNER = /\b(CITY OF PHILA|PHILADELPHIA HOUSING|PHILA HOUSING|HOUSING AUTH|REDEVELOPMENT AUTH|PHILA REDEVELOPMENT|PHILADELPHIA LAND BANK|LAND BANK|COMMONWEALTH OF|SCHOOL DISTRICT|PHILA AUTH|PHILADELPHIA AUTH|UNITED STATES|SEPTA)/;
const COMPANY_OWNER = /\b(LLC|L L C|INC|CORP|CORPORATION|CO|COMPANY|LP|L P|LTD|TRUST|TR|BANK|ASSOC|ASSOCIATION|PARTNERS|PARTNERSHIP|HOLDINGS|PROPERTIES|REALTY|INVESTMENTS?|GROUP|FUND|CHURCH|MINISTRIES|FOUNDATION|DEVELOPMENT|ENTERPRISES?)\b/;

/** Coarse owner category. Raw owner names never leave the server or reach the AI. */
export function ownerType(owner: unknown): OwnerType {
  const name = String(owner ?? '').toUpperCase().replace(/[.,]/g, ' ').trim();
  if (!name) return 'Unknown';
  if (PUBLIC_OWNER.test(name)) return 'City-owned';
  if (COMPANY_OWNER.test(name)) return 'Company';
  return 'Private owner';
}

// ── Neighborhood aggregates ───────────────────────────────────────────────

type Geometry = { type: string; coordinates: number[][][] | number[][][][] };

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polygons(geom: Geometry): number[][][][] {
  return geom.type === 'Polygon' ? [geom.coordinates as number[][][]] : (geom.coordinates as number[][][][]);
}

function pointInGeometry(lng: number, lat: number, geom: Geometry): boolean {
  return polygons(geom).some(poly =>
    pointInRing(lng, lat, poly[0]) && !poly.slice(1).some(hole => pointInRing(lng, lat, hole))
  );
}

function getBounds(geom: Geometry) {
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const poly of polygons(geom)) {
    for (const [lng, lat] of poly[0]) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return { minLng, maxLng, minLat, maxLat };
}

export interface NeighborhoodStats {
  name: string;           // DB key, e.g. WEST_POPLAR
  displayName: string;    // e.g. West Poplar
  flagged: number;        // flagged properties, one per street address
  violations: number;
  avgBlight: number;      // rounded 0-100
  tier: RiskTier;
  critical: number;       // flagged properties scoring 80+
  high: number;           // flagged properties scoring 60+
  rank: number | null;    // 1 = highest avg blight; null when too few properties to rank
}

export interface NeighborhoodRanking {
  all: NeighborhoodStats[];
  ranked: NeighborhoodStats[]; // sorted by avgBlight desc, ties broken by flagged count then name
  minPropertiesToRank: number;
}

// Neighborhoods with only a handful of tracked properties would swing to the top
// of the ranking on one parcel, so they are reported but not ranked.
const MIN_PROPERTIES_TO_RANK = 5;
const CACHE_MS = 10 * 60 * 1000;
let cache: { at: number; value: Promise<NeighborhoodRanking> } | null = null;

export function formatNeighborhoodName(name: string): string {
  return name.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

async function computeNeighborhoodRanking(): Promise<NeighborhoodRanking> {
  const [hoods, props, viols] = await Promise.all([
    query<{ name: string; geojson: { geometry?: Geometry } }>(`SELECT name, geojson FROM neighborhoods`),
    query<{ address: string; lat: number; lng: number; blight_score: number }>(
      `SELECT address, lat, lng, blight_score FROM vacant_buildings WHERE lat IS NOT NULL AND lng IS NOT NULL`
    ),
    query<{ lat: number; lng: number }>(
      `SELECT lat, lng FROM violations WHERE lat IS NOT NULL AND lng IS NOT NULL`
    ),
  ]);

  const all: NeighborhoodStats[] = [];
  for (const hood of hoods) {
    const geom = hood.geojson?.geometry;
    if (!geom) continue;
    const b = getBounds(geom);
    const inside = (lat: number, lng: number) =>
      lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng && pointInGeometry(lng, lat, geom);

    // One entry per street address: OPA records each condo or parking unit as its own
    // parcel, so one building could otherwise count 15+ times. Units at an address
    // share a score in practice; the highest is kept.
    const byAddress = new Map<string, number>();
    for (const p of props) {
      if (!inside(Number(p.lat), Number(p.lng))) continue;
      const score = Number(p.blight_score) || 0;
      byAddress.set(p.address, Math.max(score, byAddress.get(p.address) ?? 0));
    }
    const scores = [...byAddress.values()];
    const violations = viols.filter(v => inside(Number(v.lat), Number(v.lng))).length;
    const avgBlight = scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : 0;

    all.push({
      name: hood.name,
      displayName: formatNeighborhoodName(hood.name),
      flagged: scores.length,
      violations,
      avgBlight,
      tier: blightTier(avgBlight),
      critical: scores.filter(s => s >= 80).length,
      high: scores.filter(s => s >= 60).length,
      rank: null,
    });
  }

  const ranked = all
    .filter(n => n.flagged >= MIN_PROPERTIES_TO_RANK)
    .sort((a, b) => b.avgBlight - a.avgBlight || b.flagged - a.flagged || a.name.localeCompare(b.name));
  ranked.forEach((n, i) => { n.rank = i + 1; });

  return { all, ranked, minPropertiesToRank: MIN_PROPERTIES_TO_RANK };
}

export function getNeighborhoodRanking(): Promise<NeighborhoodRanking> {
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const value = computeNeighborhoodRanking();
    cache = { at: Date.now(), value };
    value.catch(() => { cache = null; });
  }
  return cache.value;
}

export async function getNeighborhoodStats(name: string): Promise<NeighborhoodStats | null> {
  const { all } = await getNeighborhoodRanking();
  const key = name.trim().toUpperCase().replace(/\s+/g, '_');
  return all.find(n => n.name.toUpperCase() === key) ?? null;
}

// ── Fact blocks for the AI ────────────────────────────────────────────────

export function describeNeighborhood(n: NeighborhoodStats, totalRanked: number): string {
  const rank = n.rank
    ? `ranked #${n.rank} of ${totalRanked} neighborhoods by average blight score, where #1 is the highest (worst) and #${totalRanked} the lowest (${n.rank - 1} neighborhoods score higher, ${totalRanked - n.rank} score lower)`
    : `not ranked (fewer than ${MIN_PROPERTIES_TO_RANK} flagged properties)`;
  return `${n.displayName}: average blight score ${n.avgBlight}/100 (${n.tier} risk), ${rank}; ${n.flagged} flagged properties (one per address), ${n.critical} critical (80+), ${n.high} high or critical (60+), ${n.violations} L&I code violations located inside the neighborhood in the loaded violation data (a short recent sample; these counts are not part of the blight score).`;
}

export async function cityFacts(): Promise<string> {
  // Same one-entry-per-address rule as the neighborhood stats.
  const rows = await query<{
    total: string; avg_blight: string; critical: string; high: string;
    violations: string; first_violation: string | null; last_violation: string | null;
  }>(
    `WITH flagged AS (SELECT address, MAX(blight_score) AS score FROM vacant_buildings GROUP BY address)
     SELECT COUNT(*) AS total,
            AVG(score) AS avg_blight,
            SUM(CASE WHEN score >= 80 THEN 1 ELSE 0 END) AS critical,
            SUM(CASE WHEN score >= 60 THEN 1 ELSE 0 END) AS high,
            (SELECT COUNT(*) FROM violations) AS violations,
            (SELECT MIN(violation_date) FROM violations) AS first_violation,
            (SELECT MAX(violation_date) FROM violations) AS last_violation
     FROM flagged`
  );
  const r = rows[0];
  if (!r) return '';
  const avg = Math.round(parseFloat(r.avg_blight || '0'));
  const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }) : '?');
  return `City-wide: ${r.total} flagged properties (one per address), average blight score ${avg}/100 (${blightTier(avg)} risk), ${r.critical || 0} critical (80+), ${r.high || 0} high or critical (60+). Loaded L&I violation data: ${r.violations} violations dated ${day(r.first_violation)} to ${day(r.last_violation)} only, so violation counts are a short recent sample, not a full history.`;
}

export const FLAGGED_DEFINITION =
  'Terminology: these records are "flagged properties" — parcels pulled from city assessment data because of poor exterior condition or very low assessed value. They are not confirmed vacant; never call them vacant properties or vacant buildings. A category such as "VACANT LAND" is the city\'s land-use code and may be quoted as such.';

export const SCORE_CAVEAT =
  'The blight score relies heavily on assessed property value, so it is a screening estimate, not proof of blight.';

export const RISK_SCALE_NOTE =
  'Risk scale (fixed, set by code): CRITICAL 80-100, HIGH 60-79, MEDIUM 40-59, LOW 0-39. Always use the tier label given with each number; never describe a score with a different label (e.g. never call a LOW score "moderate").';
