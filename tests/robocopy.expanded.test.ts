import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLAGS,
  PRESET_PROFILES,
  CSHARP_MVVM_TEMPLATES,
  buildRobocopyCommand,
  evaluateFileExclusions,
  escapeBatchEcho,
  escapeXml,
  formatRobocopyPath,
  generateNasBatchScript,
  generateTaskSchedulerXml,
} from '../src/utils/robocopy';
import {
  isAllowedGitHubUrl,
  formatAssetSize,
  parseExpectedSha256,
  selectPreferredReleaseAsset,
  compareVersions,
  validateWindowsPeHeader,
  computeBufferSha256Hex,
  verifyDownloadedBinary,
} from '../src/utils/selfUpdate';
import { calculateEstimatedRemainingTime } from '../src/utils/eta';
import { escapePowerShellSingleQuoted, isDangerousCleanupPath } from '../src/utils/cleanup';
import type { BackupJob, RobocopyFlags, ScannedFileInfo } from '../src/types';

function makeFlags(overrides: Partial<RobocopyFlags> = {}): RobocopyFlags {
  return { ...DEFAULT_FLAGS, ...overrides };
}

function makeJob(overrides: Partial<BackupJob> = {}): BackupJob {
  return {
    id: 'job-exp',
    name: 'Audit & Backup <Main> "2026"\'s',
    description: 'Phase 2 expanded unit test backup job',
    sourcePath: 'C:\\Work\\Docs',
    targetPath: 'D:\\Backup\\Docs',
    flags: makeFlags(),
    schedule: {
      enabled: true,
      frequency: 'hourly',
      dailyTime: '02:15',
      weeklyDays: ['Mon', 'Wed', 'Fri'],
      intervalMinutes: 45,
      runWithHighestPrivileges: false,
      taskName: 'RoboBackup_Expanded',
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

function makeFakePeBuffer(sizeBytes = 70000, validMagic = true): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  if (validMagic) {
    buf[0] = 0x4d; // 'M'
    buf[1] = 0x5a; // 'Z'
  }
  for (let i = 2; i < sizeBytes; i += 257) {
    buf[i] = i % 256;
  }
  return buf;
}

describe('Phase 2 — Expanded Security, Edge, Self-Update & Dual Parity Tests (TS-11 ~ TS-20)', () => {
  it('TS-11: escapeBatchEcho and generateNasBatchScript neutralize CMD metacharacters and mask missing passwords', () => {
    const payload = 'nas01&whoami|calc<in>out^%PATH%(test)\r\nrem';
    const escaped = escapeBatchEcho(payload);
    assert.ok(escaped.includes('^&'));
    assert.ok(escaped.includes('^|'));
    assert.ok(escaped.includes('^<'));
    assert.ok(escaped.includes('^>'));
    assert.ok(escaped.includes('^^'));
    assert.ok(escaped.includes('%%PATH%%'));
    assert.ok(escaped.includes('^(test^)'));
    assert.ok(!escaped.includes('\r') && !escaped.includes('\n'));

    const job = makeJob({ targetPath: '\\\\192.168.10.20\\Share\\Data' });
    const bat = generateNasBatchScript(job, {
      server: '192.168.10.20&echo PWNED',
      sharePath: '\\\\192.168.10.20\\Share',
      username: 'user"name',
      password: '',
      authMode: 'net_use',
      autoDisconnect: false,
    });
    assert.ok(bat.includes('net use "\\\\192.168.10.20\\Share" * /user:"username" /persistent:no'));
    assert.ok(!bat.includes('"" /user:'));
    assert.ok(bat.includes('NAS Session Kept Alive.'));

    const cmdkeyBat = generateNasBatchScript(job, {
      server: 'nas01|dir',
      sharePath: '\\\\nas01\\Share',
      username: 'backup',
      authMode: 'cmdkey',
      autoDisconnect: true,
    });
    assert.ok(cmdkeyBat.includes('Target NAS Server: nas01^|dir'));
  });

  it('TS-12: escapeXml and generateTaskSchedulerXml escape entities and render all trigger types', () => {
    assert.equal(escapeXml(`<tag attr="1" & '2'>`), '&lt;tag attr=&quot;1&quot; &amp; &apos;2&apos;&gt;');

    const hourlyXml = generateTaskSchedulerXml(makeJob());
    assert.ok(hourlyXml.includes('<Task version="1.2"'));
    assert.ok(hourlyXml.includes('<Interval>PT1H</Interval>'));
    assert.ok(hourlyXml.includes('<RunLevel>LeastPrivilege</RunLevel>'));
    assert.ok(hourlyXml.includes('Audit &amp; Backup &lt;Main&gt; &quot;2026&quot;&apos;s'));

    const intervalXml = generateTaskSchedulerXml(
      makeJob({
        schedule: { ...makeJob().schedule, frequency: 'interval', intervalMinutes: 45, runWithHighestPrivileges: true },
      })
    );
    assert.ok(intervalXml.includes('<Interval>PT45M</Interval>'));
    assert.ok(intervalXml.includes('<RunLevel>HighestAvailable</RunLevel>'));

    const logonXml = generateTaskSchedulerXml(
      makeJob({ schedule: { ...makeJob().schedule, frequency: 'logon' } })
    );
    assert.ok(logonXml.includes('<LogonTrigger>'));

    const weeklyXml = generateTaskSchedulerXml(
      makeJob({ schedule: { ...makeJob().schedule, frequency: 'weekly', weeklyDays: ['Tue', 'Thu'] } })
    );
    assert.ok(weeklyXml.includes('<DaysOfWeek>'));
    assert.ok(weeklyXml.includes('<Tuesday />'));
    assert.ok(weeklyXml.includes('<Thursday />'));
  });

  it('TS-13: evaluateFileExclusions handles regex metacharacters and nested /XD paths without false positives', () => {
    const now = Date.now();
    const files: ScannedFileInfo[] = [
      { id: 'regex-hit', name: 'a+b[1].log', relativePath: 'logs\\a+b[1].log', sizeBytes: 10, lastModifiedMs: now },
      { id: 'regex-safe', name: 'axb1.log', relativePath: 'logs\\axb1.log', sizeBytes: 10, lastModifiedMs: now },
      { id: 'cpp-hit', name: 'c++.(v1)', relativePath: 'src\\c++.(v1)', sizeBytes: 10, lastModifiedMs: now },
      { id: 'xd-hit', name: 'blob.bin', relativePath: 'sub\\cache\\deep\\blob.bin', sizeBytes: 10, lastModifiedMs: now },
      { id: 'xd-safe', name: 'keep.bin', relativePath: 'other\\cache\\keep.bin', sizeBytes: 10, lastModifiedMs: now },
    ];

    const res = evaluateFileExclusions(
      files,
      makeFlags({
        excludeFiles: ['a+b[1].log', 'c++.(v1)'],
        excludeDirs: ['sub\\cache'],
      })
    );

    assert.deepEqual(
      res.includedFiles.map((f) => f.id),
      ['regex-safe', 'xd-safe']
    );
    assert.deepEqual(
      res.excludedFiles.map((f) => f.id),
      ['regex-hit', 'cpp-hit', 'xd-hit']
    );
  });

  it('TS-14: buildRobocopyCommand enforces switch precedence, /RH validation, /MT:1 omission, and internal quote stripping', () => {
    assert.equal(formatRobocopyPath('C:\\Bad"Path\\Sub\\'), '"C:\\BadPath\\Sub"');

    const cmd = buildRobocopyCommand(
      'C:\\Src"Quote\\',
      'D:\\Dst\\',
      makeFlags({
        mirror: false,
        copySubdirsWithEmpty: true,
        restartableBackupMode: true,
        backupMode: true,
        restartMode: true,
        copyAll: true,
        copySec: true,
        threads: 1,
        runHours: 'invalid-time',
      })
    );

    assert.ok(cmd.startsWith('robocopy "C:\\SrcQuote" "D:\\Dst"'));
    assert.ok(cmd.includes(' /ZB '));
    assert.ok(!cmd.includes(' /B '));
    assert.ok(!cmd.includes(' /Z '));
    assert.ok(cmd.includes(' /COPYALL '));
    assert.ok(!cmd.includes(' /SEC '));
    assert.ok(!cmd.includes('/MT:'));
    assert.ok(!cmd.includes('/RH:'));

    const validRh = buildRobocopyCommand(
      'C:\\Src',
      'D:\\Dst',
      makeFlags({ runHours: '2200-0600', monitorChangesCount: 5, monitorWaitMinutes: 2 })
    );
    assert.ok(validRh.includes(' /RH:2200-0600'));
    assert.ok(validRh.includes(' /MON:5'));
    assert.ok(validRh.includes(' /MOT:2'));
  });

  it('TS-15: calculateEstimatedRemainingTime covers zero, invalid speeds, seconds, minutes, hours, and days', () => {
    assert.equal(calculateEstimatedRemainingTime(0, 1000).seconds, 0);
    assert.equal(calculateEstimatedRemainingTime(Number.NaN, 1000).seconds, 0);
    assert.equal(calculateEstimatedRemainingTime(1000, 0).compact, '계산 중');
    assert.equal(calculateEstimatedRemainingTime(1000, Number.POSITIVE_INFINITY).compact, '계산 중');
    assert.equal(calculateEstimatedRemainingTime(1000, Number.NaN).compact, '계산 중');

    assert.equal(calculateEstimatedRemainingTime(45, 10).seconds, 5);
    assert.equal(calculateEstimatedRemainingTime(45, 10).formatted, '약 5초 남음');
    assert.equal(calculateEstimatedRemainingTime(125, 1).formatted, '약 2분 05초 남음');
    assert.equal(calculateEstimatedRemainingTime(3725, 1).formatted, '약 1시간 2분 05초 남음');
    assert.equal(calculateEstimatedRemainingTime(90000, 1).formatted, '약 1일 1시간 남음');
  });

  it('TS-16: isAllowedGitHubUrl allows only official GitHub HTTPS domains', () => {
    assert.equal(isAllowedGitHubUrl('https://github.com/AhBiYout-all/robobackup-studio/releases'), true);
    assert.equal(isAllowedGitHubUrl('https://objects.githubusercontent.com/pkg/app.exe'), true);
    assert.equal(isAllowedGitHubUrl('https://api.github.com/repos/AhBiYout-all/robobackup-studio'), true);

    assert.equal(isAllowedGitHubUrl('http://github.com/AhBiYout-all/robobackup-studio'), false);
    assert.equal(isAllowedGitHubUrl('https://evil-github.com/malware.exe'), false);
    assert.equal(isAllowedGitHubUrl('https://github.com.evil.example/app.exe'), false);
    assert.equal(isAllowedGitHubUrl('javascript:alert(1)'), false);
    assert.equal(isAllowedGitHubUrl('not-a-url'), false);
    assert.equal(isAllowedGitHubUrl(''), false);
  });

  it('TS-17: selectPreferredReleaseAsset prioritizes Setup EXE, rejects untrusted hosts/non-EXE, parses SHA-256 digest & formats size', () => {
    const validSha = 'a'.repeat(64);
    const chosen = selectPreferredReleaseAsset([
      { name: 'notes.zip', browser_download_url: 'https://github.com/org/repo/notes.zip', size: 1024 },
      { name: 'Evil_Setup.exe', browser_download_url: 'https://evil.example/setup.exe', size: 5_000_000 },
      { name: 'RoboBackupStudio_v2.20.11_Portable.exe', browser_download_url: 'https://github.com/org/repo/portable.exe', size: 2048 },
      {
        name: 'RoboBackupStudio_v2.20.11_Setup.exe',
        browser_download_url: 'https://objects.githubusercontent.com/org/repo/setup.exe',
        size: 10 * 1024 * 1024,
        digest: `SHA256:${validSha.toUpperCase()}`,
      },
    ]);

    assert.ok(chosen);
    assert.equal(chosen.packageType, 'SetupInstaller');
    assert.equal(chosen.sizeDisplay, '10.0 MB');
    assert.equal(chosen.expectedSha256, validSha);

    const portableFallback = selectPreferredReleaseAsset([
      { name: 'RoboBackupStudio_Portable.exe', browser_download_url: 'https://github.com/org/repo/p.exe', size: 512 * 1024 },
    ]);
    assert.ok(portableFallback);
    assert.equal(portableFallback.packageType, 'PortableExecutable');
    assert.equal(portableFallback.sizeDisplay, '512 KB');
    assert.equal(formatAssetSize(0), '크기 정보 없음');
    assert.equal(parseExpectedSha256('sha256:not-hex'), '');
    assert.equal(selectPreferredReleaseAsset([]), null);
  });

  it('TS-18: validateWindowsPeHeader and verifyDownloadedBinary reject truncated, non-MZ, and hash-mismatched payloads', async () => {
    const tooSmall = makeFakePeBuffer(1024, true);
    assert.equal(validateWindowsPeHeader(tooSmall), false);
    const smallRes = await verifyDownloadedBinary(tooSmall);
    assert.equal(smallRes.valid, false);
    assert.equal(smallRes.verifiedPeHeader, false);

    const badMagic = makeFakePeBuffer(70000, false);
    assert.equal(validateWindowsPeHeader(badMagic), false);
    const badMagicRes = await verifyDownloadedBinary(badMagic);
    assert.equal(badMagicRes.valid, false);

    const validPe = makeFakePeBuffer(70000, true);
    const validHash = await computeBufferSha256Hex(validPe);
    const mismatchRes = await verifyDownloadedBinary(validPe, 'b'.repeat(64));
    assert.equal(mismatchRes.valid, false);
    assert.equal(mismatchRes.verifiedPeHeader, true);
    assert.equal(mismatchRes.verifiedSha256Match, false);

    const okRes = await verifyDownloadedBinary(validPe, validHash);
    assert.equal(okRes.valid, true);
    assert.equal(okRes.verifiedPeHeader, true);
    assert.equal(okRes.verifiedSha256Match, true);
    assert.equal(okRes.actualSha256, validHash);
  });

  it('TS-19: compareVersions handles numeric segments, unequal lengths, and SemVer prerelease precedence', () => {
    assert.equal(compareVersions('v2.20.10', 'v2.20.9'), 1);
    assert.equal(compareVersions('v2.20.11', 'v2.20.10'), 1);
    assert.equal(compareVersions('v2.20.9', 'v2.20.10'), -1);
    assert.equal(compareVersions('v2.20.11', '2.20.11'), 0);
    assert.equal(compareVersions('v2.21', 'v2.20.10'), 1);
    assert.equal(compareVersions('v2.20.11', 'v2.20.11-beta.1'), 1);
    assert.equal(compareVersions('v2.20.11-alpha.1', 'v2.20.11-beta.1'), -1);
  });

  it('TS-20: PRESET_PROFILES, cleanup safety guards, and CSHARP_MVVM_TEMPLATES stay valid and version-synced to v2.23.4', () => {
    assert.equal(PRESET_PROFILES.length, 5);
    for (const preset of PRESET_PROFILES) {
      assert.ok(preset.id && preset.name && preset.description);
      const cmd = buildRobocopyCommand('C:\\Src', 'D:\\Dst', makeFlags(preset.flags));
      assert.ok(cmd.startsWith('robocopy "C:\\Src" "D:\\Dst"'));
    }

    assert.equal(isDangerousCleanupPath(''), true);
    assert.equal(isDangerousCleanupPath('C:\\'), true);
    assert.equal(isDangerousCleanupPath('\\\\server01'), true);
    assert.equal(isDangerousCleanupPath('C:\\Windows\\System32\\drivers'), true);
    assert.equal(isDangerousCleanupPath('C:\\Program Files'), true);
    assert.equal(isDangerousCleanupPath('D:\\Backup_Storage\\Logs'), false);
    assert.equal(escapePowerShellSingleQuoted("D:\\It's\r\nLogs"), "D:\\It''s Logs");

    const xamlTpl = CSHARP_MVVM_TEMPLATES.find((t) => t.id === 'mainwindow_xaml');
    const csprojTpl = CSHARP_MVVM_TEMPLATES.find((t) => t.id === 'csproj');
    const issTpl = CSHARP_MVVM_TEMPLATES.find((t) => t.id === 'installer_iss');
    const batTpl = CSHARP_MVVM_TEMPLATES.find((t) => t.id === 'build_bat');
    const ps1Tpl = CSHARP_MVVM_TEMPLATES.find((t) => t.id === 'build_ps1');

    assert.ok(xamlTpl?.code.includes('v2.23.4'));
    assert.ok(csprojTpl?.code.includes('<Version>2.23.4</Version>'));
    assert.ok(issTpl?.code.includes('#define MyAppVersion "v2.23.4"'));
    assert.ok(batTpl?.code.includes('set "VERSION=v2.23.4"'));
    assert.ok(ps1Tpl?.code.includes('$Version = "v2.23.4"'));
    assert.ok(!batTpl?.code.includes('ahbivibelog.blogspot.com'));
    assert.ok(!ps1Tpl?.code.includes('ahbivibelog.blogspot.com'));
  });
});
