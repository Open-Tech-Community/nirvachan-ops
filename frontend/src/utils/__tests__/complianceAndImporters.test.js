import { describe, it, expect } from 'vitest';
import { isTimestampAllowedInWindow } from '../../context/CampaignContext';
import { adToBs, formatDualDate, formatNPR, toNepaliDigits, daysBetween } from '../bsDate';
import { parseSanitizedVoterCsv, parseGeoJsonToles } from '../importers';
import { buildCampaignInsights } from '../reportInsights';
import {
  INITIAL_WARDS,
  INITIAL_TOLES,
  INITIAL_POLLING_STATIONS,
  INITIAL_VISITS,
  INITIAL_ISSUES,
  INITIAL_FOLLOWUPS,
  INITIAL_TRANSACTIONS,
  INITIAL_ADS,
  INITIAL_EVENTS,
  INITIAL_INCIDENTS,
  INITIAL_CAMPAIGN_CONFIG,
} from '../../data/demoData';

describe('Campaign Window Compliance (isTimestampAllowedInWindow)', () => {
  const electionDate = '2027-04-28';

  it('allows visits inside the 17-day window between 07:00 and 19:00', () => {
    const res = isTimestampAllowedInWindow('2027-04-19T10:30:00', electionDate);
    expect(res.ok).toBe(true);
  });

  it('rejects visits before the 17-day campaign window', () => {
    const res = isTimestampAllowedInWindow('2027-04-01T10:30:00', electionDate);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('17-day');
  });

  it('rejects visits inside the 48-hour silence period', () => {
    const res = isTimestampAllowedInWindow('2027-04-26T11:00:00', electionDate);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('48-hour silence');
  });

  it('rejects visits outside 7:00 AM – 7:00 PM door-to-door hours', () => {
    expect(isTimestampAllowedInWindow('2027-04-19T06:45:00', electionDate).ok).toBe(false);
    expect(isTimestampAllowedInWindow('2027-04-19T19:15:00', electionDate).ok).toBe(false);
  });
});

describe('Bikram Sambat & NPR Helpers (bsDate)', () => {
  it('converts 2027-04-14 AD to 2084 Baisakh 1 BS', () => {
    expect(adToBs('2027-04-14')).toEqual({ year: 2084, month: 0, day: 1 });
  });

  it('formats dual dates in English and Nepali', () => {
    expect(formatDualDate('2027-04-19', 'en')).toBe('2084 Baisakh 6 (2027-04-19)');
    expect(formatDualDate('2027-04-19', 'ne')).toContain('२०८४ वैशाख ६');
  });

  it('formats NPR amounts and Nepali digits', () => {
    expect(toNepaliDigits('2084')).toBe('२०८४');
    expect(formatNPR(450000, 'en')).toBe('NPR 4,50,000');
    expect(formatNPR(450000, 'ne')).toBe('रु. ४,५०,०००');
  });

  it('computes day differences accurately', () => {
    expect(daysBetween('2027-04-19', '2027-04-28')).toBe(9);
  });
});

describe('Privacy-First Voter Roll CSV Importer', () => {
  it('imports valid rows and strips disallowed PII & political columns', () => {
    const csv = [
      'nameEn,nameNe,voterNumber,wardId,pollingStationId,phone,citizenship,caste,party',
      'Kiran Shrestha,किरण श्रेष्ठ,04599001,W3,PS4,9841000000,27-01-75-001,Newar,Independent',
      'Maya Tamang,माया तामाङ,04599002,3,KTP-03-B,9851000000,27-01-75-002,Tamang,Other',
      'Invalid Ward Person,,04599003,W99,PS1,9800000000,,,',
    ].join('\n');

    const res = parseSanitizedVoterCsv(csv, INITIAL_WARDS, INITIAL_POLLING_STATIONS);
    expect(res.ok).toBe(true);
    expect(res.voters).toHaveLength(2);
    expect(res.skippedRows).toEqual([4]);
    expect(res.strippedColumns).toEqual(['phone', 'citizenship', 'caste', 'party']);
    expect(res.voters[0]).not.toHaveProperty('phone');
    expect(res.voters[0]).not.toHaveProperty('party');
    expect(res.voters[1].wardId).toBe('W3');
    expect(res.voters[1].pollingStationId).toBe('PS5');
  });

  it('rejects CSV missing required columns', () => {
    const res = parseSanitizedVoterCsv('email,phone\na@b.com,9841', INITIAL_WARDS, INITIAL_POLLING_STATIONS);
    expect(res.ok).toBe(false);
  });
});

describe('GeoJSON Tole Importer', () => {
  it('converts Polygon FeatureCollection into geoPolygon + projected SVG fallback', () => {
    const geojson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { nameEn: 'Tyanglaphat', wardId: 'W2', householdsEst: 210 },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [85.281, 27.684],
                [85.285, 27.684],
                [85.285, 27.681],
                [85.281, 27.681],
              ],
            ],
          },
        },
      ],
    };

    const res = parseGeoJsonToles(geojson, INITIAL_WARDS, { existingCount: 18 });
    expect(res.ok).toBe(true);
    expect(res.toles).toHaveLength(1);
    expect(res.toles[0].wardId).toBe('W2');
    expect(res.toles[0].geoCenter).toEqual([85.283, 27.6825]);
    // Ensures ring was automatically closed
    expect(res.toles[0].geoPolygon[0]).toHaveLength(5);
    expect(res.toles[0].polygon.length).toBeGreaterThan(0);
  });
});

describe('Campaign Report Insights Builder (buildCampaignInsights)', () => {
  const sampleState = {
    config: INITIAL_CAMPAIGN_CONFIG,
    wards: INITIAL_WARDS,
    toles: INITIAL_TOLES,
    pollingStations: INITIAL_POLLING_STATIONS,
    visits: INITIAL_VISITS,
    issues: INITIAL_ISSUES,
    followUps: INITIAL_FOLLOWUPS,
    transactions: INITIAL_TRANSACTIONS,
    ads: INITIAL_ADS,
    events: INITIAL_EVENTS,
    incidents: INITIAL_INCIDENTS,
  };

  it('scopes coverage, issues, and polling insights when filtered to a single ward', () => {
    const res = buildCampaignInsights(
      sampleState,
      { wardId: 'W3', rating: 'ALL', issueStatus: 'ALL', post: 'ALL' },
      { dateAd: '2027-04-19' }
    );

    expect(res.wardRows).toHaveLength(1);
    expect(res.wardRows[0].id).toBe('W3');
    expect(res.filtered.toles.every((tl) => tl.wardId === 'W3')).toBe(true);
    expect(res.filtered.pollingStations).toHaveLength(2);
    expect(res.insights.some((i) => i.id === 'INS-CONTESTED')).toBe(true);
    expect(res.insights.some((i) => i.id === 'INS-POLLING')).toBe(true);
  });

  it('respects date range, post filter, and practice visit exclusion', () => {
    const res = buildCampaignInsights(
      sampleState,
      {
        wardId: 'ALL',
        post: 'Ward Chair',
        dateFrom: '2027-04-16',
        dateTo: '2027-04-19',
        includeTraining: false,
      },
      { dateAd: '2027-04-19' }
    );

    expect(res.filtered.visits.every((v) => !v.isTraining)).toBe(true);
    expect(res.filtered.transactions.every((tx) => tx.candidatePost === 'Ward Chair')).toBe(true);
    expect(res.summary.spendByPost.Mayor).toBe(0);
    expect(res.summary.spendByPost['Ward Chair']).toBe(76000);
  });
});
