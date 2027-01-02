import { BackupJob, NasAuthConfig, RobocopyFlags, ScheduleConfig } from '../types';
import { DEFAULT_FLAGS } from './robocopy';

export const PROFILES_STORAGE_KEY = 'robobackup_profiles_v1';
export const PROFILE_EXPORT_SCHEMA_VERSION = 1;
export const PROFILE_EXPORT_APP_VERSION = 'v2.28.5';

export type QueueItemStatus = 'pending' | 'running' | 'success' | 'failed' | 'skipped';

export interface StoredProfileItem {
  id: string;
  name: string;
  description: string;
  sourcePath: string;
  targetPath: string;
  flags: RobocopyFlags;
  schedule: ScheduleConfig;
  nasAuth?: NasAuthConfig;
  autoVerifyAfterBackup?: boolean;
  autoVssPreflight?: boolean;
  queueEnabled?: boolean;
  order?: number;
}

export interface ProfileExportEnvelope {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  profiles: StoredProfileItem[];
}

export interface QueueItemResult {
  profileId: string;
  profileName: string;
  sourcePath: string;
  targetPath: string;
  status: QueueItemStatus;
  exitCode?: number;
  durationMs: number;
  copiedFiles: number;
  errorMessage?: string;
  startedAt?: string;
  endedAt?: string;
}

export interface QueueExecutionSummary {
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  durationMs: number;
  continueOnError: boolean;
  results: QueueItemResult[];
  completedAt: string;
}

function stripControlChars(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

export function sanitizeNasAuthForStorage(nasAuth?: NasAuthConfig): NasAuthConfig | undefined {
  if (!nasAuth) return undefined;
  return {
    isNasDetected: Boolean(nasAuth.isNasDetected),
    server: stripControlChars(String(nasAuth.server ?? '')),
    sharePath: stripControlChars(String(nasAuth.sharePath ?? '')),
    username: stripControlChars(String(nasAuth.username ?? '')),
    password: '', // Security: never persist or export plaintext NAS passwords
    authMode: nasAuth.authMode === 'net_use' ? 'net_use' : 'cmdkey',
    isConnected: false,
    autoDisconnect: Boolean(nasAuth.autoDisconnect),
    lastTestedStatus: 'idle',
    lastTestedMessage: '',
  };
}

const ALLOWED_FREQUENCIES = new Set<ScheduleConfig['frequency']>([
  'interval',
  'daily',
  'weekly',
  'logon',
  'hourly',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function normalizeScheduleFrequency(raw?: unknown): ScheduleConfig['frequency'] {
  if (typeof raw !== 'string') return 'daily';
  const cleaned = stripControlChars(raw).toLowerCase() as ScheduleConfig['frequency'];
  return ALLOWED_FREQUENCIES.has(cleaned) ? cleaned : 'daily';
}

export function normalizeDailyTime(raw?: unknown): string {
  if (typeof raw !== 'string') return '03:00';
  const cleaned = stripControlChars(raw);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(cleaned) ? cleaned : '03:00';
}

function sanitizeFlags(raw?: Partial<RobocopyFlags>): RobocopyFlags {
  const safeBase: RobocopyFlags = {
    ...DEFAULT_FLAGS,
    excludeFiles: [...DEFAULT_FLAGS.excludeFiles],
    excludeDirs: [...DEFAULT_FLAGS.excludeDirs],
  };
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (key === 'excludeFiles' || key === 'excludeDirs') continue;
      if (value !== undefined) {
        (safeBase as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }
  const rawThreads = Number(safeBase.threads);
  safeBase.threads = Number.isFinite(rawThreads) ? Math.min(128, Math.max(1, Math.round(rawThreads))) : 16;
  const rawRetry = Number(safeBase.retryCount);
  safeBase.retryCount = Number.isFinite(rawRetry) ? Math.max(0, Math.round(rawRetry)) : 2;
  const rawWait = Number(safeBase.waitTime);
  safeBase.waitTime = Number.isFinite(rawWait) ? Math.max(0, Math.round(rawWait)) : 3;
  if (safeBase.ipg !== undefined) {
    const rawIpg = Number(safeBase.ipg);
    safeBase.ipg = Number.isFinite(rawIpg) ? Math.max(0, Math.round(rawIpg)) : 0;
  }
  safeBase.excludeFiles = Array.isArray(raw?.excludeFiles)
    ? raw.excludeFiles.map((x) => stripControlChars(String(x))).filter(Boolean)
    : [...DEFAULT_FLAGS.excludeFiles];
  safeBase.excludeDirs = Array.isArray(raw?.excludeDirs)
    ? raw.excludeDirs.map((x) => stripControlChars(String(x))).filter(Boolean)
    : [...DEFAULT_FLAGS.excludeDirs];
  safeBase.customFlags = typeof raw?.customFlags === 'string' ? stripControlChars(raw.customFlags) : '';
  return safeBase;
}

function sanitizeSchedule(raw?: Partial<ScheduleConfig>): ScheduleConfig {
  const rawInterval = Number(raw?.intervalMinutes);
  return {
    enabled: Boolean(raw?.enabled),
    taskName: raw?.taskName ? stripControlChars(String(raw.taskName)) : undefined,
    frequency: normalizeScheduleFrequency(raw?.frequency),
    intervalMinutes: Number.isFinite(rawInterval) ? Math.min(1440, Math.max(1, Math.round(rawInterval))) : 60,
    dailyTime: normalizeDailyTime(raw?.dailyTime),
    weeklyDays: Array.isArray(raw?.weeklyDays)
      ? raw.weeklyDays.map((d) => stripControlChars(String(d))).filter(Boolean)
      : ['Mon', 'Wed', 'Fri'],
    runWithHighestPrivileges: raw?.runWithHighestPrivileges !== false,
  };
}

export function serializeJobToStoredProfile(
  job: BackupJob,
  queueEnabled: boolean = true,
  order: number = 0
): StoredProfileItem {
  return {
    id: stripControlChars(job.id) || `job-${Date.now()}`,
    name: stripControlChars(job.name) || 'Backup Job',
    description: stripControlChars(job.description ?? ''),
    sourcePath: stripControlChars(job.sourcePath ?? ''),
    targetPath: stripControlChars(job.targetPath ?? ''),
    flags: sanitizeFlags(job.flags),
    schedule: sanitizeSchedule(job.schedule),
    nasAuth: sanitizeNasAuthForStorage(job.nasAuth),
    autoVerifyAfterBackup: job.autoVerifyAfterBackup !== false,
    autoVssPreflight: Boolean(job.autoVssPreflight),
    queueEnabled,
    order,
  };
}

export function hydrateStoredProfileToJob(
  item: StoredProfileItem,
  fallbackRunHistory: BackupJob['runHistory'] = []
): BackupJob {
  return {
    id: stripControlChars(item.id) || `job-${Date.now()}`,
    name: stripControlChars(item.name) || 'Backup Job',
    description: stripControlChars(item.description ?? ''),
    sourcePath: stripControlChars(item.sourcePath ?? ''),
    targetPath: stripControlChars(item.targetPath ?? ''),
    flags: sanitizeFlags(item.flags),
    schedule: sanitizeSchedule(item.schedule),
    nasAuth: sanitizeNasAuthForStorage(item.nasAuth),
    autoVerifyAfterBackup: item.autoVerifyAfterBackup !== false,
    autoVssPreflight: Boolean(item.autoVssPreflight),
    status: 'idle',
    totalFiles: 0,
    copiedFiles: 0,
    totalDirs: 0,
    copiedDirs: 0,
    totalBytes: 0,
    copiedBytes: 0,
    currentSpeedMbps: 0,
    progressPercent: 0,
    logEntries: [],
    runHistory: fallbackRunHistory,
  };
}

export function generateUniqueProfileId(existingIds: Iterable<string>, preferredId?: string): string {
  const taken = new Set(Array.from(existingIds));
  const cleaned = preferredId ? stripControlChars(preferredId).replace(/[^a-zA-Z0-9_-]/g, '') : '';
  if (cleaned && !taken.has(cleaned)) return cleaned;
  let counter = 1;
  const base = cleaned || 'job';
  while (taken.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function moveProfileOrder<T>(items: T[], index: number, delta: -1 | 1): T[] {
  const nextIndex = index + delta;
  if (index < 0 || index >= items.length || nextIndex < 0 || nextIndex >= items.length) {
    return [...items];
  }
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, moved);
  return copy;
}

export function deleteProfileSafe(
  profiles: BackupJob[],
  targetId: string
): { profiles: BackupJob[]; deleted: boolean; nextActiveId: string | null } {
  if (profiles.length <= 1) {
    return { profiles, deleted: false, nextActiveId: profiles[0]?.id ?? null };
  }
  const idx = profiles.findIndex((p) => p.id === targetId);
  if (idx === -1) {
    return { profiles, deleted: false, nextActiveId: profiles[0]?.id ?? null };
  }
  const filtered = profiles.filter((p) => p.id !== targetId);
  const nextIdx = Math.min(idx, filtered.length - 1);
  return {
    profiles: filtered,
    deleted: true,
    nextActiveId: filtered[nextIdx]?.id ?? null,
  };
}

export function exportProfilesToJson(
  profiles: BackupJob[],
  queueSelectedIds: Iterable<string> = [],
  appVersion: string = PROFILE_EXPORT_APP_VERSION
): string {
  const queueSet = new Set(Array.from(queueSelectedIds));
  const envelope: ProfileExportEnvelope = {
    schemaVersion: PROFILE_EXPORT_SCHEMA_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    profiles: profiles.map((job, idx) =>
      serializeJobToStoredProfile(job, queueSet.size === 0 ? true : queueSet.has(job.id), idx)
    ),
  };
  return JSON.stringify(envelope, null, 2);
}

export function importProfilesFromJson(
  rawJson: string,
  existingIds: Iterable<string> = [],
  mode: 'merge' | 'replace' = 'merge'
): { ok: true; profiles: BackupJob[]; queueIds: string[]; count: number } | { ok: false; error: string } {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ok: false, error: 'JSON 내용이 비어 있습니다.' };
  }
  if (rawJson.includes('\0')) {
    return { ok: false, error: '허용되지 않는 제어 문자(\\0)가 포함되어 있습니다.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '유효한 JSON 형식이 아닙니다.' };
  }

  let candidateArray: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    candidateArray = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { profiles?: unknown }).profiles)) {
    candidateArray = (parsed as { profiles: unknown[] }).profiles;
  }

  if (!candidateArray || candidateArray.length === 0) {
    return { ok: false, error: '가져올 백업 프로필 목록(profiles)이 없습니다.' };
  }

  const takenIds = new Set<string>(mode === 'merge' ? Array.from(existingIds) : []);
  const importedProfiles: BackupJob[] = [];
  const queueIds: string[] = [];

  for (let i = 0; i < candidateArray.length; i += 1) {
    const raw = candidateArray[i];
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: `프로필 항목 #${i + 1}의 형식이 올바르지 않습니다.` };
    }
    const obj = raw as Partial<StoredProfileItem>;
    const name = typeof obj.name === 'string' ? stripControlChars(obj.name) : '';
    if (!name) {
      return { ok: false, error: `프로필 항목 #${i + 1}에 이름(name)이 없습니다.` };
    }
    const id = generateUniqueProfileId(takenIds, typeof obj.id === 'string' ? obj.id : `job-${i + 1}`);
    takenIds.add(id);

    const hydrated = hydrateStoredProfileToJob({
      id,
      name,
      description: typeof obj.description === 'string' ? obj.description : '',
      sourcePath: typeof obj.sourcePath === 'string' ? obj.sourcePath : '',
      targetPath: typeof obj.targetPath === 'string' ? obj.targetPath : '',
      flags: {
        ...DEFAULT_FLAGS,
        ...(obj.flags && typeof obj.flags === 'object' ? obj.flags : {}),
      },
      schedule:
        obj.schedule && typeof obj.schedule === 'object'
          ? obj.schedule
          : {
              enabled: false,
              frequency: 'daily',
              intervalMinutes: 60,
              dailyTime: '03:00',
              weeklyDays: ['Mon', 'Wed', 'Fri'],
              runWithHighestPrivileges: true,
            },
      nasAuth: obj.nasAuth && typeof obj.nasAuth === 'object' ? sanitizeNasAuthForStorage(obj.nasAuth) : undefined,
      autoVerifyAfterBackup: obj.autoVerifyAfterBackup !== false,
      autoVssPreflight: Boolean(obj.autoVssPreflight),
      queueEnabled: obj.queueEnabled !== false,
      order: i,
    });

    importedProfiles.push(hydrated);
    if (obj.queueEnabled !== false) {
      queueIds.push(hydrated.id);
    }
  }

  return {
    ok: true,
    profiles: importedProfiles,
    queueIds,
    count: importedProfiles.length,
  };
}

export function buildQueueExecutionSummary(
  results: QueueItemResult[],
  durationMs: number,
  continueOnError: boolean
): QueueExecutionSummary {
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  for (const r of results) {
    if (r.status === 'success') succeeded += 1;
    else if (r.status === 'failed') failed += 1;
    else if (r.status === 'skipped') skipped += 1;
  }
  return {
    total: results.length,
    succeeded,
    failed,
    skipped,
    durationMs: Math.max(0, Math.round(durationMs)),
    continueOnError,
    results,
    completedAt: new Date().toISOString(),
  };
}

export interface QueueStepExecutionOutcome {
  success: boolean;
  exitCode?: number;
  copiedFiles?: number;
  errorMessage?: string;
}

export async function executeSequentialQueue(
  profiles: BackupJob[],
  executor: (profile: BackupJob, index: number, total: number) => Promise<QueueStepExecutionOutcome>,
  options: {
    continueOnError?: boolean;
    onProgress?: (results: QueueItemResult[]) => void;
    shouldAbort?: () => boolean;
  } = {}
): Promise<QueueExecutionSummary> {
  const continueOnError = options.continueOnError ?? true;
  const suiteStart = Date.now();

  const results: QueueItemResult[] = profiles.map((p) => ({
    profileId: p.id,
    profileName: p.name,
    sourcePath: p.sourcePath,
    targetPath: p.targetPath,
    status: 'pending',
    durationMs: 0,
    copiedFiles: 0,
  }));

  options.onProgress?.([...results]);

  let halted = false;
  for (let i = 0; i < profiles.length; i += 1) {
    const profile = profiles[i];
    if (halted || options.shouldAbort?.()) {
      results[i] = {
        ...results[i],
        status: 'skipped',
        errorMessage: halted ? '이전 작업 실패로 중단됨' : '사용자 요청으로 취소됨',
      };
      options.onProgress?.([...results]);
      continue;
    }

    const startedAt = new Date().toISOString();
    const itemStart = Date.now();
    results[i] = {
      ...results[i],
      status: 'running',
      startedAt,
    };
    options.onProgress?.([...results]);

    try {
      const outcome = await executor(profile, i, profiles.length);
      const durationMs = Math.max(0, Date.now() - itemStart);
      if (outcome.success) {
        results[i] = {
          ...results[i],
          status: 'success',
          exitCode: outcome.exitCode ?? 1,
          copiedFiles: outcome.copiedFiles ?? 0,
          durationMs,
          endedAt: new Date().toISOString(),
        };
      } else {
        results[i] = {
          ...results[i],
          status: 'failed',
          exitCode: outcome.exitCode ?? 16,
          copiedFiles: outcome.copiedFiles ?? 0,
          durationMs,
          errorMessage: outcome.errorMessage || '백업 실행 실패 (다음 작업으로 계속 진행)',
          endedAt: new Date().toISOString(),
        };
        if (!continueOnError) halted = true;
      }
    } catch (err) {
      const durationMs = Math.max(0, Date.now() - itemStart);
      results[i] = {
        ...results[i],
        status: 'failed',
        exitCode: 16,
        durationMs,
        errorMessage: err instanceof Error ? err.message : String(err),
        endedAt: new Date().toISOString(),
      };
      if (!continueOnError) halted = true;
    }

    options.onProgress?.([...results]);
  }

  return buildQueueExecutionSummary(results, Date.now() - suiteStart, continueOnError);
}

export function formatQueueDuration(durationMs: number): string {
  const totalSec = Math.max(0, Math.round(durationMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
