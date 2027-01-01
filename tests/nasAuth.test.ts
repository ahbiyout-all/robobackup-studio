import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLAGS,
  buildCmdkeyAddWrapper,
  containsUnsafeShellChars,
  generateNasBatchScript,
  isValidHostOrIpv4,
  validateNetworkSharePath,
} from '../src/utils/robocopy';
import type { BackupJob } from '../src/types';

describe('v2.27.4 — Secure cmdkey Wrapper, Network Share Validation & Batch Masking Tests (TS-56 ~ TS-58)', () => {
  it('TS-56: buildCmdkeyAddWrapper masks passwords by default, supports batch/powershell wrappers, and sanitizes copy output', () => {
    const cliMasked = buildCmdkeyAddWrapper('192.168.0.100', 'backupuser', 'S3cr3t!Pw');
    assert.equal(cliMasked.format, 'cli');
    assert.equal(cliMasked.isPasswordMasked, true);
    assert.equal(cliMasked.directCommand, 'cmdkey /add:"192.168.0.100" /user:"backupuser" /pass:"********"');
    assert.equal(cliMasked.safeCopyText, 'cmdkey /add:"192.168.0.100" /user:"backupuser" /pass');
    assert.equal(cliMasked.deleteCommand, 'cmdkey /delete:"192.168.0.100"');
    assert.ok(!cliMasked.previewText.includes('S3cr3t!Pw'));
    assert.ok(!cliMasked.safeCopyText.includes('S3cr3t!Pw'));

    const cliRevealed = buildCmdkeyAddWrapper('192.168.0.100', 'backupuser', 'S3cr3t!Pw', {
      revealPassword: true,
      format: 'cli',
    });
    assert.equal(cliRevealed.isPasswordMasked, false);
    assert.ok(cliRevealed.previewText.includes('S3cr3t!Pw'));
    assert.ok(!cliRevealed.safeCopyText.includes('S3cr3t!Pw'));

    const batch = buildCmdkeyAddWrapper('nas.local', "o'admin", 'MyPlainPass', {
      revealPassword: true,
      format: 'batch',
    });
    assert.equal(batch.isPasswordMasked, true);
    assert.ok(batch.previewText.includes('setlocal'));
    assert.ok(!batch.previewText.includes('enabledelayedexpansion'));
    assert.ok(batch.previewText.includes('-AsSecureString'));
    assert.ok(!batch.previewText.includes('MyPlainPass'));
    assert.ok(batch.previewText.includes('set "NAS_PASS="'));

    const ps = buildCmdkeyAddWrapper('nas.local', "o'admin", 'MyPlainPass', {
      revealPassword: true,
      format: 'powershell',
    });
    assert.equal(ps.isPasswordMasked, true);
    assert.ok(ps.previewText.includes("$user   = 'o''admin'"));
    assert.ok(ps.previewText.includes('ZeroFreeBSTR'));
    assert.ok(!ps.previewText.includes('MyPlainPass'));
  });

  it('TS-57: validateNetworkSharePath verifies UNC syntax, host/IP, traversal, shell chars, admin share, mismatch, and 1219 conflict', () => {
    assert.equal(containsUnsafeShellChars('\\\\nas\\share & calc'), true);
    assert.equal(containsUnsafeShellChars('\\\\192.168.0.100\\Backup'), false);
    assert.equal(isValidHostOrIpv4('192.168.0.100'), true);
    assert.equal(isValidHostOrIpv4('999.0.0.1'), false);
    assert.equal(isValidHostOrIpv4('synology.local'), true);

    const valid = validateNetworkSharePath('//192.168.0.100/Backup/Docs', {
      serverOverride: '192.168.0.100',
      username: 'nasuser',
      hasPassword: true,
      existingTargets: [{ target: '192.168.0.100', username: 'nasuser' }],
    });
    assert.equal(valid.isValid, true);
    assert.equal(valid.hasErrors, false);
    assert.equal(valid.hasWarnings, false);
    assert.equal(valid.normalizedSharePath, '\\\\192.168.0.100\\Backup\\Docs');

    const local = validateNetworkSharePath('D:\\Backup\\Docs');
    assert.equal(local.hasErrors, true);

    const hostOnly = validateNetworkSharePath('\\\\192.168.0.100');
    assert.equal(hostOnly.hasErrors, true);

    const traversal = validateNetworkSharePath('\\\\192.168.0.100\\Backup\\..\\Secret');
    assert.equal(traversal.hasErrors, true);
    assert.equal(traversal.steps.find((s) => s.key === 'traversal')?.status, 'fail');

    const injection = validateNetworkSharePath('\\\\192.168.0.100\\Backup & whoami');
    assert.equal(injection.hasErrors, true);
    assert.equal(injection.steps.find((s) => s.key === 'safety_chars')?.status, 'fail');

    const adminWarn = validateNetworkSharePath('\\\\192.168.0.100\\C$', {
      serverOverride: '192.168.0.200',
      username: 'newuser',
      hasPassword: false,
      existingTargets: [{ target: '192.168.0.100', username: 'olduser' }],
    });
    assert.equal(adminWarn.isValid, true);
    assert.equal(adminWarn.hasWarnings, true);
    assert.equal(adminWarn.steps.find((s) => s.key === 'share_name')?.status, 'warn');
    assert.equal(adminWarn.steps.find((s) => s.key === 'server_consistency')?.status, 'warn');
    assert.equal(adminWarn.steps.find((s) => s.key === 'credential_conflict')?.status, 'warn');
    assert.equal(adminWarn.steps.find((s) => s.key === 'auth_readiness')?.status, 'info');
  });

  it('TS-58: generateNasBatchScript in net_use mode always uses * prompt and never embeds plaintext passwords', () => {
    const job: BackupJob = {
      id: 'nas-mask-test',
      name: 'NAS Masking Check',
      description: 'Ensures net_use batch scripts never leak plaintext passwords',
      sourcePath: 'C:\\Data',
      targetPath: '\\\\192.168.0.100\\Backup',
      flags: { ...DEFAULT_FLAGS },
      schedule: {
        enabled: false,
        frequency: 'daily',
        dailyTime: '03:00',
        weeklyDays: [],
        intervalMinutes: 60,
        runWithHighestPrivileges: false,
      },
      status: 'idle',
      totalFiles: 0,
      copiedFiles: 0,
      totalBytes: 0,
      copiedBytes: 0,
      currentSpeedMbps: 0,
      progressPercent: 0,
      logEntries: [],
    };
    const bat = generateNasBatchScript(job, {
      server: '192.168.0.100',
      sharePath: '\\\\192.168.0.100\\Backup',
      username: 'nasadmin',
      password: 'TopSecretPassword!99',
      authMode: 'net_use',
      autoDisconnect: true,
    });
    assert.ok(!bat.includes('TopSecretPassword!99'));
    assert.ok(bat.includes('net use "\\\\192.168.0.100\\Backup" * /user:"nasadmin" /persistent:no'));
  });
});
