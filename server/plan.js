// OORU '27 — the attendance plan. Single source of truth for targets used by the app seed,
// the three slides and the calculation sheet. Author: Kartik Kaushal.
// Everything here is a PLANNING ASSUMPTION unless marked sourced; see README for the evidence.

export const FEST = {
  name: "OORU '27",
  tagline: 'One city. Forty campuses. One stage.',
  city: 'Bengaluru',
  author: 'Kartik Kaushal',
  launch: '2026-11-30',
  start: '2027-02-26',
  end: '2027-02-28',
  // Daily pass caps (admissions per day). Assumption: finale ground ~10,000 sq m net at a
  // planning density of 1.5 persons/sq m (below the 2/sq m standing guideline) = 15,000.
  days: [
    { date: '2027-02-26', label: 'Day 1 · Fri', short: 'D1', cap: 10000 },
    { date: '2027-02-27', label: 'Day 2 · Sat', short: 'D2', cap: 12000 },
    { date: '2027-02-28', label: 'Day 3 · Sun · Finale', short: 'D3', cap: 15000 },
  ],
  demoAsOf: '2027-02-26',
};

export const TEAM = [
  { id: 'T01', name: 'Kartik Kaushal', role: 'Growth Lead' },
  { id: 'T02', name: 'Ananya Rao', role: 'Talent League owner' },
  { id: 'T03', name: 'Rohan Shetty', role: 'Headliner & artist relations' },
  { id: 'T04', name: 'Sneha Gowda', role: 'Carnival & experiences' },
  { id: 'T05', name: 'Arjun Nair', role: 'Competitions & prize pool' },
  { id: 'T06', name: 'Priya Menon', role: 'Creator Relay owner' },
  { id: 'T07', name: 'Vikram Hegde', role: 'Gate ops, passes & data' },
];

export const SEGMENTS = [
  { id: 'HOST', name: 'Host college students', addressable: 10000, reachable: 9500,
    description: 'Students of the host campus. Already on site; the floor of the fest.',
    basis: 'Assumption: host campus of ~10,000 students.' },
  { id: 'COMP', name: 'Competition participants', addressable: 12400, reachable: 6500,
    description: 'Students who audition or compete in the Talent League and Prize Pool events.',
    basis: 'Assumption: ~5% of partner-campus enrolment is active in performing arts.' },
  { id: 'SUPP', name: 'College societies & supporters', addressable: 30000, reachable: 20000,
    description: 'Cultural-society members, friends and college contingents who come to back a team.',
    basis: 'Assumption: ~2.4 society members/friends per performing-arts student.' },
  { id: 'PEER', name: 'Students from other colleges', addressable: 205000, reachable: 95000,
    description: 'Other students on the 40 partner campuses, reached through peers and creators.',
    basis: 'Partner-campus enrolment of ~2.48 lakh (8 sourced, 32 assumed) minus COMP and SUPP.' },
  { id: 'CRE', name: 'Campus creators', addressable: 240, reachable: 240,
    description: 'Recruited student creators and ambassadors (6 per partner campus).',
    basis: 'Plan: 6 creators x 40 campuses.' },
  { id: 'GEN', name: 'General festival audience', addressable: 800000, reachable: 330000,
    description: 'Students of non-partner colleges and young adults drawn by the headliner and carnival.',
    basis: 'Assumption. Bengaluru Urban has 1,106 colleges (AISHE 2021-22); city enrolment is not published at district level.' },
];

// Partner campuses. zone/distance are approximate, relative to an assumed host campus in South Bengaluru.
// enrolment: [value, 'sourced' | 'assumed'].
const C = (id, name, zone, km, enrol, basis = 'assumed', hub = 0) => ({ id, name, zone, km, enrol, basis, hub });
export const COLLEGES = [
  { id: 'HOST', name: 'Host campus (assumed)', zone: 'South', km: 0, enrol: 10000, basis: 'assumed', hub: 1, host: 1 },
  C('K01', 'PES University (RR Campus)', 'South', 4, 7700, 'sourced', 1),
  C('K02', 'BMS College of Engineering', 'South', 5, 6000, 'sourced', 1),
  C('K03', 'RV College of Engineering', 'West', 9, 5800, 'sourced', 1),
  C('K04', 'Jain University (Jayanagar)', 'South', 5, 21200, 'sourced', 1),
  C('K05', 'Dayananda Sagar College of Engineering', 'South', 4, 6000),
  C('K06', 'Bangalore Institute of Technology', 'South', 6, 4000),
  C('K07', 'National College, Jayanagar', 'South', 4, 2500),
  C('K08', 'NMKRV College for Women', 'South', 4, 2500),
  C('K09', 'Vijaya College', 'South', 5, 3000),
  C('K10', 'BNM Institute of Technology', 'South', 3, 2500),
  C('K11', 'JSS Academy of Technical Education', 'South', 7, 3500),
  C('K12', 'Christ University (Central Campus)', 'Central', 8, 30800, 'sourced', 1),
  C('K13', "St Joseph's University", 'Central', 9, 9800, 'sourced', 1),
  C('K14', 'Mount Carmel College', 'Central', 12, 5500, 'sourced', 1),
  C('K15', "St Joseph's College of Commerce", 'Central', 10, 3000),
  C('K16', 'Jyoti Nivas College', 'Central', 8, 4000),
  C('K17', 'UVCE', 'Central', 10, 3500),
  C('K18', "Bishop Cotton Women's Christian College", 'Central', 9, 2500),
  C('K19', 'Maharani Cluster University', 'Central', 10, 5000),
  C('K20', 'Seshadripuram College', 'Central', 12, 3500),
  C('K21', 'MES College, Malleswaram', 'Central', 14, 3500),
  C('K22', 'Ramaiah Institute of Technology', 'North', 16, 6000, 'assumed', 1),
  C('K23', 'Ramaiah University of Applied Sciences', 'North', 16, 5000),
  C('K24', 'BMS Institute of Technology', 'North', 26, 4000),
  C('K25', 'Nitte Meenakshi Institute of Technology', 'North', 27, 5000, 'assumed', 1),
  C('K26', 'REVA University', 'North', 30, 15000, 'assumed', 1),
  C('K27', 'Presidency University', 'North', 33, 12000),
  C('K28', 'Kristu Jayanti College', 'North', 22, 9000),
  C('K29', 'Sir M Visvesvaraya Institute of Technology', 'North', 32, 4000),
  C('K30', 'CMR Institute of Technology', 'East', 24, 5000, 'assumed', 1),
  C('K31', 'New Horizon College of Engineering', 'East', 20, 6000, 'assumed', 1),
  C('K32', 'Garden City University', 'East', 22, 5000),
  C('K33', 'MVJ College of Engineering', 'East', 28, 4000),
  C('K34', 'Cambridge Institute of Technology', 'East', 22, 4000),
  C('K35', 'The Oxford College of Engineering', 'East', 12, 4000),
  C('K36', 'Dr Ambedkar Institute of Technology', 'West', 10, 4500),
  C('K37', 'Bangalore University (Jnana Bharathi)', 'West', 9, 8500, 'sourced'),
  C('K38', 'SJB Institute of Technology', 'West', 14, 3500),
  C('K39', 'RNS Institute of Technology', 'West', 9, 4000),
  C('K40', 'Global Academy of Technology', 'West', 9, 3500),
];

// Campaign plan. mix rows: [segment, unique reach, base regs, base show, stretch regs, stretch show].
// arrive = share of a campaign's unique attendees who FIRST arrive on D1/D2/D3 (sums to 1).
// presence = share of its unique attendees present on each day (sums to days per attendee).
export const CAMPAIGNS = [
  {
    code: 'LEAGUE', name: 'Bangalore Campus Talent League', type: 'Campus Talent League', owner: 'T02',
    audience: 'Performers in 8 art forms, their societies and supporters',
    colleges: 'All 40 partner campuses · 12 qualifier hubs',
    start: '2026-12-07', end: '2027-02-28', budget: 900000, stretchBudget: 1150000, reach: 60000,
    mix: [['COMP', 6000, 2000, 0.86, 2700, 0.87], ['SUPP', 54000, 3900, 0.83, 5400, 0.84]],
    arrive: [0.50, 0.35, 0.15], presence: [0.50, 0.65, 0.45],
    notes: 'Online auditions (8 art forms) -> offline qualifiers at 12 hub campuses -> semis and finals at the fest. Every qualifying act is asked to bring a registered supporter group.',
  },
  {
    code: 'RELAY', name: 'Campus Creator Relay', type: 'Campus Creator Relay', owner: 'T06',
    audience: 'Students of other colleges, reached by their own campus creators',
    colleges: 'All 40 partner campuses · 6 creators each',
    start: '2026-12-14', end: '2027-02-28', budget: 360000, stretchBudget: 500000, reach: 110000,
    mix: [['PEER', 109760, 4600, 0.69, 6200, 0.74], ['CRE', 240, 240, 0.85, 320, 0.85]],
    arrive: [0.40, 0.25, 0.35], presence: [0.40, 0.45, 0.60],
    notes: 'Creators carry college-specific referral codes. Rewards are paid per VERIFIED attendee, not per registration.',
  },
  {
    code: 'HEAD', name: 'Demand-Backed Headliner', type: 'Headliner Promotion', owner: 'T03',
    audience: 'General youth audience and students of non-partner colleges',
    colleges: 'City-wide',
    start: '2027-01-11', end: '2027-02-28', budget: 2500000, stretchBudget: 2800000, reach: 330000,
    mix: [['GEN', 300000, 5000, 0.50, 6500, 0.58], ['PEER', 30000, 1000, 0.55, 1300, 0.62]],
    arrive: [0.10, 0.08, 0.82], presence: [0.10, 0.15, 0.95],
    notes: 'Artist vote -> pre-registration gate -> booking. Budget: artist fee 18L + arena production 5L + announcement promo 2L. Finale night, Day 3.',
  },
  {
    code: 'CARN', name: 'Festival Carnival Experience', type: 'Carnival', owner: 'T04',
    audience: 'Day visitors: gaming, VR, food and brand zones',
    colleges: 'City-wide, weighted to nearby campuses',
    start: '2027-01-18', end: '2027-02-28', budget: 400000, stretchBudget: 450000, reach: 60000,
    mix: [['GEN', 40000, 1000, 0.55, 1300, 0.58], ['PEER', 20000, 500, 0.60, 700, 0.62]],
    arrive: [0.55, 0.33, 0.12], presence: [0.55, 0.50, 0.25],
    notes: 'Zones are vendor- or brand-funded; the festival pays for layout, power and two anchor attractions. Job: fill Day 1 and Day 2, lengthen dwell.',
  },
  {
    code: 'PRIZE', name: 'Prize Pool Challenge', type: 'Prize Pool Challenge', owner: 'T05',
    audience: 'Top city-level bands, dance crews and cypher artists with their followings',
    colleges: 'Open entry · partner campuses prioritised',
    start: '2026-12-21', end: '2027-02-28', budget: 850000, stretchBudget: 850000, reach: 25000,
    mix: [['COMP', 2500, 500, 0.88, 600, 0.88], ['SUPP', 22500, 900, 0.82, 1200, 0.83]],
    arrive: [0.35, 0.55, 0.10], presence: [0.35, 0.80, 0.40],
    notes: 'Three open championships with headline prize money (8L pool, paid at the fest). 5L committed, 3L unlocks only if entries hit threshold.',
  },
  {
    code: 'BASE', name: 'Host Campus & Always-On', type: 'Other', owner: 'T07',
    audience: 'Host college students, on-spot registrations',
    colleges: 'Host campus',
    start: '2026-11-30', end: '2027-02-28', budget: 400000, stretchBudget: 450000, reach: 12000,
    mix: [['HOST', 9500, 6000, 0.80, 6800, 0.82], ['GEN', 2500, 500, 1.0, 600, 1.0]],
    arrive: [0.60, 0.22, 0.18], presence: [0.60, 0.70, 0.80],
    notes: 'Host-campus comms, pass confirmation and WhatsApp reminders, paid retargeting, gate scanning. On-spot registrations are logged here.',
  },
];

export function planTotals(c, stretch = false) {
  const regs = c.mix.reduce((s, m) => s + (stretch ? m[4] : m[2]), 0);
  const att = c.mix.reduce((s, m) => s + Math.round((stretch ? m[4] * m[5] : m[2] * m[3])), 0);
  return { regs, att, show: att / regs, budget: stretch ? c.stretchBudget : c.budget };
}

export function planSummary(stretch = false) {
  const rows = CAMPAIGNS.map(c => ({ code: c.code, name: c.name, ...planTotals(c, stretch), presence: c.presence, reach: c.reach }));
  const regs = rows.reduce((s, r) => s + r.regs, 0), att = rows.reduce((s, r) => s + r.att, 0);
  const budget = rows.reduce((s, r) => s + r.budget, 0);
  const days = FEST.days.map((d, i) => ({ ...d, demand: Math.round(rows.reduce((s, r) => s + r.att * r.presence[i], 0)) }));
  const demandFootfall = days.reduce((s, d) => s + d.demand, 0);
  const capTotal = FEST.days.reduce((s, d) => s + d.cap, 0);
  const admitted = days.reduce((s, d) => s + Math.min(d.demand, d.cap), 0);
  // If demand exceeds a day cap, unique attendees are scaled by the admitted share of footfall.
  const unique = Math.round(att * admitted / demandFootfall);
  return { rows, regs, attDemand: att, unique, budget, days, demandFootfall, admitted, capTotal, utilisation: admitted / capTotal };
}
