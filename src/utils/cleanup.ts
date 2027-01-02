export const escapePowerShellSingleQuoted = (val: string): string =>
  (val || '').replace(/[\r\n\0]+/g, ' ').replace(/'/g, "''");

export const isDangerousCleanupPath = (folderPath: string): boolean => {
  const normalized = (folderPath || '')
    .trim()
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase();
  if (!normalized) return true;
  if (/^[a-z]:$/.test(normalized)) return true;
  if (normalized === '\\\\' || /^\\\\[^\\]+$/.test(normalized)) return true;

  const protectedRoots = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    'c:\\users',
    'c:\\system volume information',
    'c:\\$recycle.bin',
  ];

  return (
    protectedRoots.some((root) => normalized === root) ||
    normalized.startsWith('c:\\windows\\system32') ||
    normalized.startsWith('c:\\windows\\syswow64')
  );
};

export const buildCleanupPowerShellFilter = (
  filePattern: string
): { filterArg: string; wherePipe: string } => {
  const seen = new Set<string>();
  const patterns: string[] = [];
  for (const raw of (filePattern || '').split(/[,;]+/)) {
    const cleaned = raw.trim().replace(/^["']|["']$/g, '');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      patterns.push(cleaned);
    }
  }

  if (patterns.length === 0 || patterns.some((p) => p === '*.*' || p === '*')) {
    return { filterArg: '', wherePipe: '' };
  }

  if (patterns.length === 1) {
    return {
      filterArg: ` -Filter '${escapePowerShellSingleQuoted(patterns[0])}'`,
      wherePipe: '',
    };
  }

  const conditions = patterns
    .map((p) => `$_.Name -like '${escapePowerShellSingleQuoted(p)}'`)
    .join(' -or ');
  return {
    filterArg: '',
    wherePipe: ` | Where-Object { ${conditions} }`,
  };
};

const CLEANUP_WEEKDAY_TAG_MAP: Record<string, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

export const buildCleanupTaskTriggersXml = (params: {
  scheduleFreq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'HOURLY' | 'ONSTART' | 'ONLOGON';
  scheduleStartDate: string;
  scheduleHour: number;
  scheduleMinute: number;
  scheduleDayOfWeek?: string;
  scheduleDayOfMonth?: number;
  scheduleIntervalHours?: number;
}): string => {
  const startDate = params.scheduleStartDate || '2026-01-01';
  const hourStr = String(Math.max(0, Math.min(23, Math.floor(params.scheduleHour || 0)))).padStart(2, '0');
  const minStr = String(Math.max(0, Math.min(59, Math.floor(params.scheduleMinute || 0)))).padStart(2, '0');
  const boundary = `${startDate}T${hourStr}:${minStr}:00`;

  switch (params.scheduleFreq) {
    case 'WEEKLY': {
      const dayTag = CLEANUP_WEEKDAY_TAG_MAP[(params.scheduleDayOfWeek || 'SUN').toUpperCase()] || 'Sunday';
      return `    <CalendarTrigger>
      <StartBoundary>${boundary}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByWeek>
        <DaysOfWeek>
          <${dayTag} />
        </DaysOfWeek>
        <WeeksInterval>1</WeeksInterval>
      </ScheduleByWeek>
    </CalendarTrigger>`;
    }
    case 'MONTHLY': {
      const day = Math.max(1, Math.min(31, Math.floor(params.scheduleDayOfMonth || 1)));
      return `    <CalendarTrigger>
      <StartBoundary>${boundary}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByMonth>
        <DaysOfMonth>
          <Day>${day}</Day>
        </DaysOfMonth>
        <Months>
          <January /><February /><March /><April /><May /><June />
          <July /><August /><September /><October /><November /><December />
        </Months>
      </ScheduleByMonth>
    </CalendarTrigger>`;
    }
    case 'HOURLY': {
      const hours = Math.max(1, Math.min(23, Math.floor(params.scheduleIntervalHours || 2)));
      return `    <TimeTrigger>
      <Repetition>
        <Interval>PT${hours}H</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>${boundary}</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>`;
    }
    case 'ONSTART':
      return `    <BootTrigger>
      <Enabled>true</Enabled>
    </BootTrigger>`;
    case 'ONLOGON':
      return `    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>`;
    case 'DAILY':
    default:
      return `    <CalendarTrigger>
      <StartBoundary>${boundary}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>`;
  }
};

export const resolveCleanupScriptFileName = (taskName: string): string => {
  const safeName = (taskName || 'RoboBackupStudio_AutoCleanup')
    .trim()
    .replace(/[<>:"/\\|?*\r\n]+/g, '') || 'RoboBackupStudio_AutoCleanup';
  return `${safeName}.ps1`;
};

export const buildCleanupSchtasksAction = (taskName: string): string => {
  const fileName = resolveCleanupScriptFileName(taskName);
  return `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\\ProgramData\\RoboBackupStudio\\tasks\\${fileName}"`;
};

export const buildCleanupPowerShellBody = (params: {
  folderPath: string;
  cleanupType: 'days' | 'size' | 'both';
  cleanupDays: number;
  cleanupSizeGb: number;
  filePattern: string;
  includeSubdirs: boolean;
  enableAutoLogging: boolean;
  logFilePath: string;
}): string => {
  const safeFolder = escapePowerShellSingleQuoted(params.folderPath.trim());
  const safeLogPath = escapePowerShellSingleQuoted(params.logFilePath.trim());
  const safeDays = Math.max(0, Number.isFinite(params.cleanupDays) ? Math.floor(params.cleanupDays) : 30);
  const safeSizeGb = Math.max(1, Number.isFinite(params.cleanupSizeGb) ? Math.floor(params.cleanupSizeGb) : 50);
  const { filterArg, wherePipe } = buildCleanupPowerShellFilter(params.filePattern);
  const recurseOpt = params.includeSubdirs ? ' -Recurse' : '';

  const logSetup =
    params.enableAutoLogging && safeLogPath
      ? `$logPath='${safeLogPath}'; $logDir=Split-Path -Parent $logPath; if($logDir -and -not (Test-Path -LiteralPath $logDir)){ New-Item -ItemType Directory -Force -Path $logDir | Out-Null }; function Write-CleanupLog([string]$msg){ Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" -Encoding UTF8 }; `
      : `function Write-CleanupLog([string]$msg){}; `;

  const daysBlock = `Get-ChildItem -LiteralPath '${safeFolder}'${filterArg}${recurseOpt} -File${wherePipe} | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-${safeDays}) } | ForEach-Object { $t=$_.FullName; Remove-Item -LiteralPath $t -Force; if($?){ Write-CleanupLog "[DELETED] $t" } }`;
  const sizeBlock = `$maxBytes=${safeSizeGb} * 1024 * 1024 * 1024; $files=Get-ChildItem -LiteralPath '${safeFolder}'${filterArg}${recurseOpt} -File${wherePipe} | Sort-Object LastWriteTime; $total=($files | Measure-Object -Property Length -Sum).Sum; if($total -gt $maxBytes){ $purge=$total-$maxBytes; $acc=0; foreach($f in $files){ if($acc -ge $purge){break}; $t=$f.FullName; Remove-Item -LiteralPath $t -Force; if($?){ Write-CleanupLog "[DELETED] $t"; $acc+=$f.Length } } }`;

  if (params.cleanupType === 'days') {
    return `${logSetup}${daysBlock}`;
  }
  if (params.cleanupType === 'size') {
    return `${logSetup}${sizeBlock}`;
  }
  return `${logSetup}${daysBlock}; ${sizeBlock}`;
};

/**
 * PowerShell -EncodedCommand용 UTF-16LE Base64 인코더.
 * 작업 스케줄러 XML <Arguments> 내 큰따옴표/특수문자 파싱 오류를 원천 차단합니다.
 */
export const encodePowerShellEncodedCommand = (scriptBody: string): string => {
  const safe = scriptBody ?? '';
  let binary = '';
  for (let i = 0; i < safe.length; i++) {
    const code = safe.charCodeAt(i);
    binary += String.fromCharCode(code & 0xff, (code >>> 8) & 0xff);
  }
  return btoa(binary);
};
