/**
 * [v2.27.4] Operations Hub pure TypeScript utilities
 * Dual-synced with C# WPF Core services:
 * - Core/RoboTimeMachineSnapshotCreator.cs (immutable unchanged-only hardlink seeding)
 * - Core/RoboHeadlessCliRunner.cs (lock, full options, mass-delete guard)
 * - Core/BackupSafetyValidator.cs (evaluateMassDeleteGuard)
 * - Core/DiskSpaceAndLogService.cs
 * - Core/BackupIntegrityService.cs (changed-first priority verification)
 * - Core/BackupHistoryService.cs
 */

import { sanitizeCsvCell } from './snapshotRetention';

export interface HeadlessCliOptions {
  isCliMode: boolean;
  showHelp: boolean;
  runQueue: boolean;
  profileName: string;
  createSnapshot: boolean;
  verifyHash: boolean;
  autoPrune: boolean;
  dryRun: boolean;
}

export interface BackupHistoryEntry {
  id: string;
  timestampUtc: string;
  triggerSource: 'gui' | 'cli' | 'queue' | 'scheduler';
  profileName: string;
  sourcePath: string;
  targetPath: string;
  snapshotPath: string;
  isDryRun: boolean;
  exitCode: number;
  success: boolean;
  filesCopied: number;
  filesFailed: number;
  bytesCopied: number;
  durationSeconds: number;
  summaryMessage: string;
}

export interface BackupHistorySummary {
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  totalBytesCopied: number;
  successRatePercent: number;
  lastRunLabel: string;
}

export interface LogFileMeta {
  name: string;
  sizeBytes: number;
  lastWriteTimeMs: number;
}

export interface LogRotationPlan {
  kept: LogFileMeta[];
  toDelete: LogFileMeta[];
  reclaimedBytes: number;
}

export type DiskSpaceStatus = 'ok' | 'warn' | 'insufficient' | 'info';

export interface DiskSpaceEvaluation {
  status: DiskSpaceStatus;
  canProceed: boolean;
  message: string;
}

export function formatSnapshotFolderName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function buildHeadlessCliCommand(opts: {
  exePath?: string;
  profileName?: string;
  runQueue?: boolean;
  createSnapshot?: boolean;
  verifyHash?: boolean;
  autoPrune?: boolean;
  dryRun?: boolean;
}): string {
  const safeExe = (opts.exePath?.trim() || 'RoboBackupStudio.exe').replace(/"/g, '');
  const parts: string[] = [`"${safeExe}"`];

  if (opts.runQueue) {
    parts.push('--run-queue');
  } else if (opts.profileName?.trim()) {
    const safeName = opts.profileName.trim().replace(/["\r\n]/g, '');
    parts.push('--run-profile', `"${safeName}"`);
  }

  if (opts.createSnapshot) parts.push('--snapshot');
  if (opts.verifyHash) parts.push('--verify-hash');
  if (opts.autoPrune) parts.push('--prune');
  if (opts.dryRun) parts.push('--dry-run');

  return parts.join(' ');
}

export function parseHeadlessCliArgs(args: string[]): HeadlessCliOptions {
  const opts: HeadlessCliOptions = {
    isCliMode: false,
    showHelp: false,
    runQueue: false,
    profileName: '',
    createSnapshot: false,
    verifyHash: false,
    autoPrune: false,
    dryRun: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = (args[i] ?? '').trim().toLowerCase();
    switch (arg) {
      case '--help':
      case '-h':
      case '/?':
        opts.isCliMode = true;
        opts.showHelp = true;
        break;
      case '--run-queue':
        opts.isCliMode = true;
        opts.runQueue = true;
        break;
      case '--run-profile':
        opts.isCliMode = true;
        if (i + 1 < args.length) {
          opts.profileName = (args[++i] ?? '').trim();
        }
        break;
      case '--snapshot':
        opts.createSnapshot = true;
        break;
      case '--verify-hash':
        opts.verifyHash = true;
        break;
      case '--prune':
        opts.autoPrune = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
    }
  }

  return opts;
}

export function extractFailedFilesFromLogs(lines: string[]): string[] {
  const failed: string[] = [];
  const seen = new Set<string>();
  const errorLineRegex = /(?:\bERROR\s+\d+\s+\(0x[0-9a-fA-F]+\)|ERROR:\s*RETRY LIMIT EXCEEDED|오류\s+\d+\s+\(0x[0-9a-fA-F]+\)|재시도\s*제한\s*초과|RETRY LIMIT EXCEEDED)/i;
  const errorDirRegex = /(?:(?:ERROR|오류)\s+\d+\s+\(0x[0-9a-fA-F]+\).*?(?:(?:Copying|Deleting|Accessing|Creating|Scanning)\s+(?:Directory|디렉터리)|디렉터리(?:를|에|\s+만들기|\s+복사|\s+삭제|\s+액세스|\s+검사)))/i;
  const errorPathRegex = /(?:(?:ERROR|오류)\s+\d+\s+\(0x[0-9a-fA-F]+\).*?(?:Copying|Deleting|Accessing)\s+File\s+|(?:ERROR|오류):\s*(?:RETRY LIMIT EXCEEDED|재시도\s*제한\s*초과).*?:\s+)([^\r\n]+)$/i;
  const koreanFileRegex = /오류\s+\d+\s+\(0x[0-9a-fA-F]+\).*?파일.*?\s((?:[a-zA-Z]:\\|\\\\[^\\]+\\[^\\]+\\)[^\r\n"<>|]+)$/i;
  const winPathRegex = /((?:[a-zA-Z]:\\|\\\\[^\\]+\\[^\\]+\\)[^\r\n"<>|]+)/;

  for (const raw of lines) {
    if (!raw || !raw.trim()) continue;
    const line = raw.trim();
    if (!errorLineRegex.test(line)) continue;
    if (errorDirRegex.test(line)) continue;

    const match = errorPathRegex.exec(line);
    let candidate = match?.[1]?.trim() ?? '';
    if (!candidate) {
      const km = koreanFileRegex.exec(line);
      candidate = km?.[1]?.trim() ?? '';
    }
    if (!candidate) {
      const pathMatch = winPathRegex.exec(line);
      candidate = pathMatch?.[1]?.trim() ?? '';
    }

    if (candidate) {
      const key = candidate.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        failed.push(candidate);
      }
    }
  }

  return failed;
}

export function planLogRotation(
  files: LogFileMeta[],
  maxFiles = 30,
  maxTotalSizeMb = 100,
  activeFileName?: string
): LogRotationPlan {
  const safeMaxFiles = Math.max(1, Math.floor(maxFiles));
  const maxBytes = Math.max(1, maxTotalSizeMb) * 1024 * 1024;
  const activeKey = activeFileName?.trim().toLowerCase() ?? '';

  const eligible = files
    .filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        lower.endsWith('.txt') &&
        (lower.startsWith('robobackup_log_') || lower.startsWith('robobackup_report_'))
      );
    })
    .sort((a, b) => {
      if (b.lastWriteTimeMs !== a.lastWriteTimeMs) return b.lastWriteTimeMs - a.lastWriteTimeMs;
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    });

  const kept: LogFileMeta[] = [];
  const toDelete: LogFileMeta[] = [];
  let runningBytes = 0;
  let reclaimedBytes = 0;

  for (const file of eligible) {
    const isActive = activeKey !== '' && file.name.toLowerCase() === activeKey;
    const overCount = kept.length >= safeMaxFiles;
    const overSize = runningBytes + Math.max(0, file.sizeBytes) > maxBytes;

    if (!isActive && (overCount || overSize)) {
      toDelete.push(file);
      reclaimedBytes += Math.max(0, file.sizeBytes);
    } else {
      kept.push(file);
      runningBytes += Math.max(0, file.sizeBytes);
    }
  }

  return { kept, toDelete, reclaimedBytes };
}

export function evaluateDiskSpaceThresholds(
  targetPath: string,
  freeBytes: number,
  requiredBytes = 0,
  reserveMb = 512,
  language: 'ko' | 'en' = 'ko'
): DiskSpaceEvaluation {
  const isEn = language === 'en';
  const target = (targetPath ?? '').trim();
  if (!target) {
    return {
      status: 'warn',
      canProceed: false,
      message: isEn
        ? 'Destination path is empty; free disk space cannot be checked.'
        : '대상 경로가 비어 있어 디스크 여유 공간을 확인할 수 없습니다.',
    };
  }
  if (target.startsWith('\\\\') || target.startsWith('//')) {
    return {
      status: 'info',
      canProceed: true,
      message: isEn
        ? 'UNC network path skips local DriveInfo free-space lookup.'
        : 'UNC 네트워크 경로는 로컬 DriveInfo 조회가 제한되어 건너뜁니다.',
    };
  }

  const reserveBytes = Math.max(0, reserveMb) * 1024 * 1024;
  const needed = Math.max(0, requiredBytes) + reserveBytes;
  if (needed > 0 && freeBytes < needed) {
    return {
      status: 'insufficient',
      canProceed: false,
      message: isEn
        ? 'Insufficient free space: free up required capacity plus reserve space.'
        : '여유 공간 부족: 필요 용량 및 예비 공간을 확보하세요.',
    };
  }
  if (freeBytes < Math.max(reserveBytes * 2, 1024 * 1024 * 1024)) {
    return {
      status: 'warn',
      canProceed: true,
      message: isEn
        ? 'Low disk space warning: destination volume is approaching threshold.'
        : '여유 공간 주의: 디스크 잔여 용량이 임계치에 근접했습니다.',
    };
  }
  return {
    status: 'ok',
    canProceed: true,
    message: isEn
      ? 'Disk space healthy: safe to start backup.'
      : '여유 공간 정상: 백업을 안전하게 시작할 수 있습니다.',
  };
}

export function computeHistorySummary(entries: BackupHistoryEntry[]): BackupHistorySummary {
  if (!entries.length) {
    return {
      totalRuns: 0,
      successRuns: 0,
      failedRuns: 0,
      totalBytesCopied: 0,
      successRatePercent: 0,
      lastRunLabel: '-',
    };
  }

  const sorted = [...entries].sort((a, b) => b.timestampUtc.localeCompare(a.timestampUtc));
  const realRuns = entries.filter((e) => !e.isDryRun);
  const successRuns = realRuns.filter((e) => e.success).length;
  const failedRuns = realRuns.filter((e) => !e.success).length;
  const totalBytesCopied = realRuns.reduce((sum, e) => sum + Math.max(0, e.bytesCopied), 0);

  return {
    totalRuns: entries.length,
    successRuns,
    failedRuns,
    totalBytesCopied,
    successRatePercent:
      realRuns.length > 0 ? Math.round((successRuns * 1000) / realRuns.length) / 10 : 0,
    lastRunLabel: sorted[0].timestampUtc.replace('T', ' ').slice(0, 19),
  };
}

export function exportHistoryToCsv(
  entries: BackupHistoryEntry[],
  language: 'ko' | 'en' = 'ko'
): string {
  const isEn = language === 'en';
  const header =
    'Timestamp,Trigger,Profile,Status,DryRun,ExitCode,FilesCopied,FilesFailed,BytesCopied,DurationSec,SourcePath,TargetPath,SnapshotPath,Summary';
  const rows = entries.map((e) =>
    [
      sanitizeCsvCell(e.timestampUtc.replace('T', ' ').slice(0, 19)),
      sanitizeCsvCell(e.triggerSource),
      sanitizeCsvCell(e.profileName),
      sanitizeCsvCell(
        e.isDryRun ? 'DRY-RUN' : e.success ? (isEn ? 'Success' : '성공') : (isEn ? 'Failed' : '실패')
      ),
      e.isDryRun ? 'true' : 'false',
      String(e.exitCode),
      String(e.filesCopied),
      String(e.filesFailed),
      String(e.bytesCopied),
      e.durationSeconds.toFixed(1),
      sanitizeCsvCell(e.sourcePath),
      sanitizeCsvCell(e.targetPath),
      sanitizeCsvCell(e.snapshotPath),
      sanitizeCsvCell(e.summaryMessage),
    ].join(',')
  );

  return `\uFEFF${header}\n${rows.join('\n')}`;
}

export const AUTOMATION_POLICY_STORAGE_KEY = 'robobackup_automation_policy_v1';

export interface GlobalAutomationPolicy {
  useHeadlessCliDefault: boolean;
  cliRunQueue: boolean;
  cliCreateSnapshot: boolean;
  cliVerifyHash: boolean;
  cliAutoPrune: boolean;
  cliDryRun: boolean;
  autoVerifyHashAfterBackup: boolean;
  verifySampleCount: number;
  autoRetryFailedFilesAfterBackup: boolean;
  maxAutoRetryRounds: number;
  enableMassDeleteGuard: boolean;
  maxMirrorDeletePercent: number;
  maxMirrorDeleteCount: number;
  retentionMinKeepLatest: number;
  retentionKeepDaily: number;
  retentionKeepWeekly: number;
  retentionKeepMonthly: number;
  retentionMaxSnapshots: number;
  retentionMaxAgeDays: number;
  retentionMaxTotalSizeMb: number;
  isMinimizeToTrayEnabled: boolean;
  isTrayNotificationEnabled: boolean;
  isBackupTriggerNotifyEnabled: boolean;
  isBackupCompleteNotifyEnabled: boolean;
  isScheduledBackupNotifyEnabled: boolean;
  updatedAtUtc: string;
}

export const DEFAULT_GLOBAL_AUTOMATION_POLICY: GlobalAutomationPolicy = {
  useHeadlessCliDefault: true,
  cliRunQueue: false,
  cliCreateSnapshot: false,
  cliVerifyHash: true,
  cliAutoPrune: false,
  cliDryRun: false,
  autoVerifyHashAfterBackup: true,
  verifySampleCount: 50,
  autoRetryFailedFilesAfterBackup: true,
  maxAutoRetryRounds: 1,
  enableMassDeleteGuard: true,
  maxMirrorDeletePercent: 20,
  maxMirrorDeleteCount: 500,
  retentionMinKeepLatest: 2,
  retentionKeepDaily: 7,
  retentionKeepWeekly: 4,
  retentionKeepMonthly: 6,
  retentionMaxSnapshots: 0,
  retentionMaxAgeDays: 0,
  retentionMaxTotalSizeMb: 0,
  isMinimizeToTrayEnabled: true,
  isTrayNotificationEnabled: true,
  isBackupTriggerNotifyEnabled: true,
  isBackupCompleteNotifyEnabled: true,
  isScheduledBackupNotifyEnabled: true,
  updatedAtUtc: '',
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
};

export function normalizeGlobalAutomationPolicy(
  raw?: Partial<GlobalAutomationPolicy> | null
): GlobalAutomationPolicy {
  const base = DEFAULT_GLOBAL_AUTOMATION_POLICY;
  const input = raw ?? {};
  return {
    useHeadlessCliDefault:
      typeof input.useHeadlessCliDefault === 'boolean'
        ? input.useHeadlessCliDefault
        : base.useHeadlessCliDefault,
    cliRunQueue: typeof input.cliRunQueue === 'boolean' ? input.cliRunQueue : base.cliRunQueue,
    cliCreateSnapshot:
      typeof input.cliCreateSnapshot === 'boolean' ? input.cliCreateSnapshot : base.cliCreateSnapshot,
    cliVerifyHash:
      typeof input.cliVerifyHash === 'boolean' ? input.cliVerifyHash : base.cliVerifyHash,
    cliAutoPrune:
      typeof input.cliAutoPrune === 'boolean' ? input.cliAutoPrune : base.cliAutoPrune,
    cliDryRun: typeof input.cliDryRun === 'boolean' ? input.cliDryRun : base.cliDryRun,
    autoVerifyHashAfterBackup:
      typeof input.autoVerifyHashAfterBackup === 'boolean'
        ? input.autoVerifyHashAfterBackup
        : base.autoVerifyHashAfterBackup,
    verifySampleCount: clampInt(input.verifySampleCount, 0, 5000, base.verifySampleCount),
    autoRetryFailedFilesAfterBackup:
      typeof input.autoRetryFailedFilesAfterBackup === 'boolean'
        ? input.autoRetryFailedFilesAfterBackup
        : base.autoRetryFailedFilesAfterBackup,
    maxAutoRetryRounds: clampInt(input.maxAutoRetryRounds, 0, 2, base.maxAutoRetryRounds),
    enableMassDeleteGuard:
      typeof input.enableMassDeleteGuard === 'boolean'
        ? input.enableMassDeleteGuard
        : base.enableMassDeleteGuard,
    maxMirrorDeletePercent: clampInt(
      input.maxMirrorDeletePercent,
      1,
      100,
      base.maxMirrorDeletePercent
    ),
    maxMirrorDeleteCount: clampInt(
      input.maxMirrorDeleteCount,
      0,
      1000000,
      base.maxMirrorDeleteCount
    ),
    retentionMinKeepLatest: clampInt(input.retentionMinKeepLatest, 1, 50, base.retentionMinKeepLatest),
    retentionKeepDaily: clampInt(input.retentionKeepDaily, 0, 365, base.retentionKeepDaily),
    retentionKeepWeekly: clampInt(input.retentionKeepWeekly, 0, 104, base.retentionKeepWeekly),
    retentionKeepMonthly: clampInt(input.retentionKeepMonthly, 0, 120, base.retentionKeepMonthly),
    retentionMaxSnapshots: clampInt(input.retentionMaxSnapshots, 0, 1000, base.retentionMaxSnapshots),
    retentionMaxAgeDays: clampInt(input.retentionMaxAgeDays, 0, 3650, base.retentionMaxAgeDays),
    retentionMaxTotalSizeMb: clampInt(
      input.retentionMaxTotalSizeMb,
      0,
      10000000,
      base.retentionMaxTotalSizeMb
    ),
    isMinimizeToTrayEnabled:
      typeof input.isMinimizeToTrayEnabled === 'boolean'
        ? input.isMinimizeToTrayEnabled
        : base.isMinimizeToTrayEnabled,
    isTrayNotificationEnabled:
      typeof input.isTrayNotificationEnabled === 'boolean'
        ? input.isTrayNotificationEnabled
        : base.isTrayNotificationEnabled,
    isBackupTriggerNotifyEnabled:
      typeof input.isBackupTriggerNotifyEnabled === 'boolean'
        ? input.isBackupTriggerNotifyEnabled
        : base.isBackupTriggerNotifyEnabled,
    isBackupCompleteNotifyEnabled:
      typeof input.isBackupCompleteNotifyEnabled === 'boolean'
        ? input.isBackupCompleteNotifyEnabled
        : base.isBackupCompleteNotifyEnabled,
    isScheduledBackupNotifyEnabled:
      typeof input.isScheduledBackupNotifyEnabled === 'boolean'
        ? input.isScheduledBackupNotifyEnabled
        : base.isScheduledBackupNotifyEnabled,
    updatedAtUtc: typeof input.updatedAtUtc === 'string' ? input.updatedAtUtc : '',
  };
}

export const GLOBAL_POLICY_CHANGED_EVENT = 'robobackup:global-policy-changed';

export function loadGlobalAutomationPolicy(): GlobalAutomationPolicy {
  try {
    const raw = localStorage.getItem(AUTOMATION_POLICY_STORAGE_KEY);
    if (!raw) return DEFAULT_GLOBAL_AUTOMATION_POLICY;
    return normalizeGlobalAutomationPolicy(JSON.parse(raw) as Partial<GlobalAutomationPolicy>);
  } catch {
    return DEFAULT_GLOBAL_AUTOMATION_POLICY;
  }
}

export function saveGlobalAutomationPolicy(policy: GlobalAutomationPolicy): GlobalAutomationPolicy {
  const normalized: GlobalAutomationPolicy = {
    ...normalizeGlobalAutomationPolicy(policy),
    updatedAtUtc: new Date().toISOString(),
  };
  try {
    localStorage.setItem(AUTOMATION_POLICY_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(GLOBAL_POLICY_CHANGED_EVENT, { detail: normalized }));
    } catch {
      // ignore event dispatch errors
    }
  }
  return normalized;
}

export function toRetentionPolicyFromGlobal(policy: GlobalAutomationPolicy) {
  const n = normalizeGlobalAutomationPolicy(policy);
  return {
    minKeepLatest: n.retentionMinKeepLatest,
    keepDaily: n.retentionKeepDaily,
    keepWeekly: n.retentionKeepWeekly,
    keepMonthly: n.retentionKeepMonthly,
    maxSnapshots: n.retentionMaxSnapshots,
    maxAgeDays: n.retentionMaxAgeDays,
    maxTotalSizeMb: n.retentionMaxTotalSizeMb,
  };
}

export interface ScheduledTaskActionResolution {
  commandLine: string;
  usedFallback: boolean;
  modeLabel: string;
}

export function resolveScheduledTaskAction(opts: {
  exePath?: string;
  exeExists?: boolean;
  profileName?: string;
  fallbackBatPath: string;
  policy: GlobalAutomationPolicy;
}): ScheduledTaskActionResolution {
  const normalized = normalizeGlobalAutomationPolicy(opts.policy);
  const safeExe = (opts.exePath ?? '').trim().replace(/"/g, '');
  const safeBat = (opts.fallbackBatPath ?? '').trim().replace(/"/g, '');
  const exeAvailable = opts.exeExists !== false && safeExe.length > 0;

  if (normalized.useHeadlessCliDefault && exeAvailable) {
    const commandLine = buildHeadlessCliCommand({
      exePath: safeExe,
      profileName: opts.profileName,
      runQueue: normalized.cliRunQueue,
      createSnapshot: normalized.cliCreateSnapshot,
      verifyHash: normalized.cliVerifyHash,
      autoPrune: normalized.cliAutoPrune,
      dryRun: normalized.cliDryRun,
    });
    return {
      commandLine,
      usedFallback: false,
      modeLabel: '헤드리스 CLI 무인 모드 (기본)',
    };
  }

  return {
    commandLine: `"${safeBat}"`,
    usedFallback: true,
    modeLabel: normalized.useHeadlessCliDefault
      ? '배치 스크립트(.bat) 자동 폴백 (실행 파일 미감지)'
      : '배치 스크립트(.bat) 폴백 모드',
  };
}

export function splitCommandLineForTaskXml(commandLine: string): {
  command: string;
  arguments: string;
} {
  const trimmed = (commandLine || '').trim();
  if (!trimmed) {
    return { command: 'cmd.exe', arguments: '' };
  }
  if (trimmed.startsWith('"')) {
    const closeIdx = trimmed.indexOf('"', 1);
    if (closeIdx > 1) {
      return {
        command: trimmed.slice(1, closeIdx),
        arguments: trimmed.slice(closeIdx + 1).trim(),
      };
    }
  }
  const spaceIdx = trimmed.indexOf(' ');
  if (spaceIdx > 0) {
    return {
      command: trimmed.slice(0, spaceIdx),
      arguments: trimmed.slice(spaceIdx + 1).trim(),
    };
  }
  return { command: trimmed, arguments: '' };
}

export interface TargetedRetryCommand {
  relativePath: string;
  sourceDir: string;
  destinationDir: string;
  fileName: string;
  command: string;
}

const hasControlChars = (value: string): boolean => /[\x00-\x1f\x7f]/.test(value);

const normalizeWinPath = (raw: string): string =>
  raw.trim().replace(/\//g, '\\').replace(/\\+$/, '');

const splitWinDirAndFile = (fullPath: string): { dir: string; file: string } => {
  const idx = fullPath.lastIndexOf('\\');
  if (idx < 0) return { dir: '', file: fullPath };
  const dir = fullPath.slice(0, idx);
  const file = fullPath.slice(idx + 1);
  return { dir: dir.endsWith(':') ? `${dir}\\` : dir, file };
};

export function buildTargetedRetryCommands(opts: {
  sourceRoot: string;
  destinationRoot: string;
  failedPathsOrRelatives: string[];
  retryCount?: number;
  waitSeconds?: number;
  useFft?: boolean;
}): TargetedRetryCommand[] {
  const srcRoot = normalizeWinPath(opts.sourceRoot || '');
  const dstRoot = normalizeWinPath(opts.destinationRoot || '');
  if (!srcRoot || !dstRoot || hasControlChars(srcRoot) || hasControlChars(dstRoot)) {
    return [];
  }

  const r = clampInt(opts.retryCount, 0, 5, 1);
  const w = clampInt(opts.waitSeconds, 0, 30, 2);
  const fft = opts.useFft !== false ? ' /FFT' : '';
  const srcPrefix = `${srcRoot.toLowerCase()}\\`;
  const results: TargetedRetryCommand[] = [];
  const seen = new Set<string>();

  for (const rawEntry of opts.failedPathsOrRelatives || []) {
    if (!rawEntry || !rawEntry.trim() || hasControlChars(rawEntry)) continue;
    const cleaned = rawEntry.trim().replace(/^["']|["']$/g, '').replace(/\//g, '\\');
    if (cleaned.includes('..')) {
      const segments = cleaned.split('\\').filter(Boolean);
      if (segments.includes('..')) continue;
    }

    let relativePath = '';
    const isAbsolute = /^[a-zA-Z]:\\/.test(cleaned) || cleaned.startsWith('\\\\');
    if (isAbsolute) {
      if (!cleaned.toLowerCase().startsWith(srcPrefix)) continue;
      relativePath = cleaned.slice(srcRoot.length + 1);
    } else {
      relativePath = cleaned.replace(/^\\+/, '');
    }

    if (!relativePath || relativePath.endsWith('\\')) continue;
    const dedupeKey = relativePath.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const fullSrc = `${srcRoot}\\${relativePath}`;
    const fullDst = `${dstRoot}\\${relativePath}`;
    const srcSplit = splitWinDirAndFile(fullSrc);
    const dstSplit = splitWinDirAndFile(fullDst);
    if (!srcSplit.file || !srcSplit.dir || !dstSplit.dir) continue;

    const safeFile = srcSplit.file.replace(/"/g, '');
    const safeSrcDir = srcSplit.dir.replace(/"/g, '');
    const safeDstDir = dstSplit.dir.replace(/"/g, '');

    results.push({
      relativePath,
      sourceDir: safeSrcDir,
      destinationDir: safeDstDir,
      fileName: safeFile,
      command: `robocopy.exe "${safeSrcDir}" "${safeDstDir}" "${safeFile}" /R:${r} /W:${w} /NP${fft}`,
    });
  }

  return results;
}

export function extractCopiedFilesFromLogs(lines: string[]): string[] {
  const copied: string[] = [];
  const seen = new Set<string>();
  const copiedRegex =
    /^\s*(?:\[#\d+\]\s+)?(?:New File|Newer|Changed|Modified|새\s*파일|최신|변경됨|수정됨)\s+(?:(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*[kmgtbKMGTB]{0,2}\s+)?(?:\d{4}[/-]\d{2}[/-]\d{2}\s+\d{2}:\d{2}:\d{2}\s+)?(.+?)\s*$/i;

  for (const raw of lines || []) {
    if (!raw || !raw.trim()) continue;
    const match = copiedRegex.exec(raw);
    if (!match?.[1]) continue;
    const candidate = match[1].trim().replace(/^"+|"+$/g, '');
    if (!candidate || candidate.endsWith('\\') || candidate.endsWith('/')) continue;
    const key = candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      copied.push(candidate);
    }
  }

  return copied;
}

export interface MassDeleteGuardEvaluation {
  blocked: boolean;
  totalDeletes: number;
  deletePercent: number;
  reason: string;
}

export function evaluateMassDeleteGuard(opts: {
  isMirror: boolean;
  extraFilesToDelete: number;
  extraDirsToDelete: number;
  totalSourceFiles: number;
  policy?: Partial<GlobalAutomationPolicy> | null;
}): MassDeleteGuardEvaluation {
  const p = normalizeGlobalAutomationPolicy(opts.policy);
  const extraFiles = Math.max(0, Math.trunc(opts.extraFilesToDelete || 0));
  const extraDirs = Math.max(0, Math.trunc(opts.extraDirsToDelete || 0));
  const totalDeletes = extraFiles + extraDirs;
  const baseline = Math.max(0, Math.trunc(opts.totalSourceFiles || 0)) + extraFiles;
  const deletePercent = baseline > 0 ? Math.round((extraFiles * 1000) / baseline) / 10 : 0;

  if (!opts.isMirror || !p.enableMassDeleteGuard || totalDeletes === 0) {
    return { blocked: false, totalDeletes, deletePercent, reason: '' };
  }

  if (p.maxMirrorDeleteCount > 0 && totalDeletes > p.maxMirrorDeleteCount) {
    return {
      blocked: true,
      totalDeletes,
      deletePercent,
      reason: `/MIR 대량 삭제 차단: 삭제 예정 ${totalDeletes}건이 허용 한도(${p.maxMirrorDeleteCount}건)를 초과했습니다.`,
    };
  }

  if (baseline >= 5 && deletePercent > p.maxMirrorDeletePercent) {
    return {
      blocked: true,
      totalDeletes,
      deletePercent,
      reason: `/MIR 대량 삭제 차단: 삭제 비율 ${deletePercent.toFixed(1)}%가 허용 한도(${p.maxMirrorDeletePercent}%)를 초과했습니다.`,
    };
  }

  return { blocked: false, totalDeletes, deletePercent, reason: '' };
}

export interface SnapshotFileMeta {
  relativePath: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface HardlinkSeedPlan {
  unchangedToLink: string[];
  skippedChangedOrNew: number;
}

/**
 * [v2.27.4] Immutable NTFS hardlink incremental snapshot planner.
 * Only links files whose size AND mtimeMs (within 2s FAT tolerance) match the source,
 * so Robocopy never overwrites a shared inode belonging to an older snapshot.
 */
export function planHardlinkSeed(
  sourceFiles: SnapshotFileMeta[],
  previousSnapshotFiles: SnapshotFileMeta[]
): HardlinkSeedPlan {
  const prevMap = new Map<string, SnapshotFileMeta>();
  for (const prev of previousSnapshotFiles || []) {
    const key = prev.relativePath.replace(/\//g, '\\').toLowerCase();
    prevMap.set(key, prev);
  }

  const unchangedToLink: string[] = [];
  let skippedChangedOrNew = 0;

  for (const src of sourceFiles || []) {
    const key = src.relativePath.replace(/\//g, '\\').toLowerCase();
    const prev = prevMap.get(key);
    if (!prev) {
      skippedChangedOrNew++;
      continue;
    }

    const sameSize = src.sizeBytes === prev.sizeBytes;
    const sameMtime = Math.abs(src.mtimeMs - prev.mtimeMs) <= 2000;
    if (sameSize && sameMtime) {
      unchangedToLink.push(src.relativePath);
    } else {
      skippedChangedOrNew++;
    }
  }

  return { unchangedToLink, skippedChangedOrNew };
}


