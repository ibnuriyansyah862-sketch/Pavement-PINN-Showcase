/**
 * Ringkasan kerusakan untuk warga (halaman lacak). Semua isi berasal dari `summary` yang disusun server
 * (src/domain/v5/publicSummary.ts): kolom terstruktur saja, tanpa catatan bebas, identitas pelapor,
 * koordinat persis, jam, atau skor keyakinan AI.
 */
import { damageFamily, damageLabel } from '../../domain/v5/damageWords';
import type { PublicDamageSummary } from '../../domain/v5/publicSummary';

const SEVERITY = ['Ringan', 'Sedang', 'Parah'] as const;
const STAGES = ['Diterima', 'Diperiksa', 'Dikerjakan', 'Selesai'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "2026-12-06" → "6 Des 2026". */
export function shortDate(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '-';
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const num = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });

function DamageIcon({ family, tone }: { family: 'HOLE' | 'CRACK' | 'OTHER' | 'UNKNOWN'; tone: string }) {
  const common = { width: 28, height: 28, viewBox: '0 0 24 24', fill: 'none', stroke: tone, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (family === 'HOLE') return <svg {...common}><ellipse cx="12" cy="13" rx="8" ry="4.5" /><path d="M6 12.2c1.5 1.3 3.6 2 6 2s4.5-.7 6-2" /><path d="M3 8l2 1.5M21 8l-2 1.5" /></svg>;
  if (family === 'CRACK') return <svg {...common}><path d="M4 6l4 3 3-4 3 5 4-2 2 4" /><path d="M3 14l4 2 3-3 4 4 3-2 4 3" /></svg>;
  if (family === 'UNKNOWN') return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2-2.3 3.5M12 17h.01" /></svg>;
  return <svg {...common}><path d="M3 18h18" /><path d="M5 18l3-8 3 4 3-6 5 10" /></svg>;
}

/** One honest line on who said what, following the case's progress between roles. */
function sourceLine(s: PublicDamageSummary): { dot: string; text: string } {
  if (s.kind === 'NOT_FOUND_BY_INSPECTOR') {
    return s.source === 'INSPECTOR_VERIFIED'
      ? { dot: 'green', text: `Petugas tidak menemukan kerusakan di titik ini. Diverifikasi koordinator${s.inspection?.verifiedOn ? `, ${shortDate(s.inspection.verifiedOn)}` : ''}.` }
      : { dot: 'blue', text: 'Petugas lapangan tidak menemukan kerusakan. Menunggu verifikasi koordinator.' };
  }
  if (s.source === 'INSPECTOR_VERIFIED') return { dot: 'green', text: `Sudah dicek petugas${s.inspection?.verifiedOn ? `, ${shortDate(s.inspection.verifiedOn)}` : ''}.` };
  if (s.source === 'INSPECTOR') return { dot: 'blue', text: 'Dicek petugas lapangan. Menunggu verifikasi koordinator.' };
  if (s.kind === 'NOT_IDENTIFIED') {
    const why = s.aiStatus === 'NONE' ? 'AI tidak menemukan kerusakan di foto.' : s.aiStatus === 'UNAVAILABLE' ? 'Pemeriksaan AI tidak tersedia saat laporan dikirim.' : 'Jenis kerusakan belum tercatat.';
    return { dot: 'grey', text: s.referral ? `${why} Belum ada instansi yang memeriksa.` : `${why} Petugas akan memeriksa.` };
  }
  return { dot: 'blue', text: s.referral ? 'Dikenali AI dari foto. Belum ada instansi yang memeriksa.' : 'Dikenali AI dari foto. Belum dicek petugas.' };
}

export function DamageSummary({ summary: s }: { summary: PublicDamageSummary }) {
  const notFound = s.kind === 'NOT_FOUND_BY_INSPECTOR';
  const identified = s.kind === 'IDENTIFIED';
  const level = identified ? s.severityLevel : null;
  const tone = notFound ? 'grey' : level === 3 ? 'high' : level === 2 ? 'mid' : identified ? 'low' : 'grey';
  const title = notFound ? 'Kerusakan tidak ditemukan' : identified ? damageLabel(s.damageCode)! : 'Jenis belum dikenali';
  const family = identified ? damageFamily(s.damageCode) : 'UNKNOWN';
  const src = sourceLine(s);
  const repaired = s.stage === 3;
  const warn = identified && !repaired && (s.hazard || (level ?? 0) >= 2);
  const area = s.inspection?.areaM2;

  return (
    <section className={`v5-card v7-sum v7-sum--${tone}`} aria-labelledby="v7-sum-title" data-testid="v7-summary">
      <h2 id="v7-sum-title" className="v7-sum-eyebrow">Ringkasan kerusakan</h2>

      <div className="v7-sum-grid">
        <div className="v7-sum-main">
          <div className="v7-sum-head">
            <div className="v7-sum-icon"><DamageIcon family={family} tone="currentColor" /></div>
            <div className="v7-sum-name">
              <p className="v7-sum-type" data-testid="v7-summary-type">{title}</p>
              {s.changedFromAiCode && <p className="v7-sum-sub">Awalnya dikenali AI sebagai {damageLabel(s.changedFromAiCode)}</p>}
              {identified && <p className="v7-sum-sub">Tingkat keparahan: <strong className="v7-sum-sev">{level ? SEVERITY[level - 1] : 'belum dipilih'}</strong></p>}
            </div>
          </div>

          {level && (
            <div className="v7-sum-meter" role="img" aria-label={`Tingkat keparahan ${SEVERITY[level - 1].toLowerCase()}, ${level} dari 3`}>
              {SEVERITY.map((label, i) => (
                <div key={label} className="v7-sum-step">
                  <span className={`v7-sum-bar${i < level ? ' is-on' : ''}`} />
                  <span className={`v7-sum-step-label${i === level - 1 ? ' is-current' : ''}`}>{label}</span>
                </div>
              ))}
            </div>
          )}

          {!identified && !notFound && <p className="v7-sum-text">Foto belum menunjukkan jenis kerusakan dengan jelas.{s.referral ? '' : ' Petugas akan memeriksa di lokasi.'}</p>}
          {warn && (
            <p className="v7-sum-warn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2L12 3z" /><path d="M12 10v5M12 18h.01" /></svg>
              Pelan-pelan saat melintas di titik ini.
            </p>
          )}
        </div>

        <div className="v7-sum-side">
          <div className="v7-sum-place">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
            {s.address
              ? <div><p className="v7-sum-road" data-testid="v7-summary-road">{s.address.road}</p>{s.address.area && <p className="v7-sum-area">{s.address.area}</p>}</div>
              : <div><p className="v7-sum-road">Lokasi ada di peta</p><p className="v7-sum-area">Nama jalan belum tercatat</p></div>}
          </div>

          <dl className="v7-sum-facts">
            <div><dt>Dilaporkan</dt><dd>{shortDate(s.reportedOn)}</dd></div>
            <div><dt>Tahap</dt><dd>{STAGES[s.stage]}</dd></div>
            {area != null && area > 0
              ? <div><dt>{s.inspection?.measured ? 'Luas diukur' : 'Luas perkiraan'}</dt><dd>±{num(area)} m²</dd></div>
              : <div><dt>Rambu</dt><dd>{s.hazard ? 'Terpasang' : 'Belum ada'}</dd></div>}
          </dl>
        </div>
      </div>

      <div className="v7-sum-foot">
        <p className="v7-sum-source"><span className={`v7-dot v7-dot--${src.dot}`} aria-hidden="true" />{src.text}</p>
        <p className="v7-sum-private">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          Identitas dan catatan pelapor tidak ditampilkan.
        </p>
      </div>

      <details className="v7-sum-details">
        <summary>Lihat rincian penilaian</summary>
        <ul>
          <li><strong>AI dari foto:</strong> {s.aiStatus === 'FOUND' ? damageLabel(s.aiCode) : s.aiStatus === 'NONE' ? 'tidak menemukan kerusakan' : s.aiStatus === 'UNAVAILABLE' ? 'tidak tersedia saat laporan dikirim' : 'tidak tercatat'}.</li>
          {s.deviceAiCode && <li><strong>AI di HP pelapor:</strong> {damageLabel(s.deviceAiCode)}.</li>}
          <li><strong>Pelapor:</strong> tingkat keparahan {s.severityLevel ? SEVERITY[s.severityLevel - 1].toLowerCase() : 'tidak dipilih'} (perkiraan saat melapor).</li>
          {s.inspection
            ? <li><strong>Petugas lapangan{s.inspection.submittedOn ? `, ${shortDate(s.inspection.submittedOn)}` : ''}:</strong> {notFound ? 'kerusakan tidak ditemukan' : [s.inspection.lengthM != null && s.inspection.widthM != null ? `${num(s.inspection.lengthM)} × ${num(s.inspection.widthM)} m` : null, area != null ? `luas ±${num(area)} m² (${s.inspection.measured ? 'diukur' : 'perkiraan'})` : null].filter(Boolean).join(', ') || 'hasil tercatat'}.</li>
            : <li><strong>Petugas lapangan:</strong> {s.referral ? 'belum ada, instansi belum terhubung ke aplikasi' : 'belum memeriksa'}.</li>}
          <li><strong>Koordinator:</strong> {s.inspection?.verifiedOn ? `memverifikasi hasil, ${shortDate(s.inspection.verifiedOn)}` : s.source === 'INSPECTOR_VERIFIED' ? 'sudah memverifikasi hasil' : 'belum memverifikasi'}.</li>
        </ul>
      </details>
    </section>
  );
}
