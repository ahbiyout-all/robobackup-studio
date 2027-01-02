import { RobocopyFlags, PresetProfile, BackupJob, ScannedFileInfo, ScheduleConfig } from '../types';

export interface FilterEvaluationResult {
  annotatedFiles: ScannedFileInfo[];
  totalFiles: number;
  totalBytes: number;
  includedFiles: ScannedFileInfo[];
  includedBytes: number;
  excludedFiles: ScannedFileInfo[];
  excludedBytes: number;
}

export function evaluateFileExclusions(files: ScannedFileInfo[], flags: RobocopyFlags): FilterEvaluationResult {
  const now = Date.now();
  const annotatedFiles: ScannedFileInfo[] = [];
  const includedFiles: ScannedFileInfo[] = [];
  const excludedFiles: ScannedFileInfo[] = [];
  let totalBytes = 0;
  let includedBytes = 0;
  let excludedBytes = 0;

  for (const file of files) {
    totalBytes += file.sizeBytes;
    let isExcluded = false;
    let exclusionReason = '';

    // 1. /XF Check (excludeFiles)
    if (flags.excludeFiles && flags.excludeFiles.length > 0) {
      const nameLower = file.name.toLowerCase();
      for (const pattern of flags.excludeFiles) {
        const p = pattern.trim().replace(/^["']|["']$/g, '').toLowerCase();
        if (!p) continue;
        if (p.startsWith('~$') && nameLower.startsWith('~$')) {
          isExcluded = true;
          exclusionReason = `/XF 오피스 임시 파일 (${pattern})`;
          break;
        } else if (p.includes('*') || p.includes('?')) {
          const escaped = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
          const regex = new RegExp('^' + escaped + '$', 'i');
          if (regex.test(nameLower)) {
            isExcluded = true;
            exclusionReason = `/XF 와일드카드 (${pattern})`;
            break;
          }
        } else if (nameLower === p) {
          isExcluded = true;
          exclusionReason = `/XF 정확한 파일명 (${pattern})`;
          break;
        }
      }
    }

    // 2. /XD Check (excludeDirs)
    if (!isExcluded && flags.excludeDirs && flags.excludeDirs.length > 0) {
      const relPathLower = file.relativePath.toLowerCase().replace(/\//g, '\\');
      const dirParts = relPathLower.split('\\').filter(Boolean);
      const parentDirs = dirParts.slice(0, -1);
      const parentRelPath = parentDirs.join('\\');
      for (const exDir of flags.excludeDirs) {
        const d = exDir.trim().replace(/^["']|["']$/g, '').replace(/[\\/]+$/g, '').replace(/\//g, '\\').toLowerCase();
        if (!d) continue;
        let matched = false;
        if (d.includes('\\')) {
          const cleanSub = d.replace(/^[\\/]+/, '');
          matched = parentRelPath === cleanSub || parentRelPath.startsWith(cleanSub + '\\') || parentRelPath.endsWith('\\' + cleanSub) || parentRelPath.includes('\\' + cleanSub + '\\');
        } else if (d.includes('*') || d.includes('?')) {
          const escaped = d.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
          const regex = new RegExp('^' + escaped + '$', 'i');
          matched = parentDirs.some(dir => regex.test(dir));
        } else {
          matched = parentDirs.some(dir => dir === d);
        }
        if (matched) {
          isExcluded = true;
          exclusionReason = `/XD 제외 디렉터리 (${exDir})`;
          break;
        }
      }
    }

    // 3. /MIN /MAX File Size Check
    if (!isExcluded && flags.minFileSizeMb && flags.minFileSizeMb > 0) {
      const minBytes = flags.minFileSizeMb * 1024 * 1024;
      if (file.sizeBytes < minBytes) {
        isExcluded = true;
        exclusionReason = `/MIN 최소 크기 미달 (< ${flags.minFileSizeMb} MB)`;
      }
    }

    if (!isExcluded && flags.maxFileSizeMb && flags.maxFileSizeMb > 0) {
      const maxBytes = flags.maxFileSizeMb * 1024 * 1024;
      if (file.sizeBytes > maxBytes) {
        isExcluded = true;
        exclusionReason = `/MAX 최대 크기 초과 (> ${flags.maxFileSizeMb} MB)`;
      }
    }

    // 4. /MINAGE /MAXAGE Age Check
    if (!isExcluded && file.lastModifiedMs > 0) {
      const ageDays = Math.max(0, (now - file.lastModifiedMs) / (1000 * 60 * 60 * 24));
      if (flags.minAgeDays && flags.minAgeDays > 0) {
        if (ageDays < flags.minAgeDays) {
          isExcluded = true;
          exclusionReason = `/MINAGE 최근 변경 파일 제외 (< ${flags.minAgeDays}일)`;
        }
      }
      if (!isExcluded && flags.maxAgeDays && flags.maxAgeDays > 0) {
        if (ageDays > flags.maxAgeDays) {
          isExcluded = true;
          exclusionReason = `/MAXAGE 오래된 파일 제외 (> ${flags.maxAgeDays}일)`;
        }
      }
    }

    const annotated: ScannedFileInfo = {
      ...file,
      isExcluded,
      exclusionReason: isExcluded ? exclusionReason : undefined,
    };

    annotatedFiles.push(annotated);
    if (isExcluded) {
      excludedFiles.push(annotated);
      excludedBytes += file.sizeBytes;
    } else {
      includedFiles.push(annotated);
      includedBytes += file.sizeBytes;
    }
  }

  return {
    annotatedFiles,
    totalFiles: files.length,
    totalBytes,
    includedFiles,
    includedBytes,
    excludedFiles,
    excludedBytes,
  };
}

export function calculateNextScheduleRun(schedule: ScheduleConfig): { nextRunStr: string; timeRemainingStr: string } {
  if (!schedule.enabled) {
    return { nextRunStr: '예약 비활성화 (수동 실행 모드)', timeRemainingStr: '-' };
  }

  const now = new Date();

  if (schedule.frequency === 'hourly') {
    const nextDate = new Date(now.getTime() + 60 * 60 * 1000);
    return {
      nextRunStr: `${nextDate.toLocaleDateString()} ${nextDate.toLocaleTimeString()}`,
      timeRemainingStr: '약 1시간 후',
    };
  }

  if (schedule.frequency === 'logon') {
    return { nextRunStr: 'Windows 사용자 로그인 즉시 실행 (On Logon)', timeRemainingStr: '다음 로그인 시점' };
  }

  if (schedule.frequency === 'interval') {
    const mins = Math.max(1, schedule.intervalMinutes || 30);
    const nextDate = new Date(now.getTime() + mins * 60 * 1000);
    return {
      nextRunStr: `${nextDate.toLocaleDateString()} ${nextDate.toLocaleTimeString()}`,
      timeRemainingStr: `약 ${mins}분 후`,
    };
  }

  const [hoursStr, minsStr] = (schedule.dailyTime || '03:00').split(':');
  const targetHour = parseInt(hoursStr) || 0;
  const targetMin = parseInt(minsStr) || 0;

  const nextDate = new Date(now);
  nextDate.setHours(targetHour, targetMin, 0, 0);

  if (nextDate.getTime() <= now.getTime()) {
    nextDate.setDate(nextDate.getDate() + 1);
  }

  if (schedule.frequency === 'weekly' && schedule.weeklyDays && schedule.weeklyDays.length > 0) {
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const targetDays = schedule.weeklyDays.map(d => dayMap[d]).filter(d => d !== undefined);
    if (targetDays.length > 0) {
      let attempts = 0;
      while (!targetDays.includes(nextDate.getDay()) && attempts < 8) {
        nextDate.setDate(nextDate.getDate() + 1);
        attempts++;
      }
    }
  }

  const diffMs = nextDate.getTime() - now.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  return {
    nextRunStr: `${nextDate.toLocaleDateString()} ${nextDate.toLocaleTimeString()}`,
    timeRemainingStr: `${diffHours > 0 ? `${diffHours}시간 ` : ''}${diffMinutes}분 후`,
  };
}

export const DEFAULT_FLAGS: RobocopyFlags = {
  mirror: true,
  copySubdirsWithEmpty: false,
  copySubdirsNoEmpty: false,
  purge: false,
  threads: 16,
  restartMode: false,
  backupMode: false,
  restartableBackupMode: true,
  retryCount: 2,
  waitTime: 5,
  fft: true,
  noProgress: false,
  noDirectoryList: false,
  noFileList: false,
  verbose: false,
  includeTimestamps: true,
  fullPathNames: true,
  bytesLogging: false,
  excludeFiles: ['*.tmp', 'desktop.ini', 'Thumbs.db', '~$*'],
  excludeDirs: ['$RECYCLE.BIN', 'System Volume Information', 'node_modules', '.git'],
  customFlags: '',
  // Advanced flags default
  copyAll: false,
  copySec: false,
  secFix: false,
  timFix: false,
  noOffload: false,
  ipg: 0,
  copySymlink: false,
  copyJunction: false,
  excludeJunctions: true,
  excludeOlder: false,
  excludeNewer: false,
  excludeChanged: false,
  excludeSame: false,
  excludeExtra: false,
  excludeLonely: false,
  fatFileNames: false,
  perFileTimeCheck: false,
};

function sanitizeCliToken(input: string): string {
  return (input || '').replace(/[\r\n\0]+/g, '').trim();
}

export function formatRobocopyPath(path: string, defaultFallback: string = ''): string {
  if (!path || !path.trim()) {
    const cleanFallback = sanitizeCliToken(defaultFallback).replace(/"/g, '');
    return cleanFallback ? `"${cleanFallback}"` : '""';
  }
  let clean = sanitizeCliToken(path);
  // Strip surrounding quotes if already present
  if (clean.startsWith('"') && clean.endsWith('"') && clean.length >= 2) {
    clean = clean.substring(1, clean.length - 1).trim();
  }
  // Remove internal stray quotes to prevent argument-boundary breakout
  clean = clean.replace(/"/g, '');

  if (clean.endsWith('\\') || clean.endsWith('/')) {
    // Check if it is a drive root like "C:\" or "D:/"
    if (clean.length === 3 && /^[a-zA-Z]:[\\/]$/.test(clean)) {
      return `"${clean[0]}:\\\\"`;
    }
    // Remove trailing slashes/backslashes to avoid the Windows CLI `\"` escape quote parsing bug
    clean = clean.replace(/[\\/]+$/, '');
  }

  return `"${clean}"`;
}

export function formatRobocopyFilterToken(token: string): string {
  if (!token) return '';
  let clean = sanitizeCliToken(token);
  if (!clean) return '';
  if (clean.startsWith('"') && clean.endsWith('"') && clean.length >= 2) {
    clean = clean.substring(1, clean.length - 1).trim();
  }
  clean = clean.replace(/"/g, '');
  if (!clean) return '';
  if (clean.length === 3 && /^[a-zA-Z]:[\\/]$/.test(clean)) {
    return `"${clean[0]}:\\\\"`;
  }
  clean = clean.replace(/[\\/]+$/, '');
  return clean ? `"${clean}"` : '';
}

export function buildRobocopyCommand(source: string, target: string, flags: RobocopyFlags): string {
  const parts: string[] = ['robocopy'];

  const cleanSource = formatRobocopyPath(source, 'C:\\SourcePath');
  const cleanTarget = formatRobocopyPath(target, 'D:\\BackupPath');

  parts.push(cleanSource);
  parts.push(cleanTarget);

  // Copy modes
  if (flags.mirror) {
    parts.push('/MIR');
  } else {
    if (flags.copySubdirsWithEmpty) parts.push('/E');
    else if (flags.copySubdirsNoEmpty) parts.push('/S');
    if (flags.purge) parts.push('/PURGE');
  }

  // Backup modes
  if (flags.restartableBackupMode) {
    parts.push('/ZB');
  } else if (flags.backupMode) {
    parts.push('/B');
  } else if (flags.restartMode) {
    parts.push('/Z');
  }

  // Security & Permissions
  if (flags.copyAll) {
    parts.push('/COPYALL');
  } else if (flags.copySec) {
    parts.push('/SEC');
  }
  if (flags.secFix) parts.push('/SECFIX');
  if (flags.timFix) parts.push('/TIMFIX');
  if (flags.noOffload) parts.push('/NOOFFLOAD');

  // Multi-threading & Throttling
  if (flags.threads > 1) {
    parts.push(`/MT:${flags.threads}`);
  }
  if (flags.ipg && flags.ipg > 0) {
    parts.push(`/IPG:${flags.ipg}`);
  }

  // Symlinks & Junctions
  if (flags.copySymlink) parts.push('/SL');
  if (flags.copyJunction) parts.push('/SJ');
  if (flags.excludeJunctions) parts.push('/XJ');

  // Retry & Wait
  parts.push(`/R:${flags.retryCount}`);
  parts.push(`/W:${flags.waitTime}`);

  // Options & Formatting
  if (flags.fft) parts.push('/FFT');
  if (flags.fatFileNames) parts.push('/FAT');
  if (flags.noProgress) parts.push('/NP');
  if (flags.noDirectoryList) parts.push('/NDL');
  if (flags.noFileList) parts.push('/NFL');
  if (flags.verbose) parts.push('/V');
  if (flags.includeTimestamps) parts.push('/TS');
  if (flags.fullPathNames) parts.push('/FP');
  if (flags.bytesLogging) parts.push('/BYTES');

  // Advanced Filtering (Exclusions & Inclusions)
  if (flags.excludeOlder) parts.push('/XO');
  if (flags.excludeNewer) parts.push('/XN');
  if (flags.excludeChanged) parts.push('/XC');
  // [Fix v2.28.1] /XU 스위치는 Windows robocopy.exe에 존재하지 않음(ExitCode 16 유발). 동일 파일은 기본으로 건너뜀.
  if (flags.excludeExtra) parts.push('/XX');
  if (flags.excludeLonely) parts.push('/XL');

  // Size filters (converted from MB to Bytes if needed)
  if (flags.minFileSizeMb && flags.minFileSizeMb > 0) {
    parts.push(`/MIN:${flags.minFileSizeMb * 1024 * 1024}`);
  }
  if (flags.maxFileSizeMb && flags.maxFileSizeMb > 0) {
    parts.push(`/MAX:${flags.maxFileSizeMb * 1024 * 1024}`);
  }

  // File and Directory Exclusions (Safely quoted against spaces & trailing backslashes)
  if (flags.excludeFiles && flags.excludeFiles.length > 0) {
    const exFiles = flags.excludeFiles.map(formatRobocopyFilterToken).filter(Boolean).join(' ');
    if (exFiles) parts.push(`/XF ${exFiles}`);
  }

  if (flags.excludeDirs && flags.excludeDirs.length > 0) {
    const exDirs = flags.excludeDirs.map(formatRobocopyFilterToken).filter(Boolean).join(' ');
    if (exDirs) parts.push(`/XD ${exDirs}`);
  }

  if (flags.minAgeDays && flags.minAgeDays > 0) {
    parts.push(`/MINAGE:${flags.minAgeDays}`);
  }

  if (flags.maxAgeDays && flags.maxAgeDays > 0) {
    parts.push(`/MAXAGE:${flags.maxAgeDays}`);
  }

  // Real-time Monitoring & Time Window
  if (flags.monitorChangesCount && flags.monitorChangesCount > 0) {
    parts.push(`/MON:${flags.monitorChangesCount}`);
  }
  if (flags.monitorWaitMinutes && flags.monitorWaitMinutes > 0) {
    parts.push(`/MOT:${flags.monitorWaitMinutes}`);
  }
  if (flags.runHours && /^\d{4}-\d{4}$/.test(flags.runHours.trim())) {
    parts.push(`/RH:${flags.runHours.trim()}`);
  }
  if (flags.perFileTimeCheck) {
    parts.push('/PF');
  }

  if (flags.customFlags && flags.customFlags.trim()) {
    parts.push(flags.customFlags.trim());
  }

  return parts.join(' ');
}

// NAS / UNC Path Helper Functions
export function isUncPath(path: string): boolean {
  if (!path) return false;
  const trimmed = path.trim();
  return trimmed.startsWith('\\\\') || trimmed.startsWith('//');
}

export function extractUncServer(path: string): string {
  if (!isUncPath(path)) return '';
  const normalized = path.trim().replace(/\//g, '\\');
  const parts = normalized.substring(2).split('\\');
  return parts[0] || '';
}

export function extractUncShare(path: string): string {
  if (!isUncPath(path)) return '';
  const normalized = path.trim().replace(/\//g, '\\');
  const parts = normalized.substring(2).split('\\');
  if (parts.length < 2) return `\\\\${parts[0]}`;
  return `\\\\${parts[0]}\\${parts[1]}`;
}

export function buildCmdkeyAddCommand(server: string, username: string, password?: string): string {
  const cleanServer = sanitizeCliToken(server).replace(/"/g, '') || 'YOUR_NAS_IP_OR_HOST';
  const cleanUser = sanitizeCliToken(username).replace(/"/g, '') || 'admin';
  const cleanPass = password && sanitizeCliToken(password) ? sanitizeCliToken(password).replace(/"/g, '') : 'NAS_PASSWORD';
  return `cmdkey /add:${cleanServer} /user:${cleanUser} /pass:${cleanPass}`;
}

export function buildCmdkeyDeleteCommand(server: string): string {
  const cleanServer = sanitizeCliToken(server).replace(/"/g, '') || 'YOUR_NAS_IP_OR_HOST';
  return `cmdkey /delete:${cleanServer}`;
}

export type CmdkeyWrapperFormat = 'cli' | 'batch' | 'powershell';

export interface CmdkeyWrapperPreview {
  format: CmdkeyWrapperFormat;
  directCommand: string;
  previewText: string;
  safeCopyText: string;
  deleteCommand: string;
  riskWarning: string;
  isPasswordMasked: boolean;
}

export interface NetworkShareValidationStep {
  key: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'info';
  detail: string;
}

export interface NetworkShareValidationReport {
  isValid: boolean;
  hasErrors: boolean;
  hasWarnings: boolean;
  rawPath: string;
  normalizedSharePath: string;
  serverHost: string;
  shareName: string;
  subPath: string;
  summaryText: string;
  steps: NetworkShareValidationStep[];
}

const UNSAFE_SHELL_CHAR_REGEX = /[\0\r\n"'&|<>^;`]/;
const INVALID_SHARE_NAME_CHAR_REGEX = /[:*?"<>|]/;
const HOSTNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,251}[a-zA-Z0-9])?$/;

export function containsUnsafeShellChars(input: string): boolean {
  if (!input) return false;
  return UNSAFE_SHELL_CHAR_REGEX.test(input) || input.includes('$(');
}

export function isValidHostOrIpv4(host: string): boolean {
  const trimmed = (host || '').trim();
  if (!trimmed || trimmed.includes('..')) return false;

  if (/^\d+(?:\.\d+)+$/.test(trimmed)) {
    const octets = trimmed.split('.');
    if (octets.length !== 4) return false;
    return octets.every((o) => {
      const n = Number(o);
      return Number.isInteger(n) && n >= 0 && n <= 255 && String(n) === o.replace(/^0+(?=\d)/, '');
    });
  }

  if (trimmed.toLowerCase() === 'localhost') return true;
  return HOSTNAME_REGEX.test(trimmed);
}

function escapePowerShellSingleQuoted(value: string): string {
  return (value || '').replace(/'/g, "''");
}

export function buildCmdkeyAddWrapper(
  server: string,
  username: string,
  password?: string,
  options?: { revealPassword?: boolean; format?: CmdkeyWrapperFormat }
): CmdkeyWrapperPreview {
  const format: CmdkeyWrapperFormat =
    options?.format === 'batch' || options?.format === 'powershell' ? options.format : 'cli';
  const revealPassword = Boolean(options?.revealPassword);

  const cleanServer = sanitizeCliToken(server).replace(/"/g, '') || 'YOUR_NAS_IP_OR_HOST';
  const cleanUser = sanitizeCliToken(username).replace(/"/g, '') || 'admin';
  const sanitizedPass = sanitizeCliToken(password || '').replace(/"/g, '');
  const hasPassword = Boolean(password && password.length > 0);
  const effectiveMasked = !revealPassword || !hasPassword;
  const passwordDisplay = hasPassword
    ? (revealPassword ? sanitizedPass : '********')
    : '<PROMPT_OR_PASSWORD>';

  const safeCliCommand = `cmdkey /add:"${cleanServer}" /user:"${cleanUser}" /pass`;
  const directCommand = `cmdkey /add:"${cleanServer}" /user:"${cleanUser}" /pass:"${passwordDisplay}"`;
  const deleteCommand = `cmdkey /delete:"${cleanServer}"`;

  const psServer = escapePowerShellSingleQuoted(cleanServer);
  const psUser = escapePowerShellSingleQuoted(cleanUser);
  const echoServer = escapeBatchEcho(cleanServer);

  const batchWrapper = [
    '@echo off',
    'setlocal',
    'chcp 65001 >nul',
    `echo [RoboBackup Studio] Windows Credential Manager 등록 래퍼: ${echoServer}`,
    'for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$s=Read-Host \'NAS 비밀번호 입력(화면에 표시되지 않음)\' -AsSecureString; $b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)}"`) do set "NAS_PASS=%%P"',
    'if not defined NAS_PASS (',
    '    echo [ABORT] 비밀번호가 입력되지 않아 등록을 취소했습니다.',
    '    exit /b 1',
    ')',
    `cmdkey /add:"${cleanServer}" /user:"${cleanUser}" /pass:"%NAS_PASS%"`,
    'set "CMDKEY_EXIT=%errorlevel%"',
    'set "NAS_PASS="',
    'if %CMDKEY_EXIT% equ 0 (',
    `    echo [OK] Windows 자격 증명 등록 완료: ${echoServer}`,
    ') else (',
    '    echo [ERROR] cmdkey 등록 실패 (ExitCode: %CMDKEY_EXIT%)',
    ')',
    'endlocal & exit /b %CMDKEY_EXIT%',
  ].join('\n');

  const powershellWrapper = [
    '# [RoboBackup Studio] Secure cmdkey /add PowerShell Wrapper',
    `$target = '${psServer}'`,
    `$user   = '${psUser}'`,
    '$secPwd = Read-Host -Prompt "NAS 비밀번호 입력 ($target)" -AsSecureString',
    '$bstr   = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPwd)',
    'try {',
    '    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)',
    '    & cmdkey.exe "/add:$target" "/user:$user" "/pass:$plain"',
    '} finally {',
    '    $plain = $null',
    '    if ($bstr -ne [IntPtr]::Zero) {',
    '        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)',
    '    }',
    '}',
    '# 등록 확인: cmdkey /list | Select-String -Pattern $target',
  ].join('\n');

  const previewText =
    format === 'batch' ? batchWrapper : format === 'powershell' ? powershellWrapper : directCommand;
  const safeCopyText =
    format === 'batch' ? batchWrapper : format === 'powershell' ? powershellWrapper : safeCliCommand;

  const riskWarning =
    format === 'cli'
      ? revealPassword && hasPassword
        ? '경고: 평문 비밀번호가 미리보기에 표시 중입니다. 기본 복사 버튼은 평문을 제외하고 대화형(/pass) 명령만 복사합니다.'
        : '보안 기본값: /pass 값이 마스킹되어 있습니다. 실제 저장은 앱의 [자격 증명 등록] 버튼 또는 CMD/PowerShell 대화형 래퍼를 권장합니다.'
      : '안전 래퍼: 스크립트에 평문 비밀번호를 포함하지 않고 실행 시점에 마스킹 입력받아 메모리에서 즉시 해제합니다.';

  return {
    format,
    directCommand,
    previewText,
    safeCopyText,
    deleteCommand,
    riskWarning,
    isPasswordMasked: format !== 'cli' || effectiveMasked,
  };
}

function finalizeShareValidationReport(report: NetworkShareValidationReport): NetworkShareValidationReport {
  const failCount = report.steps.filter((s) => s.status === 'fail').length;
  const warnCount = report.steps.filter((s) => s.status === 'warn').length;
  const passCount = report.steps.filter((s) => s.status === 'pass').length;

  report.hasErrors = failCount > 0;
  report.hasWarnings = warnCount > 0;
  report.isValid = failCount === 0;
  report.summaryText =
    failCount > 0
      ? `검증 실패 (오류 ${failCount}건 · 주의 ${warnCount}건 · 통과 ${passCount}건)`
      : warnCount > 0
      ? `검증 완료 — 주의 사항 있음 (주의 ${warnCount}건 · 통과 ${passCount}건)`
      : `모든 검증 통과 (통과 ${passCount}건)`;

  return report;
}

export function validateNetworkSharePath(
  rawPath: string,
  options?: {
    serverOverride?: string;
    username?: string;
    hasPassword?: boolean;
    existingTargets?: Array<{ target: string; username: string }>;
  }
): NetworkShareValidationReport {
  const report: NetworkShareValidationReport = {
    isValid: false,
    hasErrors: false,
    hasWarnings: false,
    rawPath: rawPath || '',
    normalizedSharePath: '',
    serverHost: '',
    shareName: '',
    subPath: '',
    summaryText: '',
    steps: [],
  };

  const trimmedRaw = (rawPath || '').trim().replace(/^"+|"+$/g, '');
  if (!trimmedRaw) {
    report.steps.push({
      key: 'unc_syntax',
      label: 'UNC 경로 구문',
      status: 'fail',
      detail: '공유 경로가 비어 있습니다. 예: \\\\192.168.0.100\\Backup',
    });
    return finalizeShareValidationReport(report);
  }

  // 1. Control & shell metacharacter guard
  if (containsUnsafeShellChars(trimmedRaw)) {
    report.steps.push({
      key: 'safety_chars',
      label: '제어/특수문자 보안 검사',
      status: 'fail',
      detail: '허용되지 않는 제어 문자 또는 셸 메타문자(", \', &, |, <, >, ^, ;, $, `, 개행)가 포함되어 차단되었습니다.',
    });
  } else {
    report.steps.push({
      key: 'safety_chars',
      label: '제어/특수문자 보안 검사',
      status: 'pass',
      detail: '위험한 제어 문자 및 명령 주입 문자가 감지되지 않았습니다.',
    });
  }

  // 2. UNC syntax check
  const normalizedInput = trimmedRaw.replace(/\//g, '\\');
  if (!normalizedInput.startsWith('\\\\')) {
    const isLocalDrive = /^[a-zA-Z]:\\/.test(normalizedInput);
    report.steps.push({
      key: 'unc_syntax',
      label: 'UNC 경로 구문',
      status: 'fail',
      detail: isLocalDrive
        ? '로컬 드라이브 경로입니다. 네트워크 공유 검증에는 \\\\서버\\공유폴더 형식이 필요합니다.'
        : '올바른 UNC 경로(\\\\서버\\공유폴더)로 시작하지 않습니다.',
    });
    return finalizeShareValidationReport(report);
  }

  const segments = normalizedInput.replace(/^\\+/, '').split('\\').filter(Boolean);
  if (segments.length < 2) {
    const onlyHost = segments[0] || '';
    report.serverHost = onlyHost;
    report.steps.push({
      key: 'unc_syntax',
      label: 'UNC 경로 구문',
      status: 'fail',
      detail: '공유 폴더명이 누락되었습니다. 예: \\\\서버\\공유폴더',
    });
    if (onlyHost) {
      report.steps.push({
        key: 'host_format',
        label: '호스트/IP 형식',
        status: isValidHostOrIpv4(onlyHost) ? 'pass' : 'fail',
        detail: isValidHostOrIpv4(onlyHost)
          ? `유효한 호스트/IP 형식입니다 (${onlyHost}).`
          : `유효하지 않은 호스트/IP 형식입니다 (${onlyHost}).`,
      });
    }
    return finalizeShareValidationReport(report);
  }

  const serverHost = segments[0].trim();
  const shareName = segments[1].trim();
  const subPath = segments.length > 2 ? segments.slice(2).join('\\') : '';
  const normalizedSharePath = subPath
    ? `\\\\${serverHost}\\${shareName}\\${subPath}`
    : `\\\\${serverHost}\\${shareName}`;

  report.serverHost = serverHost;
  report.shareName = shareName;
  report.subPath = subPath;
  report.normalizedSharePath = normalizedSharePath;

  report.steps.push({
    key: 'unc_syntax',
    label: 'UNC 경로 구문',
    status: 'pass',
    detail: `정규화 완료: ${normalizedSharePath}`,
  });

  // 3. Traversal guard
  const hasTraversal = segments.some((s) => s === '..');
  report.steps.push(
    hasTraversal
      ? {
          key: 'traversal',
          label: '상위 경로 이탈(..) 검사',
          status: 'fail',
          detail: '보안상 상위 디렉터리 이동(..) 세그먼트가 포함된 경로는 허용되지 않습니다.',
        }
      : {
          key: 'traversal',
          label: '상위 경로 이탈(..) 검사',
          status: 'pass',
          detail: '경로 이탈(..) 패턴이 없습니다.',
        }
  );

  // 4. Host / IPv4 format validation
  const hostValid = isValidHostOrIpv4(serverHost);
  report.steps.push(
    hostValid
      ? {
          key: 'host_format',
          label: '호스트/IP 형식',
          status: 'pass',
          detail: `유효한 NAS 서버 주소입니다 (${serverHost}).`,
        }
      : {
          key: 'host_format',
          label: '호스트/IP 형식',
          status: 'fail',
          detail: `유효하지 않은 IPv4 또는 호스트명입니다 (${serverHost}).`,
        }
  );

  // 5. Share name validation
  const shareInvalidChars =
    INVALID_SHARE_NAME_CHAR_REGEX.test(shareName) || shareName === '.' || shareName === '..';
  const isAdminShare = shareName.endsWith('$');
  if (shareInvalidChars) {
    report.steps.push({
      key: 'share_name',
      label: '공유 폴더명 규칙',
      status: 'fail',
      detail: `공유 이름 '${shareName}'에 Windows 금지 문자(: * ? " < > |)가 포함되어 있습니다.`,
    });
  } else if (isAdminShare) {
    report.steps.push({
      key: 'share_name',
      label: '공유 폴더명 규칙',
      status: 'warn',
      detail: `관리자 숨김 공유(${shareName})입니다. 일반 백업은 전용 공유 폴더 사용을 권장합니다.`,
    });
  } else {
    report.steps.push({
      key: 'share_name',
      label: '공유 폴더명 규칙',
      status: 'pass',
      detail: `정상 공유 폴더명입니다 (${shareName}).`,
    });
  }

  // 6. Server consistency
  const cleanOverride = (options?.serverOverride || '').trim();
  if (cleanOverride) {
    if (cleanOverride.toLowerCase() === serverHost.toLowerCase()) {
      report.steps.push({
        key: 'server_consistency',
        label: '서버 주소 일치 여부',
        status: 'pass',
        detail: `입력된 NAS 서버(${cleanOverride})와 공유 경로 호스트가 일치합니다.`,
      });
    } else {
      report.steps.push({
        key: 'server_consistency',
        label: '서버 주소 일치 여부',
        status: 'warn',
        detail: `입력된 NAS 서버(${cleanOverride})와 공유 경로 호스트(${serverHost})가 서로 다릅니다.`,
      });
    }
  }

  // 7. Duplicate / Windows Error 1219 conflict check
  if (options?.existingTargets) {
    const cleanUser = (options.username || '').trim().toLowerCase();
    const conflict = options.existingTargets.find((item) => {
      const tgt = (item.target || '').trim().toLowerCase();
      if (!tgt) return false;
      const hostLower = serverHost.toLowerCase();
      const targetMatch = tgt.includes(hostLower) || hostLower.includes(tgt);
      if (!targetMatch) return false;
      if (!item.username || item.username === '(활성 SMB 세션)') return false;
      return Boolean(cleanUser && item.username.trim().toLowerCase() !== cleanUser);
    });

    if (conflict) {
      report.steps.push({
        key: 'credential_conflict',
        label: '중복/1219 계정 충돌 검사',
        status: 'warn',
        detail: `동일 서버(${conflict.target})에 다른 계정(${conflict.username})이 등록되어 오류 1219가 발생할 수 있습니다.`,
      });
    } else {
      report.steps.push({
        key: 'credential_conflict',
        label: '중복/1219 계정 충돌 검사',
        status: 'pass',
        detail: '기존 자격 증명/세션과의 계정 충돌이 감지되지 않았습니다.',
      });
    }
  }

  // 8. Auth readiness
  const cleanUsername = (options?.username || '').trim();
  if (!cleanUsername) {
    report.steps.push({
      key: 'auth_readiness',
      label: '자격 증명 준비 상태',
      status: 'warn',
      detail: '사용자 계정이 비어 있습니다. 익명 공유가 아니라면 cmdkey 등록을 위해 계정을 입력하세요.',
    });
  } else if (containsUnsafeShellChars(cleanUsername)) {
    report.steps.push({
      key: 'auth_readiness',
      label: '자격 증명 준비 상태',
      status: 'fail',
      detail: '사용자 계정에 허용되지 않는 제어/특수문자가 포함되어 있습니다.',
    });
  } else if (!options?.hasPassword) {
    report.steps.push({
      key: 'auth_readiness',
      label: '자격 증명 준비 상태',
      status: 'info',
      detail: `계정 '${cleanUsername}' 확인됨 (비밀번호 미입력 — 대화형 /pass 또는 기존 cmdkey 사용).`,
    });
  } else {
    report.steps.push({
      key: 'auth_readiness',
      label: '자격 증명 준비 상태',
      status: 'pass',
      detail: `계정 '${cleanUsername}' 및 비밀번호 입력 준비 완료 (평문 미저장).`,
    });
  }

  return finalizeShareValidationReport(report);
}

export function buildNetUseConnectCommand(sharePath: string, username: string, password?: string): string {
  const cleanShare = (extractUncShare(sharePath) || sanitizeCliToken(sharePath)).replace(/"/g, '') || '\\\\YOUR_NAS_IP_OR_HOST\\SHARE_NAME';
  const cleanUser = sanitizeCliToken(username).replace(/"/g, '') || 'admin';
  const cleanPass = password && sanitizeCliToken(password) ? `"${sanitizeCliToken(password).replace(/"/g, '')}"` : '"NAS_PASSWORD"';
  return `net use "${cleanShare}" ${cleanPass} /user:"${cleanUser}" /persistent:no`;
}

export function buildNetUseDisconnectCommand(sharePath: string): string {
  const cleanShare = (extractUncShare(sharePath) || sanitizeCliToken(sharePath)).replace(/"/g, '');
  return cleanShare ? `net use "${cleanShare}" /delete /y` : 'net use * /delete /y';
}

export function generateNasBatchScript(job: BackupJob, nasAuth?: { server: string; sharePath: string; username: string; password?: string; authMode: 'cmdkey' | 'net_use'; autoDisconnect: boolean }): string {
  const robocopyCmd = buildRobocopyCommand(job.sourcePath, job.targetPath, job.flags);
  const rawShare = extractUncShare(nasAuth?.sharePath || '') || extractUncShare(job.targetPath) || extractUncShare(job.sourcePath) || '\\\\YOUR_NAS_IP_OR_HOST\\SHARE_NAME';
  const share = sanitizeCliToken(rawShare).replace(/"/g, '');
  const rawServer = nasAuth?.server || extractUncServer(share) || extractUncServer(job.targetPath) || 'YOUR_NAS_IP_OR_HOST';
  const server = sanitizeCliToken(rawServer).replace(/"/g, '');
  const user = sanitizeCliToken(nasAuth?.username || 'admin').replace(/"/g, '') || 'admin';
  const netUsePassArg = '*';
  const safeEchoServer = escapeBatchEcho(server);
  const safeEchoShare = escapeBatchEcho(share);

  if (nasAuth?.authMode === 'cmdkey') {
    return `@echo off
chcp 65001 >nul
echo ====================================================================
echo [RoboBackup Studio] NAS Windows Credential Auto-Backup
echo ====================================================================
echo Target NAS Server: ${safeEchoServer}
echo (Windows Credential Manager / cmdkey 자격 증명을 사용하여 인증합니다)
echo.

echo [*] Testing NAS Network Connectivity...
ping -n 1 "${server}" >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARNING] NAS Ping 응답이 없습니다. 방화벽 설정에 따라 정상일 수 있습니다.
)

echo [*] Starting Robocopy High-Speed Sync...
${escapeBatchCommandLine(robocopyCmd)}
set ROBO_EXIT=%errorlevel%

echo.
if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7 (
    echo [SUCCESS] Backup completed successfully with exit code: %ROBO_EXIT%
) else (
    echo [ERROR] Backup finished with errors or warnings. Exit code: %ROBO_EXIT%
)
exit /b %ROBO_EXIT%`;
  }

  // net use mode
  return `@echo off
chcp 65001 >nul
echo ====================================================================
echo [RoboBackup Studio] NAS Network Session Auto-Backup (net use)
echo ====================================================================
echo.

echo [1/3] Connecting SMB Session to NAS: ${safeEchoShare}...
net use "${share}" ${netUsePassArg} /user:"${user}" /persistent:no
if %errorlevel% neq 0 (
    echo [ERROR] NAS 네트워크 연결 및 계정 인증 실패!
    echo 아이디 및 비밀번호를 확인하세요.
    pause
    exit /b 1
)

echo [2/3] Executing Robocopy Multi-Thread Sync...
${escapeBatchCommandLine(robocopyCmd)}
set ROBO_EXIT=%errorlevel%

${nasAuth?.autoDisconnect ? `echo [3/3] Disconnecting Temporary NAS Session...
net use "${share}" /delete /y` : `echo [3/3] NAS Session Kept Alive.`}

echo.
if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7 (
    echo [SUCCESS] Robocopy completed successfully. (ExitCode: %ROBO_EXIT%)
) else (
    echo [ERROR] Robocopy reported errors. (ExitCode: %ROBO_EXIT%)
)
exit /b %ROBO_EXIT%`;
}

export const PRESET_PROFILES: PresetProfile[] = [
  {
    id: 'fast_mirror',
    name: '🚀 고속 미러 백업 (Fast Mirror)',
    description: '16스레드 다중 처리와 FAT 시간차 허용(/FFT)을 사용하여 변경된 파일만 초고속으로 동기화합니다.',
    category: 'mirror',
    icon: 'Zap',
    flags: {
      mirror: true,
      threads: 16,
      restartableBackupMode: true,
      retryCount: 2,
      waitTime: 3,
      fft: true,
      excludeFiles: ['*.tmp', '~$*', 'desktop.ini', 'Thumbs.db'],
      excludeDirs: ['$RECYCLE.BIN', 'System Volume Information', 'node_modules'],
    },
  },
  {
    id: 'safe_incremental',
    name: '🛡️ 안전 증분 백업 (Safe Incremental)',
    description: '원본 삭제 없이 하위 폴더의 모든 신규/수정된 파일만 보존하며 안전하게 백업합니다.',
    category: 'incremental',
    icon: 'Shield',
    flags: {
      mirror: false,
      copySubdirsWithEmpty: true,
      purge: false,
      threads: 8,
      restartableBackupMode: true,
      retryCount: 3,
      waitTime: 5,
      fft: true,
    },
  },
  {
    id: 'nas_network',
    name: '🌐 NAS & 네트워크 공유 동기화',
    description: '네트워크 재연결 모드(/ZB)와 패킷 지연 최소화 세팅으로 안정성을 극대화합니다.',
    category: 'nas',
    icon: 'HardDrive',
    flags: {
      mirror: true,
      threads: 8,
      restartableBackupMode: true,
      retryCount: 5,
      waitTime: 10,
      fft: true,
    },
  },
  {
    id: 'system_image',
    name: '🔐 시스템 및 보안 권한 백업',
    description: '파일 데이터뿐만 아니라 NTFS ACL 보안 권한 및 소유자 정보까지 복사합니다.',
    category: 'system',
    icon: 'Lock',
    flags: {
      mirror: true,
      backupMode: true,
      threads: 4,
      retryCount: 5,
      waitTime: 5,
      customFlags: '/COPY:DATSOU',
    },
  },
  {
    id: 'documents_photos',
    name: '📁 문서 & 사진 미디어 아카이브',
    description: '32스레드로 대량의 소형 이미지 및 문서 파일 복사 속도를 최적화합니다.',
    category: 'media',
    icon: 'FolderArchive',
    flags: {
      mirror: false,
      copySubdirsWithEmpty: true,
      threads: 32,
      retryCount: 1,
      waitTime: 2,
      fft: true,
      excludeFiles: ['*.tmp', '*.log', '~$*'],
    },
  },
];

export function resolveScheduleTaskName(job: BackupJob): string {
  const explicit = job.schedule?.taskName?.trim();
  if (explicit) return explicit;
  const sanitizedSuffix = (job.name || '').replace(/[^a-zA-Z0-9_]/g, '').replace(/^_+|_+$/g, '');
  return sanitizedSuffix ? `RoboBackup_${sanitizedSuffix}` : 'RoboBackup_AutoSync';
}

export function escapeBatchEcho(val: string): string {
  return (val || '')
    .replace(/\0/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\^/g, '^^')
    .replace(/%/g, '%%')
    .replace(/&/g, '^&')
    .replace(/\|/g, '^|')
    .replace(/</g, '^<')
    .replace(/>/g, '^>')
    .replace(/\(/g, '^(')
    .replace(/\)/g, '^)');
}

/**
 * 배치 파일(.bat) 명령줄 내 리터럴 % 문자의 환경 변수 확장을 방지하고
 * 필요 시 지연 확장(!)을 함께 이스케이프합니다.
 */
export function escapeBatchCommandLine(commandLine: string, escapeDelayedExpansion = false): string {
  let escaped = (commandLine || '').replace(/[\r\n\0]+/g, '').replace(/%/g, '%%');
  if (escapeDelayedExpansion) {
    escaped = escaped.replace(/!/g, '^!');
  }
  return escaped;
}

export function generateSchtasksCommand(job: BackupJob): string {
  const taskName = resolveScheduleTaskName(job);
  const robocopyCmd = buildRobocopyCommand(job.sourcePath, job.targetPath, job.flags);
  const weeklyDaysArg = (job.schedule.weeklyDays && job.schedule.weeklyDays.length > 0
    ? job.schedule.weeklyDays.map(d => d.toUpperCase())
    : ['MON', 'WED', 'FRI']
  ).join(',');
  
  let scheduleArgs = '';
  if (job.schedule.frequency === 'daily') {
    scheduleArgs = `/sc DAILY /st ${job.schedule.dailyTime || '03:00'}`;
  } else if (job.schedule.frequency === 'weekly') {
    scheduleArgs = `/sc WEEKLY /d ${weeklyDaysArg} /st ${job.schedule.dailyTime || '03:00'}`;
  } else if (job.schedule.frequency === 'hourly') {
    scheduleArgs = `/sc HOURLY /mo 1 /st ${job.schedule.dailyTime || '00:00'}`;
  } else if (job.schedule.frequency === 'interval') {
    const rawMins = Number(job.schedule.intervalMinutes);
    const clampedMins = Number.isFinite(rawMins) && rawMins > 0
      ? Math.min(1440, Math.max(1, Math.round(rawMins)))
      : 60;
    if (clampedMins >= 1440 && clampedMins % 1440 === 0) {
      scheduleArgs = `/sc DAILY /st ${job.schedule.dailyTime || '03:00'}`;
    } else if (clampedMins < 60 || clampedMins % 60 !== 0) {
      scheduleArgs = `/sc MINUTE /mo ${Math.min(1439, clampedMins)}`;
    } else {
      const hours = Math.min(23, Math.max(1, Math.floor(clampedMins / 60)));
      scheduleArgs = `/sc HOURLY /mo ${hours} /st ${job.schedule.dailyTime || '03:00'}`;
    }
  } else {
    scheduleArgs = `/sc ONLOGON`;
  }

  const safeTaskName = taskName.replace(/["\r\n]/g, '').trim() || 'RoboBackup_AutoSync';
  const escapedCmd = robocopyCmd.replace(/"/g, '\\"');
  const privs = job.schedule.runWithHighestPrivileges ? ' /rl HIGHEST' : '';

  return `schtasks /create /tn "${safeTaskName}" /tr "cmd.exe /c ${escapedCmd}" ${scheduleArgs}${privs} /f`;
}

export function escapeXml(unsafe: string): string {
  return (unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const XML_WEEKDAY_MAP: Record<string, string> = {
  Sun: 'Sunday',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
};

export function formatLocalDateIso(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface BackupPathValidation {
  isValid: boolean;
  reasonCode: 'ok' | 'empty' | 'same_path' | 'target_inside_source' | 'source_inside_target';
  message: string;
}

export function validateBackupPaths(
  sourcePath: string,
  targetPath: string,
  language: 'ko' | 'en' = 'ko'
): BackupPathValidation {
  const isEn = language === 'en';
  const norm = (raw: string) =>
    (raw || '')
      .trim()
      .replace(/\//g, '\\')
      .replace(/\\+$/, '')
      .toLowerCase();

  const src = norm(sourcePath);
  const dst = norm(targetPath);

  if (!src || !dst) {
    return {
      isValid: false,
      reasonCode: 'empty',
      message: isEn
        ? 'Please specify both Source and Target folders before registering in Task Scheduler.'
        : '스케줄러에 등록하기 전에 원본 폴더와 대상 폴더 경로를 모두 입력해 주세요.',
    };
  }

  if (src === dst) {
    return {
      isValid: false,
      reasonCode: 'same_path',
      message: isEn
        ? 'Source and Target paths cannot be identical.'
        : '원본 폴더와 대상 폴더 경로가 동일할 수 없습니다.',
    };
  }

  if (dst.startsWith(src + '\\')) {
    return {
      isValid: false,
      reasonCode: 'target_inside_source',
      message: isEn
        ? 'Target folder cannot be located inside the Source folder (prevents infinite copy loops).'
        : '대상 폴더가 원본 폴더 내부에 포함될 수 없습니다 (무한 복사 루프 방지).',
    };
  }

  if (src.startsWith(dst + '\\')) {
    return {
      isValid: false,
      reasonCode: 'source_inside_target',
      message: isEn
        ? 'Source folder cannot be located inside the Target folder.'
        : '원본 폴더가 대상 폴더 내부에 포함될 수 없습니다.',
    };
  }

  return { isValid: true, reasonCode: 'ok', message: '' };
}

export interface TaskSchedulerXmlAction {
  command: string;
  arguments: string;
}

export function generateTaskSchedulerXml(
  job: BackupJob,
  actionOverride?: TaskSchedulerXmlAction
): string {
  const robocopyCmd = buildRobocopyCommand(job.sourcePath, job.targetPath, job.flags);
  const startDateStr = formatLocalDateIso();
  const startTimeStr = `${job.schedule.dailyTime || '03:00'}:00`;
  const execCommand = actionOverride?.command?.trim() || 'cmd.exe';
  const execArguments = actionOverride
    ? actionOverride.arguments
    : `/c ${robocopyCmd}`;

  let triggerXml = '';
  if (job.schedule.frequency === 'hourly') {
    triggerXml = `    <TimeTrigger>
      <Repetition>
        <Interval>PT1H</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>${startDateStr}T${startTimeStr}</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>`;
  } else if (job.schedule.frequency === 'interval') {
    const mins = Math.max(1, job.schedule.intervalMinutes || 60);
    triggerXml = `    <TimeTrigger>
      <Repetition>
        <Interval>PT${mins}M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>${startDateStr}T${startTimeStr}</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>`;
  } else if (job.schedule.frequency === 'logon') {
    triggerXml = `    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>`;
  } else if (job.schedule.frequency === 'weekly') {
    const days = job.schedule.weeklyDays && job.schedule.weeklyDays.length > 0
      ? job.schedule.weeklyDays
      : ['Mon', 'Wed', 'Fri'];
    const daysXml = days
      .map(d => XML_WEEKDAY_MAP[d] || 'Monday')
      .map(tag => `          <${tag} />`)
      .join('\n');
    triggerXml = `    <CalendarTrigger>
      <StartBoundary>${startDateStr}T${startTimeStr}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByWeek>
        <DaysOfWeek>
${daysXml}
        </DaysOfWeek>
        <WeeksInterval>1</WeeksInterval>
      </ScheduleByWeek>
    </CalendarTrigger>`;
  } else {
    triggerXml = `    <CalendarTrigger>
      <StartBoundary>${startDateStr}T${startTimeStr}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Date>${new Date().toISOString()}</Date>
    <Author>RoboBackup Studio</Author>
    <Description>Robocopy Scheduled Backup: ${escapeXml(job.name)}</Description>
  </RegistrationInfo>
  <Triggers>
${triggerXml}
  </Triggers>
  <Principals>
    <Principal id="Author">
      <RunLevel>${job.schedule.runWithHighestPrivileges ? 'HighestAvailable' : 'LeastPrivilege'}</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <ExecutionTimeLimit>PT4H</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${escapeXml(execCommand)}</Command>
      <Arguments>${escapeXml(execArguments)}</Arguments>
    </Exec>
  </Actions>
</Task>`;
}

export function isDryRunCustomFlags(customFlags?: string): boolean {
  if (!customFlags || typeof customFlags !== 'string') return false;
  return customFlags
    .trim()
    .split(/\s+/)
    .some((tok) => tok.trim().replace(/^["']|["']$/g, '').toUpperCase() === '/L');
}

