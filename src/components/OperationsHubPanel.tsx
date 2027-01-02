import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  HardDrive,
  History,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { BackupJob } from '../types';
import { AppLanguage } from '../utils/i18n';
import {
  BackupHistoryEntry,
  GlobalAutomationPolicy,
  buildHeadlessCliCommand,
  buildTargetedRetryCommands,
  computeHistorySummary,
  evaluateDiskSpaceThresholds,
  exportHistoryToCsv,
  extractFailedFilesFromLogs,
  formatSnapshotFolderName,
  loadGlobalAutomationPolicy,
  planLogRotation,
  saveGlobalAutomationPolicy,
} from '../utils/operationsHub';

const HISTORY_STORAGE_KEY = 'robobackup_history_v1';

interface OperationsHubPanelProps {
  currentJob?: BackupJob;
  language?: AppLanguage;
  globalPolicy?: GlobalAutomationPolicy;
  onGlobalPolicyChange?: (next: GlobalAutomationPolicy) => void;
}

const SAMPLE_LOG_LINES = [
  '2026/12/30 03:00:01 ERROR 32 (0x00000020) Copying File D:\\Source\\locked_db.sqlite',
  '2026/12/30 03:00:05 ERROR: RETRY LIMIT EXCEEDED: D:\\Source\\archive\\big.iso',
  '2026/12/30 03:00:06 ERROR 32 (0x00000020) Copying File D:\\Source\\locked_db.sqlite',
];

function loadLocalHistory(): BackupHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const OperationsHubPanel: React.FC<OperationsHubPanelProps> = ({
  currentJob,
  language = 'ko',
  globalPolicy: externalPolicy,
  onGlobalPolicyChange,
}) => {
  const uiLang: 'ko' | 'en' = language === 'en' ? 'en' : 'ko';
  const isEn = uiLang === 'en';
  const [internalPolicy, setInternalPolicy] = useState<GlobalAutomationPolicy>(() =>
    loadGlobalAutomationPolicy()
  );
  const policy = externalPolicy ?? internalPolicy;

  const updatePolicy = (patch: Partial<GlobalAutomationPolicy>) => {
    const next = { ...policy, ...patch };
    if (onGlobalPolicyChange) {
      onGlobalPolicyChange(next);
    } else {
      const saved = saveGlobalAutomationPolicy(next);
      setInternalPolicy(saved);
    }
  };

  const [copied, setCopied] = useState(false);
  const [snapshotPreview, setSnapshotPreview] = useState(() => formatSnapshotFolderName(new Date()));
  const [logSampleInput, setLogSampleInput] = useState(() => SAMPLE_LOG_LINES.join('\n'));
  const [extractedFailures, setExtractedFailures] = useState<string[]>([]);
  const [historyEntries, setHistoryEntries] = useState<BackupHistoryEntry[]>(() => loadLocalHistory());
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('');

  const resolvedSource = currentJob?.sourcePath || 'D:\\Source';
  const resolvedTarget = currentJob?.targetPath || 'D:\\Backup_Storage';

  const cliCommand = useMemo(
    () =>
      buildHeadlessCliCommand({
        exePath: 'C:\\Program Files\\RoboBackupStudio\\RoboBackupStudio.exe',
        profileName: currentJob?.name || 'Default Backup',
        runQueue: policy.cliRunQueue,
        createSnapshot: policy.cliCreateSnapshot,
        verifyHash: policy.cliVerifyHash,
        autoPrune: policy.cliAutoPrune,
        dryRun: policy.cliDryRun,
      }),
    [
      currentJob?.name,
      policy.cliRunQueue,
      policy.cliCreateSnapshot,
      policy.cliVerifyHash,
      policy.cliAutoPrune,
      policy.cliDryRun,
    ]
  );

  const retryCommands = useMemo(
    () =>
      buildTargetedRetryCommands({
        sourceRoot: resolvedSource,
        destinationRoot: resolvedTarget,
        failedPathsOrRelatives: extractedFailures,
        retryCount: 1,
        waitSeconds: 2,
      }),
    [resolvedSource, resolvedTarget, extractedFailures]
  );

  const historySummary = useMemo(() => computeHistorySummary(historyEntries), [historyEntries]);
  const diskEval = useMemo(
    () => evaluateDiskSpaceThresholds(resolvedTarget, 120 * 1024 * 1024 * 1024, 0, 512, uiLang),
    [resolvedTarget, uiLang]
  );
  const rotationPreview = useMemo(() => {
    const sampleLogs = Array.from({ length: 34 }, (_, idx) => ({
      name: `RoboBackup_Log_202612${String(Math.max(1, 30 - Math.floor(idx / 2))).padStart(2, '0')}_${String(idx).padStart(2, '0')}0000.txt`,
      sizeBytes: 256 * 1024,
      lastWriteTimeMs: Date.now() - idx * 3600 * 1000,
    }));
    return planLogRotation(sampleLogs, 30, 100);
  }, []);

  const persistPolicyNow = () => {
    const saved = saveGlobalAutomationPolicy(policy);
    if (onGlobalPolicyChange) onGlobalPolicyChange(saved);
    else setInternalPolicy(saved);
    setNotice(
      isEn
        ? 'Shared global automation policy saved to localStorage (WPF uses automation_policy_v1.json).'
        : '공유 전역 자동화 정책이 localStorage에 저장되었습니다 (WPF는 automation_policy_v1.json).'
    );
  };

  const copyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopied(true);
      setNotice(isEn ? 'Headless CLI command copied to clipboard.' : '헤드리스 CLI 명령어가 복사되었습니다.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice(isEn ? 'Failed to copy command to clipboard.' : '클립보드 복사에 실패했습니다.');
    }
  };

  const addSampleHistoryEntry = () => {
    const entry: BackupHistoryEntry = {
      id: `${Date.now()}`,
      timestampUtc: new Date().toISOString(),
      triggerSource: policy.cliDryRun ? 'cli' : 'gui',
      profileName: currentJob?.name || 'Default Backup',
      sourcePath: currentJob?.sourcePath || 'C:\\Source',
      targetPath: currentJob?.targetPath || 'D:\\Backup',
      snapshotPath: policy.cliCreateSnapshot
        ? `${(currentJob?.targetPath || 'D:\\Backup').replace(/[\\/]+$/, '')}\\${snapshotPreview}`
        : '',
      isDryRun: policy.cliDryRun,
      exitCode: 1,
      success: true,
      filesCopied: 12,
      filesFailed: 0,
      bytesCopied: 48 * 1024 * 1024,
      durationSeconds: 3.4,
      summaryMessage: isEn
        ? 'Preview history added (actual runs persist in Windows .exe)'
        : '미리보기 기록 추가됨 (실제 실행은 Windows .exe에서 저장)',
    };
    const next = [entry, ...historyEntries].slice(0, 500);
    setHistoryEntries(next);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    setNotice(
      isEn
        ? 'Web preview run history recorded to localStorage.'
        : '웹 프리뷰 실행 이력이 localStorage에 기록되었습니다.'
    );
  };

  const downloadHistoryCsv = () => {
    const csv = exportHistoryToCsv(historyEntries, uiLang);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `robobackup_history_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(isEn ? 'Run history CSV file downloaded.' : '실행 이력 CSV 파일이 다운로드되었습니다.');
  };

  const clearHistory = () => {
    setHistoryEntries([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {}
    setNotice(isEn ? 'Web preview run history cleared.' : '웹 프리뷰 실행 이력이 초기화되었습니다.');
  };

  return (
    <section className="rounded-2xl border border-cyan-500/40 bg-slate-900/90 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            <h3 className="text-base font-bold text-white">
              {isEn
                ? 'v2.28.5 Operations Stabilization & Auto-Recovery Hub (WPF Dual Sync)'
                : 'v2.28.5 운영 안정화 & 자동 복구 허브 (WPF 듀얼 동기화)'}
            </h3>
            <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
              {isEn ? '100% Desktop Parity' : '데스크탑 앱 100% 구현'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {isEn
              ? 'DPAPI encryption, DriveInfo free-space checks, native SHA-256 verification, and bounded failed-file retries execute natively in the Windows desktop (.exe) app.'
              : 'DPAPI 암호화, DriveInfo 여유 공간 점검, 실제 SHA-256 검증 및 실패 파일 제한 재시도는 Windows 데스크탑(.exe)에서 동작합니다.'}
          </p>
        </div>
        {notice && <span className="text-xs font-medium text-emerald-300">{notice}</span>}
      </div>

      {/* Shared Global Automation Policy Bar */}
      <div className="rounded-xl border border-sky-500/40 bg-slate-950/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-sky-300">
            {isEn
              ? 'Shared Global Automation Policy (automation_policy_v1.json · GUI & CLI)'
              : '공유 전역 자동화 정책 (automation_policy_v1.json · GUI & CLI 공통)'}
          </div>
          <button
            type="button"
            onClick={persistPolicyNow}
            className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isEn ? 'Save Global Policy' : '전역 정책 저장'}</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-200">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.useHeadlessCliDefault}
              onChange={(e) => updatePolicy({ useHeadlessCliDefault: e.target.checked })}
            />
            <span>
              {isEn
                ? 'Scheduler default engine: Headless CLI (.bat fallback)'
                : '스케줄러 기본 엔진: 헤드리스 CLI (.bat 폴백)'}
            </span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.autoVerifyHashAfterBackup}
              onChange={(e) => updatePolicy({ autoVerifyHashAfterBackup: e.target.checked })}
            />
            <span>
              {isEn
                ? 'Auto-verify SHA-256 after backup (changed files first)'
                : '백업 완료 후 SHA-256 자동 검증 (변경 파일 우선)'}
            </span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.autoRetryFailedFilesAfterBackup}
              onChange={(e) => updatePolicy({ autoRetryFailedFilesAfterBackup: e.target.checked })}
            />
            <span className="text-amber-300">
              {isEn ? 'Auto-retry failed/mismatched files' : '실패/불일치 파일 자동 재시도'}
            </span>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">{isEn ? 'Max retry rounds:' : '최대 재시도 라운드:'}</span>
            <input
              type="number"
              min={0}
              max={2}
              value={policy.maxAutoRetryRounds}
              onChange={(e) =>
                updatePolicy({
                  maxAutoRetryRounds: Math.min(2, Math.max(0, Math.trunc(Number(e.target.value) || 0))),
                })
              }
              className="w-12 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-amber-300"
            />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.enableMassDeleteGuard}
              onChange={(e) => updatePolicy({ enableMassDeleteGuard: e.target.checked })}
            />
            <span className="text-rose-300">
              {isEn ? '/MIR Mass-Delete Guard' : '/MIR 대량 삭제 가드'}
            </span>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">{isEn ? 'Limit (%):' : '한도(%):'}</span>
            <input
              type="number"
              min={1}
              max={100}
              value={policy.maxMirrorDeletePercent}
              onChange={(e) =>
                updatePolicy({
                  maxMirrorDeletePercent: Math.min(100, Math.max(1, Math.trunc(Number(e.target.value) || 20))),
                })
              }
              className="w-12 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-rose-300"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">{isEn ? 'Limit (files):' : '한도(건):'}</span>
            <input
              type="number"
              min={0}
              max={1000000}
              value={policy.maxMirrorDeleteCount}
              onChange={(e) =>
                updatePolicy({
                  maxMirrorDeleteCount: Math.min(1000000, Math.max(0, Math.trunc(Number(e.target.value) || 0))),
                })
              }
              className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center font-mono text-rose-300"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Headless CLI Builder */}
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Terminal className="w-4 h-4 text-sky-400" />
              <span>{isEn ? 'Headless CLI Unattended Builder' : '헤드리스 CLI 무인 실행 빌더'}</span>
            </div>
            <button
              onClick={copyCli}
              className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isEn ? 'Copied' : '복사됨') : (isEn ? 'Copy' : '복사')}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.cliRunQueue}
                onChange={(e) => updatePolicy({ cliRunQueue: e.target.checked })}
              />
              <span>--run-queue</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.cliCreateSnapshot}
                onChange={(e) => updatePolicy({ cliCreateSnapshot: e.target.checked })}
              />
              <span>--snapshot</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.cliVerifyHash}
                onChange={(e) => updatePolicy({ cliVerifyHash: e.target.checked })}
              />
              <span>--verify-hash</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.cliAutoPrune}
                onChange={(e) => updatePolicy({ cliAutoPrune: e.target.checked })}
              />
              <span>--prune</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.cliDryRun}
                onChange={(e) => updatePolicy({ cliDryRun: e.target.checked })}
              />
              <span>--dry-run</span>
            </label>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-2.5 font-mono text-[11px] text-sky-300">
            {cliCommand}
          </pre>
        </div>

        {/* Snapshot Auto-Create + Disk/Log/DPAPI */}
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Camera className="w-4 h-4 text-emerald-400" />
              <span>{isEn ? 'Auto-Snapshot · Disk/Logs · DPAPI' : '스냅샷 자동 생성 · 디스크/로그 · DPAPI'}</span>
            </div>
            <button
              onClick={() => setSnapshotPreview(formatSnapshotFolderName(new Date()))}
              className="flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isEn ? 'Refresh Timestamp' : '시점 갱신'}</span>
            </button>
          </div>
          <div className="space-y-1.5 text-xs text-slate-300">
            <p className="font-mono text-emerald-300">
              {isEn ? `Folder pattern: ${snapshotPreview}` : `폴더 규칙: ${snapshotPreview}`}
            </p>
            <p className="flex items-center gap-1.5 text-slate-300">
              <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {isEn
                  ? `${diskEval.message} (Rotation preview: keep ${rotationPreview.kept.length} / prune ${rotationPreview.toDelete.length})`
                  : `${diskEval.message} (로테이션 예시: 유지 ${rotationPreview.kept.length} / 삭제 ${rotationPreview.toDelete.length})`}
              </span>
            </p>
            <p className="flex items-center gap-1.5 text-slate-300">
              <KeyRound className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>
                {isEn
                  ? 'DPAPI (crypt32.dll) encrypted credential storage works natively in Windows WPF with zero NuGet dependencies.'
                  : 'DPAPI(crypt32.dll) 보안 저장소는 NuGet 의존성 없이 Windows WPF 앱에서 암호화·복호화합니다.'}
              </span>
            </p>
          </div>
        </div>

        {/* Failed File Extractor & Targeted Retry Command Preview */}
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-100">
              {isEn ? 'Failed File Extractor & Targeted Retry' : '실패 파일 추출기 & 타깃 재시도'}
            </span>
            <button
              onClick={() =>
                setExtractedFailures(extractFailedFilesFromLogs(logSampleInput.split(/\r?\n/)))
              }
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-500 cursor-pointer"
            >
              {isEn ? 'Extract Error Paths' : '오류 경로 추출'}
            </button>
          </div>
          <textarea
            value={logSampleInput}
            onChange={(e) => setLogSampleInput(e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-slate-800 bg-slate-900 p-2 font-mono text-[11px] text-slate-200"
          />
          {extractedFailures.length > 0 && (
            <div className="space-y-1.5">
              <ul className="space-y-1 text-[11px] font-mono text-amber-300">
                {extractedFailures.map((f) => (
                  <li key={f} className="truncate">
                    • {f}
                  </li>
                ))}
              </ul>
              {retryCommands.length > 0 && (
                <div className="rounded-lg border border-emerald-500/30 bg-slate-900 p-2 space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                    <RefreshCw className="w-3 h-3" />
                    <span>
                      {isEn
                        ? `Safety-validated targeted retry commands (${retryCommands.length})`
                        : `안전 검증 통과 타깃 재시도 명령 (${retryCommands.length}건)`}
                    </span>
                  </div>
                  {retryCommands.map((cmd) => (
                    <pre
                      key={cmd.relativePath}
                      className="overflow-x-auto font-mono text-[10px] text-emerald-200"
                    >
                      {cmd.command}
                    </pre>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Persistent History Preview */}
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <History className="w-4 h-4 text-cyan-400" />
              <span>{isEn ? 'Execution History Ledger (Preview)' : '실행 이력 원장 (프리뷰)'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={addSampleHistoryEntry}
                className="rounded-lg bg-cyan-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-cyan-600 cursor-pointer"
              >
                {isEn ? 'Add Sample' : '샘플 기록'}
              </button>
              <button
                onClick={downloadHistoryCsv}
                disabled={historyEntries.length === 0}
                className="flex items-center gap-1 rounded-lg bg-slate-700 px-2 py-1 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
              <button
                onClick={clearHistory}
                disabled={historyEntries.length === 0}
                className="rounded-lg bg-rose-900/70 px-2 py-1 text-[11px] font-bold text-rose-200 disabled:opacity-40 cursor-pointer"
                title={isEn ? 'Reset History' : '초기화'}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            {historySummary.totalRuns === 0
              ? isEn
                ? 'No records yet (WPF desktop saves up to 500 entries in %LOCALAPPDATA%\\RoboBackupStudio\\history_v1.json)'
                : '기록 없음 (WPF 앱은 %LOCALAPPDATA%\\RoboBackupStudio\\history_v1.json에 최대 500건 저장)'
              : isEn
              ? `Total ${historySummary.totalRuns} · Succeeded ${historySummary.successRuns} (${historySummary.successRatePercent}%) · Failed ${historySummary.failedRuns} · Last ${historySummary.lastRunLabel}`
              : `총 ${historySummary.totalRuns}회 · 성공 ${historySummary.successRuns}회 (${historySummary.successRatePercent}%) · 실패 ${historySummary.failedRuns}회 · 최근 ${historySummary.lastRunLabel}`}
          </p>
          {historyEntries.length > 0 && (
            <div className="space-y-2">
              <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] font-mono">
                {historyEntries.slice(0, 6).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setSelectedHistoryId(item.id)}
                    className={`w-full flex items-center justify-between rounded px-2 py-1 text-left cursor-pointer ${
                      selectedHistoryId === item.id
                        ? 'bg-cyan-950/80 border border-cyan-500/50 text-white'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">
                      {item.timestampUtc.replace('T', ' ').slice(0, 19)} · {item.profileName}
                    </span>
                    <span
                      className={
                        item.isDryRun
                          ? 'text-sky-300'
                          : item.success
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }
                    >
                      {item.isDryRun
                        ? 'DRY-RUN'
                        : item.success
                        ? isEn
                          ? 'Success'
                          : '성공'
                        : isEn
                        ? 'Failed'
                        : '실패'}
                    </span>
                  </button>
                ))}
              </div>
              {(() => {
                const active = historyEntries.find((h) => h.id === selectedHistoryId);
                if (!active) return null;
                return (
                  <div className="rounded-lg border border-slate-800 bg-slate-900 p-2 font-mono text-[10px] text-slate-300 space-y-0.5">
                    <div>
                      {isEn ? 'Paths:' : '경로:'} {active.sourcePath} → {active.targetPath}
                    </div>
                    <div>
                      {isEn
                        ? `ExitCode=${active.exitCode} · Copied ${active.filesCopied} / Failed ${active.filesFailed} · ${active.durationSeconds.toFixed(1)}s`
                        : `ExitCode=${active.exitCode} · 복사 ${active.filesCopied}건 / 실패 ${active.filesFailed}건 · ${active.durationSeconds.toFixed(1)}s`}
                    </div>
                    <div className="text-slate-400">{active.summaryMessage}</div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

