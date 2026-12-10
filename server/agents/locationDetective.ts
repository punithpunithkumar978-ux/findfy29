import { Coordinates, Organization } from '../../src/types/domain.ts';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateHaversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function calculateHoursDifference(
  dateA: string,
  timeA: string,
  dateB: string,
  timeB: string
): number | null {
  const isoA = `${dateA}T${timeA}:00Z`;
  const isoB = `${dateB}T${timeB}:00Z`;
  const tsA = Date.parse(isoA);
  const tsB = Date.parse(isoB);
  if (Number.isNaN(tsA) || Number.isNaN(tsB)) return null;
  const diffHours = Math.abs(tsB - tsA) / (1000 * 60 * 60);
  return Math.round(diffHours * 100) / 100;
}

export function computeTimestampRelevanceScore(
  lostDate: string,
  lostTime: string,
  foundDate: string,
  foundTime: string
): { score: number; hoursApart: number | null; chronologicalValid: boolean } {
  const tsLost = Date.parse(`${lostDate}T${lostTime}:00Z`);
  const tsFound = Date.parse(`${foundDate}T${foundTime}:00Z`);
  if (Number.isNaN(tsLost) || Number.isNaN(tsFound)) {
    return { score: 50, hoursApart: null, chronologicalValid: true };
  }

  const signedHours = (tsFound - tsLost) / (1000 * 60 * 60);
  const hoursApart = Math.round(Math.abs(signedHours) * 100) / 100;

  // If found significantly before lost (> 2 hours prior), heavily penalize
  if (signedHours < -2) {
    return { score: 10, hoursApart, chronologicalValid: false };
  }

  if (hoursApart <= 2) return { score: 96, hoursApart, chronologicalValid: true };
  if (hoursApart <= 6) return { score: 88, hoursApart, chronologicalValid: true };
  if (hoursApart <= 24) return { score: 78, hoursApart, chronologicalValid: true };
  if (hoursApart <= 72) return { score: 62, hoursApart, chronologicalValid: true };
  if (hoursApart <= 168) return { score: 45, hoursApart, chronologicalValid: true };
  return { score: 25, hoursApart, chronologicalValid: true };
}

function resolveKnownOrgCoordinates(
  locationName: string,
  org?: Organization | null
): Coordinates | null {
  if (!org) return null;
  const lower = locationName.toLowerCase();
  for (const loc of org.locations) {
    if (
      loc.coordinates &&
      (lower.includes(loc.name.toLowerCase()) ||
        loc.name.toLowerCase().includes(lower) ||
        lower.includes(loc.buildingCode.toLowerCase()))
    ) {
      return loc.coordinates;
    }
  }
  return null;
}

export interface LocationAnalysisResult {
  distanceKm: number | null;
  hoursApart: number | null;
  locationScore: number;
  timestampScore: number;
  nearbyBuildings: string[];
  reasoning: string;
}

export function runLocationDetective(params: {
  lostLocation: string;
  lostCoordinates: Coordinates | null;
  lostDate: string;
  lostTime: string;
  foundLocation: string;
  foundCoordinates: Coordinates | null;
  foundDate: string;
  foundTime: string;
  lostOrg?: Organization | null;
  foundOrg?: Organization | null;
}): LocationAnalysisResult {
  const coordA = params.lostCoordinates || resolveKnownOrgCoordinates(params.lostLocation, params.lostOrg);
  const coordB = params.foundCoordinates || resolveKnownOrgCoordinates(params.foundLocation, params.foundOrg);

  const timeEval = computeTimestampRelevanceScore(
    params.lostDate,
    params.lostTime,
    params.foundDate,
    params.foundTime
  );

  let distanceKm: number | null = null;
  let locationScore = 40;
  const nearbyBuildings: string[] = [];

  if (coordA && coordB) {
    distanceKm = calculateHaversineKm(coordA, coordB);
    if (distanceKm <= 0.15) locationScore = 98;
    else if (distanceKm <= 0.5) locationScore = 92;
    else if (distanceKm <= 1.5) locationScore = 82;
    else if (distanceKm <= 5) locationScore = 65;
    else if (distanceKm <= 20) locationScore = 42;
    else locationScore = 18;

    if (params.lostOrg) {
      for (const loc of params.lostOrg.locations) {
        if (loc.coordinates && calculateHaversineKm(coordA, loc.coordinates) <= 1.0) {
          nearbyBuildings.push(loc.name);
        }
      }
    }
  } else {
    // Textual building/organization comparison without inventing coordinates
    const tokensA = new Set(params.lostLocation.toLowerCase().split(/\W+/).filter((t) => t.length > 2));
    const tokensB = new Set(params.foundLocation.toLowerCase().split(/\W+/).filter((t) => t.length > 2));
    const overlap = Array.from(tokensA).filter((t) => tokensB.has(t)).length;
    const sameOrg = params.lostOrg && params.foundOrg && params.lostOrg.id === params.foundOrg.id;

    if (overlap >= 2) locationScore = 85;
    else if (sameOrg && overlap >= 1) locationScore = 76;
    else if (sameOrg) locationScore = 66;
    else locationScore = 30;
  }

  const distText =
    distanceKm !== null
      ? `${distanceKm} km apart between "${params.lostLocation}" and "${params.foundLocation}"`
      : `Location proximity inferred via organization/building match ("${params.lostLocation}" vs "${params.foundLocation}")`;

  const timeText =
    timeEval.hoursApart !== null
      ? `${timeEval.hoursApart} hrs between reports${timeEval.chronologicalValid ? '' : ' (chronology mismatch)'}`
      : 'timestamp difference unavailable';

  return {
    distanceKm,
    hoursApart: timeEval.hoursApart,
    locationScore,
    timestampScore: timeEval.score,
    nearbyBuildings: nearbyBuildings.slice(0, 4),
    reasoning: `${distText}, ${timeText}.`,
  };
}
