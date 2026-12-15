import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankCase, type V5Case } from '../../src/domain/v5/model';
import { buildPublicSummary, splitAddress, wibDate } from '../../src/domain/v5/publicSummary';

const base = (patch: Partial<V5Case> = {}): V5Case => ({
  ...blankCase({ id: 'c1', publicCode: 'IDN-TEST01', createdAt: '2026-12-06T16:30:00Z', createdBy: { kind: 'DEVICE', ref: 'd', personId: null }, mode: 'SINGLE', location: { latE6: -6251600, lonE6: 106713480, accuracyM: 8 }, captureTrust: 'LIVE_NONCE' }),
  state: 'TRIAGE',
  agencyId: 'dpupr-karawang',
  sizeBand: 'M',
  damageClass: 'POTHOLE',
  screening: { status: 'REAL', modelId: 'm', label: 'POTHOLE', score: 0.91 },
  addressLabel: 'Jalan Sunan Gunung Jati, Paninggilan, Tangerang',
  note: 'Hubungi saya di 0812-0000-0000',
  ...patch
});

const inspection = (verdict: 'CONFIRMED' | 'NOT_FOUND' | 'DIFFERENT_CLASS', cls: string | undefined) => ({
  inspectorPersonId: 'p', inspectorAccountId: 'a', dueAt: '2026-12-08T00:00:00Z', instructions: '',
  submittedAt: '2026-12-08T03:00:00Z', verdict, classConfirmed: cls, lengthMm: 1500, widthMm: 2000, areaCm2: 30000, areaStatus: 'MEASURED' as const
});

test('before inspection the AI names the damage and the source says so', () => {
  const s = buildPublicSummary(base());
  assert.equal(s.kind, 'IDENTIFIED');
  assert.equal(s.damageCode, 'POTHOLE');
  assert.equal(s.source, 'AI');
  assert.equal(s.severityLevel, 2);
  assert.equal(s.stage, 0);
  assert.deepEqual(s.address, { road: 'Jalan Sunan Gunung Jati', area: 'Paninggilan, Tangerang' });
  assert.equal(s.reportedOn, '2026-12-06', 'date only, in WIB (16:30Z is 23:30 WIB, still the 6th)');
});

test('the summary never carries the note, identity, exact coordinates or the AI score', () => {
  const text = JSON.stringify(buildPublicSummary(base()));
  for (const leak of ['0812', 'Hubungi', '6.2516', '106.7134', '0.91', 'personId', 'T16:30']) assert.ok(!text.includes(leak), leak);
});

test('AI found nothing: not identified, and the reason is the AI result', () => {
  const s = buildPublicSummary(base({ damageClass: null, screening: { status: 'REAL', modelId: 'm', label: null, score: null } }));
  assert.equal(s.kind, 'NOT_IDENTIFIED');
  assert.equal(s.aiStatus, 'NONE');
});

test('a referral (no connected agency) is marked so the page does not promise an inspection', () => {
  assert.equal(buildPublicSummary(base({ agencyId: null })).referral, true);
});

test('inspector submitted but not verified: source INSPECTOR, no verified date', () => {
  const s = buildPublicSummary(base({ state: 'INSPECTED', damageClass: 'ALLIGATOR_CRACK', inspection: inspection('DIFFERENT_CLASS', 'ALLIGATOR_CRACK') }));
  assert.equal(s.source, 'INSPECTOR');
  assert.equal(s.damageCode, 'ALLIGATOR_CRACK');
  assert.equal(s.changedFromAiCode, 'POTHOLE');
  assert.equal(s.inspection?.areaM2, 3);
  assert.equal(s.inspection?.lengthM, 1.5);
  assert.equal(s.inspection?.verifiedOn, null);
  assert.equal(s.stage, 1);
});

test('coordinator verified: source INSPECTOR_VERIFIED with the verification date', () => {
  const s = buildPublicSummary(base({ state: 'INSPECTION_VERIFIED', inspection: inspection('CONFIRMED', 'POTHOLE') }), [{ type: 'inspection.verified', server_received_at: '2026-12-09T02:00:00Z' }]);
  assert.equal(s.source, 'INSPECTOR_VERIFIED');
  assert.equal(s.inspection?.verifiedOn, '2026-12-09');
  assert.equal(s.changedFromAiCode, null);
});

test('inspector found nothing', () => {
  const s = buildPublicSummary(base({ state: 'INSPECTION_VERIFIED', inspection: { ...inspection('NOT_FOUND', undefined), areaCm2: 0 } }));
  assert.equal(s.kind, 'NOT_FOUND_BY_INSPECTOR');
  assert.equal(s.damageCode, null);
});

test('reinspection requested: back to the AI view until the new result arrives', () => {
  const s = buildPublicSummary(base({ state: 'INSPECTION_ASSIGNED', damageClass: 'ALLIGATOR_CRACK', inspection: inspection('DIFFERENT_CLASS', 'ALLIGATOR_CRACK') }));
  assert.equal(s.source, 'AI');
  assert.equal(s.damageCode, 'POTHOLE');
});

test('repair stages map to the Kawal steps', () => {
  assert.equal(buildPublicSummary(base({ state: 'IN_PROGRESS', inspection: inspection('CONFIRMED', 'POTHOLE') })).stage, 2);
  assert.equal(buildPublicSummary(base({ state: 'MONITORING', inspection: inspection('CONFIRMED', 'POTHOLE') })).stage, 3);
});

test('address falls back to the routed road name, and dates are WIB days', () => {
  assert.deepEqual(splitAddress(null, 'Jl. Raya Karawang'), { road: 'Jl. Raya Karawang', area: null });
  assert.equal(splitAddress('', null), null);
  assert.equal(wibDate('2026-12-06T17:30:00Z'), '2026-12-07');
});

test('server AI unavailable but the phone model named a class: both are shown, honestly', () => {
  const s = buildPublicSummary(base({ screening: { status: 'MODEL_UNAVAILABLE', modelId: null, label: null, score: null } }));
  assert.equal(s.kind, 'IDENTIFIED');
  assert.equal(s.aiStatus, 'UNAVAILABLE');
  assert.equal(s.deviceAiCode, 'POTHOLE');
});
