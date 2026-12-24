import { formatRestoreBytes, parseSnapshotFolderTimestamp } from './snapshotRestore';

export type RetentionAction = 'keep' | 'prune';

export type RetentionReason =
  | 'min_keep_latest'
  | 'daily_bucket'
  | 'weekly_bucket'
  | 'monthly_bucket'
  | 'unrecognized_name'
  | 'expired_gfs'
  | 'max_age_exceeded'
  | 'max_count_exceeded'
  | 'size_budget_exceeded';

export interface RetentionPolicy {
  minKeepLatest: number;
  keepDaily: number;
  keepWeekly: number;
  keepMonthly: number;
  maxSnapshots: number;
  maxAgeDays: number;
  maxTotalSizeMb: number;
}

export interface SnapshotRetentionInput {
  name: string;
  sizeBytes: number;
  fileCount: number;
}

export interface SnapshotRetentionDecision {
  name: string;
  timestampIso: string | null;
  sizeBytes: number;
  fileCount: number;
  action: RetentionAction;
  reasons: RetentionReason[];
  bucketDay: string | null;
  bucketWeek: string | null;
  bucketMonth: string | null;
  ageDays?: number | null;
  protected: boolean;
}

export interface RetentionRepoValidation {
  valid: boolean;
  error?: string;
}

export interface RetentionPlanSummary {
  repoPath: string;
  policy: RetentionPolicy;
  validation: RetentionRepoValidation;
  totalSnapshots: number;
  keepCount: number;
  pruneCount: number;
  totalBytes: number;
  keptBytes: number;
  reclaimableBytes: number;
  decisions: SnapshotRetentionDecision[];
  evaluatedAt: string;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  minKeepLatest: 2,
  keepDaily: 7,
  keepWeekly: 4,
  keepMonthly: 6,
  maxSnapshots: 0,
  maxAgeDays: 0,
  maxTotalSizeMb: 0,
};

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function normalizeRetentionPolicy(raw?: Partial<RetentionPolicy> | null): RetentionPolicy {
  return {
    minKeepLatest: clampInt(raw?.minKeepLatest ?? DEFAULT_RETENTION_POLICY.minKeepLatest, 1, 50, 2),
    keepDaily: clampInt(raw?.keepDaily ?? DEFAULT_RETENTION_POLICY.keepDaily, 0, 365, 7),
    keepWeekly: clampInt(raw?.keepWeekly ?? DEFAULT_RETENTION_POLICY.keepWeekly, 0, 104, 4),
    keepMonthly: clampInt(raw?.keepMonthly ?? DEFAULT_RETENTION_POLICY.keepMonthly, 0, 120, 6),
    maxSnapshots: clampInt(raw?.maxSnapshots ?? DEFAULT_RETENTION_POLICY.maxSnapshots, 0, 1000, 0),
    maxAgeDays: clampInt(raw?.maxAgeDays ?? DEFAULT_RETENTION_POLICY.maxAgeDays, 0, 3650, 0),
    maxTotalSizeMb: clampInt(raw?.maxTotalSizeMb ?? DEFAULT_RETENTION_POLICY.maxTotalSizeMb, 0, 10_000_000, 0),
  };
}

export function validateRetentionRepoPath(repoPath: string): RetentionRepoValidation {
  if (typeof repoPath !== 'string' || !repoPath.trim() || repoPath.includes('\0')) {
    return { valid: false, error: '스냅샷 보관소 경로가 비어 있거나 올바르지 않습니다.' };
  }
  const norm = repoPath.trim().replace(/[\r\n]+/g, '').replace(/\//g, '\\').replace(/\\+$/g, '');
  if (!norm) {
    return { valid: false, error: '스냅샷 보관소 경로가 비어 있거나 올바르지 않습니다.' };
  }
  if (/^[a-zA-Z]:$/.test(norm)) {
    return { valid: false, error: '드라이브 루트 전체를 대상으로 한 정리(Prune)는 안전을 위해 차단됩니다.' };
  }
  if (norm === '\\\\' || /^\\\\[^\\]+$/.test(norm)) {
    return { valid: false, error: '공유 폴더가 지정되지 않은 UNC 서버 루트 경로는 안전을 위해 차단됩니다.' };
  }
  const lower = norm.toLowerCase();
  const protectedRoots = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    'c:\\users',
    'c:\\system volume information',
    'c:\\$recycle.bin',
  ];
  if (
    protectedRoots.some((root) => lower === root) ||
    lower.startsWith('c:\\windows\\system32') ||
    lower.startsWith('c:\\windows\\syswow64')
  ) {
    return { valid: false, error: 'Windows 시스템 또는 보호 디렉터리는 정리 대상으로 허용되지 않습니다.' };
  }
  if (norm.split('\\').some((seg) => seg === '..')) {
    return { valid: false, error: '상위 경로 이탈(..)이 포함된 보관소 경로는 허용되지 않습니다.' };
  }
  return { valid: true };
}

function getIsoWeekKey(date: Date): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function formatDayKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function formatMonthKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}`;
}

export function evaluateRetentionPlan(
  repoPath: string,
  snapshots: SnapshotRetentionInput[],
  rawPolicy?: Partial<RetentionPolicy> | null,
  referenceDate?: Date
): RetentionPlanSummary {
  const policy = normalizeRetentionPolicy(rawPolicy);
  const validation = validateRetentionRepoPath(repoPath);
  const refMs = (referenceDate instanceof Date && Number.isFinite(referenceDate.getTime())
    ? referenceDate
    : new Date()
  ).getTime();

  const parsed = (snapshots || [])
    .filter((s) => s && typeof s.name === 'string' && s.name.trim().length > 0)
    .map((s) => {
      const name = s.name.trim();
      const dt = parseSnapshotFolderTimestamp(name);
      return {
        name,
        dt,
        sizeBytes: Math.max(0, Number.isFinite(s.sizeBytes) ? s.sizeBytes : 0),
        fileCount: Math.max(0, Number.isFinite(s.fileCount) ? Math.trunc(s.fileCount) : 0),
      };
    });

  // Sort valid snapshots newest-first; keep unrecognized names sorted alphabetically at the end
  parsed.sort((a, b) => {
    if (a.dt && b.dt) return b.dt.getTime() - a.dt.getTime();
    if (a.dt) return -1;
    if (b.dt) return 1;
    return a.name.localeCompare(b.name);
  });

  const dailyKept = new Set<string>();
  const weeklyKept = new Set<string>();
  const monthlyKept = new Set<string>();

  const decisions: SnapshotRetentionDecision[] = [];
  let validRank = 0;

  for (const item of parsed) {
    if (!item.dt) {
      decisions.push({
        name: item.name,
        timestampIso: null,
        sizeBytes: item.sizeBytes,
        fileCount: item.fileCount,
        action: 'keep',
        reasons: ['unrecognized_name'],
        bucketDay: null,
        bucketWeek: null,
        bucketMonth: null,
        ageDays: null,
        protected: true,
      });
      continue;
    }

    const dayKey = formatDayKey(item.dt);
    const weekKey = getIsoWeekKey(item.dt);
    const monthKey = formatMonthKey(item.dt);
    const reasons: RetentionReason[] = [];
    let isProtected = false;

    if (validRank < policy.minKeepLatest) {
      reasons.push('min_keep_latest');
      isProtected = true;
    }
    validRank += 1;

    if (policy.keepDaily > 0 && !dailyKept.has(dayKey) && dailyKept.size < policy.keepDaily) {
      dailyKept.add(dayKey);
      reasons.push('daily_bucket');
    }
    if (policy.keepWeekly > 0 && !weeklyKept.has(weekKey) && weeklyKept.size < policy.keepWeekly) {
      weeklyKept.add(weekKey);
      reasons.push('weekly_bucket');
    }
    if (policy.keepMonthly > 0 && !monthlyKept.has(monthKey) && monthlyKept.size < policy.keepMonthly) {
      monthlyKept.add(monthKey);
      reasons.push('monthly_bucket');
    }

    const action: RetentionAction = reasons.length > 0 ? 'keep' : 'prune';
    if (action === 'prune') reasons.push('expired_gfs');

    const ageMs = refMs - item.dt.getTime();
    const ageDays = ageMs <= 0 ? 0 : Math.floor(ageMs / 86400000);

    decisions.push({
      name: item.name,
      timestampIso: item.dt.toISOString(),
      sizeBytes: item.sizeBytes,
      fileCount: item.fileCount,
      action,
      reasons,
      bucketDay: dayKey,
      bucketWeek: weekKey,
      bucketMonth: monthKey,
      ageDays,
      protected: isProtected,
    });
  }

  // Enforce optional maxAgeDays threshold (strictly older than N days, NEVER touching protected)
  if (policy.maxAgeDays > 0) {
    const maxAgeMs = policy.maxAgeDays * 86400000;
    for (const d of decisions) {
      if (d.action !== 'keep' || d.protected || !d.timestampIso) continue;
      const dtMs = Date.parse(d.timestampIso);
      if (Number.isFinite(dtMs) && refMs - dtMs > maxAgeMs) {
        d.action = 'prune';
        d.reasons = ['max_age_exceeded'];
      }
    }
  }

  // Enforce optional maxSnapshots total count limit (oldest-first, NEVER touching protected)
  if (policy.maxSnapshots > 0) {
    let keptCount = decisions.filter((d) => d.action === 'keep').length;
    for (let i = decisions.length - 1; i >= 0 && keptCount > policy.maxSnapshots; i -= 1) {
      const d = decisions[i];
      if (d.action !== 'keep' || d.protected) continue;
      d.action = 'prune';
      d.reasons = ['max_count_exceeded'];
      keptCount -= 1;
    }
  }

  // Enforce optional maxTotalSizeMb budget (oldest-first, NEVER touching protected minKeepLatest/unrecognized)
  if (policy.maxTotalSizeMb > 0) {
    const budgetBytes = policy.maxTotalSizeMb * 1024 * 1024;
    let keptSum = decisions
      .filter((d) => d.action === 'keep')
      .reduce((acc, d) => acc + d.sizeBytes, 0);

    for (let i = decisions.length - 1; i >= 0 && keptSum > budgetBytes; i -= 1) {
      const d = decisions[i];
      if (d.action !== 'keep' || d.protected) continue;
      d.action = 'prune';
      d.reasons = ['size_budget_exceeded'];
      keptSum -= d.sizeBytes;
    }
  }

  let keepCount = 0;
  let pruneCount = 0;
  let totalBytes = 0;
  let keptBytes = 0;
  let reclaimableBytes = 0;

  for (const d of decisions) {
    totalBytes += d.sizeBytes;
    if (d.action === 'keep') {
      keepCount += 1;
      keptBytes += d.sizeBytes;
    } else {
      pruneCount += 1;
      reclaimableBytes += d.sizeBytes;
    }
  }

  return {
    repoPath: (repoPath || '').trim(),
    policy,
    validation,
    totalSnapshots: decisions.length,
    keepCount,
    pruneCount,
    totalBytes,
    keptBytes,
    reclaimableBytes,
    decisions,
    evaluatedAt: new Date().toISOString(),
  };
}

export function computeRetentionSignature(
  repoPath: string,
  policy: RetentionPolicy,
  snapshots: SnapshotRetentionInput[]
): string {
  const normPolicy = normalizeRetentionPolicy(policy);
  const snapKey = (snapshots || [])
    .map((s) => `${s.name}:${Math.max(0, Math.trunc(s.sizeBytes || 0))}:${Math.max(0, Math.trunc(s.fileCount || 0))}`)
    .sort()
    .join('|');
  return JSON.stringify({ repo: (repoPath || '').trim().toLowerCase(), normPolicy, snapKey });
}

export function sanitizeCsvCell(raw: string | number | boolean | null | undefined): string {
  let s = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportRetentionReportToCsv(plan: RetentionPlanSummary): string {
  const header = [
    'SnapshotName',
    'Action',
    'Reasons',
    'Protected',
    'FileCount',
    'SizeBytes',
    'SizeFormatted',
    'DayBucket',
    'WeekBucket',
    'MonthBucket',
  ].join(',');

  const lines = plan.decisions.map((d) =>
    [
      sanitizeCsvCell(d.name),
      sanitizeCsvCell(d.action.toUpperCase()),
      sanitizeCsvCell(d.reasons.join(';')),
      sanitizeCsvCell(d.protected ? 'YES' : 'NO'),
      sanitizeCsvCell(d.fileCount),
      sanitizeCsvCell(d.sizeBytes),
      sanitizeCsvCell(formatRestoreBytes(d.sizeBytes)),
      sanitizeCsvCell(d.bucketDay ?? ''),
      sanitizeCsvCell(d.bucketWeek ?? ''),
      sanitizeCsvCell(d.bucketMonth ?? ''),
    ].join(',')
  );

  return [header, ...lines].join('\r\n');
}

export function exportRetentionReportToJson(
  plan: RetentionPlanSummary,
  appVersion = 'v2.23.4'
): string {
  return JSON.stringify(
    {
      schema: 'robobackup-retention-report',
      version: appVersion,
      generatedAt: plan.evaluatedAt,
      repoPath: plan.repoPath,
      policy: plan.policy,
      summary: {
        totalSnapshots: plan.totalSnapshots,
        keepCount: plan.keepCount,
        pruneCount: plan.pruneCount,
        totalBytes: plan.totalBytes,
        keptBytes: plan.keptBytes,
        reclaimableBytes: plan.reclaimableBytes,
      },
      decisions: plan.decisions,
    },
    null,
    2
  );
}

export type RetentionFilterMode = 'all' | 'prune' | 'keep' | 'protected';

export function filterRetentionDecisions(
  decisions: SnapshotRetentionDecision[],
  filterMode: RetentionFilterMode,
  searchQuery = ''
): SnapshotRetentionDecision[] {
  const q = searchQuery.trim().toLowerCase();
  return (decisions || []).filter((d) => {
    if (filterMode === 'prune' && d.action !== 'prune') return false;
    if (filterMode === 'keep' && d.action !== 'keep') return false;
    if (filterMode === 'protected' && !d.protected) return false;
    if (q) {
      const hay = `${d.name} ${d.reasons.join(' ')} ${d.bucketDay ?? ''} ${d.bucketWeek ?? ''} ${d.bucketMonth ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function extractSnapshotsFromFiles(
  files: Array<{ relativePath: string; sizeBytes: number }>
): SnapshotRetentionInput[] {
  const grouped = new Map<string, { sizeBytes: number; fileCount: number }>();
  for (const file of files || []) {
    if (!file || typeof file.relativePath !== 'string') continue;
    const normalized = file.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length < 2) continue;
    // When selected via webkitdirectory on the repo root, path is "<repoName>/<snapshotName>/..."
    // Otherwise "<snapshotName>/<file>"
    const snapshotName = parts.length >= 3 ? parts[1] : parts[0];
    if (!snapshotName) continue;
    const current = grouped.get(snapshotName) ?? { sizeBytes: 0, fileCount: 0 };
    current.sizeBytes += Math.max(0, Number.isFinite(file.sizeBytes) ? file.sizeBytes : 0);
    current.fileCount += 1;
    grouped.set(snapshotName, current);
  }
  return Array.from(grouped.entries()).map(([name, info]) => ({
    name,
    sizeBytes: info.sizeBytes,
    fileCount: info.fileCount,
  }));
}

export const DEFAULT_TIME_MACHINE_SNAPSHOTS: SnapshotRetentionInput[] = [
  { name: '2026-12-24_180000', sizeBytes: 420 * 1024 * 1024, fileCount: 1842 },
  { name: '2026-12-24_060000', sizeBytes: 398 * 1024 * 1024, fileCount: 1810 },
  { name: '2026-12-23_030000', sizeBytes: 410 * 1024 * 1024, fileCount: 1795 },
  { name: '2026-12-22_030000', sizeBytes: 390 * 1024 * 1024, fileCount: 1764 },
  { name: '2026-12-16_030000', sizeBytes: 375 * 1024 * 1024, fileCount: 1712 },
  { name: '2026-12-09_030000', sizeBytes: 362 * 1024 * 1024, fileCount: 1680 },
  { name: '2026-12-01_030000', sizeBytes: 350 * 1024 * 1024, fileCount: 1640 },
  { name: '2026-11-20_030000', sizeBytes: 344 * 1024 * 1024, fileCount: 1605 },
  { name: '2026-10-15_030000', sizeBytes: 318 * 1024 * 1024, fileCount: 1522 },
  { name: '2026-09-12_030000', sizeBytes: 295 * 1024 * 1024, fileCount: 1478 },
  { name: '2026-05-04_030000', sizeBytes: 274 * 1024 * 1024, fileCount: 1390 },
  { name: '2026-04-02_030000', sizeBytes: 258 * 1024 * 1024, fileCount: 1320 },
  { name: 'manual_archive_golden', sizeBytes: 512 * 1024 * 1024, fileCount: 2104 },
];

