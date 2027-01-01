import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  History,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  FolderSearch,
  Search,
  FileDiff,
  ArrowRight,
  ArrowLeft,
  HardDrive,
  Clock,
  Loader2,
  ShieldAlert,
  CheckSquare,
  Square,
  Sparkles,
  Terminal,
  Copy,
  Check,
  Lock,
  FlaskConical,
  FilePlus2,
  RefreshCw,
  Equal,
  GitCompareArrows,
  Trash2,
} from 'lucide-react';
import { LogLevel, ScannedFileInfo } from '../types';
import { AppLanguage, t } from '../utils/i18n';
import { SnapshotTreeCompareView } from './SnapshotTreeCompareView';
import { SnapshotRetentionPanel } from './SnapshotRetentionPanel';
import {
  RestoreDryRunVerification,
  RestoreFilterMode,
  RestorePlanItem,
  SnapshotFileEntry,
  buildRestoreDryRunCommand,
  buildRestorePlan,
  computeSelectedRestoreStats,
  evaluateRestoreDryRunSimulation,
  filterRestorePlanItems,
  formatRestoreBytes,
  formatRestoreSizeDelta,
  parseSnapshotFolderTimestamp,
  sortSnapshotNamesDesc,
  validateRestoreTarget,
} from '../utils/snapshotRestore';

export interface TimeMachineRestoreWizardProps {
  language: AppLanguage;
  defaultRepoPath: string;
  defaultTargetPath: string;
  realFiles?: ScannedFileInfo[];
  contextLabel?: 'designer' | 'runner' | 'cleanup';
  defaultExpanded?: boolean;
  onRestoreLog?: (level: LogLevel, message: string) => void;
}

interface SnapshotSummaryCard {
  name: string;
  timestamp: Date | null;
  fileCount: number;
  totalBytes: number;
  isLatest: boolean;
  newCount: number;
  overwriteCount: number;
  identicalCount: number;
}

interface RestoreRunResult {
  snapshotName: string;
  targetPath: string;
  restoredCount: number;
  backedUpCount: number;
  skippedCount: number;
  totalBytes: number;
  verifiedExitCode: number;
  completedAt: string;
  backupSuffix: string | null;
}

const DEFAULT_SNAPSHOT_NAMES = sortSnapshotNamesDesc([
  '2026-12-24_030000',
  '2026-12-23_030000',
  '2026-12-22_030000',
  '2026-12-19_220000',
]);

const DEFAULT_SNAPSHOT_FILES: Record<string, SnapshotFileEntry[]> = {
  '2026-12-24_030000': [
    { relativePath: 'Reports\\Q4_Summary.xlsx', sizeBytes: 2457600, lastModifiedMs: 1766545200000 },
    { relativePath: 'Contracts\\Master_Agreement.pdf', sizeBytes: 1843200, lastModifiedMs: 1766458800000 },
    { relativePath: 'Config\\app_settings.json', sizeBytes: 8192, lastModifiedMs: 1766541600000 },
    { relativePath: 'Projects\\Release_Notes_v2.md', sizeBytes: 42500, lastModifiedMs: 1766544000000 },
  ],
  '2026-12-23_030000': [
    { relativePath: 'Reports\\Q4_Summary.xlsx', sizeBytes: 2150400, lastModifiedMs: 1766458800000 },
    { relativePath: 'Contracts\\Master_Agreement.pdf', sizeBytes: 1843200, lastModifiedMs: 1766458800000 },
    { relativePath: 'Config\\app_settings.json', sizeBytes: 7900, lastModifiedMs: 1766455200000 },
  ],
  '2026-12-22_030000': [
    { relativePath: 'Archive\\2025_Ledger.csv', sizeBytes: 512000, lastModifiedMs: 1766372400000 },
    { relativePath: 'Contracts\\Master_Agreement.pdf', sizeBytes: 1843200, lastModifiedMs: 1766458800000 },
    { relativePath: 'Reports\\Q4_Summary.xlsx', sizeBytes: 1980000, lastModifiedMs: 1766370000000 },
  ],
  '2026-12-19_220000': [
    { relativePath: 'Archive\\2025_Ledger.csv', sizeBytes: 512000, lastModifiedMs: 1766181600000 },
    { relativePath: 'Config\\app_settings.json', sizeBytes: 6400, lastModifiedMs: 1766181600000 },
  ],
};

const DEFAULT_EXISTING_TARGET: SnapshotFileEntry[] = [
  { relativePath: 'Reports\\Q4_Summary.xlsx', sizeBytes: 2252800, lastModifiedMs: 1766502000000 },
  { relativePath: 'Contracts\\Master_Agreement.pdf', sizeBytes: 1843200, lastModifiedMs: 1766458800000 },
  { relativePath: 'Config\\app_settings.json', sizeBytes: 7900, lastModifiedMs: 1766455200000 },
];

type DryRunScenario = 'auto' | '4' | '8' | '11' | '16';

export const TimeMachineRestoreWizard: React.FC<TimeMachineRestoreWizardProps> = ({
  language,
  defaultRepoPath,
  defaultTargetPath,
  realFiles,
  contextLabel = 'designer',
  defaultExpanded = false,
  onRestoreLog,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [browserMode, setBrowserMode] = useState<'restore' | 'compare' | 'retention'>('restore');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [repoPath, setRepoPath] = useState(defaultRepoPath || 'D:\\TimeMachine_Repo');
  const [restoreTarget, setRestoreTarget] = useState(defaultTargetPath || 'D:\\Restore_Sandbox');
  const [snapshots, setSnapshots] = useState<string[]>(DEFAULT_SNAPSHOT_NAMES);
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>(DEFAULT_SNAPSHOT_NAMES[0]);
  const [backupBeforeOverwrite, setBackupBeforeOverwrite] = useState(true);
  const [filterMode, setFilterMode] = useState<RestoreFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [selectionInitializedFor, setSelectionInitializedFor] = useState<string>('');

  // Dry-run (/L) verification gate state
  const [dryRunScenario, setDryRunScenario] = useState<DryRunScenario>('auto');
  const [isVerifyingDryRun, setIsVerifyingDryRun] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<RestoreDryRunVerification | null>(null);
  const [dryRunSignature, setDryRunSignature] = useState<string>('');
  const [copiedCli, setCopiedCli] = useState(false);

  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState(0);
  const [runResult, setRunResult] = useState<RestoreRunResult | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const timerRef = useRef<number | null>(null);
  const dryRunTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (dryRunTimerRef.current !== null) window.clearTimeout(dryRunTimerRef.current);
    };
  }, []);

  const snapshotFilesMap = useMemo<Record<string, SnapshotFileEntry[]>>(() => {
    if (realFiles && realFiles.length > 0) {
      const normalized = realFiles.slice(0, 60).map((f) => ({
        relativePath: f.relativePath.replace(/\//g, '\\'),
        sizeBytes: f.sizeBytes,
        lastModifiedMs: f.lastModifiedMs,
      }));
      const older = normalized
        .filter((_, idx) => idx % 3 !== 0)
        .map((f, idx) =>
          idx % 2 === 0
            ? { ...f, sizeBytes: Math.max(128, Math.round(f.sizeBytes * 0.92)), lastModifiedMs: f.lastModifiedMs - 86400000 }
            : f
        );
      return {
        [DEFAULT_SNAPSHOT_NAMES[0]]: normalized,
        [DEFAULT_SNAPSHOT_NAMES[1]]: older,
        [DEFAULT_SNAPSHOT_NAMES[2]]: normalized.slice(0, Math.max(1, Math.ceil(normalized.length / 2))),
        [DEFAULT_SNAPSHOT_NAMES[3]]: DEFAULT_SNAPSHOT_FILES[DEFAULT_SNAPSHOT_NAMES[3]],
      };
    }
    return DEFAULT_SNAPSHOT_FILES;
  }, [realFiles]);

  const existingTargetEntries = useMemo<SnapshotFileEntry[]>(() => {
    if (realFiles && realFiles.length > 0) {
      return realFiles
        .slice(0, 60)
        .map((f, idx) => ({
          relativePath: f.relativePath.replace(/\//g, '\\'),
          sizeBytes: idx % 4 === 0 ? f.sizeBytes + 512 : f.sizeBytes,
          lastModifiedMs: idx % 4 === 0 ? f.lastModifiedMs + 10000 : f.lastModifiedMs,
        }))
        .filter((_, idx) => idx % 5 !== 0);
    }
    return DEFAULT_EXISTING_TARGET;
  }, [realFiles]);

  const snapshotSummaries = useMemo<SnapshotSummaryCard[]>(() => {
    return snapshots.map((name, idx) => {
      const files = snapshotFilesMap[name] ?? [];
      const diffSummary = buildRestorePlan(files, existingTargetEntries);
      return {
        name,
        timestamp: parseSnapshotFolderTimestamp(name),
        fileCount: files.length,
        totalBytes: files.reduce((acc, f) => acc + Math.max(0, f.sizeBytes), 0),
        isLatest: idx === 0,
        newCount: diffSummary.newCount,
        overwriteCount: diffSummary.overwriteCount,
        identicalCount: diffSummary.identicalCount,
      };
    });
  }, [snapshots, snapshotFilesMap, existingTargetEntries]);

  const snapshotFullPath = useMemo(() => {
    const cleanRepo = repoPath.trim().replace(/[\\/]+$/g, '');
    return cleanRepo && selectedSnapshot ? `${cleanRepo}\\${selectedSnapshot}` : '';
  }, [repoPath, selectedSnapshot]);

  const safetyCheck = useMemo(
    () => validateRestoreTarget(snapshotFullPath, restoreTarget),
    [snapshotFullPath, restoreTarget]
  );

  const plan = useMemo(() => {
    const snapFiles = snapshotFilesMap[selectedSnapshot] ?? [];
    return buildRestorePlan(snapFiles, existingTargetEntries);
  }, [snapshotFilesMap, selectedSnapshot, existingTargetEntries]);

  useEffect(() => {
    if (selectionInitializedFor !== selectedSnapshot) {
      setSelectedPaths(new Set(plan.items.filter((i) => i.selected).map((i) => i.relativePath)));
      setSelectionInitializedFor(selectedSnapshot);
      setRunResult(null);
      setDryRunResult(null);
      setDryRunSignature('');
    }
  }, [plan.items, selectedSnapshot, selectionInitializedFor]);

  const filteredItems = useMemo(
    () => filterRestorePlanItems(plan.items, filterMode, searchQuery),
    [plan.items, filterMode, searchQuery]
  );

  const selectedStats = useMemo(
    () => computeSelectedRestoreStats(plan.items, selectedPaths),
    [plan.items, selectedPaths]
  );

  const selectedPathsList = useMemo(() => Array.from(selectedPaths).sort(), [selectedPaths]);
  const liveDryRunCli = useMemo(
    () => buildRestoreDryRunCommand(snapshotFullPath, restoreTarget, selectedPathsList),
    [snapshotFullPath, restoreTarget, selectedPathsList]
  );

  // Verification is only valid for the exact snapshot/target/selection/scenario tested
  const currentSignature = useMemo(
    () => JSON.stringify({ snapshotFullPath, restoreTarget, selectedPathsList, dryRunScenario }),
    [snapshotFullPath, restoreTarget, selectedPathsList, dryRunScenario]
  );

  const isDryRunCurrent = Boolean(dryRunResult && dryRunSignature === currentSignature);
  const canCommitRestore = Boolean(isDryRunCurrent && dryRunResult?.passedGate && safetyCheck.valid && selectedStats.selectedCount > 0);

  const handleScanSnapshots = () => {
    setSnapshots(DEFAULT_SNAPSHOT_NAMES);
    setSelectedSnapshot(DEFAULT_SNAPSHOT_NAMES[0]);
    setSelectionInitializedFor('');
    setRunResult(null);
    setDryRunResult(null);
    setDryRunSignature('');
    const usingReal = Boolean(realFiles && realFiles.length > 0);
    const msg = usingReal
      ? language === 'en'
        ? `Indexed ${DEFAULT_SNAPSHOT_NAMES.length} snapshot points using loaded folder (${realFiles!.length} file(s) preview).`
        : `불러온 실제 폴더(${realFiles!.length}개) 기준 ${DEFAULT_SNAPSHOT_NAMES.length}개 스냅샷 시점을 조회했습니다.`
      : language === 'en'
      ? `Found ${DEFAULT_SNAPSHOT_NAMES.length} snapshot point(s) (real NTFS hardlink scan runs in Windows .exe).`
      : `스냅샷 ${DEFAULT_SNAPSHOT_NAMES.length}개 확인됨 (실제 NTFS 하드링크 스캔은 Windows .exe에서 실행됩니다).`;
    setNotice({ type: 'ok', text: msg });
    onRestoreLog?.('INFO', `[TimeMachine] ${msg}`);
  };

  const handleGoToStep2 = () => {
    if (!safetyCheck.valid) {
      setNotice({ type: 'err', text: safetyCheck.error || 'Invalid restore target.' });
      return;
    }
    setNotice(null);
    setStep(2);
  };

  const handleGoToStep3 = () => {
    if (!safetyCheck.valid) {
      setNotice({ type: 'err', text: safetyCheck.error || 'Invalid restore target.' });
      return;
    }
    if (selectedStats.selectedCount === 0) {
      setNotice({
        type: 'err',
        text: language === 'en' ? 'Select at least one file to continue.' : '복원할 파일을 1개 이상 선택하세요.',
      });
      return;
    }
    setNotice(null);
    setStep(3);
  };

  const toggleItem = (relPath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  };

  const handleCopyDryRunCommand = async () => {
    try {
      await navigator.clipboard.writeText(liveDryRunCli);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // clipboard blocked in sandbox
    }
  };

  const handleRunDryRunVerification = () => {
    setIsVerifyingDryRun(true);
    setRunResult(null);
    setNotice({ type: 'info', text: t(language, 'restore.dryrun_running') });
    onRestoreLog?.('INFO', `[Restore /L] 실행: ${liveDryRunCli}`);

    if (dryRunTimerRef.current !== null) window.clearTimeout(dryRunTimerRef.current);
    const sigSnapshot = currentSignature;
    const overrideCode = dryRunScenario === 'auto' ? null : Number(dryRunScenario);

    dryRunTimerRef.current = window.setTimeout(() => {
      const verification = evaluateRestoreDryRunSimulation(
        snapshotFullPath,
        restoreTarget,
        plan.items,
        selectedPaths,
        overrideCode
      );
      setDryRunResult(verification);
      setDryRunSignature(sigSnapshot);
      setIsVerifyingDryRun(false);

      if (verification.passedGate) {
        setNotice({
          type: 'ok',
          text: `${t(language, 'restore.dryrun_passed')} · ${verification.exitAnalysis.bitmaskBinary} (${verification.exitAnalysis.bitmaskSummary})`,
        });
        onRestoreLog?.(
          verification.exitAnalysis.hasWarnings ? 'WARNING' : 'SUCCESS',
          `[Restore /L] Exit=${verification.exitAnalysis.rawExitCode} (${verification.exitAnalysis.bitmaskBinary}) ${verification.exitAnalysis.bitmaskSummary}`
        );
      } else {
        setNotice({
          type: 'err',
          text: `${t(language, 'restore.dryrun_blocked')} · ${verification.exitAnalysis.title}`,
        });
        onRestoreLog?.(
          'ERROR',
          `[Restore /L BLOCKED] Exit=${verification.exitAnalysis.rawExitCode} (${verification.exitAnalysis.bitmaskBinary}) ${verification.exitAnalysis.bitmaskSummary}`
        );
      }
    }, 360);
  };

  const handleExecuteSafeRestore = () => {
    if (!canCommitRestore || !dryRunResult) {
      setNotice({ type: 'err', text: t(language, 'restore.dryrun_required') });
      return;
    }

    setIsRestoring(true);
    setRestoreProgress(0);
    setRunResult(null);
    setNotice({
      type: 'info',
      text:
        language === 'en'
          ? `Committing safe restore for ${selectedStats.selectedCount} verified file(s)...`
          : `/L 검증 완료된 ${selectedStats.selectedCount}개 파일 복원을 확정 실행 중입니다...`,
    });
    onRestoreLog?.(
      'INFO',
      `[Restore COMMIT] 시작: ${selectedSnapshot} → ${restoreTarget} (Verified Exit=${dryRunResult.exitAnalysis.rawExitCode}, .bak=${backupBeforeOverwrite ? 'ON' : 'OFF'})`
    );

    let pct = 0;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      pct = Math.min(100, pct + 25);
      setRestoreProgress(pct);
      if (pct >= 100) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const bakStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const backedUpCount = backupBeforeOverwrite ? selectedStats.overwriteCount : 0;
        const skippedCount = Math.max(0, plan.total - selectedStats.selectedCount);

        const summary: RestoreRunResult = {
          snapshotName: selectedSnapshot,
          targetPath: restoreTarget,
          restoredCount: selectedStats.selectedCount,
          backedUpCount,
          skippedCount,
          totalBytes: selectedStats.totalBytes,
          verifiedExitCode: dryRunResult.exitAnalysis.rawExitCode,
          completedAt: now.toLocaleTimeString(language === 'en' ? 'en-US' : 'ko-KR', { hour12: false }),
          backupSuffix: backedUpCount > 0 ? `.bak_${bakStamp}` : null,
        };
        setRunResult(summary);
        setIsRestoring(false);
        const doneMsg =
          language === 'en'
            ? `Safe restore committed: ${summary.restoredCount} file(s), ${summary.backedUpCount} .bak backup(s), verified Exit ${summary.verifiedExitCode}.`
            : `안전 복원 확정 완료: 복원 ${summary.restoredCount}개 / .bak 백업 ${summary.backedUpCount}개 / 스킵 ${summary.skippedCount}개 (Exit ${summary.verifiedExitCode}).`;
        setNotice({ type: 'ok', text: doneMsg });
        onRestoreLog?.('SUCCESS', `[Restore COMMIT] ${doneMsg}`);
      }
    }, 180);
  };

  const handleResetWizard = () => {
    setStep(1);
    setRestoreProgress(0);
    setRunResult(null);
    setDryRunResult(null);
    setDryRunSignature('');
    setDryRunScenario('auto');
    setNotice(null);
  };

  const stepLabels: Array<{ id: 1 | 2 | 3; label: string }> = [
    { id: 1, label: t(language, 'restore.step_browse') },
    { id: 2, label: t(language, 'restore.step_compare') },
    { id: 3, label: t(language, 'restore.step_restore') },
  ];

  return (
    <div className="rounded-2xl bg-slate-900/85 border border-violet-500/35 shadow-lg overflow-hidden">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-violet-950/25 transition-colors cursor-pointer"
      >
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-300 shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-100">{t(language, 'restore.title')}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-200 border border-violet-500/30">
                {selectedSnapshot}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold border bg-sky-500/15 text-sky-300 border-sky-500/30">
                /L Bitmask Gate
              </span>
              {contextLabel === 'runner' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                  {language === 'en' ? 'Live Log Sync' : '로그 연동'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate">{t(language, 'restore.subtitle')}</div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="p-5 pt-4 border-t border-slate-800/80 space-y-4 tm-panel-enter">
          {/* Primary Mode Switcher: Restore Browser vs Dual Snapshot Tree Compare */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-950/90 border border-slate-800 gap-1">
              <button
                type="button"
                onClick={() => setBrowserMode('restore')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  browserMode === 'restore'
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>{t(language, 'restore.mode_browse')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowserMode('compare')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  browserMode === 'compare'
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>{t(language, 'restore.mode_compare')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowserMode('retention')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  browserMode === 'retention'
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t(language, 'restore.mode_retention')}</span>
              </button>
            </div>
          </div>

          {browserMode === 'retention' && (
            <SnapshotRetentionPanel
              language={language}
              repoPath={repoPath}
              snapshots={snapshotSummaries.map((s) => ({
                name: s.name,
                sizeBytes: s.totalBytes,
                fileCount: s.fileCount,
              }))}
              onPruneSnapshots={(prunedNames) => {
                const prunedSet = new Set(prunedNames);
                const remaining = snapshots.filter((name) => !prunedSet.has(name));
                setSnapshots(remaining);
                if (remaining.length > 0 && prunedSet.has(selectedSnapshot)) {
                  setSelectedSnapshot(remaining[0]);
                  setSelectionInitializedFor('');
                  setStep(1);
                }
                setRunResult(null);
                setDryRunResult(null);
                setDryRunSignature('');
              }}
              onLog={onRestoreLog}
            />
          )}

          {browserMode === 'compare' && (
            <SnapshotTreeCompareView
              language={language}
              snapshots={snapshots}
              snapshotFilesMap={snapshotFilesMap}
              initialLeftSnapshot={snapshots[1] ?? snapshots[0]}
              initialRightSnapshot={selectedSnapshot}
              onSelectForRestore={(snapName) => {
                setSelectedSnapshot(snapName);
                setSelectionInitializedFor('');
                setDryRunResult(null);
                setDryRunSignature('');
                setBrowserMode('restore');
                setStep(2);
                onRestoreLog?.('INFO', `[TimeMachine Compare] Selected snapshot ${snapName} for restore diff.`);
              }}
            />
          )}

          {browserMode === 'restore' && (
            <div className="space-y-4">
          {/* 3-Step Wizard Bar */}
          <div className="grid grid-cols-3 gap-2">
            {stepLabels.map((s) => {
              const active = step === s.id;
              const completed = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id === 1) setStep(1);
                    else if (s.id === 2) handleGoToStep2();
                    else handleGoToStep3();
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-violet-600/30 border-violet-400/70 text-violet-100 shadow'
                      : completed
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {completed && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </div>

          {/* Live Path Safety Indicator */}
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              safetyCheck.valid
                ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-950/50 border-rose-500/50 text-rose-200'
            }`}
          >
            <div className="flex items-center space-x-2 min-w-0">
              {safetyCheck.valid ? (
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
              )}
              <span className="font-semibold truncate">
                {safetyCheck.valid ? t(language, 'restore.safety_ok') : safetyCheck.error}
              </span>
            </div>
            <span className="font-mono text-[10px] opacity-80 shrink-0 hidden sm:inline">
              {selectedSnapshot} → {restoreTarget || '—'}
            </span>
          </div>

          {/* STEP 1: Snapshot Browser & Path Config */}
          {step === 1 && (
            <div key="step-1" className="space-y-4 tm-step-enter">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300 flex items-center space-x-1">
                    <HardDrive className="w-3.5 h-3.5 text-violet-400" />
                    <span>{t(language, 'restore.repo_label')}</span>
                  </span>
                  <input
                    type="text"
                    value={repoPath}
                    onChange={(e) => setRepoPath(e.target.value)}
                    placeholder="D:\\TimeMachine_Repo"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-violet-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300 flex items-center space-x-1">
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t(language, 'restore.target_label')}</span>
                  </span>
                  <input
                    type="text"
                    value={restoreTarget}
                    onChange={(e) => setRestoreTarget(e.target.value)}
                    placeholder="D:\\Restore_Sandbox"
                    className={`w-full px-3 py-2 rounded-xl bg-slate-950 border text-slate-100 font-mono text-xs focus:outline-none ${
                      safetyCheck.valid ? 'border-slate-800 focus:border-violet-500' : 'border-rose-500/70'
                    }`}
                  />
                </label>
              </div>

              {realFiles && realFiles.length > 0 && (
                <div className="px-3 py-2 rounded-xl bg-indigo-950/40 border border-indigo-500/30 text-[11px] text-indigo-200 flex items-center space-x-2">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>
                    {language === 'en'
                      ? `Using ${realFiles.length} loaded local folder file(s) for snapshot diff preview.`
                      : `불러온 실제 로컬 폴더 파일 ${realFiles.length}개를 기준으로 스냅샷 차이 미리보기를 제공합니다.`}
                  </span>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-violet-400" />
                    <span>{t(language, 'restore.snapshot_label')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleScanSnapshots}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <FolderSearch className="w-3.5 h-3.5" />
                    <span>{t(language, 'restore.scan_btn')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {snapshotSummaries.map((snap, idx) => {
                    const isSelected = snap.name === selectedSnapshot;
                    const staggerCls = `tm-stagger-${Math.min(idx, 7)}`;
                    return (
                      <button
                        key={snap.name}
                        type="button"
                        onClick={() => {
                          setSelectedSnapshot(snap.name);
                          setSelectionInitializedFor('');
                          setRunResult(null);
                          setDryRunResult(null);
                          setDryRunSignature('');
                        }}
                        className={`p-3 rounded-xl border text-left transition-all duration-200 hover:-translate-y-0.5 cursor-pointer space-y-1.5 tm-card-enter ${staggerCls} ${
                          isSelected
                            ? 'bg-violet-950/60 border-violet-400 text-white shadow-md shadow-violet-900/30'
                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-bold truncate tabular-nums">{snap.name}</span>
                          {snap.isLatest && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold shrink-0 tm-badge-enter">
                              {t(language, 'restore.latest_badge')}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {snap.timestamp
                            ? snap.timestamp.toLocaleString(language === 'en' ? 'en-US' : 'ko-KR', {
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : snap.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {snap.newCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 tabular-nums">
                              <FilePlus2 className="w-2.5 h-2.5 shrink-0" />
                              +{snap.newCount}
                            </span>
                          )}
                          {snap.overwriteCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 tabular-nums">
                              <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                              {snap.overwriteCount}
                            </span>
                          )}
                          {snap.newCount === 0 && snap.overwriteCount === 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-400 border border-slate-700/60 tabular-nums">
                              <Equal className="w-2.5 h-2.5 shrink-0" />
                              {language === 'en' ? 'Same' : '동일'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-violet-300 flex items-center justify-between pt-0.5 tabular-nums">
                          <span>{snap.fileCount} files</span>
                          <span>{formatRestoreBytes(snap.totalBytes)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupBeforeOverwrite}
                    onChange={(e) => setBackupBeforeOverwrite(e.target.checked)}
                    className="accent-violet-500 rounded"
                  />
                  <span>{t(language, 'restore.bak_option')}</span>
                </label>

                <button
                  type="button"
                  onClick={handleGoToStep2}
                  disabled={!safetyCheck.valid}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow cursor-pointer"
                >
                  <FileDiff className="w-3.5 h-3.5" />
                  <span>{t(language, 'restore.preview_btn')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Diff Browser, Search, Filter & File Selection */}
          {step === 2 && (
            <div key="step-2" className="space-y-3 tm-step-enter">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all' as RestoreFilterMode, label: `${t(language, 'restore.filter_all')} (${plan.total})`, activeCls: 'bg-violet-600 text-white border-violet-400' },
                    { id: 'new' as RestoreFilterMode, label: `${t(language, 'restore.new_badge')} (${plan.newCount})`, activeCls: 'bg-emerald-600 text-white border-emerald-400' },
                    { id: 'overwrite' as RestoreFilterMode, label: `${t(language, 'restore.overwrite_badge')} (${plan.overwriteCount})`, activeCls: 'bg-amber-600 text-white border-amber-400' },
                    { id: 'identical' as RestoreFilterMode, label: `${t(language, 'restore.identical_badge')} (${plan.identicalCount})`, activeCls: 'bg-slate-600 text-white border-slate-400' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterMode(tab.id)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        filterMode === tab.id
                          ? tab.activeCls
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set(plan.items.filter((i) => i.changeType !== 'identical').map((i) => i.relativePath)))}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer"
                  >
                    {t(language, 'restore.select_changed')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set(plan.items.map((i) => i.relativePath)))}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer inline-flex items-center space-x-1"
                  >
                    <CheckSquare className="w-3 h-3" />
                    <span>{t(language, 'restore.select_all')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set())}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold cursor-pointer inline-flex items-center space-x-1"
                  >
                    <Square className="w-3 h-3" />
                    <span>{t(language, 'restore.clear_all')}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(language, 'restore.search_placeholder')}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="rounded-xl bg-slate-950/85 border border-slate-800 p-2 space-y-1.5 max-h-64 overflow-y-auto">
                {filteredItems.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 tm-panel-enter">
                    {language === 'en' ? 'No files match the current filter.' : '현재 필터 조건에 일치하는 파일이 없습니다.'}
                  </div>
                ) : (
                  filteredItems.map((item: RestorePlanItem, idx: number) => {
                    const delta = formatRestoreSizeDelta(item.targetSizeBytes, item.snapshotSizeBytes, item.changeType);
                    const isChecked = selectedPaths.has(item.relativePath);
                    const staggerCls = `tm-stagger-${Math.min(idx, 7)}`;
                    const rowAccent =
                      item.changeType === 'new'
                        ? isChecked
                          ? 'bg-emerald-950/20 border-emerald-500/35 hover:border-emerald-400/60'
                          : 'bg-slate-900 border-slate-800/80 hover:border-emerald-500/35'
                        : item.changeType === 'overwrite'
                        ? isChecked
                          ? 'bg-amber-950/20 border-amber-500/35 hover:border-amber-400/60'
                          : 'bg-slate-900 border-slate-800/80 hover:border-amber-500/35'
                        : 'bg-slate-900 border-slate-800/80 hover:border-slate-600';
                    const deltaBadgeCls =
                      delta.direction === 'added'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : delta.direction === 'increase'
                        ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                        : delta.direction === 'decrease'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                        : 'bg-slate-800/80 text-slate-400 border-slate-700/60';
                    return (
                      <label
                        key={`${filterMode}-${item.relativePath}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-all duration-150 tm-row-enter ${staggerCls} ${rowAccent}`}
                      >
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleItem(item.relativePath)}
                            className="accent-violet-500 rounded shrink-0"
                          />
                          <span className="font-mono text-slate-200 truncate">{item.relativePath}</span>
                          {item.changeType === 'overwrite' && backupBeforeOverwrite && isChecked && (
                            <span className="hidden sm:inline-flex items-center text-[9px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30 shrink-0 tm-badge-enter">
                              .bak
                            </span>
                          )}
                        </div>
                        <div className="flex items-center space-x-2 shrink-0 text-[10px] tabular-nums">
                          <span className="text-slate-400 font-mono hidden md:inline">
                            {item.changeType === 'overwrite'
                              ? `${formatRestoreBytes(item.targetSizeBytes)} → ${formatRestoreBytes(item.snapshotSizeBytes)}`
                              : formatRestoreBytes(item.snapshotSizeBytes)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border font-mono font-bold tm-badge-enter whitespace-nowrap ${deltaBadgeCls}`}
                            title={
                              language === 'en'
                                ? `Size difference: ${delta.label}`
                                : `용량 변화: ${delta.label}`
                            }
                          >
                            {delta.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-bold whitespace-nowrap tm-badge-enter ${
                              item.changeType === 'new'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                                : item.changeType === 'overwrite'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {item.changeType === 'new' ? (
                              <FilePlus2 className="w-3 h-3 shrink-0" />
                            ) : item.changeType === 'overwrite' ? (
                              <RefreshCw className="w-3 h-3 shrink-0" />
                            ) : (
                              <Equal className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {item.changeType === 'new'
                                ? t(language, 'restore.new_badge')
                                : item.changeType === 'overwrite'
                                ? t(language, 'restore.overwrite_badge')
                                : t(language, 'restore.identical_badge')}
                            </span>
                          </span>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t(language, 'restore.back_btn')}</span>
                </button>
                <div className="flex items-center space-x-3">
                  <span className="font-mono text-[11px] text-slate-300">
                    {selectedStats.selectedCount} / {plan.total} ({formatRestoreBytes(selectedStats.totalBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={handleGoToStep3}
                    disabled={selectedStats.selectedCount === 0}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold shadow cursor-pointer"
                  >
                    <span>{t(language, 'restore.next_btn')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: /L Dry-Run Verification + Exit Code Bitmask Gate + Commit */}
          {step === 3 && (
            <div key="step-3" className="space-y-4 tm-step-enter">
              {/* /L Command Preview & Scenario Controls */}
              <div className="rounded-xl bg-slate-950/90 border border-sky-500/35 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 text-xs font-bold text-sky-300">
                    <Terminal className="w-4 h-4" />
                    <span>{language === 'en' ? 'Dry-Run Command (/L Simulation — No Files Modified)' : '드라이런 검증 명령 (/L 시뮬레이션 — 파일 변경 없음)'}</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <select
                      value={dryRunScenario}
                      onChange={(e) => setDryRunScenario(e.target.value as DryRunScenario)}
                      aria-label="Dry-run test scenario"
                      className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px] font-semibold"
                    >
                      <option value="auto">{language === 'en' ? 'Scenario: Auto (Normal)' : '시나리오: 자동 판별 (정상)'}</option>
                      <option value="4">{language === 'en' ? 'Test: Exit 4 (Mismatch Warn)' : '테스트: Exit 4 (불일치 경고)'}</option>
                      <option value="8">{language === 'en' ? 'Test: Exit 8 (Copy Fail Block)' : '테스트: Exit 8 (복사 실패 차단)'}</option>
                      <option value="11">{language === 'en' ? 'Test: Exit 11 (1+2+8 Block)' : '테스트: Exit 11 (복합 오류 차단)'}</option>
                      <option value="16">{language === 'en' ? 'Test: Exit 16 (Fatal Block)' : '테스트: Exit 16 (치명 오류 차단)'}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCopyDryRunCommand()}
                      className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      {copiedCli ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCli ? 'Copied' : t(language, 'restore.copy_cmd')}</span>
                    </button>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-lg bg-black/60 border border-slate-800 font-mono text-[11px] text-sky-200 break-all">
                  {liveDryRunCli}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] text-slate-400 flex items-center space-x-1.5">
                    {canCommitRestore ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>
                      {canCommitRestore
                        ? t(language, 'restore.dryrun_passed')
                        : isDryRunCurrent && dryRunResult && !dryRunResult.passedGate
                        ? t(language, 'restore.dryrun_blocked')
                        : t(language, 'restore.dryrun_required')}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleRunDryRunVerification}
                    disabled={isVerifyingDryRun || isRestoring}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold shadow cursor-pointer"
                  >
                    {isVerifyingDryRun ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FlaskConical className="w-3.5 h-3.5" />
                    )}
                    <span>{t(language, 'restore.dryrun_btn')}</span>
                  </button>
                </div>
              </div>

              {/* 5-Bit Exit Code Bitmask Breakdown Visualizer */}
              {dryRunResult && (
                <div
                  key={dryRunResult.verifiedAt}
                  className={`rounded-xl border p-4 space-y-3 tm-card-enter ${
                    isDryRunCurrent && dryRunResult.passedGate
                      ? 'bg-emerald-950/25 border-emerald-500/40'
                      : 'bg-rose-950/30 border-rose-500/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-100">{dryRunResult.exitAnalysis.title}</div>
                    <div className="flex items-center space-x-2 text-[11px] font-mono tabular-nums">
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-sky-300 border border-slate-700 tm-badge-enter">
                        Exit {dryRunResult.exitAnalysis.rawExitCode}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-violet-300 border border-slate-700 tm-badge-enter">
                        {dryRunResult.exitAnalysis.bitmaskBinary}
                      </span>
                      {!isDryRunCurrent && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 tm-badge-enter">
                          Stale — re-run /L
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {dryRunResult.exitAnalysis.bits.map((bit, bitIdx) => {
                      const activeClass =
                        bit.severity === 'error'
                          ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                          : bit.severity === 'warn'
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : bit.severity === 'info'
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-emerald-500/25 border-emerald-400 text-emerald-200';
                      return (
                        <div
                          key={bit.key}
                          className={`p-2 rounded-lg border text-center text-[10px] transition-colors tm-card-enter tm-stagger-${Math.min(bitIdx, 7)} ${
                            bit.active ? activeClass : 'bg-slate-950/60 border-slate-800 text-slate-500'
                          }`}
                        >
                          <div className="font-mono font-bold tabular-nums">
                            BIT {bit.bitIndex} ({bit.bitValue})
                          </div>
                          <div className="font-semibold truncate mt-0.5">
                            {language === 'en' ? bit.labelEn : bit.labelKo}
                          </div>
                          <div className="font-mono mt-0.5">{bit.active ? 'ON (1)' : 'OFF (0)'}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-slate-300">
                    <span className="font-semibold">{dryRunResult.exitAnalysis.description}</span>{' '}
                    <span className="text-slate-400">{dryRunResult.exitAnalysis.recommendedAction}</span>
                  </div>

                  <pre className="max-h-36 overflow-y-auto p-2.5 rounded-lg bg-black/70 border border-slate-800 text-[10px] font-mono text-slate-300 whitespace-pre-wrap">
                    {dryRunResult.previewLines.join('\n')}
                  </pre>
                </div>
              )}

              {/* Final Confirmation & Progress */}
              <div className="rounded-xl bg-slate-950/85 border border-violet-500/35 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <label className="inline-flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={backupBeforeOverwrite}
                      onChange={(e) => setBackupBeforeOverwrite(e.target.checked)}
                      disabled={isRestoring}
                      className="accent-violet-500 rounded"
                    />
                    <span>{t(language, 'restore.bak_option')}</span>
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedStats.selectedCount} files · {formatRestoreBytes(selectedStats.totalBytes)} ({selectedStats.overwriteCount} overwrite)
                  </span>
                </div>

                {(isRestoring || restoreProgress > 0) && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-violet-200 font-mono">
                      <span>{isRestoring ? (language === 'en' ? 'Restoring...' : '안전 복원 진행 중...') : (language === 'en' ? 'Completed' : '완료')}</span>
                      <span>{restoreProgress}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-all duration-150"
                        style={{ width: `${restoreProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {runResult && (
                  <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/40 p-3 text-xs text-emerald-100 space-y-1 tm-panel-enter">
                    <div className="font-bold flex items-center space-x-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>
                        {language === 'en'
                          ? `Safe Restore Committed (${runResult.completedAt}, Exit ${runResult.verifiedExitCode})`
                          : `안전 복원 확정 완료 (${runResult.completedAt}, Exit ${runResult.verifiedExitCode})`}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-emerald-200/90">
                      Restored: {runResult.restoredCount} · .bak Backups: {runResult.backedUpCount} · Skipped: {runResult.skippedCount} · Size: {formatRestoreBytes(runResult.totalBytes)}
                      {runResult.backupSuffix ? ` · Suffix: ${runResult.backupSuffix}` : ''}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={isRestoring}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t(language, 'restore.back_btn')}</span>
                </button>
                <div className="flex items-center space-x-2">
                  {runResult && (
                    <button
                      type="button"
                      onClick={handleResetWizard}
                      className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>{t(language, 'restore.reset_btn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleExecuteSafeRestore}
                    disabled={!canCommitRestore || isRestoring || isVerifyingDryRun}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold shadow cursor-pointer"
                  >
                    {isRestoring ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : canCommitRestore ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>{t(language, 'restore.commit_btn')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Inline Notice */}
          {notice && (
            <div
              key={`${notice.type}-${notice.text}`}
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center space-x-2 tm-panel-enter ${
                notice.type === 'ok'
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                  : notice.type === 'err'
                  ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                  : 'bg-sky-950/50 border-sky-500/40 text-sky-200'
              }`}
            >
              {notice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : notice.type === 'err' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              )}
              <span>{notice.text}</span>
            </div>
          )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
