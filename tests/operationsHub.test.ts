import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GLOBAL_AUTOMATION_POLICY,
  buildHeadlessCliCommand,
  buildTargetedRetryCommands,
  computeHistorySummary,
  evaluateDiskSpaceThresholds,
  evaluateMassDeleteGuard,
  exportHistoryToCsv,
  extractCopiedFilesFromLogs,
  extractFailedFilesFromLogs,
  formatSnapshotFolderName,
  normalizeGlobalAutomationPolicy,
  parseHeadlessCliArgs,
  planHardlinkSeed,
  planLogRotation,
  resolveScheduledTaskAction,
  toRetentionPolicyFromGlobal,
  type BackupHistoryEntry,
} from '../src/utils/operationsHub';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('TS-59: Snapshot folder naming and headless CLI command builder/parser roundtrip', () => {
  const sampleDate = new Date(2026, 11, 30, 8, 5, 9);
  assert.equal(formatSnapshotFolderName(sampleDate), '20261230_080509');

  const cmd = buildHeadlessCliCommand({
    exePath: 'C:\\Apps\\RoboBackupStudio.exe',
    profileName: 'Daily "Docs"\nBackup',
    createSnapshot: true,
    verifyHash: true,
    autoPrune: true,
    dryRun: true,
  });
  assert.match(cmd, /--run-profile "Daily DocsBackup"/);
  assert.match(cmd, /--snapshot/);
  assert.match(cmd, /--verify-hash/);
  assert.match(cmd, /--prune/);
  assert.match(cmd, /--dry-run/);

  const parsed = parseHeadlessCliArgs(['--run-profile', 'Work', '--snapshot', '--verify-hash', '--prune', '--dry-run']);
  assert.equal(parsed.isCliMode, true);
  assert.equal(parsed.profileName, 'Work');
  assert.equal(parsed.createSnapshot, true);
  assert.equal(parsed.verifyHash, true);
  assert.equal(parsed.autoPrune, true);
  assert.equal(parsed.dryRun, true);

  const queueParsed = parseHeadlessCliArgs(['--run-queue']);
  assert.equal(queueParsed.isCliMode, true);
  assert.equal(queueParsed.runQueue, true);

  const helpParsed = parseHeadlessCliArgs(['--help']);
  assert.equal(helpParsed.isCliMode, true);
  assert.equal(helpParsed.showHelp, true);
});

test('TS-60: Failed file extractor parses English/Korean Robocopy errors, skips dir errors, and deduplicates', () => {
  const lines = [
    '2026/12/30 03:00:01 ERROR 32 (0x00000020) Copying File D:\\Source\\locked.db',
    '2026/12/30 03:00:02 ERROR: RETRY LIMIT EXCEEDED: \\\\NAS\\Share\\broken.zip',
    '2026/12/30 03:00:03 ERROR 32 (0x00000020) Copying File d:\\source\\locked.db',
    '2026/12/30 03:00:04 오류 32 (0x00000020) 파일 복사 D:\\Source\\한글파일.docx',
    '2026/12/30 03:00:05 ERROR 5 (0x00000005) Scanning Directory D:\\Source\\Protected',
    '2026/12/30 03:00:06 New File 1234 D:\\Source\\ok.txt',
  ];
  const extracted = extractFailedFilesFromLogs(lines);
  assert.deepEqual(extracted, [
    'D:\\Source\\locked.db',
    '\\\\NAS\\Share\\broken.zip',
    'D:\\Source\\한글파일.docx',
  ]);
});

test('TS-61: Log rotation ignores unrelated files, protects active log, and enforces count/size limits', () => {
  const now = Date.now();
  const files = [
    { name: 'notes.txt', sizeBytes: 1024, lastWriteTimeMs: now - 999999 },
    { name: 'RoboBackup_Log_20261230_010000.txt', sizeBytes: 60 * 1024 * 1024, lastWriteTimeMs: now - 1000 },
    { name: 'RoboBackup_Log_20261229_010000.txt', sizeBytes: 60 * 1024 * 1024, lastWriteTimeMs: now - 2000 },
    { name: 'RoboBackup_Report_20261228_010000.txt', sizeBytes: 10 * 1024 * 1024, lastWriteTimeMs: now - 3000 },
  ];

  // Active old file must never be deleted even when over size limit
  const plan = planLogRotation(files, 1, 50, 'RoboBackup_Report_20261228_010000.txt');
  assert.equal(plan.kept.some((f) => f.name === 'RoboBackup_Report_20261228_010000.txt'), true);
  assert.equal(plan.toDelete.some((f) => f.name === 'notes.txt'), false);
  assert.equal(plan.toDelete.some((f) => f.name === 'RoboBackup_Log_20261229_010000.txt'), true);
  assert.ok(plan.reclaimedBytes >= 60 * 1024 * 1024);
});

test('TS-62: History summary, formula-safe CSV export, and disk space threshold evaluation', () => {
  const entries: BackupHistoryEntry[] = [
    {
      id: '1',
      timestampUtc: '2026-12-30T03:00:00Z',
      triggerSource: 'gui',
      profileName: '=CMD("calc")',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      snapshotPath: '',
      isDryRun: false,
      exitCode: 1,
      success: true,
      filesCopied: 5,
      filesFailed: 0,
      bytesCopied: 1000,
      durationSeconds: 2.5,
      summaryMessage: '+ok',
    },
    {
      id: '2',
      timestampUtc: '2026-12-29T03:00:00Z',
      triggerSource: 'cli',
      profileName: 'Nightly',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      snapshotPath: '',
      isDryRun: false,
      exitCode: 16,
      success: false,
      filesCopied: 0,
      filesFailed: 2,
      bytesCopied: 0,
      durationSeconds: 1.2,
      summaryMessage: 'error',
    },
  ];

  const summary = computeHistorySummary(entries);
  assert.equal(summary.totalRuns, 2);
  assert.equal(summary.successRuns, 1);
  assert.equal(summary.failedRuns, 1);
  assert.equal(summary.totalBytesCopied, 1000);
  assert.equal(summary.successRatePercent, 50);

  const summaryWithDryRun = computeHistorySummary([
    ...entries,
    {
      id: '3',
      timestampUtc: '2026-12-31T03:00:00Z',
      triggerSource: 'gui',
      profileName: 'DryRun',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      snapshotPath: '',
      isDryRun: true,
      exitCode: 1,
      success: true,
      filesCopied: 0,
      filesFailed: 0,
      bytesCopied: 0,
      durationSeconds: 0.5,
      summaryMessage: 'dry-run',
    },
  ]);
  assert.equal(summaryWithDryRun.totalRuns, 3);
  assert.equal(summaryWithDryRun.successRuns, 1);
  assert.equal(summaryWithDryRun.failedRuns, 1);
  assert.equal(summaryWithDryRun.successRatePercent, 50);

  const csv = exportHistoryToCsv(entries);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"'=CMD\(""calc""\)"/);
  assert.match(csv, /,'\+ok(?:\r?\n|$)/);

  assert.equal(evaluateDiskSpaceThresholds('', 1000).status, 'warn');
  assert.equal(evaluateDiskSpaceThresholds('\\\\NAS\\Backup', 0).status, 'info');
  assert.equal(evaluateDiskSpaceThresholds('D:\\Backup', 100 * 1024 * 1024, 200 * 1024 * 1024, 512).status, 'insufficient');
  assert.equal(evaluateDiskSpaceThresholds('D:\\Backup', 10 * 1024 * 1024 * 1024, 100 * 1024 * 1024, 512).status, 'ok');
});

test('TS-63: GlobalAutomationPolicy defaults and bounds clamping (0=full verify parity)', () => {
  const defaults = normalizeGlobalAutomationPolicy(undefined);
  assert.equal(defaults.useHeadlessCliDefault, true);
  assert.equal(defaults.autoVerifyHashAfterBackup, true);
  assert.equal(defaults.autoRetryFailedFilesAfterBackup, true);
  assert.equal(defaults.maxAutoRetryRounds, 1);

  const clamped = normalizeGlobalAutomationPolicy({
    maxAutoRetryRounds: 99,
    verifySampleCount: 0,
    retentionMinKeepLatest: 0,
    retentionKeepDaily: -5,
    retentionMaxSnapshots: 99999,
  });
  assert.equal(clamped.maxAutoRetryRounds, 2);
  assert.equal(clamped.verifySampleCount, 0);
  assert.equal(clamped.retentionMinKeepLatest, 1);
  assert.equal(clamped.retentionKeepDaily, 0);
  assert.equal(clamped.retentionMaxSnapshots, 1000);

  const negativeSample = normalizeGlobalAutomationPolicy({ verifySampleCount: -10 });
  assert.equal(negativeSample.verifySampleCount, 0);

  const negativeRounds = normalizeGlobalAutomationPolicy({ maxAutoRetryRounds: -3 });
  assert.equal(negativeRounds.maxAutoRetryRounds, 0);
});

test('TS-64: resolveScheduledTaskAction defaults to Headless CLI and falls back to .bat', () => {
  const cliResult = resolveScheduledTaskAction({
    exePath: 'C:\\Apps\\RoboBackupStudio.exe',
    exeExists: true,
    profileName: 'Daily Backup',
    fallbackBatPath: 'C:\\Tasks\\Daily.bat',
    policy: { ...DEFAULT_GLOBAL_AUTOMATION_POLICY, useHeadlessCliDefault: true, cliVerifyHash: true },
  });
  assert.equal(cliResult.usedFallback, false);
  assert.match(cliResult.commandLine, /--run-profile "Daily Backup"/);
  assert.match(cliResult.commandLine, /--verify-hash/);

  const missingExeFallback = resolveScheduledTaskAction({
    exePath: 'C:\\Apps\\RoboBackupStudio.exe',
    exeExists: false,
    profileName: 'Daily Backup',
    fallbackBatPath: 'C:\\Tasks\\Daily.bat',
    policy: { ...DEFAULT_GLOBAL_AUTOMATION_POLICY, useHeadlessCliDefault: true },
  });
  assert.equal(missingExeFallback.usedFallback, true);
  assert.equal(missingExeFallback.commandLine, '"C:\\Tasks\\Daily.bat"');

  const disabledCliFallback = resolveScheduledTaskAction({
    exePath: 'C:\\Apps\\RoboBackupStudio.exe',
    exeExists: true,
    profileName: 'Daily Backup',
    fallbackBatPath: 'C:\\Tasks\\Daily.bat',
    policy: { ...DEFAULT_GLOBAL_AUTOMATION_POLICY, useHeadlessCliDefault: false },
  });
  assert.equal(disabledCliFallback.usedFallback, true);
  assert.equal(disabledCliFallback.commandLine, '"C:\\Tasks\\Daily.bat"');
});

test('TS-65: buildTargetedRetryCommands validates bounds, rejects traversal/control chars, and deduplicates', () => {
  const cmds = buildTargetedRetryCommands({
    sourceRoot: 'D:\\Source',
    destinationRoot: 'E:\\Backup',
    failedPathsOrRelatives: [
      'D:\\Source\\docs\\report.pdf',
      'd:\\source\\docs\\report.pdf',
      'sub\\data.bin',
      'C:\\OtherRoot\\secret.txt',
      '..\\escape.txt',
      'bad\nname.txt',
      'D:\\Source\\folderOnly\\',
    ],
    retryCount: 1,
    waitSeconds: 2,
    useFft: true,
  });

  assert.equal(cmds.length, 2);
  assert.equal(
    cmds[0].command,
    'robocopy.exe "D:\\Source\\docs" "E:\\Backup\\docs" "report.pdf" /R:1 /W:2 /NP /FFT'
  );
  assert.equal(
    cmds[1].command,
    'robocopy.exe "D:\\Source\\sub" "E:\\Backup\\sub" "data.bin" /R:1 /W:2 /NP /FFT'
  );
});

test('TS-66: Global policy retention conversion and OperationsHubPanel BackupJob contract parity', () => {
  const retention = toRetentionPolicyFromGlobal({
    ...DEFAULT_GLOBAL_AUTOMATION_POLICY,
    retentionMinKeepLatest: 3,
    retentionKeepDaily: 10,
    retentionKeepWeekly: 5,
    retentionKeepMonthly: 12,
    retentionMaxSnapshots: 20,
    retentionMaxAgeDays: 90,
    retentionMaxTotalSizeMb: 4096,
  });
  assert.deepEqual(retention, {
    minKeepLatest: 3,
    keepDaily: 10,
    keepWeekly: 5,
    keepMonthly: 12,
    maxSnapshots: 20,
    maxAgeDays: 90,
    maxTotalSizeMb: 4096,
  });

  const panelSource = readFileSync(resolve('src/components/OperationsHubPanel.tsx'), 'utf8');
  assert.equal(/currentJob\?\.destination\b/.test(panelSource), false);
  assert.equal(/currentJob\?\.source\b/.test(panelSource), false);
  assert.equal(/currentJob\?\.targetPath\b/.test(panelSource), true);
  assert.equal(/currentJob\?\.sourcePath\b/.test(panelSource), true);
});

test('TS-67: TaskScheduler safe $-replacement, live policy sync, and no stale raw_log tab', () => {
  const schedulerSource = readFileSync(resolve('src/components/TaskScheduler.tsx'), 'utf8');
  assert.equal(schedulerSource.includes("'raw_log'"), false);
  assert.match(schedulerSource, /\(\) => `\/tr "\$\{escapedTr\}"`/);
  assert.equal(schedulerSource.includes('GLOBAL_POLICY_CHANGED_EVENT'), true);

  const autoCleanupSource = readFileSync(resolve('src/components/AutoCleanup.tsx'), 'utf8');
  assert.equal(autoCleanupSource.includes('GLOBAL_POLICY_CHANGED_EVENT'), true);
});

test('TS-68: extractCopiedFilesFromLogs parses English and Korean Robocopy copy lines', () => {
  const lines = [
    '  New File  \t   1024\tD:\\Source\\a.txt',
    '  Newer     \t    512\t2026/12/31 10:00:00\tD:\\Source\\b.docx',
    '  새 파일   \t  2.5 m\tD:\\Source\\c.pdf',
    '  변경됨    \t    100\tD:\\Source\\d.json',
    '  New File  \t   1024\tD:\\Source\\a.txt',
    '  New Dir   \t      3\tD:\\Source\\sub\\',
  ];
  assert.deepEqual(extractCopiedFilesFromLogs(lines), [
    'D:\\Source\\a.txt',
    'D:\\Source\\b.docx',
    'D:\\Source\\c.pdf',
    'D:\\Source\\d.json',
  ]);
});

test('TS-69: evaluateMassDeleteGuard blocks excessive count or ratio on /MIR only', () => {
  const policy = {
    enableMassDeleteGuard: true,
    maxMirrorDeletePercent: 20,
    maxMirrorDeleteCount: 500,
  };

  const countBlocked = evaluateMassDeleteGuard({
    isMirror: true,
    extraFilesToDelete: 600,
    extraDirsToDelete: 0,
    totalSourceFiles: 10000,
    policy,
  });
  assert.equal(countBlocked.blocked, true);
  assert.match(countBlocked.reason, /600건/);

  const ratioBlocked = evaluateMassDeleteGuard({
    isMirror: true,
    extraFilesToDelete: 4,
    extraDirsToDelete: 0,
    totalSourceFiles: 6,
    policy,
  });
  assert.equal(ratioBlocked.blocked, true);
  assert.match(ratioBlocked.reason, /40\.0%/);

  const nonMirrorSafe = evaluateMassDeleteGuard({
    isMirror: false,
    extraFilesToDelete: 1000,
    extraDirsToDelete: 10,
    totalSourceFiles: 10,
    policy,
  });
  assert.equal(nonMirrorSafe.blocked, false);

  const normalMirrorSafe = evaluateMassDeleteGuard({
    isMirror: true,
    extraFilesToDelete: 2,
    extraDirsToDelete: 0,
    totalSourceFiles: 50,
    policy,
  });
  assert.equal(normalMirrorSafe.blocked, false);
});

test('TS-70: planHardlinkSeed links only unchanged files within 2s FAT tolerance', () => {
  const baseMs = Date.UTC(2026, 11, 31, 10, 0, 0);
  const plan = planHardlinkSeed(
    [
      { relativePath: 'docs/unchanged.pdf', sizeBytes: 100, mtimeMs: baseMs },
      { relativePath: 'docs/fat_skew.txt', sizeBytes: 50, mtimeMs: baseMs + 1500 },
      { relativePath: 'docs/modified_size.bin', sizeBytes: 201, mtimeMs: baseMs },
      { relativePath: 'docs/modified_time.bin', sizeBytes: 200, mtimeMs: baseMs + 5000 },
      { relativePath: 'docs/new_file.txt', sizeBytes: 10, mtimeMs: baseMs },
    ],
    [
      { relativePath: 'docs\\unchanged.pdf', sizeBytes: 100, mtimeMs: baseMs },
      { relativePath: 'docs\\fat_skew.txt', sizeBytes: 50, mtimeMs: baseMs },
      { relativePath: 'docs\\modified_size.bin', sizeBytes: 200, mtimeMs: baseMs },
      { relativePath: 'docs\\modified_time.bin', sizeBytes: 200, mtimeMs: baseMs },
    ]
  );

  assert.deepEqual(plan.unchangedToLink, ['docs/unchanged.pdf', 'docs/fat_skew.txt']);
  assert.equal(plan.skippedChangedOrNew, 3);
});

test('TS-71: GlobalAutomationPolicy clamps mass-delete guard bounds & OperationsHubPanel parity', () => {
  const clamped = normalizeGlobalAutomationPolicy({
    maxMirrorDeletePercent: 999,
    maxMirrorDeleteCount: -50,
  });
  assert.equal(clamped.enableMassDeleteGuard, true);
  assert.equal(clamped.maxMirrorDeletePercent, 100);
  assert.equal(clamped.maxMirrorDeleteCount, 0);

  const panelSource = readFileSync(resolve('src/components/OperationsHubPanel.tsx'), 'utf8');
  assert.equal(panelSource.includes('enableMassDeleteGuard'), true);
  assert.equal(panelSource.includes('selectedHistoryId'), true);
});

test('TS-72: extractCopiedFilesFromLogs parses GUI [#N] prefixed lines and comma-formatted byte counts', () => {
  const guiLines = [
    '[#12] New File  \t 12,345 \t D:\\Src\\sub\\report.pdf',
    '[#13] 새 파일   \t  1,024,000 \t 2026/12/31 12:30:00 D:\\Src\\archive.zip',
    '[#14] Newer     \t 512 \t D:\\Src\\notes.txt',
    '[#15] New Dir   \t 4 \t D:\\Src\\empty\\',
    '  Same         \t 999 \t D:\\Src\\unchanged.bin',
  ];
  assert.deepEqual(extractCopiedFilesFromLogs(guiLines), [
    'D:\\Src\\sub\\report.pdf',
    'D:\\Src\\archive.zip',
    'D:\\Src\\notes.txt',
  ]);
});

test('TS-73: parseSnapshotFolderTimestamp parses both hyphenated and compact creator formats with optional _NN suffix', async () => {
  const { parseSnapshotFolderTimestamp } = await import('../src/utils/snapshotRestore');
  const legacy = parseSnapshotFolderTimestamp('2026-12-31_080509');
  const compact = parseSnapshotFolderTimestamp('20261231_080509');
  const suffixed = parseSnapshotFolderTimestamp('20261231_080509_01');
  assert.ok(legacy && compact && suffixed);
  assert.equal(legacy!.getTime(), compact!.getTime());
  assert.equal(compact!.getTime(), suffixed!.getTime());
  assert.equal(parseSnapshotFolderTimestamp('2026-1231_080509'), null);
  assert.equal(parseSnapshotFolderTimestamp('20260230_080509'), null);
  assert.equal(parseSnapshotFolderTimestamp('manual_backup'), null);
});

test('TS-74: computeHistorySummary excludes dry-run bytesCopied from totalBytesCopied', () => {
  const entries: BackupHistoryEntry[] = [
    {
      id: 'real-1',
      timestampUtc: '2026-12-31T01:00:00Z',
      triggerSource: 'gui',
      profileName: 'Real',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      snapshotPath: '',
      isDryRun: false,
      exitCode: 1,
      success: true,
      filesCopied: 2,
      filesFailed: 0,
      bytesCopied: 2048,
      durationSeconds: 1.0,
      summaryMessage: 'ok',
    },
    {
      id: 'dry-1',
      timestampUtc: '2026-12-31T02:00:00Z',
      triggerSource: 'gui',
      profileName: 'Preview',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      snapshotPath: '',
      isDryRun: true,
      exitCode: 1,
      success: true,
      filesCopied: 10,
      filesFailed: 0,
      bytesCopied: 999999,
      durationSeconds: 0.4,
      summaryMessage: 'dry-run',
    },
  ];

  const summary = computeHistorySummary(entries);
  assert.equal(summary.totalRuns, 2);
  assert.equal(summary.successRuns, 1);
  assert.equal(summary.totalBytesCopied, 2048);
});

test('TS-75: extractCopiedFilesFromLogs ignores status keywords embedded in directory or file names', () => {
  const lines = [
    '  Same         \t  100 \t D:\\MyFolder\\Older_Modified_Newer.txt',
    '  *EXTRA File  \t  200 \t D:\\Dst\\New_File_Backup.txt',
    '  *EXCLUDE     \t  300 \t D:\\Src\\Modified\\temp.tmp',
    '  New File     \t  512 \t D:\\Src\\MyFolder\\actual_copy.txt',
  ];
  assert.deepEqual(extractCopiedFilesFromLogs(lines), [
    'D:\\Src\\MyFolder\\actual_copy.txt',
  ]);
});

test('TS-76: buildCleanupPowerShellFilter handles wildcard, single, and comma/semicolon multi-patterns', async () => {
  const { buildCleanupPowerShellFilter } = await import('../src/utils/cleanup');

  assert.deepEqual(buildCleanupPowerShellFilter('*.*'), { filterArg: '', wherePipe: '' });
  assert.deepEqual(buildCleanupPowerShellFilter('*.log'), {
    filterArg: " -Filter '*.log'",
    wherePipe: '',
  });
  const multi = buildCleanupPowerShellFilter('*.log, *.bak; "*.tmp"');
  assert.equal(multi.filterArg, '');
  assert.equal(
    multi.wherePipe,
    " | Where-Object { $_.Name -like '*.log' -or $_.Name -like '*.bak' -or $_.Name -like '*.tmp' }"
  );
});

test('TS-77: buildCleanupTaskTriggersXml generates schedule-matched Task Scheduler XML triggers', async () => {
  const { buildCleanupTaskTriggersXml } = await import('../src/utils/cleanup');

  const weekly = buildCleanupTaskTriggersXml({
    scheduleFreq: 'WEEKLY',
    scheduleStartDate: '2026-12-31',
    scheduleHour: 3,
    scheduleMinute: 15,
    scheduleDayOfWeek: 'FRI',
  });
  assert.ok(weekly.includes('<ScheduleByWeek>') && weekly.includes('<Friday />'));

  const monthly = buildCleanupTaskTriggersXml({
    scheduleFreq: 'MONTHLY',
    scheduleStartDate: '2026-12-31',
    scheduleHour: 4,
    scheduleMinute: 0,
    scheduleDayOfMonth: 15,
  });
  assert.ok(monthly.includes('<ScheduleByMonth>') && monthly.includes('<Day>15</Day>'));

  const hourly = buildCleanupTaskTriggersXml({
    scheduleFreq: 'HOURLY',
    scheduleStartDate: '2026-12-31',
    scheduleHour: 0,
    scheduleMinute: 0,
    scheduleIntervalHours: 4,
  });
  assert.ok(hourly.includes('<TimeTrigger>') && hourly.includes('<Interval>PT4H</Interval>'));

  assert.ok(
    buildCleanupTaskTriggersXml({
      scheduleFreq: 'ONSTART',
      scheduleStartDate: '2026-12-31',
      scheduleHour: 0,
      scheduleMinute: 0,
    }).includes('<BootTrigger>')
  );
  assert.ok(
    buildCleanupTaskTriggersXml({
      scheduleFreq: 'ONLOGON',
      scheduleStartDate: '2026-12-31',
      scheduleHour: 0,
      scheduleMinute: 0,
    }).includes('<LogonTrigger>')
  );
});

test('TS-78: v2.28.5 metadata constants remain consistent across profileQueue and webhookNotifier', async () => {
  const { PROFILE_EXPORT_APP_VERSION } = await import('../src/utils/profileQueue');
  const { buildWebhookPayload } = await import('../src/utils/webhookNotifier');

  assert.equal(PROFILE_EXPORT_APP_VERSION, 'v2.28.5');
  const payload = buildWebhookPayload(
    {
      enabled: true,
      provider: 'generic',
      webhookUrl: 'https://hooks.example.com/backup',
      telegramBotToken: '',
      telegramChatId: '',
      triggerMode: 'both',
    },
    {
      title: 'Sync Complete',
      success: true,
      jobName: 'Nightly',
      summaryText: 'OK',
    }
  ) as { version?: string };
  assert.equal(payload.version, 'v2.28.5');
});

test('TS-79: cleanup schtasks action stays under 261-char limit and logs deletions via Add-Content', async () => {
  const { buildCleanupSchtasksAction, buildCleanupPowerShellBody } = await import('../src/utils/cleanup');

  const action = buildCleanupSchtasksAction('RoboBackupStudio_AutoCleanup');
  assert.ok(action.length <= 261, `Expected <= 261 chars, got ${action.length}`);
  assert.ok(action.includes('-File "C:\\ProgramData\\RoboBackupStudio\\tasks\\RoboBackupStudio_AutoCleanup.ps1"'));

  const body = buildCleanupPowerShellBody({
    folderPath: 'D:\\Backup_Storage\\Public_Documents',
    cleanupType: 'both',
    cleanupDays: 30,
    cleanupSizeGb: 50,
    filePattern: '*.log, *.bak',
    includeSubdirs: true,
    enableAutoLogging: true,
    logFilePath: 'C:\\RoboBackupStudio\\Logs\\AutoCleanup.log',
  });
  assert.ok(body.includes('New-Item -ItemType Directory -Force'));
  assert.ok(body.includes('Add-Content -LiteralPath $logPath'));
  assert.ok(!body.includes('Remove-Item -Force | Out-File'));
  assert.ok(body.includes('[DELETED]'));
});

test('TS-80: cleanup size/both scripts guard $acc inside if($?) and Korean directory errors are excluded from file retries', async () => {
  const { buildCleanupPowerShellBody } = await import('../src/utils/cleanup');

  for (const cleanupType of ['size', 'both'] as const) {
    const body = buildCleanupPowerShellBody({
      folderPath: 'D:\\Backup_Storage\\Public_Documents',
      cleanupType,
      cleanupDays: 30,
      cleanupSizeGb: 50,
      filePattern: '*.log',
      includeSubdirs: true,
      enableAutoLogging: true,
      logFilePath: 'C:\\RoboBackupStudio\\Logs\\AutoCleanup.log',
    });
    assert.ok(
      body.includes('if($?){ Write-CleanupLog "[DELETED] $t"; $acc+=$f.Length }'),
      `Expected $acc increment inside if($?) for mode ${cleanupType}`
    );
  }

  const extracted = extractFailedFilesFromLogs([
    '2027/01/01 01:00:00 오류 5 (0x00000005) 디렉터리에 액세스하는 중 C:\\Protected\\',
    '2027/01/01 01:00:01 오류 3 (0x00000003) 디렉터리 만들기 D:\\Dst\\LockedDir\\',
    '2027/01/01 01:00:02 오류 5 (0x00000005) 디렉터리를 복사하는 중 C:\\Src\\NoPerm\\',
    '2027/01/01 01:00:03 오류 32 (0x00000020) 파일 복사 C:\\Src\\busy.db',
  ]);
  assert.deepEqual(extracted, ['C:\\Src\\busy.db']);

  const driveRootRetry = buildTargetedRetryCommands({
    sourceRoot: 'C:\\',
    destinationRoot: 'D:\\Backup',
    failedPathsOrRelatives: ['C:\\locked.txt'],
  });
  assert.equal(driveRootRetry.length, 1);
  assert.equal(driveRootRetry[0].relativePath, 'locked.txt');
  assert.equal(driveRootRetry[0].sourceDir, 'C:\\');
  assert.equal(driveRootRetry[0].destinationDir, 'D:\\Backup');
});

test('TS-81: no /XU switch emitted, Task Scheduler XML uses UTF-8 + -EncodedCommand, and batch escapes %', async () => {
  const { buildRobocopyCommand, escapeBatchCommandLine, generateNasBatchScript, generateTaskSchedulerXml } =
    await import('../src/utils/robocopy');
  const { encodePowerShellEncodedCommand } = await import('../src/utils/cleanup');

  const cmd = buildRobocopyCommand('C:\\Data%2026', 'D:\\Backup', {
    mirror: false,
    subdirsWithEmpty: true,
    excludeSame: true,
    threads: 8,
    retryCount: 2,
    waitTime: 5,
  } as any);
  assert.equal(cmd.includes('/XU'), false);
  assert.equal(escapeBatchCommandLine(cmd).includes('Data%%2026'), true);

  const nasBat = generateNasBatchScript({
    id: 'job_pct',
    name: 'PctJob',
    sourcePath: 'C:\\Data%2026',
    targetPath: '\\\\192.168.0.10\\Backup',
    flags: { mirror: false, subdirsWithEmpty: true, excludeSame: true, threads: 8, retryCount: 2, waitTime: 5 } as any,
    schedule: { enabled: false, frequency: 'daily', dailyTime: '03:00', runWithHighestPrivileges: false },
    nasAuth: { enabled: true, authMode: 'cmdkey', server: '192.168.0.10', username: 'admin', autoDisconnect: false },
  } as any);
  assert.equal(nasBat.includes('Data%%2026'), true);
  assert.equal(nasBat.includes('/XU'), false);

  const xml = generateTaskSchedulerXml({
    id: 'job_xml',
    name: 'XmlJob',
    sourcePath: 'C:\\Src',
    targetPath: 'D:\\Dst',
    flags: { mirror: false, subdirsWithEmpty: true, threads: 8, retryCount: 2, waitTime: 5 } as any,
    schedule: { enabled: true, frequency: 'daily', dailyTime: '03:00', runWithHighestPrivileges: false },
  } as any);
  assert.equal(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), true);

  const psScript = 'Write-Output "[DELETED] $t"';
  const encoded = encodePowerShellEncodedCommand(psScript);
  const decoded = Buffer.from(encoded, 'base64').toString('utf16le');
  assert.equal(decoded, psScript);

  const autoCleanupSource = readFileSync(resolve('src/components/AutoCleanup.tsx'), 'utf8');
  assert.equal(autoCleanupSource.includes('<?xml version="1.0" encoding="UTF-8"?>'), true);
  assert.equal(autoCleanupSource.includes('-EncodedCommand ${encodedPsBody}'), true);
  assert.equal(autoCleanupSource.includes('if($?){ $acc+=$f.Length }'), true);

  const schedulerSource = readFileSync(resolve('src/components/TaskScheduler.tsx'), 'utf8');
  assert.equal(schedulerSource.includes('${escapeBatchCommandLine(robocopyCmd)}'), true);

  const xamlSource = readFileSync(resolve('MainWindow.xaml'), 'utf8');
  assert.equal(xamlSource.includes('/XU ('), false);
});

test('TS-82: v2.28.2 batch escaping, Mbps unit parity, NAS subpath preservation, CORS/content-length guards, and C# Core safety', () => {
  const wizardSource = readFileSync(resolve('src/components/EasyBackupWizardModal.tsx'), 'utf8');
  assert.equal(wizardSource.includes('escapeBatchCommandLine(fullCmd)'), true);
  assert.equal(wizardSource.includes('escapeBatchCommandLine(shareRoot)'), true);
  assert.equal(wizardSource.includes('escapeBatchCommandLine(user)'), true);

  const nasSource = readFileSync(resolve('src/components/NasAuthManager.tsx'), 'utf8');
  assert.equal(nasSource.includes("newServer || '192.168.0.100'"), false);
  assert.equal(nasSource.includes('const sub = parts.slice(1).join(\'\\\\\')'), true);

  const updateSource = readFileSync(resolve('src/components/AutoUpdateModal.tsx'), 'utf8');
  assert.equal(updateSource.includes('Number.isFinite(parsedLength) && parsedLength > 0'), true);
  assert.equal(updateSource.includes("err instanceof TypeError"), true);
  assert.equal(updateSource.includes("errMsg.toLowerCase().includes('fetch')"), false);

  const runnerSource = readFileSync(resolve('src/components/LiveRunner.tsx'), 'utf8');
  assert.equal(runnerSource.includes('currentSpeedMbps: finalSpeedMbps'), true);
  assert.equal(runnerSource.includes('currentSpeedMbps: isDryRunFlag ? 0 : speedMbps'), true);
  assert.equal(runnerSource.includes('currentSpeedMbps: 520'), true);
  assert.equal(runnerSource.includes('isWindowsRootedPattern'), true);

  const discoveryCs = readFileSync(resolve('Core/NasDiscoveryService.cs'), 'utf8');
  assert.equal(discoveryCs.includes('if (!p.WaitForExit(7000))'), true);
  assert.equal(discoveryCs.includes('p.Kill(entireProcessTree: true)'), true);

  const trayCs = readFileSync(resolve('Core/SystemTrayNotifier.cs'), 'utf8');
  assert.equal(trayCs.includes('_customIcon.Dispose()'), true);

  const crawlerCs = readFileSync(resolve('Core/RoboDirectoryCrawler.cs'), 'utf8');
  assert.equal(crawlerCs.includes('void RecordSkippedDir(string path)'), true);
  assert.equal(crawlerCs.includes('if (result.IsCancelled)'), true);

  const integrityCs = readFileSync(resolve('Core/BackupIntegrityService.cs'), 'utf8');
  assert.equal(integrityCs.includes('public int SkippedExcludedDirs { get; set; }'), true);
  assert.equal(integrityCs.includes('RoboDirectoryCrawler.IsExcludedDirectory('), true);
  assert.equal(integrityCs.includes('RoboDirectoryCrawler.IsExcludedFile('), true);
});

test('TS-83: v2.28.2 SemVer +build/prerelease parity, .part cleanup, CustomFlags dry-run forwarding, cmdkey escaping, and RotateLogFiles guard', async () => {
  const { compareVersions } = await import('../src/utils/selfUpdate');
  assert.equal(compareVersions('1.2.3+build.45', '1.2.3'), 0);
  assert.equal(compareVersions('1.2.3+build.1', '1.2.2'), 1);
  assert.equal(compareVersions('2.0.0-alpha.10', '2.0.0-alpha.2'), 1);
  assert.equal(compareVersions('2.0.0-alpha.2', '2.0.0-alpha.10'), -1);
  assert.equal(compareVersions('2.0.0-beta.1', '2.0.0-alpha.10'), 1);

  const diffCs = readFileSync(resolve('Core/RoboDiffEngine.cs'), 'utf8');
  assert.equal(diffCs.includes('RoboDirectoryCrawler.IsExcludedFile('), true);
  assert.equal(diffCs.includes('RoboDirectoryCrawler.IsExcludedDirectory('), true);

  const snapCs = readFileSync(resolve('Core/RoboTimeMachineSnapshotCreator.cs'), 'utf8');
  assert.equal(snapCs.includes('RoboDirectoryCrawler.IsExcludedFile('), true);
  assert.equal(snapCs.includes('RoboDirectoryCrawler.IsExcludedDirectory('), true);

  const updateCs = readFileSync(resolve('Core/SelfUpdateService.cs'), 'utf8');
  assert.equal(updateCs.includes('clean.IndexOf(\'+\')'), true);
  assert.equal(updateCs.includes('TryDeleteFile(partPath);'), true);
  const currentIdx = updateCs.indexOf('if exist \\"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\\"');
  const pfIdx = updateCs.indexOf('if exist \\"{RobocopyCommandBuilder.EscapeBatchCommandLine(pfInstallExe)}\\"');
  assert.ok(currentIdx > 0 && pfIdx > currentIdx);

  const builderCs = readFileSync(resolve('Core/RobocopyCommandBuilder.cs'), 'utf8');
  assert.equal(builderCs.includes('public string CustomFlags { get; init; }'), true);

  const safetyCs = readFileSync(resolve('Core/BackupSafetyValidator.cs'), 'utf8');
  assert.equal(safetyCs.includes('CustomFlags = options.CustomFlags'), true);

  const cliCs = readFileSync(resolve('Core/RoboHeadlessCliRunner.cs'), 'utf8');
  assert.equal(cliCs.includes('CustomFlags = profile.CustomFlags'), true);
  assert.equal(cliCs.includes('CustomFlags = src.CustomFlags'), true);

  const nasCs = readFileSync(resolve('Core/NasAuthHelper.cs'), 'utf8');
  assert.equal(nasCs.includes('EscapeBatchCommandLine(cleanUser)'), true);

  const diskCs = readFileSync(resolve('Core/DiskSpaceAndLogService.cs'), 'utf8');
  assert.equal(diskCs.includes('try { normalizedActive = Path.GetFullPath(activeLogFilePath); }'), true);

  const restoreCs = readFileSync(resolve('Core/RoboTimeMachineRestoreService.cs'), 'utf8');
  assert.equal(restoreCs.includes('static string CombineSubDir('), true);
});

test('TS-84: v2.28.2 Simple/Expert progressive disclosure, post-backup integrity summary/alert parity, and KO/EN i18n keys', async () => {
  const { buildPostBackupIntegritySummary, normalizeUiMode } = await import('../src/utils/integritySummary');
  const { I18N_MESSAGES } = await import('../src/utils/i18n');

  assert.equal(normalizeUiMode(undefined), 'simple');
  assert.equal(normalizeUiMode('unknown'), 'simple');
  assert.equal(normalizeUiMode('expert'), 'expert');

  const skipped = buildPostBackupIntegritySummary({ enabled: false, exitCode: 1, language: 'en' });
  assert.equal(skipped.status, 'skipped');
  assert.equal(skipped.needsAttention, false);

  const dryRun = buildPostBackupIntegritySummary({ enabled: true, isDryRun: true, exitCode: 0, language: 'ko' });
  assert.equal(dryRun.status, 'skipped');

  const passed = buildPostBackupIntegritySummary({
    enabled: true,
    exitCode: 1,
    checkedFiles: 10,
    matchedFiles: 10,
    prioritizedCount: 4,
    wasSampled: true,
    language: 'en',
  });
  assert.equal(passed.status, 'passed');
  assert.equal(passed.needsAttention, false);
  assert.equal(passed.canRetryFailed, false);

  const recovered = buildPostBackupIntegritySummary({
    enabled: true,
    exitCode: 1,
    checkedFiles: 8,
    matchedFiles: 8,
    recoveredFiles: 2,
    remainingFailedFiles: 0,
    language: 'ko',
  });
  assert.equal(recovered.status, 'recovered');
  assert.equal(recovered.needsAttention, false);

  const mismatches = Array.from({ length: 7 }, (_, i) => ({
    relativePath: `docs/file_${i}.txt`,
    reason: 'hash_mismatch' as const,
    detail: 'SHA-256 mismatch',
  }));
  const warn = buildPostBackupIntegritySummary({
    enabled: true,
    exitCode: 8,
    checkedFiles: 10,
    matchedFiles: 3,
    remainingFailedFiles: 7,
    mismatches,
    language: 'en',
  });
  assert.equal(warn.status, 'warning');
  assert.equal(warn.needsAttention, true);
  assert.equal(warn.canRetryFailed, true);
  assert.equal(warn.topMismatches.length, 5);

  const failed = buildPostBackupIntegritySummary({ enabled: true, exitCode: 16, language: 'ko' });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.needsAttention, true);

  // KO / EN parity for new v2.28.2 keys
  const newKeys = Object.keys(I18N_MESSAGES.ko).filter(
    (k) => k.startsWith('ui_mode.') || k.startsWith('integrity.')
  );
  assert.ok(newKeys.length >= 15);
  for (const k of newKeys) {
    assert.ok(k in I18N_MESSAGES.en, `Missing EN key: ${k}`);
  }

  // Dual C# WPF + React structural sync checks
  const policyCs = readFileSync(resolve('Core/GlobalAutomationPolicyService.cs'), 'utf8');
  assert.equal(policyCs.includes('public bool PreferExpertMode { get; set; }'), true);

  const integrityCs = readFileSync(resolve('Core/BackupIntegrityService.cs'), 'utf8');
  assert.equal(integrityCs.includes('public static PostBackupIntegritySummary BuildPostBackupSummary('), true);

  const vmCs = readFileSync(resolve('ViewModels/MainViewModel.V225Features.cs'), 'utf8');
  assert.equal(vmCs.includes('public bool IsExpertMode'), true);
  assert.equal(vmCs.includes('ApplyIntegritySummary('), true);

  const xaml = readFileSync(resolve('MainWindow.xaml'), 'utf8');
  assert.equal(xaml.includes('Command="{Binding SetUiModeCommand}" CommandParameter="simple"'), true);
  assert.equal(xaml.includes('Visibility="{Binding IsIntegritySummaryVisible,'), true);

  const navbarTsx = readFileSync(resolve('src/components/Navbar.tsx'), 'utf8');
  assert.equal(navbarTsx.includes('data-testid="ui-mode-switcher"'), true);

  const runnerTsx = readFileSync(resolve('src/components/LiveRunner.tsx'), 'utf8');
  assert.equal(runnerTsx.includes('data-testid="post-backup-integrity-card"'), true);
});

test('TS-85: v2.28.3 path validation, local date ISO, Task XML action override, cleanup script filename, tray policy persistence, and C# WPF dual-sync', async () => {
  const { formatLocalDateIso, validateBackupPaths, generateTaskSchedulerXml } = await import(
    '../src/utils/robocopy'
  );
  const { splitCommandLineForTaskXml } = await import('../src/utils/operationsHub');
  const { resolveCleanupScriptFileName, buildCleanupSchtasksAction } = await import(
    '../src/utils/cleanup'
  );

  // Local date ISO uses local calendar fields without UTC drift
  assert.equal(formatLocalDateIso(new Date(2027, 0, 5, 0, 15, 0)), '2027-01-05');

  // Path validation blocks empty, identical, and nested source/target loops
  assert.equal(validateBackupPaths('', 'D:\\Dst', 'en').reasonCode, 'empty');
  assert.equal(validateBackupPaths('C:\\Data', 'C:\\Data\\', 'ko').reasonCode, 'same_path');
  assert.equal(validateBackupPaths('C:\\Data', 'C:\\Data\\Backup', 'en').reasonCode, 'target_inside_source');
  assert.equal(validateBackupPaths('C:\\Data\\Sub', 'C:\\Data', 'ko').reasonCode, 'source_inside_target');
  assert.equal(validateBackupPaths('C:\\Data', 'D:\\Backup', 'en').isValid, true);

  // splitCommandLineForTaskXml handles quoted executable paths with spaces and unquoted commands
  const splitQuoted = splitCommandLineForTaskXml('"C:\\Program Files\\RoboBackup Studio\\app.exe" --run-profile "Job 1"');
  assert.equal(splitQuoted.command, 'C:\\Program Files\\RoboBackup Studio\\app.exe');
  assert.equal(splitQuoted.arguments, '--run-profile "Job 1"');

  const splitSimple = splitCommandLineForTaskXml('powershell.exe -NoProfile -File "C:\\a.ps1"');
  assert.equal(splitSimple.command, 'powershell.exe');
  assert.equal(splitSimple.arguments, '-NoProfile -File "C:\\a.ps1"');

  // generateTaskSchedulerXml honors actionOverride
  const xml = generateTaskSchedulerXml(
    {
      id: 'job_override',
      name: 'OverrideJob',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      flags: { mirror: false, subdirsWithEmpty: true, threads: 8, retryCount: 2, waitTime: 5 } as any,
      schedule: { enabled: true, frequency: 'daily', dailyTime: '04:30', runWithHighestPrivileges: true },
    } as any,
    splitQuoted
  );
  assert.equal(xml.includes('<Command>C:\\Program Files\\RoboBackup Studio\\app.exe</Command>'), true);
  assert.equal(xml.includes('--run-profile &quot;Job 1&quot;') || xml.includes('--run-profile "Job 1"'), true);

  // Cleanup script filename matches schtasks -File target after stripping invalid Windows chars
  const cleanedName = resolveCleanupScriptFileName('Auto:Clean<Job>*?');
  assert.equal(cleanedName, 'AutoCleanJob.ps1');
  assert.equal(
    buildCleanupSchtasksAction('Auto:Clean<Job>*?').includes(
      `C:\\ProgramData\\RoboBackupStudio\\tasks\\${cleanedName}`
    ),
    true
  );

  // Tray & notification toggles default to true and persist through normalization
  assert.equal(DEFAULT_GLOBAL_AUTOMATION_POLICY.isMinimizeToTrayEnabled, true);
  assert.equal(DEFAULT_GLOBAL_AUTOMATION_POLICY.isTrayNotificationEnabled, true);
  assert.equal(DEFAULT_GLOBAL_AUTOMATION_POLICY.isBackupTriggerNotifyEnabled, true);
  assert.equal(DEFAULT_GLOBAL_AUTOMATION_POLICY.isBackupCompleteNotifyEnabled, true);
  assert.equal(DEFAULT_GLOBAL_AUTOMATION_POLICY.isScheduledBackupNotifyEnabled, true);

  const normalizedTray = normalizeGlobalAutomationPolicy({
    isMinimizeToTrayEnabled: false,
    isTrayNotificationEnabled: false,
    isBackupTriggerNotifyEnabled: false,
    isBackupCompleteNotifyEnabled: true,
    isScheduledBackupNotifyEnabled: false,
  });
  assert.equal(normalizedTray.isMinimizeToTrayEnabled, false);
  assert.equal(normalizedTray.isTrayNotificationEnabled, false);
  assert.equal(normalizedTray.isBackupTriggerNotifyEnabled, false);
  assert.equal(normalizedTray.isBackupCompleteNotifyEnabled, true);
  assert.equal(normalizedTray.isScheduledBackupNotifyEnabled, false);

  // Dual-sync checks across C# WPF and React components
  const policyCs = readFileSync(resolve('Core/GlobalAutomationPolicyService.cs'), 'utf8');
  assert.equal(policyCs.includes('public bool IsMinimizeToTrayEnabled { get; set; } = true;'), true);
  assert.equal(policyCs.includes('public bool IsTrayNotificationEnabled { get; set; } = true;'), true);
  assert.equal(policyCs.includes('public bool IsBackupTriggerNotifyEnabled { get; set; } = true;'), true);
  assert.equal(policyCs.includes('public bool IsBackupCompleteNotifyEnabled { get; set; } = true;'), true);
  assert.equal(policyCs.includes('public bool IsScheduledBackupNotifyEnabled { get; set; } = true;'), true);

  const vmFeaturesCs = readFileSync(resolve('ViewModels/MainViewModel.V225Features.cs'), 'utf8');
  assert.equal(vmFeaturesCs.includes('IsMinimizeToTrayEnabled = IsMinimizeToTrayEnabled'), true);
  assert.equal(vmFeaturesCs.includes('IsScheduledBackupNotifyEnabled = IsScheduledBackupNotifyEnabled'), true);

  const retentionSubPanelTsx = readFileSync(resolve('src/components/RetentionPolicySubPanel.tsx'), 'utf8');
  assert.equal(retentionSubPanelTsx.includes("uiMode === 'expert'"), true);

  const liveRunnerTsx = readFileSync(resolve('src/components/LiveRunner.tsx'), 'utf8');
  assert.equal(liveRunnerTsx.includes('isDryRunFlag'), true);
});

test('TS-86: v2.28.4 CI test restore/build, scheduled tray notification wiring, 1440m interval schtasks fix, dry-run log/history parity, AutoCleanup guard, and 1:1 CS/TS i18n parity', async () => {
  const { generateSchtasksCommand } = await import('../src/utils/robocopy');
  const { I18N_MESSAGES } = await import('../src/utils/i18n');

  const makeIntervalJob = (intervalMinutes: number) =>
    ({
      id: 'job_int',
      name: 'IntJob',
      sourcePath: 'C:\\Src',
      targetPath: 'D:\\Dst',
      flags: { mirror: false, subdirsWithEmpty: true, threads: 8, retryCount: 2, waitTime: 5 } as any,
      schedule: { enabled: true, frequency: 'interval', intervalMinutes, dailyTime: '04:00', runWithHighestPrivileges: false },
    }) as any;

  assert.equal(generateSchtasksCommand(makeIntervalJob(1440)).includes('/sc DAILY /st 04:00'), true);
  assert.equal(generateSchtasksCommand(makeIntervalJob(1439)).includes('/sc MINUTE /mo 1439'), true);
  assert.equal(generateSchtasksCommand(makeIntervalJob(120)).includes('/sc HOURLY /mo 2 /st 04:00'), true);
  assert.equal(generateSchtasksCommand(makeIntervalJob(45)).includes('/sc MINUTE /mo 45'), true);
  assert.equal(generateSchtasksCommand(makeIntervalJob(10080)).includes('/sc DAILY /st 04:00'), true);

  // CI workflows restore & build the test project before dotnet test --no-build
  for (const wf of ['.github/workflows/build.yml', '.github/workflows/build_release.yml']) {
    const content = readFileSync(resolve(wf), 'utf8');
    assert.equal(content.includes('dotnet restore tests/RoboBackupStudio.Tests/RoboBackupStudio.Tests.csproj'), true);
    assert.equal(content.includes('dotnet build tests/RoboBackupStudio.Tests/RoboBackupStudio.Tests.csproj -c Release --no-restore'), true);
  }

  // SystemTrayNotifier + MainViewModel + MainWindow.xaml wire ShowScheduledNotifications / IsScheduledBackupNotifyEnabled
  const trayCs = readFileSync(resolve('Core/SystemTrayNotifier.cs'), 'utf8');
  assert.equal(trayCs.includes('public bool ShowScheduledNotifications { get; set; } = true;'), true);
  assert.equal(trayCs.includes('if (isScheduled && !ShowScheduledNotifications) return;'), true);

  const vmCs = readFileSync(resolve('ViewModels/MainViewModel.cs'), 'utf8');
  assert.equal(vmCs.includes('TrayNotifier.ShowScheduledNotifications = value;'), true);
  assert.equal(vmCs.includes('=> $"/sc DAILY{sdArg} /st {timeStr}"'), true);
  assert.equal(vmCs.includes('Math.Clamp(clampedMinutes, 1, 1439)'), true);

  const xaml = readFileSync(resolve('MainWindow.xaml'), 'utf8');
  assert.equal(xaml.includes('IsChecked="{Binding IsScheduledBackupNotifyEnabled, Mode=TwoWay}"'), true);

  // LiveRunner computes isDryRunFlag before summaryHeader and records 0 copied in dry-run
  const liveRunnerTsx = readFileSync(resolve('src/components/LiveRunner.tsx'), 'utf8');
  assert.ok(
    liveRunnerTsx.indexOf('const isDryRunFlag = isDryRunCustomFlags(') <
      liveRunnerTsx.indexOf('const summaryHeader: RobocopyLogEntry =')
  );
  assert.equal(liveRunnerTsx.includes('[DRY-RUN /L]'), true);
  assert.equal(liveRunnerTsx.includes('copiedFiles: isDryRunFlag ? 0 : effectiveTotalFiles'), true);

  // AutoCleanup protects user-loaded folders and stores EncodedCommand
  const autoCleanupTsx = readFileSync(resolve('src/components/AutoCleanup.tsx'), 'utf8');
  assert.equal(autoCleanupTsx.includes('isUserLoadedFolderRef'), true);
  assert.equal(autoCleanupTsx.includes('-EncodedCommand ${encodePowerShellEncodedCommand(buildPowerShellCleanupCommandBody())}'), true);

  // 1:1 i18n parity between src/utils/i18n.ts and Core/LocalizationService.cs
  const csLoc = readFileSync(resolve('Core/LocalizationService.cs'), 'utf8');
  const csKeys = Array.from(csLoc.matchAll(/\["([^"]+)"\]\s*=/g)).map((m) => m[1]).sort();
  const tsKoKeys = Object.keys(I18N_MESSAGES.ko).sort();
  const tsEnKeys = Object.keys(I18N_MESSAGES.en).sort();
  assert.deepEqual(tsKoKeys, tsEnKeys);
  assert.deepEqual(csKeys, tsKoKeys);
});

test('TS-87: v2.28.5 schtasks ArgumentList & HOURLY /mo 1 parity, cleanup HOURLY 1..23 clamp, installer.iss, build.ps1 UTF-8, AutoCleanup ref stability, and LiveRunner dry-run telemetry', async () => {
  const { buildCleanupTaskTriggersXml } = await import('../src/utils/cleanup');

  // Cleanup XML builder clamps HOURLY to 1..23 (matches schtasks.exe /sc HOURLY /mo)
  const xml24 = buildCleanupTaskTriggersXml({
    scheduleFreq: 'HOURLY',
    scheduleStartDate: '2027-01-02',
    scheduleHour: 4,
    scheduleMinute: 0,
    scheduleDayOfWeek: 'MON',
    scheduleDayOfMonth: 1,
    scheduleIntervalHours: 24,
  });
  assert.equal(xml24.includes('<Interval>PT23H</Interval>'), true);

  // MainViewModel.cs aligns actual schtasks psi.ArgumentList for INTERVAL 1440m -> DAILY and HOURLY -> /mo 1
  const vmCs = readFileSync(resolve('ViewModels/MainViewModel.cs'), 'utf8');
  assert.equal(vmCs.includes('else if (freqUpper == "HOURLY")\n                        {\n                            psi.ArgumentList.Add("/sc"); psi.ArgumentList.Add("HOURLY");\n                            psi.ArgumentList.Add("/mo"); psi.ArgumentList.Add("1");\n                        }') || vmCs.includes('psi.ArgumentList.Add("/mo"); psi.ArgumentList.Add("1");'), true);
  assert.equal(vmCs.includes('if (freqUpper == "INTERVAL" && clampedIntervalMinutes >= 1440 && clampedIntervalMinutes % 1440 == 0)'), true);
  assert.equal(vmCs.includes('"HOURLY"\n                    => $"/sc HOURLY /mo 1{sdArg} /st {timeStr}"') || vmCs.includes('=> $"/sc HOURLY /mo 1{sdArg} /st {timeStr}"'), true);
  assert.equal(vmCs.includes('Math.Clamp(value, 1, 23)'), true);
  assert.equal(vmCs.includes('Math.Clamp(CleanupScheduleHourlyInterval, 1, 23)'), true);

  // installer.iss guards optional Korean.isl and drops conflicting runascurrentuser flag
  const iss = readFileSync(resolve('installer.iss'), 'utf8');
  assert.equal(iss.includes('#if FileExists(AddBackslash(CompilerPath) + "Languages\\Korean.isl")'), true);
  assert.equal(iss.includes('runascurrentuser'), false);

  // build.ps1 parses PATCH_NOTES.md as UTF-8 without emoji requirement
  const buildPs1 = readFileSync(resolve('build.ps1'), 'utf8');
  assert.equal(buildPs1.includes('-Encoding UTF8'), true);
  assert.equal(buildPs1.includes("'^##.*\\[(v[0-9]+\\.[0-9]+\\.[0-9]+)\\]'"), true);

  // AutoCleanup profile sync effect avoids re-running on manual cleanupFolder / language edits
  const autoCleanupTsx = readFileSync(resolve('src/components/AutoCleanup.tsx'), 'utf8');
  assert.equal(autoCleanupTsx.includes('}, [currentJob?.id, currentJob?.targetPath, currentJob?.realFiles]);'), true);
  assert.equal(autoCleanupTsx.includes('const safeHours = Math.max(1, Math.min(23, Math.floor(scheduleIntervalHours || 2)));'), true);

  // LiveRunner keeps dry-run logs, counters, and telemetryHistory consistent at 0 copied items
  const liveRunnerTsx = readFileSync(resolve('src/components/LiveRunner.tsx'), 'utf8');
  assert.equal(liveRunnerTsx.includes('[DRY-RUN /L]\\t${sizeFormatted}\\t${file.relativePath}'), true);
  assert.equal(liveRunnerTsx.includes('speedMbps: isDryRunFlag ? 0 : finalSpeedMbps'), true);
  assert.equal(liveRunnerTsx.includes('copiedFiles: isDryRunFlag ? 0 : fileIndexRef.current'), true);

  // Scheduled tray notification copy clarifies headless CLI uses logs/webhooks
  const xaml = readFileSync(resolve('MainWindow.xaml'), 'utf8');
  const schedulerTsx = readFileSync(resolve('src/components/TaskScheduler.tsx'), 'utf8');
  assert.equal(xaml.includes('무인 CLI 실행은 로그/웹훅 사용'), true);
  assert.equal(schedulerTsx.includes('CLI uses logs/webhooks'), true);
});


