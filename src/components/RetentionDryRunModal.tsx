import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { AppLanguage, t } from '../utils/i18n';
import { formatRestoreBytes } from '../utils/snapshotRestore';
import {
  RetentionFilterMode,
  RetentionPlanSummary,
  exportRetentionReportToCsv,
  exportRetentionReportToJson,
  filterRetentionDecisions,
} from '../utils/snapshotRetention';

export interface RetentionDryRunModalProps {
  isOpen: boolean;
  language: AppLanguage;
  plan: RetentionPlanSummary | null;
  isUsingSampleData?: boolean;
  onClose: () => void;
  onConfirmPrune: (prunedNames: string[]) => void;
  onExportLog?: (message: string) => void;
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

export const RetentionDryRunModal: React.FC<RetentionDryRunModalProps> = ({
  isOpen,
  language,
  plan,
  isUsingSampleData = false,
  onClose,
  onConfirmPrune,
  onExportLog,
}) => {
  const [filterMode, setFilterMode] = useState<RetentionFilterMode>('prune');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  // Reset confirmation and default view whenever the modal opens with a new plan
  useEffect(() => {
    if (!isOpen || !plan) return;
    setConfirmed(false);
    setSearchQuery('');
    setFilterMode(plan.pruneCount > 0 ? 'prune' : 'all');
  }, [isOpen, plan]);

  // Allow Escape to close modal safely without pruning anything
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const protectedCount = useMemo(
    () => (plan ? plan.decisions.filter((d) => d.protected).length : 0),
    [plan]
  );

  const filteredDecisions = useMemo(
    () => (plan ? filterRetentionDecisions(plan.decisions, filterMode, searchQuery) : []),
    [plan, filterMode, searchQuery]
  );

  if (!isOpen || !plan) return null;

  const canConfirmPrune = plan.validation.valid && plan.pruneCount > 0 && confirmed;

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

  const handleConfirm = () => {
    if (!canConfirmPrune) return;
    const prunedNames = plan.decisions
      .filter((d) => d.action === 'prune' && !d.protected)
      .map((d) => d.name);
    if (prunedNames.length === 0) return;
    onConfirmPrune(prunedNames);
  };

  const handleExportCsv = () => {
    const csv = '\uFEFF' + exportRetentionReportToCsv(plan);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`robobackup_retention_dryrun_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    onExportLog?.(
      language === 'en'
        ? `Exported dry-run retention preview CSV (${plan.decisions.length} rows).`
        : `드라이런 보존 정책 미리보기 CSV 내보내기 완료 (${plan.decisions.length}건).`
    );
  };

  const handleExportJson = () => {
    const json = exportRetentionReportToJson(plan, 'v2.23.4');
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`robobackup_retention_dryrun_${stamp}.json`, json, 'application/json;charset=utf-8');
    onExportLog?.(
      language === 'en'
        ? `Exported dry-run retention preview JSON (${plan.decisions.length} rows).`
        : `드라이런 보존 정책 미리보기 JSON 내보내기 완료 (${plan.decisions.length}건).`
    );
  };

  const normalizedRepo = plan.repoPath.replace(/[\\/]+$/, '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="retention-dryrun-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border-2 border-amber-500/60 shadow-2xl overflow-hidden tm-panel-enter">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold font-mono tracking-wide">
                <FlaskConical className="w-3 h-3" />
                <span>{t(language, 'retention.modal_badge')}</span>
              </span>
              {isUsingSampleData && (
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-semibold">
                  {language === 'en' ? 'Preview Dataset' : '시뮬레이션 스냅샷 목록'}
                </span>
              )}
            </div>
            <h2
              id="retention-dryrun-modal-title"
              className="text-lg font-bold text-white"
            >
              {t(language, 'retention.modal_title')}
            </h2>
            <p className="text-xs text-slate-400">
              {t(language, 'retention.modal_subtitle')}
            </p>
            <p className="text-[11px] font-mono text-amber-300/90 truncate">
              {plan.repoPath}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'retention.modal_cancel_btn')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Repo Validation Block Banner */}
          {!plan.validation.valid && (
            <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/60 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {language === 'en' ? 'Safety Block: Repository Path Rejected' : '안전 차단: 허용되지 않는 보관소 경로'}
                </p>
                <p className="text-rose-200/90 mt-0.5">{plan.validation.error}</p>
              </div>
            </div>
          )}

          {/* Policy Limits Summary Strip */}
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 font-mono tabular-nums">
            <span>
              {language === 'en' ? 'Active Limits:' : '적용 보존 한도:'}{' '}
              <strong className="text-sky-300">Min {plan.policy.minKeepLatest}</strong> ·{' '}
              <strong className="text-indigo-300">
                Count {plan.policy.maxSnapshots > 0 ? plan.policy.maxSnapshots : language === 'en' ? '∞' : '무제한'}
              </strong>{' '}
              ·{' '}
              <strong className="text-amber-300">
                Age {plan.policy.maxAgeDays > 0 ? `${plan.policy.maxAgeDays}d` : language === 'en' ? '∞' : '무제한'}
              </strong>{' '}
              ·{' '}
              <strong className="text-emerald-300">
                D{plan.policy.keepDaily}/W{plan.policy.keepWeekly}/M{plan.policy.keepMonthly}
              </strong>{' '}
              ·{' '}
              <strong className="text-amber-200">
                Max {plan.policy.maxTotalSizeMb > 0 ? `${plan.policy.maxTotalSizeMb} MB` : language === 'en' ? '∞' : '무제한'}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-sans font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
                <span>{t(language, 'retention.export_csv')}</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-sans font-semibold cursor-pointer"
              >
                <FileJson className="w-3 h-3 text-sky-400" />
                <span>{t(language, 'retention.export_json')}</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[11px] font-semibold text-slate-400">
                {language === 'en' ? 'Total Snapshots' : '전체 스냅샷'}
              </div>
              <div className="text-xl font-bold text-white font-mono tabular-nums mt-1">
                {plan.totalSnapshots}
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                {formatRestoreBytes(plan.totalBytes)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/40">
              <div className="text-[11px] font-semibold text-rose-300">
                {language === 'en' ? 'Will Be Pruned' : '영구 삭제 예정'}
              </div>
              <div className="text-xl font-bold text-rose-300 font-mono tabular-nums mt-1">
                {plan.pruneCount}
              </div>
              <div className="text-[11px] text-amber-300 font-mono tabular-nums mt-0.5">
                {language === 'en' ? 'Reclaim ' : '회수 '}
                {formatRestoreBytes(plan.reclaimableBytes)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/35">
              <div className="text-[11px] font-semibold text-emerald-300">
                {language === 'en' ? 'Will Be Kept' : '보존 유지'}
              </div>
              <div className="text-xl font-bold text-emerald-300 font-mono tabular-nums mt-1">
                {plan.keepCount}
              </div>
              <div className="text-[11px] text-emerald-200/80 font-mono tabular-nums mt-0.5">
                {formatRestoreBytes(plan.keptBytes)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-sky-950/30 border border-sky-500/35">
              <div className="text-[11px] font-semibold text-sky-300">
                {language === 'en' ? 'Protected' : '보호 대상 (삭제 제외)'}
              </div>
              <div className="text-xl font-bold text-sky-300 font-mono tabular-nums mt-1">
                {protectedCount}
              </div>
              <div className="text-[11px] text-sky-200/80 mt-0.5">
                {language === 'en' ? 'Latest & unrecognized' : '최신 N개 및 수동 폴더'}
              </div>
            </div>
          </div>

          {/* Filter Tabs & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'prune', label: `${t(language, 'retention.modal_filter_prune')} (${plan.pruneCount})`, activeClass: 'bg-rose-600 text-white border-rose-500' },
                  { id: 'keep', label: `${t(language, 'retention.modal_filter_keep')} (${plan.keepCount})`, activeClass: 'bg-emerald-600 text-white border-emerald-500' },
                  { id: 'protected', label: `${t(language, 'retention.modal_filter_protected')} (${protectedCount})`, activeClass: 'bg-sky-600 text-white border-sky-500' },
                  { id: 'all', label: `${t(language, 'retention.modal_filter_all')} (${plan.totalSnapshots})`, activeClass: 'bg-slate-700 text-white border-slate-600' },
                ] as Array<{ id: RetentionFilterMode; label: string; activeClass: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    filterMode === tab.id
                      ? tab.activeClass
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'retention.modal_search_placeholder')}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Exact Snapshot Decision List */}
          <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
            {filteredDecisions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                {filterMode === 'prune' && plan.pruneCount === 0 ? (
                  <>
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                    <p className="text-xs font-semibold text-emerald-200">
                      {t(language, 'retention.modal_empty_prune')}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">
                    {t(language, 'retention.modal_empty_filter')}
                  </p>
                )}
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/80">
                {filteredDecisions.map((d, idx) => (
                  <div
                    key={d.name}
                    className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs tm-row-enter tm-stagger-${Math.min(idx, 7)} ${
                      d.action === 'prune' ? 'bg-rose-950/20' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${
                            d.action === 'prune'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          }`}
                        >
                          {d.action === 'prune' ? <Trash2 className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                          <span>
                            {d.action === 'prune'
                              ? t(language, 'retention.prune_badge')
                              : t(language, 'retention.keep_badge')}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-slate-100">{d.name}</span>
                        {d.protected && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 text-[10px] font-semibold">
                            {t(language, 'retention.protected_badge')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {normalizedRepo}\{d.name}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0 text-[11px] tabular-nums">
                      <span className="text-slate-300 font-medium">
                        {d.reasons.map(formatReason).join(' · ')}
                      </span>
                      {typeof d.ageDays === 'number' && (
                        <span className="font-mono text-amber-300/90">
                          {language === 'en' ? `${d.ageDays}d old` : `${d.ageDays}일 전`}
                        </span>
                      )}
                      <span className="font-mono text-slate-400">
                        {d.fileCount.toLocaleString()} {language === 'en' ? 'files' : '개 파일'}
                      </span>
                      <span
                        className={`font-mono font-bold w-20 text-right ${
                          d.action === 'prune' ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {formatRestoreBytes(d.sizeBytes)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer: Confirmation Gate */}
        <div className="px-6 py-4 bg-slate-950/95 border-t border-slate-800 space-y-3">
          {plan.validation.valid && plan.pruneCount > 0 && (
            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 accent-rose-500 rounded"
              />
              <span>{t(language, 'retention.confirm_label')}</span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {plan.pruneCount > 0
                ? language === 'en'
                  ? `${plan.pruneCount} old snapshot(s) (${formatRestoreBytes(plan.reclaimableBytes)}) will be permanently removed.`
                  : `총 ${plan.pruneCount}개의 오래된 스냅샷(${formatRestoreBytes(plan.reclaimableBytes)})이 영구 삭제됩니다.`
                : language === 'en'
                ? 'Nothing will be deleted.'
                : '삭제될 스냅샷이 없습니다.'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {t(language, 'retention.modal_cancel_btn')}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!canConfirmPrune}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow cursor-pointer"
              >
                {canConfirmPrune ? <Trash2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>
                  {t(language, 'retention.modal_apply_btn')}
                  {plan.pruneCount > 0 ? ` (${plan.pruneCount})` : ''}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
