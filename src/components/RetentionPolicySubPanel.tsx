import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  FolderSearch,
  Layers,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { AppLanguage, t } from '../utils/i18n';
import { formatRestoreBytes } from '../utils/snapshotRestore';
import {
  DEFAULT_RETENTION_POLICY,
  RetentionPlanSummary,
  RetentionPolicy,
  normalizeRetentionPolicy,
} from '../utils/snapshotRetention';

import { UiMode } from '../utils/integritySummary';

export interface RetentionPolicySubPanelProps {
  language: AppLanguage;
  uiMode?: UiMode;
  repoPath: string;
  policy: RetentionPolicy;
  livePlan: RetentionPlanSummary;
  isSampleSnapshots: boolean;
  onRepoPathChange: (nextPath: string) => void;
  onPolicyChange: (nextPolicy: RetentionPolicy) => void;
  onLoadRepoFolder: () => void;
  onOpenDryRunModal: () => void;
  onResetDefaults: () => void;
}

const COUNT_PRESETS = [3, 5, 10, 20, 0] as const;
const DAYS_PRESETS = [7, 14, 30, 90, 180, 0] as const;

export const RetentionPolicySubPanel: React.FC<RetentionPolicySubPanelProps> = ({
  language,
  uiMode = 'simple',
  repoPath,
  policy,
  livePlan,
  isSampleSnapshots,
  onRepoPathChange,
  onPolicyChange,
  onLoadRepoFolder,
  onOpenDryRunModal,
  onResetDefaults,
}) => {
  const isExpertMode = uiMode === 'expert';
  const [showAdvancedGfs, setShowAdvancedGfs] = useState(false);

  const updateField = (field: keyof RetentionPolicy, rawValue: number) => {
    onPolicyChange(
      normalizeRetentionPolicy({
        ...policy,
        [field]: Number.isFinite(rawValue) ? rawValue : 0,
      })
    );
  };

  const applyPreset = (preset: Partial<RetentionPolicy>) => {
    onPolicyChange(normalizeRetentionPolicy({ ...DEFAULT_RETENTION_POLICY, ...preset }));
  };

  const reasonCounts = useMemo(() => {
    let gfs = 0;
    let age = 0;
    let count = 0;
    let size = 0;
    let protectedCount = 0;
    for (const d of livePlan.decisions) {
      if (d.protected) protectedCount += 1;
      if (d.action !== 'prune') continue;
      if (d.reasons.includes('max_age_exceeded')) age += 1;
      else if (d.reasons.includes('max_count_exceeded')) count += 1;
      else if (d.reasons.includes('size_budget_exceeded')) size += 1;
      else gfs += 1;
    }
    return { gfs, age, count, size, protectedCount };
  }, [livePlan]);

  const cutoffDateLabel = useMemo(() => {
    if (policy.maxAgeDays <= 0) return null;
    const refMs = Date.parse(livePlan.evaluatedAt);
    const baseMs = Number.isFinite(refMs) ? refMs : Date.now();
    const cutoff = new Date(baseMs - policy.maxAgeDays * 86400000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${cutoff.getFullYear()}-${p(cutoff.getMonth() + 1)}-${p(cutoff.getDate())}`;
  }, [policy.maxAgeDays, livePlan.evaluatedAt]);

  const oldestAgeDays = useMemo(() => {
    let maxAge: number | null = null;
    for (const d of livePlan.decisions) {
      if (typeof d.ageDays === 'number' && (maxAge === null || d.ageDays > maxAge)) {
        maxAge = d.ageDays;
      }
    }
    return maxAge;
  }, [livePlan]);

  const isCountLimitEnabled = policy.maxSnapshots > 0;
  const isDaysLimitEnabled = policy.maxAgeDays > 0;
  const countPercent = isCountLimitEnabled
    ? Math.min(100, Math.round((livePlan.totalSnapshots / Math.max(1, policy.maxSnapshots)) * 100))
    : 0;
  const isOverCountLimit = isCountLimitEnabled && livePlan.totalSnapshots > policy.maxSnapshots;

  return (
    <section
      aria-labelledby="retention-subpanel-heading"
      className="p-6 rounded-2xl bg-slate-900 border-2 border-sky-500/35 shadow-xl space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 shrink-0">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 text-[10px] font-bold font-mono tracking-wide">
                {t(language, 'retention.subpanel_badge')}
              </span>
              <h3 id="retention-subpanel-heading" className="text-base font-bold text-white">
                {t(language, 'retention.subpanel_title')}
              </h3>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-mono tabular-nums">
                {livePlan.totalSnapshots} {language === 'en' ? 'snapshots' : '개 스냅샷'}
              </span>
              {isSampleSnapshots && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                  {language === 'en' ? 'Preview Dataset' : '기본 시뮬레이션 데이터'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">{t(language, 'retention.subpanel_subtitle')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLoadRepoFolder}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderSearch className="w-3.5 h-3.5 text-sky-400" />
            <span>{t(language, 'retention.modal_load_repo')}</span>
          </button>
          <button
            type="button"
            onClick={onResetDefaults}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t(language, 'retention.subpanel_reset_btn')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenDryRunModal}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-sky-600/20 transition-colors cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{t(language, 'retention.modal_open_btn')}</span>
          </button>
        </div>
      </div>

      {/* Repository Path + Live Validation */}
      <div className="flex flex-col md:flex-row md:items-end gap-3">
        <label className="flex-1 space-y-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-slate-300 block">
            {t(language, 'restore.repo_label')}
          </span>
          <input
            type="text"
            value={repoPath}
            onChange={(e) => onRepoPathChange(e.target.value)}
            placeholder="D:\TimeMachine_Repo"
            className={`w-full px-3 py-2 rounded-xl bg-slate-950 border text-xs font-mono focus:outline-none ${
              livePlan.validation.valid
                ? 'border-slate-800 text-sky-200 focus:border-sky-500'
                : 'border-rose-500/70 text-rose-200 focus:border-rose-400'
            }`}
          />
        </label>
        <div
          className={`px-3 py-2 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 ${
            livePlan.validation.valid
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-950/50 border-rose-500/50 text-rose-200'
          }`}
        >
          {livePlan.validation.valid ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t(language, 'restore.safety_ok')}</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-xs truncate">{livePlan.validation.error}</span>
            </>
          )}
        </div>
      </div>

      {/* Primary Dedicated Policy Controls: Max Snapshot Count & Days-to-Keep */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Maximum Snapshot Count Limit */}
        <div className="p-4 rounded-xl bg-slate-950/85 border border-slate-800 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-100">
                  {t(language, 'retention.max_snapshots')}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {language === 'en'
                    ? 'Prunes oldest unprotected snapshots once kept count exceeds cap.'
                    : '유지 스냅샷 수가 한도를 초과하면 오래된 비보호 항목부터 정리합니다.'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={isCountLimitEnabled}
                onChange={(e) => updateField('maxSnapshots', e.target.checked ? 10 : 0)}
                className="accent-indigo-500 rounded"
              />
              <span>
                {isCountLimitEnabled
                  ? language === 'en'
                    ? 'Active'
                    : '활성'
                  : t(language, 'retention.subpanel_limit_unlimited')}
              </span>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label={t(language, 'retention.max_snapshots')}
              min={1}
              max={60}
              value={isCountLimitEnabled ? Math.min(60, policy.maxSnapshots) : 60}
              disabled={!isCountLimitEnabled}
              onChange={(e) => updateField('maxSnapshots', Number(e.target.value))}
              className="flex-1 accent-indigo-500 disabled:opacity-35 cursor-pointer"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                min={0}
                max={1000}
                value={policy.maxSnapshots}
                onChange={(e) => updateField('maxSnapshots', Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-indigo-200 text-right tabular-nums focus:outline-none focus:border-indigo-400"
              />
              <span className="text-[11px] text-slate-400 w-7">
                {language === 'en' ? 'max' : '개'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {COUNT_PRESETS.map((val) => {
              const active = policy.maxSnapshots === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateField('maxSnapshots', val)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {val === 0 ? t(language, 'retention.subpanel_limit_unlimited') : val}
                </button>
              );
            })}
          </div>

          {/* Count Utilization Meter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span className="text-slate-400">
                {language === 'en' ? 'Current vs Limit' : '현재 스냅샷 / 한도'}
              </span>
              <span className={isOverCountLimit ? 'text-rose-300 font-bold' : 'text-emerald-300'}>
                {livePlan.totalSnapshots} /{' '}
                {isCountLimitEnabled ? policy.maxSnapshots : t(language, 'retention.subpanel_limit_unlimited')}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  !isCountLimitEnabled
                    ? 'bg-slate-600 w-1/4'
                    : isOverCountLimit
                    ? 'bg-rose-500'
                    : 'bg-indigo-500'
                }`}
                style={{ width: isCountLimitEnabled ? `${countPercent}%` : '25%' }}
              />
            </div>
          </div>
        </div>

        {/* Card 2: Days-to-Keep Threshold */}
        <div className="p-4 rounded-xl bg-slate-950/85 border border-slate-800 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-100">
                  {t(language, 'retention.max_age_days')}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {language === 'en'
                    ? 'Prunes unprotected snapshots strictly older than the selected day threshold.'
                    : '설정한 일수보다 오래된 비보호 스냅샷을 정리 대상으로 표시합니다.'}
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={isDaysLimitEnabled}
                onChange={(e) => updateField('maxAgeDays', e.target.checked ? 30 : 0)}
                className="accent-amber-500 rounded"
              />
              <span>
                {isDaysLimitEnabled
                  ? language === 'en'
                    ? 'Active'
                    : '활성'
                  : t(language, 'retention.subpanel_limit_unlimited')}
              </span>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label={t(language, 'retention.max_age_days')}
              min={1}
              max={365}
              value={isDaysLimitEnabled ? Math.min(365, policy.maxAgeDays) : 365}
              disabled={!isDaysLimitEnabled}
              onChange={(e) => updateField('maxAgeDays', Number(e.target.value))}
              className="flex-1 accent-amber-500 disabled:opacity-35 cursor-pointer"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                min={0}
                max={3650}
                value={policy.maxAgeDays}
                onChange={(e) => updateField('maxAgeDays', Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-amber-200 text-right tabular-nums focus:outline-none focus:border-amber-400"
              />
              <span className="text-[11px] text-slate-400 w-7">
                {language === 'en' ? 'days' : '일'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {DAYS_PRESETS.map((val) => {
              const active = policy.maxAgeDays === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateField('maxAgeDays', val)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {val === 0
                    ? t(language, 'retention.subpanel_limit_unlimited')
                    : `${val}${language === 'en' ? 'd' : '일'}`}
                </button>
              );
            })}
          </div>

          {/* Cutoff Date & Oldest Age Readout */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums pt-0.5">
            <span className="text-slate-400">
              {cutoffDateLabel
                ? language === 'en'
                  ? `Cutoff date: before ${cutoffDateLabel}`
                  : `기준일: ${cutoffDateLabel} 이전 정리`
                : language === 'en'
                ? 'Cutoff date: disabled (GFS buckets only)'
                : '기준일: 비활성 (GFS 버킷 규칙만 적용)'}
            </span>
            {oldestAgeDays !== null && (
              <span className="text-slate-300">
                {language === 'en' ? `Oldest: ${oldestAgeDays}d` : `최고령: ${oldestAgeDays}일 전`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Quick Combined Presets + Collapsible Advanced GFS Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400 font-semibold mr-1">
            {language === 'en' ? 'Quick Presets:' : '빠른 프리셋:'}
          </span>
          <button
            type="button"
            onClick={() =>
              applyPreset({
                minKeepLatest: 2,
                keepDaily: 7,
                keepWeekly: 4,
                keepMonthly: 6,
                maxSnapshots: 0,
                maxAgeDays: 0,
                maxTotalSizeMb: 0,
              })
            }
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer"
          >
            {language === 'en' ? 'Balanced (GFS)' : '균형 (GFS)'}
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset({
                minKeepLatest: 2,
                keepDaily: 14,
                keepWeekly: 4,
                keepMonthly: 2,
                maxSnapshots: 10,
                maxAgeDays: 30,
                maxTotalSizeMb: 0,
              })
            }
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-200 border border-indigo-500/40 font-semibold cursor-pointer"
          >
            {language === 'en' ? 'Strict (10 max · 30d)' : '엄격 (최대 10개 · 30일)'}
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset({
                minKeepLatest: 1,
                keepDaily: 5,
                keepWeekly: 2,
                keepMonthly: 1,
                maxSnapshots: 5,
                maxAgeDays: 14,
                maxTotalSizeMb: 0,
              })
            }
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/40 font-semibold cursor-pointer"
          >
            {language === 'en' ? 'Compact (5 max · 14d)' : '절약 (최대 5개 · 14일)'}
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset({
                minKeepLatest: 3,
                keepDaily: 14,
                keepWeekly: 8,
                keepMonthly: 12,
                maxSnapshots: 30,
                maxAgeDays: 365,
                maxTotalSizeMb: 0,
              })
            }
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-200 border border-emerald-500/40 font-semibold cursor-pointer"
          >
            {language === 'en' ? 'Long-Term (30 max · 365d)' : '장기 (최대 30개 · 365일)'}
          </button>
        </div>

        {isExpertMode && (
          <button
            type="button"
            onClick={() => setShowAdvancedGfs((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-700 font-semibold cursor-pointer"
          >
            <span>{t(language, 'retention.subpanel_toggle_advanced')}</span>
            {showAdvancedGfs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Collapsible Advanced GFS Buckets & Size Cap (Expert Mode only) */}
      {isExpertMode && showAdvancedGfs && (
        <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-3 tm-panel-enter">
          {(
            [
              { key: 'minKeepLatest', label: t(language, 'retention.min_latest'), min: 1, max: 50 },
              { key: 'keepDaily', label: t(language, 'retention.keep_daily'), min: 0, max: 365 },
              { key: 'keepWeekly', label: t(language, 'retention.keep_weekly'), min: 0, max: 104 },
              { key: 'keepMonthly', label: t(language, 'retention.keep_monthly'), min: 0, max: 120 },
              { key: 'maxTotalSizeMb', label: t(language, 'retention.max_size_mb'), min: 0, max: 10000000 },
            ] as Array<{ key: keyof RetentionPolicy; label: string; min: number; max: number }>
          ).map((field) => (
            <label key={field.key} className="space-y-1">
              <span className="text-[10px] font-semibold text-slate-400 block truncate">
                {field.label}
              </span>
              <input
                type="number"
                min={field.min}
                max={field.max}
                value={policy[field.key]}
                onChange={(e) => updateField(field.key, Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-100 tabular-nums focus:outline-none focus:border-sky-500"
              />
            </label>
          ))}
        </div>
      )}

      {/* Live Impact Preview Strip */}
      <div className="px-4 py-3 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 tabular-nums font-mono">
          <span className="text-slate-400 font-sans font-semibold">
            {t(language, 'retention.subpanel_count_summary')}:
          </span>
          <span className="text-emerald-300 font-bold">
            {language === 'en' ? `Keep ${livePlan.keepCount}` : `보존 ${livePlan.keepCount}개`}
          </span>
          <span className={livePlan.pruneCount > 0 ? 'text-rose-300 font-bold' : 'text-slate-400 font-bold'}>
            {language === 'en'
              ? `Prune ${livePlan.pruneCount} (${formatRestoreBytes(livePlan.reclaimableBytes)})`
              : `삭제 예정 ${livePlan.pruneCount}개 (${formatRestoreBytes(livePlan.reclaimableBytes)})`}
          </span>
          <span className="text-sky-300">
            {language === 'en'
              ? `Protected ${reasonCounts.protectedCount}`
              : `보호 ${reasonCounts.protectedCount}개`}
          </span>
          {livePlan.pruneCount > 0 && (
            <span className="text-[11px] text-slate-400">
              [{language === 'en' ? 'Age' : '기간'} {reasonCounts.age} ·{' '}
              {language === 'en' ? 'Count' : '개수'} {reasonCounts.count} ·{' '}
              GFS {reasonCounts.gfs} ·{' '}
              {language === 'en' ? 'Size' : '용량'} {reasonCounts.size}]
            </span>
          )}
        </div>

        <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{t(language, 'retention.subpanel_protected_note')}</span>
        </span>
      </div>
    </section>
  );
};
