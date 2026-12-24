import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { LogLevel } from '../types';
import { AppLanguage, t } from '../utils/i18n';
import { formatRestoreBytes } from '../utils/snapshotRestore';
import {
  DEFAULT_RETENTION_POLICY,
  RetentionPlanSummary,
  RetentionPolicy,
  SnapshotRetentionInput,
  computeRetentionSignature,
  evaluateRetentionPlan,
  exportRetentionReportToCsv,
  exportRetentionReportToJson,
  normalizeRetentionPolicy,
} from '../utils/snapshotRetention';

export interface SnapshotRetentionPanelProps {
  language: AppLanguage;
  repoPath: string;
  snapshots: SnapshotRetentionInput[];
  onPruneSnapshots: (prunedNames: string[]) => void;
  onLog?: (level: LogLevel, message: string) => void;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch {
    // ignore sandbox download restriction
  }
}

export const SnapshotRetentionPanel: React.FC<SnapshotRetentionPanelProps> = ({
  language,
  repoPath,
  snapshots,
  onPruneSnapshots,
  onLog,
}) => {
  const [policy, setPolicy] = useState<RetentionPolicy>(DEFAULT_RETENTION_POLICY);
  const [previewPlan, setPreviewPlan] = useState<RetentionPlanSummary | null>(null);
  const [previewSignature, setPreviewSignature] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const currentSignature = useMemo(
    () => computeRetentionSignature(repoPath, policy, snapshots),
    [repoPath, policy, snapshots]
  );

  const isPreviewCurrent = Boolean(previewPlan && previewSignature === currentSignature);
  const canExecutePrune = Boolean(
    isPreviewCurrent &&
      previewPlan &&
      previewPlan.validation.valid &&
      previewPlan.pruneCount > 0 &&
      confirmed
  );

  const updatePolicyField = (field: keyof RetentionPolicy, rawValue: string) => {
    const num = Number(rawValue);
    setPolicy((prev) =>
      normalizeRetentionPolicy({
        ...prev,
        [field]: Number.isFinite(num) ? num : 0,
      })
    );
    setConfirmed(false);
  };

  const applyPreset = (preset: RetentionPolicy) => {
    setPolicy(normalizeRetentionPolicy(preset));
    setConfirmed(false);
    setStatusNotice(null);
  };

  const handleRunDryRunPreview = () => {
    const evaluated = evaluateRetentionPlan(repoPath, snapshots, policy);
    setPreviewPlan(evaluated);
    setPreviewSignature(currentSignature);
    setConfirmed(false);

    if (!evaluated.validation.valid) {
      const errMsg = evaluated.validation.error || 'Invalid repository path.';
      setStatusNotice({ type: 'err', text: errMsg });
      onLog?.('ERROR', `[Retention Preview] ${errMsg}`);
      return;
    }

    const msg =
      language === 'en'
        ? `Dry-run complete: Keep ${evaluated.keepCount} · Prune ${evaluated.pruneCount} (${formatRestoreBytes(evaluated.reclaimableBytes)} reclaimable).`
        : `드라이런 미리보기 완료: 보존 ${evaluated.keepCount}개 · 삭제 예정 ${evaluated.pruneCount}개 (회수 가능 ${formatRestoreBytes(evaluated.reclaimableBytes)}).`;
    setStatusNotice({ type: evaluated.pruneCount > 0 ? 'info' : 'ok', text: msg });
    onLog?.('INFO', `[Retention Preview] ${msg}`);
  };

  const handleExecutePrune = () => {
    if (!canExecutePrune || !previewPlan) {
      setStatusNotice({ type: 'err', text: t(language, 'retention.preview_required') });
      return;
    }

    const prunedNames = previewPlan.decisions
      .filter((d) => d.action === 'prune' && !d.protected)
      .map((d) => d.name);

    if (prunedNames.length === 0) return;

    onPruneSnapshots(prunedNames);
    const doneMsg =
      language === 'en'
        ? `Pruned ${prunedNames.length} snapshot(s) safely (${formatRestoreBytes(previewPlan.reclaimableBytes)} reclaimed).`
        : `스냅샷 ${prunedNames.length}개를 안전하게 정리했습니다 (${formatRestoreBytes(previewPlan.reclaimableBytes)} 회수).`;
    setStatusNotice({ type: 'ok', text: doneMsg });
    setConfirmed(false);
    setPreviewPlan(null);
    setPreviewSignature('');
    onLog?.('SUCCESS', `[Retention Prune] ${doneMsg}`);
  };

  const handleExportCsv = () => {
    if (!previewPlan) return;
    const csv = '\uFEFF' + exportRetentionReportToCsv(previewPlan);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`robobackup_retention_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    onLog?.('INFO', `[Retention Report] Exported CSV (${previewPlan.decisions.length} rows).`);
  };

  const handleExportJson = () => {
    if (!previewPlan) return;
    const json = exportRetentionReportToJson(previewPlan, 'v2.23.4');
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`robobackup_retention_${stamp}.json`, json, 'application/json;charset=utf-8');
    onLog?.('INFO', `[Retention Report] Exported JSON (${previewPlan.decisions.length} rows).`);
  };

  const formatReason = (reason: string): string => {
    const map: Record<string, { ko: string; en: string }> = {
      min_keep_latest: { ko: '최소 최신 보호', en: 'Min latest' },
      daily_bucket: { ko: '일간 보존', en: 'Daily' },
      weekly_bucket: { ko: '주간 보존', en: 'Weekly' },
      monthly_bucket: { ko: '월간 보존', en: 'Monthly' },
      unrecognized_name: { ko: '미인식 폴더 보호', en: 'Unrecognized' },
      expired_gfs: { ko: 'GFS 만료', en: 'Expired (GFS)' },
      max_age_exceeded: { ko: '보존 일수 초과', en: 'Max age' },
      max_count_exceeded: { ko: '최대 개수 초과', en: 'Max count' },
      size_budget_exceeded: { ko: '용량 한도 초과', en: 'Size budget' },
    };
    return map[reason]?.[language] ?? reason;
  };

  return (
    <div className="space-y-4 tm-step-enter">
      {/* Header & Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>{t(language, 'retention.title')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => applyPreset({ minKeepLatest: 2, keepDaily: 7, keepWeekly: 4, keepMonthly: 6, maxSnapshots: 0, maxAgeDays: 0, maxTotalSizeMb: 0 })}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'en' ? 'Balanced (2/7/4/6)' : '균형 (2/7/4/6)'}
          </button>
          <button
            type="button"
            onClick={() => applyPreset({ minKeepLatest: 1, keepDaily: 2, keepWeekly: 1, keepMonthly: 1, maxSnapshots: 0, maxAgeDays: 0, maxTotalSizeMb: 0 })}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'en' ? 'Compact (1/2/1/1)' : '절약 (1/2/1/1)'}
          </button>
          <button
            type="button"
            onClick={() => applyPreset({ minKeepLatest: 3, keepDaily: 14, keepWeekly: 8, keepMonthly: 12, maxSnapshots: 0, maxAgeDays: 0, maxTotalSizeMb: 0 })}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'en' ? 'Long-Term (3/14/8/12)' : '장기 (3/14/8/12)'}
          </button>
        </div>
      </div>

      {/* Policy & GFS Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
        {(
          [
            { key: 'maxSnapshots', label: t(language, 'retention.max_snapshots'), min: 0, max: 1000 },
            { key: 'maxAgeDays', label: t(language, 'retention.max_age_days'), min: 0, max: 3650 },
            { key: 'minKeepLatest', label: t(language, 'retention.min_latest'), min: 1, max: 50 },
            { key: 'keepDaily', label: t(language, 'retention.keep_daily'), min: 0, max: 365 },
            { key: 'keepWeekly', label: t(language, 'retention.keep_weekly'), min: 0, max: 104 },
            { key: 'keepMonthly', label: t(language, 'retention.keep_monthly'), min: 0, max: 120 },
            { key: 'maxTotalSizeMb', label: t(language, 'retention.max_size_mb'), min: 0, max: 10000000 },
          ] as Array<{ key: keyof RetentionPolicy; label: string; min: number; max: number }>
        ).map((field) => (
          <label key={field.key} className="space-y-1">
            <span className="text-[11px] font-semibold text-slate-300 block truncate">{field.label}</span>
            <input
              type="number"
              min={field.min}
              max={field.max}
              value={policy[field.key]}
              onChange={(e) => updatePolicyField(field.key, e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono text-xs tabular-nums focus:outline-none focus:border-violet-500"
            />
          </label>
        ))}
      </div>

      {/* Action Bar: Dry-Run Preview + Export Reports */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
          {snapshots.length} {language === 'en' ? 'snapshot(s) in repo' : '개 스냅샷 보관 중'} · {repoPath}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!previewPlan}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t(language, 'retention.export_csv')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={!previewPlan}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5 text-sky-400" />
            <span>{t(language, 'retention.export_json')}</span>
          </button>
          <button
            type="button"
            onClick={handleRunDryRunPreview}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold shadow cursor-pointer whitespace-nowrap"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{t(language, 'retention.preview_btn')}</span>
          </button>
        </div>
      </div>

      {/* Dry-Run Preview Results */}
      {previewPlan && (
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden tm-card-enter">
          <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-emerald-300 font-bold">
                {t(language, 'retention.keep_badge')}: {previewPlan.keepCount}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-rose-300 font-bold">
                {t(language, 'retention.prune_badge')}: {previewPlan.pruneCount}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-300">
                {language === 'en' ? 'Reclaimable' : '회수 예정'}: {formatRestoreBytes(previewPlan.reclaimableBytes)}
              </span>
            </div>
            {!isPreviewCurrent && (
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold">
                {language === 'en' ? 'Policy changed — re-run preview' : '정책 변경됨 — 재검증 필요'}
              </span>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70">
            {previewPlan.decisions.map((d, idx) => (
              <div
                key={d.name}
                className={`px-3.5 py-2 flex items-center justify-between gap-2 text-xs tm-row-enter tm-stagger-${Math.min(idx, 7)} ${
                  d.action === 'prune' ? 'bg-rose-950/20' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap tm-badge-enter ${
                      d.action === 'prune'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                    }`}
                  >
                    {d.action === 'prune' ? <Trash2 className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                    <span>{d.action === 'prune' ? t(language, 'retention.prune_badge') : t(language, 'retention.keep_badge')}</span>
                  </span>
                  <span className="font-mono text-slate-100 truncate">{d.name}</span>
                  {d.protected && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold shrink-0">
                      {t(language, 'retention.protected_badge')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0 text-[10px] tabular-nums">
                  <span className="text-slate-400 hidden sm:inline">
                    {d.reasons.map(formatReason).join(' · ')}
                  </span>
                  {typeof d.ageDays === 'number' && (
                    <span className="font-mono text-amber-300/90">
                      {language === 'en' ? `${d.ageDays}d` : `${d.ageDays}일`}
                    </span>
                  )}
                  <span className="font-mono text-slate-300">{d.fileCount} files</span>
                  <span className="font-mono text-slate-200 font-semibold w-16 text-right">
                    {formatRestoreBytes(d.sizeBytes)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Gate & Execute Button */}
      <div className="rounded-xl bg-slate-950/85 border border-rose-500/30 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={!isPreviewCurrent || !previewPlan || previewPlan.pruneCount === 0}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="accent-rose-500 rounded"
          />
          <span>{t(language, 'retention.confirm_label')}</span>
        </label>

        <button
          type="button"
          onClick={handleExecutePrune}
          disabled={!canExecutePrune}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow cursor-pointer whitespace-nowrap"
        >
          {canExecutePrune ? <Trash2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          <span>{t(language, 'retention.execute_btn')}</span>
        </button>
      </div>

      {/* Inline Status Notice */}
      {statusNotice && (
        <div
          key={`${statusNotice.type}-${statusNotice.text}`}
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 tm-panel-enter ${
            statusNotice.type === 'ok'
              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              : statusNotice.type === 'err'
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-sky-950/50 border-sky-500/40 text-sky-200'
          }`}
        >
          {statusNotice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : statusNotice.type === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Download className="w-4 h-4 shrink-0" />
          )}
          <span>{statusNotice.text}</span>
        </div>
      )}
    </div>
  );
};
