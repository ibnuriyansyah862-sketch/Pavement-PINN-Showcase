/**
 * Public damage summary for the track page (citizen view).
 *
 * Built only from structured fields: the damage class, the reporter's severity choice, the road-level
 * address, dates (no time of day) and the inspector's measurements. The reporter's free-text note,
 * identity, exact coordinates and AI confidence scores are never part of it.
 *
 * Who said what is always explicit (source), because the inspector's answer replaces the damage class
 * on SUBMIT_INSPECTION, one step before the coordinator verifies it.
 */
import type { V5Case, V5State } from './model';

export type SummarySource = 'AI' | 'INSPECTOR' | 'INSPECTOR_VERIFIED';
export type SummaryKind = 'IDENTIFIED' | 'NOT_IDENTIFIED' | 'NOT_FOUND_BY_INSPECTOR';
export type AiStatus = 'FOUND' | 'NONE' | 'UNAVAILABLE' | 'NOT_RECORDED';

export interface PublicDamageSummary {
  kind: SummaryKind;
  damageCode: string | null;
  source: SummarySource;
  aiStatus: AiStatus;
  aiCode: string | null;
  /** Class the reporter's phone model suggested when the server's own check named none. */
  deviceAiCode: string | null;
  /** Set when the inspector's class differs from what the AI suggested. */
  changedFromAiCode: string | null;
  /** 1 Ringan, 2 Sedang, 3 Parah: the reporter's choice when reporting (prefilled by the AI). */
  severityLevel: 1 | 2 | 3 | null;
  inspection: { lengthM: number | null; widthM: number | null; areaM2: number | null; measured: boolean; submittedOn: string | null; verifiedOn: string | null } | null;
  address: { road: string; area: string | null } | null;
  reportedOn: string;
  hazard: boolean;
  /** Same four steps as the Kawal page: 0 Diterima, 1 Diperiksa, 2 Dikerjakan, 3 Selesai. */
  stage: 0 | 1 | 2 | 3;
  /** No connected agency: nobody inspects this report inside the app. */
  referral: boolean;
}

const VERIFIED_STATES: readonly V5State[] = ['INSPECTION_VERIFIED', 'PLAN_PROPOSED', 'PLAN_APPROVED', 'WORK_ORDERED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'WORK_VERIFIED', 'REPAIRED_TEMPORARY', 'MONITORING', 'REOPENED', 'CLOSED'];

export function stageOf(state: string | null): 0 | 1 | 2 | 3 {
  if (!state) return 0;
  if (['MONITORING', 'CLOSED', 'REPAIRED_TEMPORARY'].includes(state)) return 3;
  if (['PLAN_APPROVED', 'WORK_ORDERED', 'IN_PROGRESS', 'WORK_SUBMITTED', 'WORK_VERIFIED'].includes(state)) return 2;
  if (['INSPECTION_ASSIGNED', 'INSPECTED', 'INSPECTION_VERIFIED', 'PLAN_PROPOSED'].includes(state)) return 1;
  return 0;
}

const SEVERITY_LEVEL: Record<string, 1 | 2 | 3> = { S: 1, T1: 1, M: 2, T2: 2, L: 3, T3: 3 };

/** Date only, in WIB: no time of day, which together with a place could trace a reporter's movements. */
export const wibDate = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t + 7 * 3_600_000).toISOString().slice(0, 10);
};

/** Road-level address: first part is the road, the rest the area and city. Never a house number. */
export function splitAddress(label: string | null | undefined, fallbackRoad: string | null | undefined): PublicDamageSummary['address'] {
  const parts = (label ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length > 0) return { road: parts[0], area: parts.slice(1).join(', ') || null };
  return fallbackRoad ? { road: fallbackRoad, area: null } : null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildPublicSummary(c: V5Case, events: { type: string; server_received_at: string }[] = []): PublicDamageSummary {
  const screening = c.screening;
  const aiCode = screening?.status === 'REAL' || screening?.status === 'DEMO' ? screening.label ?? null : null;
  const aiStatus: AiStatus = !screening ? 'NOT_RECORDED' : screening.status === 'MODEL_UNAVAILABLE' ? 'UNAVAILABLE' : aiCode ? 'FOUND' : 'NONE';

  const insp = c.inspection;
  const inspected = Boolean(insp?.submittedAt && insp.verdict) && c.state !== 'INSPECTION_ASSIGNED';
  const verified = inspected && c.state !== null && VERIFIED_STATES.includes(c.state);
  const lastVerified = [...events].reverse().find((e) => e.type === 'inspection.verified');

  let kind: SummaryKind;
  let damageCode: string | null;
  let source: SummarySource;
  let changedFromAiCode: string | null = null;
  if (inspected) {
    source = verified ? 'INSPECTOR_VERIFIED' : 'INSPECTOR';
    if (insp!.verdict === 'NOT_FOUND') {
      kind = 'NOT_FOUND_BY_INSPECTOR';
      damageCode = null;
    } else {
      damageCode = insp!.classConfirmed ?? c.damageClass ?? null;
      kind = damageCode ? 'IDENTIFIED' : 'NOT_IDENTIFIED';
      const before = aiCode ?? null;
      if (before && damageCode && before !== damageCode) changedFromAiCode = before;
    }
  } else {
    source = 'AI';
    // Before an inspection the class is the AI's: the server's own detection first, else the code the
    // reporter's device model suggested (sent as classGuess only when the model named one).
    damageCode = aiCode ?? c.damageClass ?? null;
    kind = damageCode ? 'IDENTIFIED' : 'NOT_IDENTIFIED';
  }

  const measured = insp?.areaStatus === 'MEASURED';
  const deviceAiCode = !aiCode && !inspected && c.damageClass ? c.damageClass : null;
  return {
    kind,
    damageCode,
    source,
    aiStatus,
    aiCode,
    deviceAiCode,
    changedFromAiCode,
    severityLevel: c.sizeBand ? SEVERITY_LEVEL[c.sizeBand] ?? null : null,
    inspection: inspected && insp!.verdict !== 'NOT_FOUND'
      ? {
          lengthM: typeof insp!.lengthMm === 'number' ? round1(insp!.lengthMm / 1000) : null,
          widthM: typeof insp!.widthMm === 'number' ? round1(insp!.widthMm / 1000) : null,
          areaM2: typeof insp!.areaCm2 === 'number' ? round1(insp!.areaCm2 / 10_000) : null,
          measured,
          submittedOn: wibDate(insp!.submittedAt),
          verifiedOn: verified ? wibDate(lastVerified?.server_received_at) : null
        }
      : inspected
        ? { lengthM: null, widthM: null, areaM2: null, measured: false, submittedOn: wibDate(insp!.submittedAt), verifiedOn: verified ? wibDate(lastVerified?.server_received_at) : null }
        : null,
    address: splitAddress(c.addressLabel, c.routing?.segmentName ?? null),
    reportedOn: wibDate(c.createdAt) ?? c.createdAt.slice(0, 10),
    hazard: c.hazard,
    stage: stageOf(c.state),
    referral: !c.agencyId
  };
}
