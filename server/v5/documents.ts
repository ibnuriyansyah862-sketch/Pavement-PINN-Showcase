/**
 * Independent Repair Audit Report (07 §11). The view model is built only from the case record and
 * the event log up to a checkpoint, rendered with escaped values, printed by headless Chromium.
 * Same snapshot and template give the same bytes: Chromium's clock in the PDF is replaced with the
 * snapshot time. No government kop or emblem exists anywhere in this path.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import type { V5Case } from '../../src/domain/v5/model';
import { V5_STATE_LABELS } from '../../src/domain/v5/model';
import { bannedWordsIn } from '../../src/domain/v5/wording';
import { normalizeBasePath } from '../../src/constants/deployment';
import { INPUT_NO_MARKER_LABEL, sizeDisplayKind } from '../../src/domain/v5/measurementLabel';
import type { ChainEvent } from './chain';
import { readReferenceText } from '../runtime/referenceData';

const ROOT = process.cwd();
const TEMPLATE_REL = 'v5/templates/audit_report_independent.html';
const FONTS = path.join(ROOT, 'public', 'fonts');

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const STATUS_ID: Record<string, { label: string; cls: string }> = {
  MEASURED: { label: 'TERUKUR', cls: 'measured' },
  OFFICIAL: { label: 'RESMI', cls: 'official' },
  INPUT: { label: 'MASUKAN', cls: 'input' },
  ASSUMED: { label: 'ASUMSI', cls: 'assumed' },
  AI_ESTIMATE: { label: 'PERKIRAAN AI', cls: 'ai' },
  INPUT_NO_MARKER: { label: INPUT_NO_MARKER_LABEL, cls: 'input' },
  TODO_VERIFY: { label: 'PERLU VERIFIKASI', cls: 'assumed' },
  COMPUTED: { label: 'DIHITUNG', cls: 'input' }
};
const statusChip = (s: string) => `<span class="status status-${STATUS_ID[s]?.cls ?? 'input'}">${esc(STATUS_ID[s]?.label ?? s)}</span>`;

/** Indonesian label of every case-level event type, so the chronology never prints a raw code. */
export const EVENT_STEP_ID: Record<string, string> = {
  'case.idempotency_response_saved': 'Jawaban pengiriman disimpan (kirim ulang tidak membuat kasus ganda)',
  'case.risk_assessed': 'Penilaian awal sinyal laporan untuk petugas',
  'case.risk_reassessed': 'Penilaian sinyal laporan diperbarui',
  'case.fraud_review': 'Tinjauan laporan oleh petugas dicatat',
  'case.internal_note': 'Catatan internal petugas',
  'case.merged': 'Digabung dengan laporan lain',
  'case.referred': 'Diteruskan ke kanal resmi',
  'case.deleted': 'Data kasus dihapus',
  'correction.recorded': 'Koreksi data dicatat',
  'cost.compared': 'Estimasi dibandingkan dengan nilai yang dilaporkan',
  'cost.submitted_compared': 'Nilai yang dikirim dibandingkan dengan estimasi',
  'escalation.reached': 'Tahap tindak lanjut berikutnya tercapai',
  'evidence.original_accessed': 'Foto asli dibuka petugas berwenang',
  'inspection.reinspection_requested': 'Inspeksi ulang diminta',
  'location.claim_recorded': 'Lokasi dari perangkat dicatat',
  'location.shadow_assessed': 'Sinyal lokasi dinilai untuk petugas (tidak menolak laporan)',
  'location_integrity.assessment_created': 'Pemeriksaan lokasi dibuat',
  'location_integrity.challenge_issued': 'Warga diminta memeriksa ulang lokasi',
  'location_integrity.recheck_completed': 'Pemeriksaan ulang lokasi selesai',
  'location_integrity.response_recorded': 'Penjelasan warga dicatat',
  'location_integrity.reviewer_action': 'Tindak lanjut pemeriksa lokasi dicatat',
  'routing.inbox': 'Masuk kotak masuk instansi',
  'routing.ownership_confirmed': 'Kewenangan ruas dikonfirmasi',
  'routing.card_updated': 'Data kewenangan ruas diperbarui',
  'access.guest_code_issued': 'Kode akses pelaksana diterbitkan',
  'work.declared': 'Volume dan biaya dilaporkan pelaksana',
  'ai.suggestion_decided': 'Saran AI diputuskan petugas',
  'case.submitted': 'Laporan warga diterima',
  'case.screening_started': 'Penyaringan otomatis dimulai',
  'case.screened': 'Penyaringan dan penentuan kewenangan selesai',
  'case.duplicate_suggested': 'Usulan duplikat dicatat',
  'case.accepted': 'Diterima instansi',
  'case.transfer_requested': 'Permintaan pengalihan kewenangan',
  'case.transfer_confirmed': 'Pengalihan kewenangan dikonfirmasi',
  'case.pending_set': 'Alasan penundaan dicatat',
  'case.hazard_marked': 'Rambu sementara dicatat',
  'inspection.assigned': 'Inspeksi ditugaskan',
  'inspection.submitted': 'Hasil inspeksi lapangan',
  'inspection.verified': 'Hasil inspeksi diperiksa',
  'cost.estimated': 'Estimasi biaya wajar dihitung',
  'pinn.run': 'Rentang umur dihitung',
  'plan.proposed': 'Usulan penanganan disusun',
  'plan.approved': 'Penanganan disetujui',
  'plan.returned': 'Usulan dikembalikan',
  'work_order.issued': 'Perintah kerja internal diterbitkan',
  'work.started': 'Pekerjaan dimulai',
  'work.stage_evidence': 'Bukti tahap pekerjaan',
  'work.submitted': 'Bukti pekerjaan lengkap dikirim',
  'work.rejected': 'Pekerjaan perlu diulang',
  'work.verified': 'Hasil diperiksa pengawas',
  'work.accepted': 'Pekerjaan diterima; pemantauan dijadwalkan',
  'follow_up.recorded': 'Pemantauan lanjutan dicatat',
  'follow_up.scheduled': 'Pemantauan lanjutan dijadwalkan',
  'flag.created': 'Catatan indikasi dibuat',
  'response.added': 'Tanggapan pihak terkait',
  'case.reopened': 'Kasus dibuka kembali',
  'case.closed': 'Kasus ditutup',
  'document.issued': 'Dokumen diterbitkan'
};

const ROLE_ID: Record<string, string> = {
  CITIZEN: 'Warga', FIELD_INSPECTOR: 'Petugas Inspeksi', COORDINATOR: 'Koordinator Pemeliharaan', APPROVER: 'Pejabat Penyetuju', REPAIR_CREW: 'Pelaksana Perbaikan', SUPERVISOR: 'Pengawas Pekerjaan', AUDITOR: 'Auditor', AGENCY_HEAD: 'Pimpinan Instansi', ADMIN: 'Admin Wilayah', SYSTEM: 'Sistem'
};

const wib = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().replace('T', ' ').slice(0, 16) + ' WIB';
const rupiah = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `Rp${Math.round(n).toLocaleString('id-ID')}`);
const num = (n: number, digits = 2) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });

export interface DocSnapshot {
  chainId: string;
  firstSeq: number;
  lastSeq: number;
  root: string;
  period: string;
  time: string;
}

export interface RenderInput {
  docId: string;
  version: number;
  supersedes: string | null;
  c: V5Case;
  events: ChainEvent[];
  evidenceHashes: { label: string; sha256Public: string; sha256Enc: string | null }[];
  snapshot: DocSnapshot;
  verifyUrl: string;
  authorityAddress: string;
  authorityContact: string;
  /** Key id and SPKI SHA-256 fingerprint of the log signing key. */
  signingKey?: { keyId: string; fingerprintSha256: string } | null;
  /** Public timestamp anchor of the checkpoint (OpenTimestamps), when switched on. */
  anchorStatus?: string | null;
}

function measurementRows(c: V5Case): string {
  const i = c.inspection;
  const rows: string[] = [];
  const row = (name: string, value: string, unc: string, method: string, status: string) => rows.push(`<tr><td>${esc(name)}</td><td class="num">${esc(value)}</td><td class="num">${esc(unc)}</td><td>${esc(method)}</td><td>${statusChip(status)}</td></tr>`);
  if (i?.lengthMm && i?.widthMm) {
    const method = i.areaStatus === 'MEASURED' ? 'Kartu penanda + ketikan petugas' : 'Ketikan petugas, tanpa kartu penanda';
    // Typed without a marker card = the inspector's input, never shown as an AI estimate.
    const status = sizeDisplayKind(i.areaStatus);
    row('Panjang kerusakan', `${num(i.lengthMm / 1000)} m`, 'belum diukur', method, status);
    row('Lebar kerusakan', `${num(i.widthMm / 1000)} m`, 'belum diukur', method, status);
    row('Luas kerusakan', `${num((i.areaCm2 ?? 0) / 10000, 3)} m²`, 'belum diukur', method, status);
  }
  if (i?.depthMmTyped) row('Kedalaman terdalam', `${i.depthMmTyped} mm`, 'belum diukur', 'Mistar perata + penggaris, foto bukti', 'MEASURED');
  if (c.trace) row('Panjang jejak GPS', `${num(c.trace.lengthM, 1)} m`, 'mengikuti akurasi GPS', `Jejak GPS, kualitas ${c.trace.quality}`, 'MEASURED');
  if (c.declared?.thicknessMm) row('Tebal lepas dideklarasikan', `${c.declared.thicknessMm} mm`, 'belum diukur', 'Ketikan pelaksana', 'INPUT');
  return rows.join('') || '<tr><td colspan="5">Belum ada pengukuran lapangan.</td></tr>';
}

function costRows(c: V5Case): string {
  const run = c.costRun;
  if (!run) return c.plan?.category === 'TEMPORARY'
    ? '<tr><td colspan="6">Rencana sementara (TEMPORARY) disetujui tanpa estimasi biaya.</td></tr>'
    : '<tr><td colspan="6">Estimasi biaya belum dihitung.</td></tr>';
  const range = (t: { low: number; high: number } | null) => (t ? `${rupiah(t.low)} – ${rupiah(t.high)}` : '–');
  return run.lines.map((l: { id: string; item: string; idr: { low: number; high: number } | null; status: string; sourceToFetch?: string }) => `<tr><td>${esc(l.item)}</td><td class="num">${l.id === 'hotmix' ? esc(num(run.quantity.tons.mid, 3)) : '–'}</td><td>${l.id === 'hotmix' ? 'ton' : '–'}</td><td class="num">–</td><td class="num">${esc(l.idr ? range(l.idr) : 'tidak dihitung')}</td><td>${statusChip(l.status)} ${esc(l.sourceToFetch ?? '')}</td></tr>`).join('');
}

function indicationItems(c: V5Case): string {
  const items = c.flags.filter((f) => f.state !== 'WITHDRAWN').map((f) => `<li>${esc(f.text)}${f.note ? ` <span class="muted">(${esc(f.note)})</span>` : ''}</li>`);
  return items.join('') || '<li>Belum ada catatan indikasi pada kasus ini.</li>';
}

function responseItems(events: ChainEvent[]): string {
  const items = events.filter((e) => e.type === 'response.added').map((e) => `<li>${esc(ROLE_ID[e.actor.role] ?? e.actor.role)}, ${esc(wib(e.server_received_at))}: ${esc(e.payload.text)}</li>`);
  return items.join('') || '<li>Belum ada tanggapan yang tercatat.</li>';
}

const CAPTURE_TRUST_ID: Record<string, string> = {
  LIVE_NONCE: 'Diambil langsung di aplikasi dengan kode sekali pakai dari server',
  POOL_NONCE: 'Diambil di aplikasi dengan kode cadangan (sinyal lemah)',
  OFFLINE_UNVERIFIED_TIME: 'Diambil luring; waktu pengambilan belum terverifikasi'
};

/** Neutral facts about how the evidence was captured. No risk score and no fraud wording here. */
function evidenceQualityBlock(c: V5Case): string {
  const kinds = c.evidence.reduce<Record<string, number>>((acc, e) => { acc[e.captureTrust] = (acc[e.captureTrust] ?? 0) + 1; return acc; }, {});
  const trustLines = Object.entries(kinds).map(([k, n]) => `${n} × ${CAPTURE_TRUST_ID[k] ?? k}`).join('; ') || 'Tidak ada bukti foto';
  const samples = c.locationSamples?.samples?.length ?? 0;
  const source = c.locationIntegrity?.source === 'device_gps' ? 'GPS perangkat (melalui browser)' : c.locationIntegrity?.source ? String(c.locationIntegrity.source) : 'Tidak tercatat';
  const screening = c.screening
    ? c.screening.status === 'REAL'
      ? `${c.screening.label ?? 'kerusakan'} (skor model ${num((c.screening.score ?? 0) * 100, 0)}%, model ${c.screening.modelId ?? '–'}) ${statusChip('AI_ESTIMATE')}`
      : c.screening.status === 'MODEL_UNAVAILABLE' ? 'Model deteksi tidak tersedia saat laporan masuk; diperiksa manual' : 'Mode demo'
    : 'Belum disaring';
  const rows: [string, string][] = [
    ['Cara pengambilan foto', esc(trustLines)],
    ['Sumber lokasi', esc(source)],
    ['Akurasi lokasi dilaporkan perangkat', `± ${esc(num(c.location.accuracyM, 0))} m ${statusChip('INPUT')}`],
    ['Jumlah sampel lokasi dalam satu sesi', samples ? `${samples} sampel` : 'Satu titik (tanpa riwayat sampel)'],
    ['Saksi tambahan (laporan serupa)', String(c.witnesses ?? 0)],
    ['Penyaringan otomatis foto', screening]
  ];
  return `<table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table><p class="muted">Lokasi dari browser adalah klaim perangkat dan tidak membuktikan posisi fisik. Kualitas bukti di atas membantu petugas menentukan perlu tidaknya pemeriksaan lapangan.</p>`;
}

export function buildPlaceholders(input: RenderInput, qrDataUrl: string): Record<string, string> {
  const { c, events, snapshot, docId, version, supersedes, verifyUrl } = input;
  const routing = c.routing;
  const run = c.costRun;
  const cmp = run?.comparison;
  const pinn = c.pinnRun;
  const wo = c.workOrder;
  const roadName = routing?.segmentName || 'Ruas belum teridentifikasi';
  const timeline = events
    .map((e) => `<tr><td>${esc(wib(e.server_received_at))}</td><td>${esc(EVENT_STEP_ID[e.type] ?? e.type)}</td><td>${esc(ROLE_ID[e.actor.role] ?? e.actor.role)}</td><td>${e.refs.evidence_sha256.length || '–'}</td></tr>`)
    .join('');
  const contract = wo
    ? `<table class="data"><tr><th style="width:34%">Jenis pekerjaan</th><td>${esc(wo.type)}${wo.packageId ? ` · paket ${esc(wo.packageId)}` : ''}</td></tr><tr><th>Tanggal serah terima pertama (PHO)</th><td>${wo.phoDate ? `${esc(wib(wo.phoDate))} ${statusChip('INPUT')}` : 'Tidak berlaku atau belum dicatat'}</td></tr><tr><th>Masa pemeliharaan</th><td>${wo.maintenanceMonths ? `${wo.maintenanceMonths} bulan ${statusChip('INPUT')}` : 'Belum dicatat'}</td></tr></table>`
    : '<p>Belum ada perintah kerja internal pada kasus ini.</p>';
  const followUps = c.followUps.map((f) => `<tr><td>${esc(f.milestone)}</td><td>${f.dueAt ? esc(wib(f.dueAt)) : 'Menunggu hujan lebat pertama'}</td><td>${esc(f.result ?? 'Belum')}</td></tr>`).join('');
  const durability = `<table class="data"><tr><th style="width:34%">Rentang umur perkiraan</th><td>${pinn?.lifeMonths ? `${esc(num(pinn.lifeMonths.p10, 1))}–${esc(num(pinn.lifeMonths.p90, 1))} bulan (median ${esc(num(pinn.lifeMonths.p50, 1))}) ${statusChip('AI_ESTIMATE')}, lalu lintas ${statusChip('INPUT')}, struktur ${statusChip('ASSUMED')}` : 'Tidak dihitung'}</td></tr></table><h3>Jadwal pemantauan</h3><table class="data"><thead><tr><th>Tahap</th><th>Jatuh tempo</th><th>Hasil</th></tr></thead><tbody>${followUps || '<tr><td colspan="3">Belum terjadwal.</td></tr>'}</tbody></table>`;
  const recs = ['Direkomendasikan uji inti (core drill) untuk memeriksa tebal lapisan dan kepadatan (persyaratan ≥ 98% sesuai spesifikasi yang berlaku).', 'Instansi berwenang dimohon memverifikasi data lapangan di lokasi.'];

  return {
    doc_id: esc(docId),
    doc_version: String(version),
    supersedes_line: supersedes ? `Menggantikan versi ${esc(supersedes)}` : '',
    case_id: esc(c.id),
    public_code: esc(c.publicCode),
    issued_at_wib: esc(wib(snapshot.time)),
    road_name: esc(roadName),
    segment_id: esc(routing?.segmentId ?? 'tidak ada'),
    road_status: esc(routing?.roadStatus ?? 'Belum diketahui'),
    status_basis: esc(routing?.basis ?? 'Belum diketahui'),
    routing_confidence: esc({ HIGH: 'TINGGI', MEDIUM: 'SEDANG', LOW: 'RENDAH' }[routing?.confidence ?? 'LOW']),
    sta_or_coordinates: esc(`${(c.location.latE6 / 1e6).toFixed(5)}, ${(c.location.lonE6 / 1e6).toFixed(5)}`),
    authority_name: esc(routing?.officeName ?? routing?.authorityName ?? 'Belum ditentukan'),
    authority_address: esc(input.authorityAddress),
    authority_contact: esc(input.authorityContact),
    authority_level: esc(routing?.authorityLevel ?? '–'),
    timeline,
    measurement_table: measurementRows(c),
    cost_table: costRows(c),
    cost_summary: esc(run?.fairCostIdr ? `${rupiah(run.fairCostIdr.low)} – ${rupiah(run.fairCostIdr.high)} (tengah ${rupiah(run.fairCostIdr.mid)}). Indikatif: koefisien AHSP resmi belum dimuat; tidak termasuk ${run.completeness.excluded.join(', ')}.` : c.plan?.category === 'TEMPORARY' ? 'Rencana sementara, tanpa estimasi biaya' : 'Tidak dihitung'),
    reported_spend: cmp ? `${esc(rupiah(cmp.reportedSpendIdr))} ${statusChip('INPUT')}` : 'Belum ada nilai yang dilaporkan',
    cost_diff_line: esc(cmp ? `Estimasi biaya wajar berbeda ${Math.abs(cmp.diffPct)}% dari nilai yang dilaporkan: ${cmp.label_id} (bukan temuan audit).` : '–'),
    contract_stage_block: contract,
    durability_block: durability,
    indication_list: indicationItems(c),
    recommendation_list: recs.map((r) => `<li>${esc(r)}</li>`).join(''),
    response_list: responseItems(events),
    evidence_hashes: input.evidenceHashes.map((e) => `<tr><td>${esc(e.label)}</td><td class="mono">${esc(e.sha256Public)}</td><td class="mono">${esc(e.sha256Enc ?? '–')}</td></tr>`).join('') || '<tr><td colspan="3">Tidak ada bukti foto.</td></tr>',
    snapshot_root: esc(snapshot.root),
    snapshot_range: esc(`#${snapshot.firstSeq}–#${snapshot.lastSeq} (rantai ${snapshot.chainId})`),
    checkpoint_period: esc(snapshot.period),
    ots_status: esc(input.anchorStatus ?? 'Belum dijangkarkan; OpenTimestamps belum diaktifkan'),
    signing_key_line: esc(input.signingKey ? `${input.signingKey.keyId} · SHA-256 ${input.signingKey.fingerprintSha256}` : 'tidak tersedia'),
    evidence_quality_block: evidenceQualityBlock(c),
    verify_qr: `<img src="${qrDataUrl}" alt="Kode QR verifikasi integritas" width="120" height="120">`,
    verify_url: esc(verifyUrl),
    ai_assist_line: esc('Deteksi kerusakan dan rentang umur dihitung model AI dan diberi label. Tidak ada keputusan yang diambil oleh AI. Laporan ini belum ditandatangani secara elektronik; keaslian dapat diperiksa melalui kode QR.'),
    demo_watermark: '',
    operator_entity: esc('Tim PAVEMENT-PINN (badan hukum: belum ditetapkan)'),
    operator_address: esc('Alamat operator: belum ditetapkan'),
    operator_website: esc(new URL(verifyUrl).host)
  };
}

export function renderTemplate(values: Record<string, string>, templateRel: string = TEMPLATE_REL): string {
  const raw = readReferenceText(templateRel);
  if (raw === null) throw new Error(`Report template ${templateRel} is not installed`);
  const template = raw.replace(/<!--[\s\S]*?-->/g, '');
  const missing = new Set<string>();
  const html = template.replace(/\{\{([a-z_]+)\}\}/g, (_m, name: string) => {
    if (!(name in values)) missing.add(name);
    return values[name] ?? '';
  });
  if (missing.size > 0) throw new Error(`Unknown template placeholders: ${[...missing].join(', ')}`);
  return html.replace(/url\("fonts\//g, `url("file:///${FONTS.replace(/\\/g, '/')}/`);
}

/** Text of a rendered report, for the banned-word and no-kop checks. */
export function reportProblems(html: string): string[] {
  const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  // The legal disclaimer names these terms only to deny them, in the wording library's own sentence.
  const scrubbed = text
    .replace(/bukan merupakan kesimpulan audit, penilaian kerugian negara/g, '')
    .replace(/bukan temuan audit dan bukan penilaian kerugian negara/g, '');
  return bannedWordsIn(scrubbed);
}

const PDF_DATE = /\/(CreationDate|ModDate) \(D:[0-9]{14}[^)]*\)/g;

/** Replaces Chromium's clock with the snapshot time, same length, so bytes repeat (IN-3). */
export function normalizePdf(pdf: Buffer, snapshotTime: string): Buffer {
  const stamp = snapshotTime.replace(/[-:T]/g, '').slice(0, 14);
  const text = pdf.toString('latin1').replace(PDF_DATE, (m, field: string) => {
    const date = `/${field} (D:${stamp}`;
    const close = m.length - date.length - 1;
    return `${date}${"+00'00'".slice(0, Math.max(0, close)).padEnd(Math.max(0, close), ' ')})`;
  });
  return Buffer.from(text, 'latin1');
}

export async function htmlToPdf(html: string, workDir: string, snapshotTime: string): Promise<Buffer> {
  const { chromium } = await import('playwright-core');
  fs.mkdirSync(workDir, { recursive: true });
  const file = path.join(workDir, `render-${createHash('sha256').update(html).digest('hex').slice(0, 12)}.html`);
  fs.writeFileSync(file, html);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {})
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.resolve(file)).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, tagged: false });
    return normalizePdf(Buffer.from(pdf), snapshotTime);
  } finally {
    await browser.close();
    fs.rmSync(file, { force: true });
  }
}

/**
 * Absolute link printed in the PDF and its QR code. The SPA lives under the deployment base path
 * (VITE_BASE_PATH, default /PavementPinn/), so the link must include it or it opens a 404 page.
 * PUBLIC_URL is an origin (.env.example), never a path.
 */
export const documentVerifyUrl = (origin: string, docId: string, basePath = normalizeBasePath(process.env.VITE_BASE_PATH)) =>
  `${origin.replace(/\/+$/, '')}${basePath}v/${encodeURIComponent(docId)}`;

export const qrFor = (url: string) => QRCode.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: 'M' });

export const stateLabel = (c: V5Case) => (c.state ? V5_STATE_LABELS[c.state].en : 'New');

// ---- Citizen complaint draft (C-9) ------------------------------------------------------------
export const COMPLAINT_TEMPLATE_REL = 'v5/templates/complaint_draft.html';

/** Public track page of a report, printed in the complaint letter and its QR code. */
export const trackPageUrl = (origin: string, publicCode: string, basePath = normalizeBasePath(process.env.VITE_BASE_PATH)) =>
  `${origin.replace(/\/+$/, '')}${basePath}lacak/${encodeURIComponent(publicCode)}/`;

const LETTER_DATE = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });

const DAMAGE_ID: Record<string, string> = {
  POTHOLE: 'Lubang', ALLIGATOR: 'Retak buaya', ALLIGATOR_CRACK: 'Retak buaya', BLOCK_CRACK: 'Retak blok',
  LONG_CRACK: 'Retak memanjang', LONGITUDINAL_CRACK: 'Retak memanjang', TRANS_CRACK: 'Retak melintang', TRANSVERSE_CRACK: 'Retak melintang',
  EDGE_CRACK: 'Retak tepi', EDGE_BREAK: 'Tepi jalan rusak', RUTTING_DEPRESSION: 'Amblas / alur', RAVELLING: 'Permukaan terkelupas',
  PATCH_FAILURE: 'Tambalan rusak', SEVERE_BREAKUP: 'Rusak berat', OTHER_ROAD_DAMAGE: 'Kerusakan jalan lainnya'
};

const SEVERITY_ID: Record<string, string> = { S: 'Ringan', T1: 'Ringan', M: 'Sedang', T2: 'Sedang', L: 'Parah', T3: 'Parah' };

/** City for the letter's place line: the last part of the road-level address, when there is one. */
const placeOf = (address: string | null | undefined) => {
  const parts = (address ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : null;
};

/** What the automatic photo check recorded, in neutral words. Never presented as a verdict. */
function screeningLine(c: V5Case): string {
  const s = c.screening;
  if (!s) return 'Tidak tercatat';
  if (s.status === 'MODEL_UNAVAILABLE') return 'Pemeriksaan otomatis tidak tersedia saat laporan dikirim';
  const score = typeof s.score === 'number' ? ` (keyakinan model ${Math.round(s.score * 100)}%)` : '';
  const demo = s.status === 'DEMO' ? ' [mode demo]' : '';
  return `${s.label ?? 'Tanpa label'}${score}${demo}`;
}

export interface ComplaintInput {
  c: V5Case;
  daysWaiting: number;
  timeline: { label: string; at: string; role: string }[];
  trackUrl: string;
  now: string;
  /** Recipient office as routed; null address when the directory has no verified one. */
  office: { name: string | null; address: string | null };
  /** Public, already-blurred evidence photo as a data: URL, or null when the report has none. */
  photoDataUrl: string | null;
}

export function buildComplaintPlaceholders(input: ComplaintInput, qrDataUrl: string): Record<string, string> {
  const { c, daysWaiting, timeline, trackUrl, now, office, photoDataUrl } = input;
  const referral = !c.agencyId || !office.name || /referral/i.test(office.name);
  const recipient = referral
    ? '<strong>Pengelola SP4N-LAPOR!</strong><br>c.q. Instansi penyelenggara jalan yang berwenang'
    : `<strong>${esc(office.name)}</strong>${office.address ? `<br>${esc(office.address)}` : ''}`;
  const items = timeline.map((t) => `<tr><td>${esc(wib(t.at))}</td><td>${esc(t.label)}</td><td>${esc(ROLE_ID[t.role] ?? 'Petugas')}</td></tr>`);
  return {
    public_code: esc(c.publicCode),
    letter_date: esc(LETTER_DATE.format(new Date(now))),
    generated_at: esc(wib(now)),
    recipient_block: recipient,
    letter_place: esc(placeOf(c.addressLabel) ?? 'Dibuat secara elektronik'),
    report_date: esc(wib(c.createdAt)),
    address: esc(c.addressLabel || c.routing?.segmentName || 'Alamat belum diketahui; lihat titik lokasi'),
    severity: esc(c.sizeBand ? SEVERITY_ID[c.sizeBand] ?? c.sizeBand : 'Belum ditentukan'),
    summary: esc(c.note?.trim() || 'Tidak ada uraian tambahan dari pelapor.'),
    location: esc(`${(c.location.latE6 / 1e6).toFixed(5)}, ${(c.location.lonE6 / 1e6).toFixed(5)}`),
    accuracy: esc(Math.round(c.location.accuracyM)),
    segment_name: esc(c.routing?.segmentName ?? 'Belum diketahui'),
    office_name: esc(office.name ?? '-'),
    damage_class: esc(c.damageClass ? DAMAGE_ID[c.damageClass] ?? c.damageClass : 'Dipilih pelapor tanpa kode model'),
    screening: esc(screeningLine(c)),
    state_label: esc(c.state ? V5_STATE_LABELS[c.state].id : '-'),
    days_waiting: esc(daysWaiting),
    timeline_rows: items.length > 0 ? items.join('') : '<tr><td colspan="3">Belum ada peristiwa tercatat.</td></tr>',
    photo_block: photoDataUrl
      ? `<figure class="photo"><img src="${photoDataUrl}" alt=""><figcaption>Foto laporan ${esc(c.publicCode)}. Wajah disamarkan otomatis sebelum disimpan; foto asli tidak disertakan.</figcaption></figure>`
      : '<p class="muted">Laporan ini tidak memiliki foto publik.</p>',
    track_qr: qrDataUrl,
    track_url: esc(trackUrl)
  };
}
