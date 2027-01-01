export type RestoreChangeType = 'new' | 'overwrite' | 'identical';

export interface SnapshotFileEntry {
  relativePath: string;
  sizeBytes: number;
  lastModifiedMs: number;
}

export interface RestorePlanItem {
  relativePath: string;
  changeType: RestoreChangeType;
  snapshotSizeBytes: number;
  targetSizeBytes: number;
  selected: boolean;
}

export interface RestorePlanSummary {
  total: number;
  newCount: number;
  overwriteCount: number;
  identicalCount: number;
  selectedCount: number;
  selectedBytes: number;
  items: RestorePlanItem[];
}

export interface RestoreValidationResult {
  valid: boolean;
  error?: string;
}

export function parseSnapshotFolderTimestamp(folderName: string): Date | null {
  const cleaned = folderName.trim();
  const match = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{4})(\d{2})(\d{2}))_(\d{2})(\d{2})(\d{2})(?:_\d{2})?$/.exec(cleaned);
  if (!match) return null;
  const year = Number(match[1] ?? match[4]);
  const month = Number(match[2] ?? match[5]);
  const day = Number(match[3] ?? match[6]);
  const hour = Number(match[7]);
  const minute = Number(match[8]);
  const second = Number(match[9]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const dt = new Date(year, month - 1, day, hour, minute, second);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day ||
    dt.getHours() !== hour ||
    dt.getMinutes() !== minute ||
    dt.getSeconds() !== second
  ) {
    return null;
  }
  return dt;
}

export function sortSnapshotNamesDesc(names: string[]): string[] {
  return [...names]
    .map((n) => n.trim())
    .filter(Boolean)
    .sort((a, b) => {
      const ta = parseSnapshotFolderTimestamp(a);
      const tb = parseSnapshotFolderTimestamp(b);
      if (ta && tb) return tb.getTime() - ta.getTime();
      if (ta) return -1;
      if (tb) return 1;
      return b.localeCompare(a);
    });
}

export function isSafeRelativeRestorePath(relPath: string): boolean {
  if (typeof relPath !== 'string' || !relPath.trim() || relPath.includes('\0')) return false;
  if (/^[\\/]/.test(relPath) || /^[a-zA-Z]:/.test(relPath)) return false;
  const normalized = relPath.replace(/\//g, '\\');
  const segments = normalized.split('\\');
  return segments.every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

function normalizePathKey(path: string): string {
  return path.trim().replace(/[\r\n\0]+/g, '').replace(/\//g, '\\').replace(/\\+$/g, '').toLowerCase();
}

export function validateRestoreTarget(snapshotDir: string, restoreTargetDir: string): RestoreValidationResult {
  if (typeof snapshotDir !== 'string' || !snapshotDir.trim() || snapshotDir.includes('\0')) {
    return { valid: false, error: '복원할 스냅샷 경로가 비어 있거나 올바르지 않습니다.' };
  }
  if (typeof restoreTargetDir !== 'string' || !restoreTargetDir.trim() || restoreTargetDir.includes('\0')) {
    return { valid: false, error: '복원 대상 폴더 경로가 비어 있거나 올바르지 않습니다.' };
  }
  const normSnap = normalizePathKey(snapshotDir);
  const normDst = normalizePathKey(restoreTargetDir);
  if (/^[a-z]:$/i.test(normDst)) {
    return { valid: false, error: '드라이브 루트 전체로의 직접 복원은 안전을 위해 차단됩니다.' };
  }
  if (normSnap === normDst || normDst.startsWith(normSnap + '\\')) {
    return { valid: false, error: '복원 대상은 스냅샷 폴더와 같거나 그 내부 하위 폴더일 수 없습니다.' };
  }
  if (normSnap.startsWith(normDst + '\\')) {
    return { valid: false, error: '복원 대상이 스냅샷 상위 폴더를 포함하므로 충돌 위험으로 차단됩니다.' };
  }
  return { valid: true };
}

export function buildRestorePlan(
  snapshotFiles: SnapshotFileEntry[],
  existingTargetFiles: SnapshotFileEntry[]
): RestorePlanSummary {
  const targetMap = new Map<string, SnapshotFileEntry>();
  for (const t of existingTargetFiles) {
    if (!isSafeRelativeRestorePath(t.relativePath)) continue;
    targetMap.set(t.relativePath.replace(/\//g, '\\').toLowerCase(), t);
  }

  let newCount = 0;
  let overwriteCount = 0;
  let identicalCount = 0;
  let selectedCount = 0;
  let selectedBytes = 0;
  const items: RestorePlanItem[] = [];

  for (const s of snapshotFiles) {
    if (!isSafeRelativeRestorePath(s.relativePath)) continue;
    const key = s.relativePath.replace(/\//g, '\\').toLowerCase();
    const existing = targetMap.get(key);

    let changeType: RestoreChangeType;
    if (!existing) {
      changeType = 'new';
      newCount += 1;
    } else if (existing.sizeBytes === s.sizeBytes && Math.abs(existing.lastModifiedMs - s.lastModifiedMs) <= 2000) {
      changeType = 'identical';
      identicalCount += 1;
    } else {
      changeType = 'overwrite';
      overwriteCount += 1;
    }

    const selected = changeType !== 'identical';
    if (selected) {
      selectedCount += 1;
      selectedBytes += Math.max(0, s.sizeBytes);
    }

    items.push({
      relativePath: s.relativePath.replace(/\//g, '\\'),
      changeType,
      snapshotSizeBytes: Math.max(0, s.sizeBytes),
      targetSizeBytes: existing ? Math.max(0, existing.sizeBytes) : 0,
      selected,
    });
  }

  return {
    total: items.length,
    newCount,
    overwriteCount,
    identicalCount,
    selectedCount,
    selectedBytes,
    items,
  };
}

export function formatRestoreBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe >= 1024 ** 3) return `${(safe / 1024 ** 3).toFixed(2)} GB`;
  if (safe >= 1024 ** 2) return `${(safe / 1024 ** 2).toFixed(2)} MB`;
  if (safe >= 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${Math.round(safe)} B`;
}

export interface RestoreSizeDeltaInfo {
  deltaBytes: number;
  direction: 'increase' | 'decrease' | 'unchanged' | 'added';
  label: string;
}

export function formatRestoreSizeDelta(
  targetSizeBytes: number,
  snapshotSizeBytes: number,
  changeType: RestoreChangeType
): RestoreSizeDeltaInfo {
  const safeSnap = Math.max(0, Number.isFinite(snapshotSizeBytes) ? snapshotSizeBytes : 0);
  const safeTarget = Math.max(0, Number.isFinite(targetSizeBytes) ? targetSizeBytes : 0);
  if (changeType === 'new') {
    return {
      deltaBytes: safeSnap,
      direction: 'added',
      label: `+${formatRestoreBytes(safeSnap)}`,
    };
  }
  if (changeType === 'identical') {
    return {
      deltaBytes: 0,
      direction: 'unchanged',
      label: 'Δ0 B',
    };
  }
  const diff = safeSnap - safeTarget;
  if (diff > 0) {
    return {
      deltaBytes: diff,
      direction: 'increase',
      label: `+${formatRestoreBytes(diff)}`,
    };
  }
  if (diff < 0) {
    return {
      deltaBytes: diff,
      direction: 'decrease',
      label: `−${formatRestoreBytes(Math.abs(diff))}`,
    };
  }
  return {
    deltaBytes: 0,
    direction: 'unchanged',
    label: 'Δ0 B',
  };
}

export type RestoreFilterMode = 'all' | RestoreChangeType;

export function filterRestorePlanItems(
  items: RestorePlanItem[],
  filterMode: RestoreFilterMode,
  searchQuery: string
): RestorePlanItem[] {
  const q = (searchQuery || '').trim().toLowerCase();
  return items.filter((item) => {
    if (filterMode !== 'all' && item.changeType !== filterMode) return false;
    if (q && !item.relativePath.toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface SelectedRestoreStats {
  selectedCount: number;
  overwriteCount: number;
  newCount: number;
  identicalCount: number;
  totalBytes: number;
}

export function computeSelectedRestoreStats(
  items: RestorePlanItem[],
  selectedPaths: Set<string>
): SelectedRestoreStats {
  let selectedCount = 0;
  let overwriteCount = 0;
  let newCount = 0;
  let identicalCount = 0;
  let totalBytes = 0;

  for (const item of items) {
    if (!selectedPaths.has(item.relativePath)) continue;
    selectedCount += 1;
    totalBytes += Math.max(0, item.snapshotSizeBytes);
    if (item.changeType === 'overwrite') overwriteCount += 1;
    else if (item.changeType === 'new') newCount += 1;
    else identicalCount += 1;
  }

  return { selectedCount, overwriteCount, newCount, identicalCount, totalBytes };
}

export interface ExitCodeBitFlagInfo {
  bitValue: number;
  bitIndex: number;
  key: 'copied' | 'extra' | 'mismatch' | 'failed' | 'fatal';
  labelKo: string;
  labelEn: string;
  active: boolean;
  severity: 'ok' | 'info' | 'warn' | 'error';
}

export interface ExitCodeBitmaskResult {
  rawExitCode: number;
  bitmaskBinary: string;
  isCancelled: boolean;
  isSuccess: boolean;
  hasWarnings: boolean;
  hasFailures: boolean;
  isFatal: boolean;
  isSafeToCommit: boolean;
  title: string;
  description: string;
  recommendedAction: string;
  bitmaskSummary: string;
  bits: ExitCodeBitFlagInfo[];
}

export function analyzeRobocopyExitCodeBitmask(
  exitCode: number,
  isCancelled = false
): ExitCodeBitmaskResult {
  const makeBits = (code: number): ExitCodeBitFlagInfo[] => {
    const safe = code > 0 ? code : 0;
    return [
      { bitValue: 1, bitIndex: 0, key: 'copied', labelKo: '파일 복사(1)', labelEn: 'Files Copied (1)', active: (safe & 1) !== 0, severity: 'ok' },
      { bitValue: 2, bitIndex: 1, key: 'extra', labelKo: '대상 추가감지(2)', labelEn: 'Extra Files (2)', active: (safe & 2) !== 0, severity: 'info' },
      { bitValue: 4, bitIndex: 2, key: 'mismatch', labelKo: '불일치 감지(4)', labelEn: 'Mismatches (4)', active: (safe & 4) !== 0, severity: 'warn' },
      { bitValue: 8, bitIndex: 3, key: 'failed', labelKo: '복사 실패(8)', labelEn: 'Copy Failures (8)', active: (safe & 8) !== 0, severity: 'error' },
      { bitValue: 16, bitIndex: 4, key: 'fatal', labelKo: '치명적 오류(16)', labelEn: 'Fatal Error (16)', active: (safe & 16) !== 0, severity: 'error' },
    ];
  };

  if (isCancelled || exitCode === -1) {
    return {
      rawExitCode: -1,
      bitmaskBinary: 'CANCELLED',
      isCancelled: true,
      isSuccess: false,
      hasWarnings: true,
      hasFailures: false,
      isFatal: false,
      isSafeToCommit: false,
      title: '⏹️ 사용자 강제 중지 (중단됨)',
      description: '복원 시뮬레이션(/L)이 사용자 요청 또는 타임아웃으로 중단되었습니다.',
      recommendedAction: '검증을 다시 실행하여 정상 종료 코드(0~7)를 확인한 뒤 복원을 확정하세요.',
      bitmaskSummary: 'CANCELLED (-1)',
      bits: makeBits(0),
    };
  }

  if (!Number.isInteger(exitCode) || exitCode < 0) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary: 'ERR',
      isCancelled: false,
      isSuccess: false,
      hasWarnings: true,
      hasFailures: true,
      isFatal: true,
      isSafeToCommit: false,
      title: `⛔ 프로세스 비정상 종료 (코드: ${exitCode})`,
      description: 'Robocopy 프로세스가 OS 예외로 종료되어 비트마스크를 신뢰할 수 없습니다.',
      recommendedAction: '경로 접근 권한 및 NAS 연결 상태를 확인한 뒤 다시 검증하세요.',
      bitmaskSummary: `PROCESS_ERROR (${exitCode})`,
      bits: makeBits(16),
    };
  }

  const bits = makeBits(exitCode);
  const copied = (exitCode & 1) !== 0;
  const extra = (exitCode & 2) !== 0;
  const mismatch = (exitCode & 4) !== 0;
  const failed = (exitCode & 8) !== 0;
  const fatal = (exitCode & 16) !== 0 || (exitCode & ~31) !== 0;
  const activeLabels = bits.filter((b) => b.active).map((b) => b.labelKo);
  if (exitCode === 0) activeLabels.push('변경 없음(0)');
  if ((exitCode & ~31) !== 0) activeLabels.push(`확장 비트(${exitCode & ~31})`);
  const bitmaskBinary = `0b${(exitCode & 0x1f).toString(2).padStart(5, '0')}`;
  const bitmaskSummary = activeLabels.join(' + ');

  if (fatal) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary,
      isCancelled: false,
      isSuccess: false,
      hasWarnings: true,
      hasFailures: true,
      isFatal: true,
      isSafeToCommit: false,
      title: `⛔ 치명적 오류 (ExitCode: ${exitCode})`,
      description: '잘못된 매개변수, 경로 접근 불가 또는 권한 오류로 복원 커밋이 차단되었습니다.',
      recommendedAction: '원본/대상 경로 존재 여부와 관리자 권한/NAS 세션을 점검하세요.',
      bitmaskSummary,
      bits,
    };
  }

  if (failed) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary,
      isCancelled: false,
      isSuccess: false,
      hasWarnings: true,
      hasFailures: true,
      isFatal: false,
      isSafeToCommit: false,
      title: `❌ 일부 복사 실패 (ExitCode: ${exitCode})`,
      description: '재시도 한도를 초과하는 파일 잠금 또는 I/O 실패가 감지되어 복원 커밋이 차단되었습니다.',
      recommendedAction: '사용 중인 파일을 닫거나 권한을 점검한 뒤 /L 드라이런 검증을 다시 실행하세요.',
      bitmaskSummary,
      bits,
    };
  }

  if (mismatch) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary,
      isCancelled: false,
      isSuccess: true,
      hasWarnings: true,
      hasFailures: false,
      isFatal: false,
      isSafeToCommit: true,
      title: `⚠️ 검증 통과 - 불일치 경고 (ExitCode: ${exitCode})`,
      description: '치명적 실패는 없으나 파일/폴더 유형 불일치(*MISMATCH)가 감지되었습니다.',
      recommendedAction: '충돌 경로를 확인하고 .bak 백업 옵션을 켠 상태로 신중히 복원하세요.',
      bitmaskSummary,
      bits,
    };
  }

  if (extra && !copied) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary,
      isCancelled: false,
      isSuccess: true,
      hasWarnings: false,
      hasFailures: false,
      isFatal: false,
      isSafeToCommit: true,
      title: `ℹ️ 검증 통과 - 대상 추가 파일 감지 (ExitCode: ${exitCode})`,
      description: '신규 복사 없이 대상에 추가 파일만 감지되었습니다. 복원 안전 게이트를 통과했습니다.',
      recommendedAction: '필요 시 선택 파일을 다시 확인한 뒤 안전 복원을 확정하세요.',
      bitmaskSummary,
      bits,
    };
  }

  if (copied) {
    return {
      rawExitCode: exitCode,
      bitmaskBinary,
      isCancelled: false,
      isSuccess: true,
      hasWarnings: false,
      hasFailures: false,
      isFatal: false,
      isSafeToCommit: true,
      title: `✅ 안전 검증 통과 (ExitCode: ${exitCode})`,
      description: extra
        ? '복사 예정 파일과 대상 추가 파일이 정상적으로 식별되었습니다. 치명/실패 비트 없음.'
        : '모든 선택 파일이 충돌 없이 복원 가능한 상태로 검증되었습니다.',
      recommendedAction: '복원 확정(Commit) 버튼을 눌러 안전하게 복원을 진행할 수 있습니다.',
      bitmaskSummary,
      bits,
    };
  }

  return {
    rawExitCode: 0,
    bitmaskBinary,
    isCancelled: false,
    isSuccess: true,
    hasWarnings: false,
    hasFailures: false,
    isFatal: false,
    isSafeToCommit: true,
    title: '🟢 완벽 일치 (변경 없음, ExitCode: 0)',
    description: '대상 폴더와 스냅샷 선택 항목이 이미 동일합니다. 변경 없이 안전 통과했습니다.',
    recommendedAction: '필요 시 그대로 종료하거나 다른 스냅샷 시점을 선택하세요.',
    bitmaskSummary,
    bits,
  };
}

function quoteRestoreCliPath(rawPath: string): string {
  const cleaned = (rawPath || '').replace(/[\r\n\0"]+/g, '').trim();
  if (!cleaned) return '""';
  if (/^[a-zA-Z]:\\?$/.test(cleaned)) {
    return `"${cleaned.slice(0, 2)}\\\\"`;
  }
  const trimmed = cleaned.replace(/[\\/]+$/g, '').replace(/\//g, '\\');
  return `"${trimmed}"`;
}

export function buildRestoreDryRunCommand(
  snapshotDir: string,
  restoreTargetDir: string,
  selectedRelativePaths: string[]
): string {
  const safeFiles = (selectedRelativePaths || [])
    .filter((p) => isSafeRelativeRestorePath(p))
    .slice(0, 12)
    .map((p) => {
      const cleaned = p.replace(/[\r\n\0"]+/g, '').replace(/\//g, '\\');
      return /\s/.test(cleaned) ? `"${cleaned}"` : cleaned;
    });

  const parts = [
    'robocopy.exe',
    quoteRestoreCliPath(snapshotDir),
    quoteRestoreCliPath(restoreTargetDir),
    ...(safeFiles.length > 0 ? safeFiles : ['*']),
    '/L',
    '/E',
    '/NP',
    '/NDL',
    '/NJH',
    '/V',
    '/R:1',
    '/W:1',
  ];
  return parts.join(' ');
}

export interface RestoreDryRunVerification {
  commandLine: string;
  validation: RestoreValidationResult;
  exitAnalysis: ExitCodeBitmaskResult;
  passedGate: boolean;
  newCount: number;
  overwriteCount: number;
  identicalCount: number;
  blockedPathCount: number;
  selectedBytes: number;
  previewLines: string[];
  verifiedAt: string;
}

export function evaluateRestoreDryRunSimulation(
  snapshotDir: string,
  restoreTargetDir: string,
  items: RestorePlanItem[],
  selectedPaths: Set<string>,
  simulatedExitCodeOverride?: number | null
): RestoreDryRunVerification {
  const validation = validateRestoreTarget(snapshotDir, restoreTargetDir);
  const selectedList = Array.from(selectedPaths);
  const blockedPaths = selectedList.filter((p) => !isSafeRelativeRestorePath(p));
  const safeSelectedList = selectedList.filter((p) => isSafeRelativeRestorePath(p));
  const commandLine = buildRestoreDryRunCommand(snapshotDir, restoreTargetDir, safeSelectedList);
  const stats = computeSelectedRestoreStats(items, selectedPaths);

  let exitCode: number;
  if (!validation.valid || blockedPaths.length > 0) {
    exitCode = 16;
  } else if (typeof simulatedExitCodeOverride === 'number' && Number.isInteger(simulatedExitCodeOverride)) {
    exitCode = simulatedExitCodeOverride;
  } else {
    let derived = 0;
    if (stats.newCount > 0 || stats.overwriteCount > 0) derived |= 1;
    if (stats.overwriteCount > 0) derived |= 2;
    exitCode = derived;
  }

  const exitAnalysis = analyzeRobocopyExitCodeBitmask(exitCode);
  const previewLines: string[] = [
    `> ${commandLine}`,
    `[DRY-RUN /L] No files written or deleted.`,
  ];

  if (!validation.valid) {
    previewLines.push(`[BLOCKED] ${validation.error}`);
  }
  for (const bad of blockedPaths) {
    previewLines.push(`[BLOCKED PATH] Traversal or unsafe path rejected: ${bad}`);
  }
  for (const item of items) {
    if (!selectedPaths.has(item.relativePath)) continue;
    const tag =
      item.changeType === 'new'
        ? '*NEW FILE'
        : item.changeType === 'overwrite'
        ? '*OVERWRITE (.bak eligible)'
        : 'SAME (skip)';
    previewLines.push(`  ${tag.padEnd(28)} ${formatRestoreBytes(item.snapshotSizeBytes).padStart(10)}  ${item.relativePath}`);
  }
  previewLines.push(`[EXIT CODE] ${exitAnalysis.rawExitCode} (${exitAnalysis.bitmaskBinary}) -> ${exitAnalysis.bitmaskSummary}`);

  return {
    commandLine,
    validation,
    exitAnalysis,
    passedGate: validation.valid && blockedPaths.length === 0 && exitAnalysis.isSafeToCommit,
    newCount: stats.newCount,
    overwriteCount: stats.overwriteCount,
    identicalCount: stats.identicalCount,
    blockedPathCount: blockedPaths.length,
    selectedBytes: stats.totalBytes,
    previewLines,
    verifiedAt: new Date().toLocaleTimeString('ko-KR', { hour12: false }),
  };
}

export type SnapshotTreeDiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';
export type SnapshotTreeFilterMode = 'all' | 'changed' | SnapshotTreeDiffStatus;

export interface SnapshotTreeRow {
  key: string;
  name: string;
  relativePath: string;
  isDirectory: boolean;
  depth: number;
  status: SnapshotTreeDiffStatus;
  leftSizeBytes: number | null;
  rightSizeBytes: number | null;
  leftModifiedMs: number | null;
  rightModifiedMs: number | null;
  deltaBytes: number;
  deltaLabel: string;
  hasChildren: boolean;
  childChangedCount: number;
}

export interface SnapshotTreeDiffSummary {
  leftSnapshot: string;
  rightSnapshot: string;
  addedFiles: number;
  removedFiles: number;
  modifiedFiles: number;
  unchangedFiles: number;
  totalBytesDelta: number;
  rows: SnapshotTreeRow[];
}

interface InternalTreeNode {
  key: string;
  name: string;
  relativePath: string;
  isDirectory: boolean;
  left?: SnapshotFileEntry;
  right?: SnapshotFileEntry;
  children: Map<string, InternalTreeNode>;
}

function formatSignedByteDelta(deltaBytes: number): string {
  if (deltaBytes > 0) return `+${formatRestoreBytes(deltaBytes)}`;
  if (deltaBytes < 0) return `−${formatRestoreBytes(Math.abs(deltaBytes))}`;
  return 'Δ0 B';
}

export function buildSnapshotTreeDiff(
  leftSnapshot: string,
  leftFiles: SnapshotFileEntry[],
  rightSnapshot: string,
  rightFiles: SnapshotFileEntry[]
): SnapshotTreeDiffSummary {
  const root: InternalTreeNode = {
    key: '',
    name: '',
    relativePath: '',
    isDirectory: true,
    children: new Map(),
  };

  const insertEntry = (entry: SnapshotFileEntry, side: 'left' | 'right') => {
    if (!isSafeRelativeRestorePath(entry.relativePath)) return;
    const normPath = entry.relativePath.replace(/\//g, '\\');
    const segments = normPath.split('\\');
    let cur = root;
    let builtRel = '';

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      const isLast = i === segments.length - 1;
      builtRel = builtRel ? `${builtRel}\\${seg}` : seg;
      const segKey = seg.toLowerCase();
      let node = cur.children.get(segKey);
      if (!node) {
        node = {
          key: builtRel.toLowerCase(),
          name: seg,
          relativePath: builtRel,
          isDirectory: !isLast,
          children: new Map(),
        };
        cur.children.set(segKey, node);
      } else if (!isLast) {
        node.isDirectory = true;
      }
      if (isLast) {
        if (side === 'left') node.left = { ...entry, relativePath: builtRel };
        else node.right = { ...entry, relativePath: builtRel };
      }
      cur = node;
    }
  };

  for (const lf of leftFiles || []) insertEntry(lf, 'left');
  for (const rf of rightFiles || []) insertEntry(rf, 'right');

  let addedFiles = 0;
  let removedFiles = 0;
  let modifiedFiles = 0;
  let unchangedFiles = 0;
  let totalBytesDelta = 0;
  const rows: SnapshotTreeRow[] = [];

  const evaluateStatus = (node: InternalTreeNode): {
    status: SnapshotTreeDiffStatus;
    leftTotal: number;
    rightTotal: number;
    changedLeaves: number;
  } => {
    if (!node.isDirectory) {
      const hasL = Boolean(node.left);
      const hasR = Boolean(node.right);
      const lSize = hasL ? Math.max(0, node.left!.sizeBytes) : 0;
      const rSize = hasR ? Math.max(0, node.right!.sizeBytes) : 0;
      let status: SnapshotTreeDiffStatus;
      if (!hasL && hasR) {
        status = 'added';
        addedFiles += 1;
      } else if (hasL && !hasR) {
        status = 'removed';
        removedFiles += 1;
      } else if (
        lSize === rSize &&
        Math.abs((node.left?.lastModifiedMs ?? 0) - (node.right?.lastModifiedMs ?? 0)) <= 2000
      ) {
        status = 'unchanged';
        unchangedFiles += 1;
      } else {
        status = 'modified';
        modifiedFiles += 1;
      }
      totalBytesDelta += rSize - lSize;
      return {
        status,
        leftTotal: lSize,
        rightTotal: rSize,
        changedLeaves: status === 'unchanged' ? 0 : 1,
      };
    }

    let leftTotal = 0;
    let rightTotal = 0;
    let changedLeaves = 0;
    let allAdded = true;
    let allRemoved = true;
    let childCount = 0;

    for (const child of node.children.values()) {
      childCount += 1;
      const sub = evaluateStatus(child);
      leftTotal += sub.leftTotal;
      rightTotal += sub.rightTotal;
      changedLeaves += sub.changedLeaves;
      if (sub.status !== 'added') allAdded = false;
      if (sub.status !== 'removed') allRemoved = false;
    }

    let status: SnapshotTreeDiffStatus = 'unchanged';
    if (childCount > 0) {
      if (allAdded) status = 'added';
      else if (allRemoved) status = 'removed';
      else if (changedLeaves > 0) status = 'modified';
    }
    return { status, leftTotal, rightTotal, changedLeaves };
  };

  const flatten = (parent: InternalTreeNode, depth: number) => {
    const sorted = Array.from(parent.children.values()).sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    for (const node of sorted) {
      if (node.isDirectory) {
        let leftTotal = 0;
        let rightTotal = 0;
        let changedLeaves = 0;
        let anyLeft = false;
        let anyRight = false;
        let allAdded = true;
        let allRemoved = true;

        const collectDir = (n: InternalTreeNode) => {
          for (const ch of n.children.values()) {
            if (ch.isDirectory) {
              collectDir(ch);
            } else {
              const hasL = Boolean(ch.left);
              const hasR = Boolean(ch.right);
              const lSize = hasL ? Math.max(0, ch.left!.sizeBytes) : 0;
              const rSize = hasR ? Math.max(0, ch.right!.sizeBytes) : 0;
              if (hasL) anyLeft = true;
              if (hasR) anyRight = true;
              leftTotal += lSize;
              rightTotal += rSize;
              const chStatus: SnapshotTreeDiffStatus =
                !hasL && hasR
                  ? 'added'
                  : hasL && !hasR
                  ? 'removed'
                  : lSize === rSize && Math.abs((ch.left?.lastModifiedMs ?? 0) - (ch.right?.lastModifiedMs ?? 0)) <= 2000
                  ? 'unchanged'
                  : 'modified';
              if (chStatus !== 'unchanged') changedLeaves += 1;
              if (chStatus !== 'added') allAdded = false;
              if (chStatus !== 'removed') allRemoved = false;
            }
          }
        };
        collectDir(node);

        const dirStatus: SnapshotTreeDiffStatus =
          allAdded && anyRight
            ? 'added'
            : allRemoved && anyLeft
            ? 'removed'
            : changedLeaves > 0
            ? 'modified'
            : 'unchanged';
        const delta = rightTotal - leftTotal;
        rows.push({
          key: `dir:${node.key}`,
          name: node.name,
          relativePath: node.relativePath,
          isDirectory: true,
          depth,
          status: dirStatus,
          leftSizeBytes: anyLeft ? leftTotal : null,
          rightSizeBytes: anyRight ? rightTotal : null,
          leftModifiedMs: null,
          rightModifiedMs: null,
          deltaBytes: delta,
          deltaLabel: formatSignedByteDelta(delta),
          hasChildren: node.children.size > 0,
          childChangedCount: changedLeaves,
        });
        flatten(node, depth + 1);
      } else {
        const hasL = Boolean(node.left);
        const hasR = Boolean(node.right);
        const lSize = hasL ? Math.max(0, node.left!.sizeBytes) : null;
        const rSize = hasR ? Math.max(0, node.right!.sizeBytes) : null;
        const status: SnapshotTreeDiffStatus =
          !hasL && hasR
            ? 'added'
            : hasL && !hasR
            ? 'removed'
            : (lSize ?? 0) === (rSize ?? 0) &&
              Math.abs((node.left?.lastModifiedMs ?? 0) - (node.right?.lastModifiedMs ?? 0)) <= 2000
            ? 'unchanged'
            : 'modified';
        const delta = (rSize ?? 0) - (lSize ?? 0);
        rows.push({
          key: `file:${node.key}`,
          name: node.name,
          relativePath: node.relativePath,
          isDirectory: false,
          depth,
          status,
          leftSizeBytes: lSize,
          rightSizeBytes: rSize,
          leftModifiedMs: hasL ? node.left!.lastModifiedMs : null,
          rightModifiedMs: hasR ? node.right!.lastModifiedMs : null,
          deltaBytes: delta,
          deltaLabel: formatSignedByteDelta(delta),
          hasChildren: false,
          childChangedCount: 0,
        });
      }
    }
  };

  evaluateStatus(root);
  flatten(root, 0);

  return {
    leftSnapshot,
    rightSnapshot,
    addedFiles,
    removedFiles,
    modifiedFiles,
    unchangedFiles,
    totalBytesDelta,
    rows,
  };
}

export function filterVisibleTreeRows(
  rows: SnapshotTreeRow[],
  filterMode: SnapshotTreeFilterMode,
  searchQuery: string,
  collapsedDirs: Set<string>
): SnapshotTreeRow[] {
  const q = (searchQuery || '').trim().toLowerCase();
  const isFiltering = filterMode !== 'all' || q.length > 0;

  const matchingFiles = new Set<string>();
  const keepDirs = new Set<string>();

  if (isFiltering) {
    for (const row of rows) {
      if (row.isDirectory) continue;
      const matchesStatus =
        filterMode === 'all'
          ? true
          : filterMode === 'changed'
          ? row.status !== 'unchanged'
          : row.status === filterMode;
      const matchesQuery =
        !q ||
        row.relativePath.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q);
      if (matchesStatus && matchesQuery) {
        matchingFiles.add(row.key);
        const parts = row.relativePath.toLowerCase().split('\\');
        let acc = '';
        for (let i = 0; i < parts.length - 1; i += 1) {
          acc = acc ? `${acc}\\${parts[i]}` : parts[i];
          keepDirs.add(`dir:${acc}`);
        }
      }
    }
  }

  const visible: SnapshotTreeRow[] = [];
  const collapsedPrefixes: string[] = [];
  for (const dirKey of collapsedDirs) {
    if (dirKey.startsWith('dir:')) collapsedPrefixes.push(dirKey.slice(4) + '\\');
  }

  for (const row of rows) {
    if (isFiltering) {
      if (row.isDirectory ? !keepDirs.has(row.key) : !matchingFiles.has(row.key)) {
        continue;
      }
    } else if (collapsedPrefixes.length > 0) {
      const lowerRel = row.relativePath.toLowerCase();
      if (collapsedPrefixes.some((prefix) => lowerRel.startsWith(prefix))) {
        continue;
      }
    }
    visible.push(row);
  }

  return visible;
}

