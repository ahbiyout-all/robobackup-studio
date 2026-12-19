import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLAGS,
  formatRobocopyPath,
  formatRobocopyFilterToken,
  buildRobocopyCommand,
  evaluateFileExclusions,
  isUncPath,
  extractUncServer,
  extractUncShare,
  buildCmdkeyAddCommand,
  buildCmdkeyDeleteCommand,
  buildNetUseConnectCommand,
  buildNetUseDisconnectCommand,
  generateNasBatchScript,
  resolveScheduleTaskName,
  generateSchtasksCommand,
  calculateNextScheduleRun,
} from '../src/utils/robocopy';
import type { BackupJob, RobocopyFlags, ScannedFileInfo } from '../src/types';

function makeFlags(overrides: Partial<RobocopyFlags> = {}): RobocopyFlags {
  return { ...DEFAULT_FLAGS, ...overrides };
}

function makeJob(overrides: Partial<BackupJob> = {}): BackupJob {
  return {
    id: 'job-1',
    name: 'Daily Docs Backup',
    description: 'Phase 1 core unit test backup job',
    sourcePath: 'C:\\Work\\Docs',
    targetPath: 'D:\\Backup\\Docs',
    flags: makeFlags(),
    schedule: {
      enabled: true,
      frequency: 'daily',
      dailyTime: '03:00',
      weeklyDays: ['Mon', 'Wed', 'Fri'],
      intervalMinutes: 60,
      runWithHighestPrivileges: true,
      taskName: 'RoboBackup_Docs',
    },
    status: 'idle',
    totalFiles: 0,
    copiedFiles: 0,
    totalBytes: 0,
    copiedBytes: 0,
    currentSpeedMbps: 0,
    progressPercent: 0,
    logEntries: [],
    ...overrides,
  };
}

describe('Phase 1 — Core Robocopy Unit Tests (TS-01 ~ TS-09)', () => {
  it('TS-01: formatRobocopyPath normalizes trailing slashes, quotes, and drive roots safely', () => {
    assert.equal(formatRobocopyPath('C:\\My Folder\\'), '"C:\\My Folder"');
    assert.equal(formatRobocopyPath('D:/Backup/Sub///'), '"D:/Backup/Sub"');
    assert.equal(formatRobocopyPath('C:\\'), '"C:\\\\"');
    assert.equal(formatRobocopyPath('D:/'), '"D:\\\\"');
    assert.equal(formatRobocopyPath('"E:\\Quoted\\"'), '"E:\\Quoted"');
    assert.equal(formatRobocopyPath('', 'C:\\Fallback'), '"C:\\Fallback"');
    assert.equal(formatRobocopyPath('   '), '""');
  });

  it('TS-02: formatRobocopyFilterToken cleans quotes and trailing slashes cleanly', () => {
    assert.equal(formatRobocopyFilterToken('*.tmp'), '"*.tmp"');
    assert.equal(formatRobocopyFilterToken(' "System Volume Information\\" '), '"System Volume Information"');
    assert.equal(formatRobocopyFilterToken('cache/'), '"cache"');
    assert.equal(formatRobocopyFilterToken('D:\\'), '"D:\\\\"');
    assert.equal(formatRobocopyFilterToken('   '), '');
  });

  it('TS-03: buildRobocopyCommand handles mutually exclusive copy modes, threads, sizes, and filters', () => {
    const mirCmd = buildRobocopyCommand(
      'C:\\Data\\Work\\',
      'E:\\Archive\\Work\\',
      makeFlags({
        mirror: true,
        copySubdirsWithEmpty: true,
        threads: 16,
        ipg: 25,
        minFileSizeMb: 2,
        maxFileSizeMb: 50,
      })
    );

    assert.ok(mirCmd.startsWith('robocopy "C:\\Data\\Work" "E:\\Archive\\Work"'));
    assert.ok(mirCmd.includes(' /MIR '));
    assert.ok(!mirCmd.includes(' /E '));
    assert.ok(!mirCmd.includes(' /S '));
    assert.equal(mirCmd.match(/\/MT:16/g)?.length, 1);
    assert.ok(mirCmd.includes(' /IPG:25 '));
    assert.ok(mirCmd.includes(` /MIN:${2 * 1024 * 1024} `));
    assert.ok(mirCmd.includes(` /MAX:${50 * 1024 * 1024} `));

    const sCmd = buildRobocopyCommand(
      'C:\\Src',
      'D:\\Dst',
      makeFlags({
        mirror: false,
        copySubdirsWithEmpty: false,
        copySubdirsNoEmpty: true,
        purge: true,
      })
    );
    assert.ok(sCmd.includes(' /S '));
    assert.ok(sCmd.includes(' /PURGE '));
    assert.ok(!sCmd.includes(' /MIR '));
  });

  it('TS-04: evaluateFileExclusions accurately filters /XF and /XD rules and totals bytes', () => {
    const files: ScannedFileInfo[] = [
      { id: '1', name: 'report.docx', relativePath: 'docs\\report.docx', sizeBytes: 1000, lastModifiedMs: Date.now() },
      { id: '2', name: '~$report.docx', relativePath: 'docs\\~$report.docx', sizeBytes: 256, lastModifiedMs: Date.now() },
      { id: '3', name: 'scratch.tmp', relativePath: 'docs\\scratch.tmp', sizeBytes: 512, lastModifiedMs: Date.now() },
      { id: '4', name: 'index.js', relativePath: 'web\\node_modules\\pkg\\index.js', sizeBytes: 2048, lastModifiedMs: Date.now() },
      { id: '5', name: 'Thumbs.db', relativePath: 'photos\\thumbs.db', sizeBytes: 128, lastModifiedMs: Date.now() },
    ];

    const res = evaluateFileExclusions(
      files,
      makeFlags({
        excludeFiles: ['*.tmp', 'Thumbs.db', '~$*'],
        excludeDirs: ['node_modules'],
      })
    );

    assert.equal(res.totalFiles, 5);
    assert.equal(res.totalBytes, 3944);
    assert.equal(res.includedFiles.length, 1);
    assert.equal(res.includedFiles[0].name, 'report.docx');
    assert.equal(res.includedBytes, 1000);
    assert.equal(res.excludedFiles.length, 4);
    assert.equal(res.excludedBytes, 2944);
    assert.ok(res.excludedFiles.every((f) => typeof f.exclusionReason === 'string' && f.exclusionReason.length > 0));
  });

  it('TS-05: evaluateFileExclusions respects /MIN, /MAX, /MINAGE, and /MAXAGE thresholds', () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const files: ScannedFileInfo[] = [
      { id: 'tiny', name: 'tiny.bin', relativePath: 'tiny.bin', sizeBytes: 100, lastModifiedMs: now - 5 * dayMs },
      { id: 'huge', name: 'huge.iso', relativePath: 'huge.iso', sizeBytes: 100 * 1024 * 1024, lastModifiedMs: now - 5 * dayMs },
      { id: 'fresh', name: 'fresh.log', relativePath: 'fresh.log', sizeBytes: 2 * 1024 * 1024, lastModifiedMs: now - 1 * dayMs },
      { id: 'stale', name: 'stale.log', relativePath: 'stale.log', sizeBytes: 2 * 1024 * 1024, lastModifiedMs: now - 40 * dayMs },
      { id: 'justRight', name: 'keep.dat', relativePath: 'keep.dat', sizeBytes: 3 * 1024 * 1024, lastModifiedMs: now - 10 * dayMs },
    ];

    const res = evaluateFileExclusions(
      files,
      makeFlags({
        excludeFiles: [],
        excludeDirs: [],
        minFileSizeMb: 1,
        maxFileSizeMb: 20,
        minAgeDays: 3,
        maxAgeDays: 30,
      })
    );

    assert.deepEqual(
      res.includedFiles.map((f) => f.id),
      ['justRight']
    );
    assert.equal(res.excludedFiles.length, 4);
  });

  it('TS-06: UNC path detection and server/share extraction handle Windows and slash paths', () => {
    assert.equal(isUncPath('\\\\192.168.1.50\\Backup\\Project'), true);
    assert.equal(isUncPath('//synology.local/Media/Photos'), true);
    assert.equal(isUncPath('D:\\LocalBackup'), false);

    assert.equal(extractUncServer('\\\\192.168.1.50\\Backup\\Project'), '192.168.1.50');
    assert.equal(extractUncServer('//synology.local/Media/Photos'), 'synology.local');
    assert.equal(extractUncShare('\\\\192.168.1.50\\Backup\\Project'), '\\\\192.168.1.50\\Backup');
    assert.equal(extractUncShare('//synology.local/Media/Photos'), '\\\\synology.local\\Media');
    assert.equal(extractUncShare('D:\\Local'), '');
  });

  it('TS-07: NAS credential commands and batch script include exit-code safety guard', () => {
    assert.equal(
      buildCmdkeyAddCommand('192.168.1.50', 'backupuser', 's3cr3t'),
      'cmdkey /add:192.168.1.50 /user:backupuser /pass:s3cr3t'
    );
    assert.equal(buildCmdkeyDeleteCommand('192.168.1.50'), 'cmdkey /delete:192.168.1.50');
    assert.equal(
      buildNetUseConnectCommand('\\\\192.168.1.50\\Share\\Sub', 'nasadmin', 'pw123'),
      'net use "\\\\192.168.1.50\\Share" "pw123" /user:"nasadmin" /persistent:no'
    );
    assert.equal(
      buildNetUseDisconnectCommand('\\\\192.168.1.50\\Share\\Sub'),
      'net use "\\\\192.168.1.50\\Share" /delete /y'
    );

    const job = makeJob({ targetPath: '\\\\192.168.1.50\\Share\\Docs' });
    const bat = generateNasBatchScript(job, {
      server: '192.168.1.50',
      sharePath: '\\\\192.168.1.50\\Share',
      username: 'nasadmin',
      authMode: 'net_use',
      autoDisconnect: true,
    });

    assert.ok(bat.includes('net use "\\\\192.168.1.50\\Share" * /user:"nasadmin" /persistent:no'));
    assert.ok(bat.includes('if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7'));
    assert.ok(bat.includes('net use "\\\\192.168.1.50\\Share" /delete /y'));
  });

  it('TS-08: resolveScheduleTaskName and generateSchtasksCommand produce valid CLI commands', () => {
    const jobWithoutTask = makeJob({
      name: 'My Photos 2026!',
      schedule: {
        enabled: true,
        frequency: 'hourly',
        dailyTime: '02:30',
        weeklyDays: [],
        intervalMinutes: 60,
        runWithHighestPrivileges: true,
      },
    });
    assert.equal(resolveScheduleTaskName(jobWithoutTask), 'RoboBackup_MyPhotos2026');

    const sch = generateSchtasksCommand(jobWithoutTask);
    assert.ok(sch.startsWith('schtasks /create /tn "RoboBackup_MyPhotos2026"'));
    assert.ok(sch.includes('/sc HOURLY /mo 1 /st 02:30'));
    assert.ok(sch.includes(' /rl HIGHEST /f'));
  });

  it('TS-09: calculateNextScheduleRun covers disabled, hourly, logon, interval, daily, and weekly modes', () => {
    assert.deepEqual(
      calculateNextScheduleRun({
        enabled: false,
        frequency: 'daily',
        dailyTime: '03:00',
        weeklyDays: [],
        intervalMinutes: 60,
        runWithHighestPrivileges: false,
      }),
      { nextRunStr: '예약 비활성화 (수동 실행 모드)', timeRemainingStr: '-' }
    );

    const hourly = calculateNextScheduleRun({
      enabled: true,
      frequency: 'hourly',
      dailyTime: '03:00',
      weeklyDays: [],
      intervalMinutes: 60,
      runWithHighestPrivileges: false,
    });
    assert.equal(hourly.timeRemainingStr, '약 1시간 후');

    const logon = calculateNextScheduleRun({
      enabled: true,
      frequency: 'logon',
      dailyTime: '03:00',
      weeklyDays: [],
      intervalMinutes: 60,
      runWithHighestPrivileges: false,
    });
    assert.equal(logon.timeRemainingStr, '다음 로그인 시점');

    const interval = calculateNextScheduleRun({
      enabled: true,
      frequency: 'interval',
      dailyTime: '03:00',
      weeklyDays: [],
      intervalMinutes: 45,
      runWithHighestPrivileges: false,
    });
    assert.equal(interval.timeRemainingStr, '약 45분 후');

    const weekly = calculateNextScheduleRun({
      enabled: true,
      frequency: 'weekly',
      dailyTime: '04:15',
      weeklyDays: ['Mon', 'Thu'],
      intervalMinutes: 60,
      runWithHighestPrivileges: true,
    });
    assert.ok(weekly.timeRemainingStr.includes('분 후'));
  });
});
