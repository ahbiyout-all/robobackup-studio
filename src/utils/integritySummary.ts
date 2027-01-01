import { AppLanguage } from './i18n';

export type UiMode = 'simple' | 'expert';
export const UI_MODE_STORAGE_KEY = 'robobackup_ui_mode';

export function normalizeUiMode(raw?: string | null): UiMode {
  return raw === 'expert' ? 'expert' : 'simple';
}

export function loadSavedUiMode(): UiMode {
  try {
    return normalizeUiMode(localStorage.getItem(UI_MODE_STORAGE_KEY));
  } catch {
    return 'simple';
  }
}

export function saveUiModePreference(mode: UiMode): void {
  try {
    localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage access restrictions
  }
}

export type PostBackupIntegrityStatus = 'passed' | 'recovered' | 'warning' | 'failed' | 'skipped';

export interface IntegrityMismatchItem {
  relativePath: string;
  reason: 'missing' | 'size_mismatch' | 'hash_mismatch' | 'error';
  detail: string;
}

export interface PostBackupIntegritySummary {
  status: PostBackupIntegrityStatus;
  checkedFiles: number;
  matchedFiles: number;
  skippedExcludedFiles: number;
  skippedExcludedDirs: number;
  prioritizedCount: number;
  mismatchCount: number;
  recoveredFiles: number;
  remainingFailedFiles: number;
  wasSampled: boolean;
  needsAttention: boolean;
  canRetryFailed: boolean;
  headline: string;
  alertMessage: string;
  completedAtIso: string;
  topMismatches: IntegrityMismatchItem[];
}

export interface BuildIntegritySummaryInput {
  enabled: boolean;
  isDryRun?: boolean;
  exitCode: number;
  checkedFiles?: number;
  matchedFiles?: number;
  skippedExcludedFiles?: number;
  skippedExcludedDirs?: number;
  prioritizedCount?: number;
  recoveredFiles?: number;
  remainingFailedFiles?: number;
  wasSampled?: boolean;
  mismatches?: IntegrityMismatchItem[];
  language?: AppLanguage;
  completedAtIso?: string;
}

const MAX_TOP_MISMATCHES = 5;

export function buildPostBackupIntegritySummary(
  input: BuildIntegritySummaryInput
): PostBackupIntegritySummary {
  const lang: AppLanguage = input.language === 'en' ? 'en' : 'ko';
  const checkedFiles = Math.max(0, Math.floor(input.checkedFiles ?? 0));
  const matchedFiles = Math.max(0, Math.floor(input.matchedFiles ?? 0));
  const skippedExcludedFiles = Math.max(0, Math.floor(input.skippedExcludedFiles ?? 0));
  const skippedExcludedDirs = Math.max(0, Math.floor(input.skippedExcludedDirs ?? 0));
  const prioritizedCount = Math.max(0, Math.floor(input.prioritizedCount ?? 0));
  const recoveredFiles = Math.max(0, Math.floor(input.recoveredFiles ?? 0));
  const mismatches = Array.isArray(input.mismatches) ? input.mismatches : [];
  const mismatchCount = mismatches.length;
  const remainingFailedFiles = Math.max(
    0,
    Math.floor(input.remainingFailedFiles ?? mismatchCount)
  );
  const wasSampled = Boolean(input.wasSampled);
  const completedAtIso = input.completedAtIso || new Date().toISOString();
  const topMismatches = mismatches.slice(0, MAX_TOP_MISMATCHES);

  let status: PostBackupIntegrityStatus = 'skipped';
  let headline = '';
  let alertMessage = '';

  if (input.isDryRun || !input.enabled) {
    status = 'skipped';
    headline =
      lang === 'en'
        ? input.isDryRun
          ? 'Integrity check skipped (dry-run preview)'
          : 'Post-backup integrity check disabled'
        : input.isDryRun
          ? '무결성 검증 건너뜀 (사전 시뮬레이션)'
          : '백업 후 자동 무결성 검증 비활성화';
    alertMessage =
      lang === 'en'
        ? 'Enable auto-verify in Job Designer to validate copied files after each backup.'
        : '백업 프로필 설계에서 자동 검증을 켜면 완료 직후 SHA-256 결과를 요약합니다.';
  } else if (input.exitCode >= 16) {
    status = 'failed';
    headline =
      lang === 'en'
        ? `Backup failed before integrity check (Exit ${input.exitCode})`
        : `심각한 오류로 검증 중단 (Exit ${input.exitCode})`;
    alertMessage =
      lang === 'en'
        ? 'Fix source/destination access errors and re-run the backup job.'
        : '원본/대상 경로 접근 오류를 해결한 뒤 백업을 다시 실행하세요.';
  } else if (remainingFailedFiles > 0) {
    status = mismatchCount > 0 && input.exitCode < 16 ? 'warning' : 'failed';
    headline =
      lang === 'en'
        ? `Attention needed: ${remainingFailedFiles} file(s) failed verification`
        : `무결성 경고: ${remainingFailedFiles}개 파일 확인 필요`;
    alertMessage =
      lang === 'en'
        ? `Matched ${matchedFiles}/${checkedFiles} checked file(s). Retry failed files or inspect mismatches.`
        : `검사 ${checkedFiles}개 중 ${matchedFiles}개 일치했습니다. 실패 파일 재시도 또는 불일치 목록을 확인하세요.`;
  } else if (recoveredFiles > 0) {
    status = 'recovered';
    headline =
      lang === 'en'
        ? `Auto-recovered ${recoveredFiles} file(s) & verified`
        : `자동 재시도로 ${recoveredFiles}개 복구 및 검증 완료`;
    alertMessage =
      lang === 'en'
        ? `All ${checkedFiles} checked file(s) now match with 0 remaining failures.`
        : `검사한 ${checkedFiles}개 파일이 모두 정상 일치하며 남은 오류가 없습니다.`;
  } else if (input.exitCode >= 8 && mismatchCount === 0) {
    status = 'failed';
    headline =
      lang === 'en'
        ? `Backup finished with errors (Exit ${input.exitCode})`
        : `백업 오류 감지 (Exit ${input.exitCode})`;
    alertMessage =
      lang === 'en'
        ? 'Check the run log for unrecovered directory or file copy errors.'
        : '실행 로그에서 미복구 디렉터리 또는 파일 복사 오류를 확인하세요.';
  } else {
    status = 'passed';
    headline =
      lang === 'en'
        ? `Integrity verified (${matchedFiles}/${checkedFiles} matched)`
        : `무결성 검증 통과 (${matchedFiles}/${checkedFiles} 일치)`;
    alertMessage =
      lang === 'en'
        ? wasSampled
          ? `Sampled ${checkedFiles} prioritized file(s) with 0 mismatches.`
          : `All ${checkedFiles} file(s) verified with 0 mismatches.`
        : wasSampled
          ? `변경 우선 샘플 ${checkedFiles}개 검사 완료, 불일치 0건입니다.`
          : `전체 ${checkedFiles}개 파일 검사 완료, 불일치 0건입니다.`;
  }

  return {
    status,
    checkedFiles,
    matchedFiles,
    skippedExcludedFiles,
    skippedExcludedDirs,
    prioritizedCount,
    mismatchCount,
    recoveredFiles,
    remainingFailedFiles,
    wasSampled,
    needsAttention: status === 'warning' || status === 'failed',
    canRetryFailed: remainingFailedFiles > 0,
    headline,
    alertMessage,
    completedAtIso,
    topMismatches,
  };
}
