import React, { useRef } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Download,
  Upload,
  Play,
  ChevronUp,
  ChevronDown,
  Layers,
  Calendar,
  KeyRound,
  CheckCircle2,
  XCircle,
  SkipForward,
  Loader2,
  Clock,
  Square,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { BackupJob } from '../types';
import { AppLanguage, t } from '../utils/i18n';
import {
  QueueExecutionSummary,
  QueueItemResult,
  formatQueueDuration,
} from '../utils/profileQueue';

interface ProfileQueuePanelProps {
  profiles: BackupJob[];
  activeProfileId: string;
  queueSelectedIds: string[];
  language: AppLanguage;
  onSelectProfile: (id: string) => void;
  onAddProfile: () => void;
  onDuplicateProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onMoveProfile: (index: number, delta: -1 | 1) => void;
  onToggleQueueItem: (id: string) => void;
  onSelectAllQueue: () => void;
  onClearAllQueue: () => void;
  onExportJson: () => void;
  onImportJson: (rawJson: string, mode: 'merge' | 'replace') => void;
  onRunQueue: () => void;
  isQueueRunning: boolean;
}

export const ProfileQueuePanel: React.FC<ProfileQueuePanelProps> = ({
  profiles,
  activeProfileId,
  queueSelectedIds,
  language,
  onSelectProfile,
  onAddProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onMoveProfile,
  onToggleQueueItem,
  onSelectAllQueue,
  onClearAllQueue,
  onExportJson,
  onImportJson,
  onRunQueue,
  isQueueRunning,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importModeRef = useRef<'merge' | 'replace'>('merge');

  const triggerImport = (mode: 'merge' | 'replace') => {
    importModeRef.current = mode;
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      onImportJson(content, importModeRef.current);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const queueSet = new Set(queueSelectedIds);
  const selectedCount = profiles.filter((p) => queueSet.has(p.id)).length;

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-lg space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center space-x-2">
            <Layers className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-bold text-slate-100">{t(language, 'profile.panel_title')}</h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 font-semibold">
              {profiles.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">{t(language, 'profile.panel_subtitle')}</p>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddProfile}
            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t(language, 'profile.add')}</span>
          </button>

          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(language, 'profile.export_json')}</span>
          </button>

          <button
            type="button"
            onClick={() => triggerImport('merge')}
            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            title={t(language, 'profile.import_merge')}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t(language, 'profile.import_json')}</span>
          </button>

          <button
            type="button"
            onClick={() => triggerImport('replace')}
            className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-400 hover:text-slate-200 text-[11px] font-medium transition-colors cursor-pointer"
          >
            <span>{t(language, 'profile.import_replace')}</span>
          </button>

          <button
            type="button"
            onClick={onRunQueue}
            disabled={isQueueRunning || selectedCount === 0}
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md transition-all cursor-pointer"
          >
            {isQueueRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>
              {language === 'en'
                ? `${t(language, 'profile.run_queue')} (${selectedCount})`
                : `${selectedCount}${t(language, 'profile.run_queue_count')}`}
            </span>
          </button>
        </div>
      </div>

      {/* Quick Selection Bar */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-800/80 pt-2.5">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={onSelectAllQueue}
            className="text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
          >
            {t(language, 'profile.select_all')}
          </button>
          <span className="text-slate-600">|</span>
          <button
            type="button"
            onClick={onClearAllQueue}
            className="text-slate-400 hover:text-slate-200 font-semibold cursor-pointer"
          >
            {t(language, 'profile.clear_all')}
          </button>
        </div>
        <span className="text-emerald-400/90 font-medium">
          {t(language, 'queue.continue_on_error')}
        </span>
      </div>

      {/* Profile List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {profiles.map((profile, idx) => {
          const isActive = profile.id === activeProfileId;
          const isQueued = queueSet.has(profile.id);
          const hasNas = Boolean(
            profile.nasAuth?.isNasDetected ||
              profile.nasAuth?.server ||
              profile.targetPath?.startsWith('\\\\') ||
              profile.sourcePath?.startsWith('\\\\')
          );

          return (
            <div
              key={profile.id}
              onClick={() => onSelectProfile(profile.id)}
              className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${
                isActive
                  ? 'bg-blue-950/40 border-blue-500/60 shadow-md shadow-blue-950/40'
                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start space-x-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={isQueued}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleQueueItem(profile.id)}
                    aria-label={t(language, 'profile.queue_include')}
                    className="mt-1 accent-emerald-500 rounded cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-500 font-bold">#{idx + 1}</span>
                      <span className="text-xs font-bold text-slate-100 truncate">{profile.name}</span>
                      {isActive && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-semibold">
                          {t(language, 'profile.active_badge')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                      {profile.sourcePath || '—'} → {profile.targetPath || '—'}
                    </p>
                  </div>
                </div>

                {/* Reorder + CRUD Controls */}
                <div className="flex items-center space-x-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveProfile(idx, -1)}
                    title={t(language, 'profile.move_up')}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === profiles.length - 1}
                    onClick={() => onMoveProfile(idx, 1)}
                    title={t(language, 'profile.move_down')}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProfile(profile.id)}
                    title={t(language, 'profile.duplicate')}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-blue-300 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={profiles.length <= 1}
                    onClick={() => onDeleteProfile(profile.id)}
                    title={t(language, 'profile.delete')}
                    className="p-1 rounded hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Per-Job Binding Badges */}
              <div className="flex flex-wrap items-center gap-1.5 pl-6 text-[10px]">
                <span
                  className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded border font-semibold ${
                    hasNas
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                      : 'bg-slate-900 text-slate-500 border-slate-800'
                  }`}
                >
                  <KeyRound className="w-2.5 h-2.5" />
                  <span>
                    {hasNas
                      ? `${t(language, 'profile.nas_bound')}${profile.nasAuth?.username ? ` (${profile.nasAuth.username})` : ''}`
                      : 'Local'}
                  </span>
                </span>
                <span
                  className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded border font-semibold ${
                    profile.schedule?.enabled
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-slate-900 text-slate-500 border-slate-800'
                  }`}
                >
                  <Calendar className="w-2.5 h-2.5" />
                  <span>
                    {profile.schedule?.enabled
                      ? `${t(language, 'profile.schedule_on')} (${profile.schedule.frequency === 'daily' ? profile.schedule.dailyTime : profile.schedule.frequency})`
                      : t(language, 'profile.schedule_off')}
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface QueueExecutionMonitorProps {
  language: AppLanguage;
  isQueueRunning: boolean;
  queueItemResults: QueueItemResult[];
  queueSummary: QueueExecutionSummary | null;
  onStopQueue?: () => void;
  onClearSummary?: () => void;
  onRetryFailed?: () => void;
}

export const QueueExecutionMonitor: React.FC<QueueExecutionMonitorProps> = ({
  language,
  isQueueRunning,
  queueItemResults,
  queueSummary,
  onStopQueue,
  onClearSummary,
  onRetryFailed,
}) => {
  if (!isQueueRunning && queueItemResults.length === 0 && !queueSummary) {
    return null;
  }

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-emerald-500/30 shadow-xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center space-x-2">
          {isQueueRunning ? (
            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
          ) : (
            <Layers className="w-4 h-4 text-blue-400" />
          )}
          <h3 className="text-sm font-bold text-white">{t(language, 'queue.title')}</h3>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-semibold">
            {t(language, 'queue.continue_on_error')}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          {isQueueRunning && onStopQueue && (
            <button
              type="button"
              onClick={onStopQueue}
              className="inline-flex items-center space-x-1 px-3 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{t(language, 'queue.stop')}</span>
            </button>
          )}
          {!isQueueRunning && onClearSummary && (
            <button
              type="button"
              onClick={onClearSummary}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded border border-slate-800 hover:bg-slate-800 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Item Status Rows */}
      <div className="space-y-2">
        {queueItemResults.map((item, idx) => (
          <div
            key={`${item.profileId}-${idx}`}
            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              item.status === 'running'
                ? 'bg-emerald-950/30 border-emerald-500/40'
                : item.status === 'failed'
                ? 'bg-rose-950/30 border-rose-500/40'
                : item.status === 'success'
                ? 'bg-slate-950/70 border-emerald-500/25'
                : 'bg-slate-950/50 border-slate-800'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              {item.status === 'running' && <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />}
              {item.status === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
              {item.status === 'failed' && <XCircle className="w-4 h-4 text-rose-400 shrink-0" />}
              {item.status === 'skipped' && <SkipForward className="w-4 h-4 text-amber-400 shrink-0" />}
              {item.status === 'pending' && <Clock className="w-4 h-4 text-slate-500 shrink-0" />}
              <div className="min-w-0">
                <div className="font-bold text-slate-100 truncate">
                  #{idx + 1} {item.profileName}
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  {item.sourcePath || '—'} → {item.targetPath || '—'}
                </div>
                {item.errorMessage && (
                  <div className="text-[11px] text-rose-300 mt-0.5 flex items-center space-x-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{item.errorMessage}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0 text-[11px] font-semibold">
              <span className="text-slate-400 font-mono">{formatQueueDuration(item.durationMs)}</span>
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  item.status === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    : item.status === 'failed'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                    : item.status === 'running'
                    ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                    : item.status === 'skipped'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {t(
                  language,
                  item.status === 'success'
                    ? 'queue.status_success'
                    : item.status === 'failed'
                    ? 'queue.status_failed'
                    : item.status === 'running'
                    ? 'queue.status_running'
                    : item.status === 'skipped'
                    ? 'queue.status_skipped'
                    : 'queue.status_pending'
                )}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Summary Report Card */}
      {queueSummary && (
        <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-blue-300">{t(language, 'queue.summary_title')}</div>
            {!isQueueRunning && (queueSummary.failed > 0 || queueSummary.skipped > 0) && onRetryFailed && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-200 text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>
                  {t(language, 'queue.retry_failed')} ({queueSummary.failed + queueSummary.skipped})
                </span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">{t(language, 'queue.total')}</div>
              <div className="text-sm font-bold text-white font-mono">{queueSummary.total}</div>
            </div>
            <div className="p-2 rounded-lg bg-emerald-950/40 border border-emerald-500/30">
              <div className="text-[10px] text-emerald-300">{t(language, 'queue.succeeded')}</div>
              <div className="text-sm font-bold text-emerald-400 font-mono">{queueSummary.succeeded}</div>
            </div>
            <div className="p-2 rounded-lg bg-rose-950/40 border border-rose-500/30">
              <div className="text-[10px] text-rose-300">{t(language, 'queue.failed')}</div>
              <div className="text-sm font-bold text-rose-400 font-mono">{queueSummary.failed}</div>
            </div>
            <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/30">
              <div className="text-[10px] text-amber-300">{t(language, 'queue.skipped')}</div>
              <div className="text-sm font-bold text-amber-400 font-mono">{queueSummary.skipped}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-slate-400">{t(language, 'queue.duration')}</div>
              <div className="text-sm font-bold text-blue-300 font-mono">{formatQueueDuration(queueSummary.durationMs)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
