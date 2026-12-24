import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeRobocopyExitCodeBitmask,
  buildRestoreDryRunCommand,
  buildRestorePlan,
  buildSnapshotTreeDiff,
  computeSelectedRestoreStats,
  evaluateRestoreDryRunSimulation,
  filterRestorePlanItems,
  filterVisibleTreeRows,
  formatRestoreBytes,
  formatRestoreSizeDelta,
  isSafeRelativeRestorePath,
  parseSnapshotFolderTimestamp,
  sortSnapshotNamesDesc,
  validateRestoreTarget,
} from '../src/utils/snapshotRestore';
import {
  buildWebhookPayload,
  createEmptyWebhookConfig,
  getFailedProfileIds,
  isValidWebhookUrl,
  maskSecret,
  resolveWebhookEndpoint,
  sanitizeWebhookConfigForStorage,
  shouldSendWebhook,
} from '../src/utils/webhookNotifier';
import { I18N_MESSAGES, I18nKey, t } from '../src/utils/i18n';

describe('RoboBackup Studio v2.23.4 - Snapshot Restore, /L Dry-Run Gate & External Webhook Tests (TS-32 ~ TS-41)', () => {
  it('TS-32: parses snapshot folder timestamps and sorts snapshots newest-first', () => {
    const dt = parseSnapshotFolderTimestamp('2026-12-24_031545');
    assert.ok(dt);
    assert.equal(dt.getFullYear(), 2026);
    assert.equal(dt.getMonth(), 11);
    assert.equal(dt.getDate(), 24);
    assert.equal(dt.getHours(), 3);
    assert.equal(dt.getMinutes(), 15);
    assert.equal(dt.getSeconds(), 45);

    assert.equal(parseSnapshotFolderTimestamp('invalid-folder'), null);
    assert.equal(parseSnapshotFolderTimestamp('2026-13-01_000000'), null);
    assert.equal(parseSnapshotFolderTimestamp('2026-12-24_250000'), null);

    const sorted = sortSnapshotNamesDesc([
      '2026-12-22_030000',
      ' 2026-12-24_030000 ',
      '',
      '2026-12-23_030000',
    ]);
    assert.deepEqual(sorted, [
      '2026-12-24_030000',
      '2026-12-23_030000',
      '2026-12-22_030000',
    ]);
  });

  it('TS-33: blocks path traversal, absolute paths, drive-root restore, and snapshot self-overwrite', () => {
    assert.equal(isSafeRelativeRestorePath('Docs\\report.pdf'), true);
    assert.equal(isSafeRelativeRestorePath('Docs/sub/file.txt'), true);
    assert.equal(isSafeRelativeRestorePath('..\\escape.txt'), false);
    assert.equal(isSafeRelativeRestorePath('Docs/../../secret.txt'), false);
    assert.equal(isSafeRelativeRestorePath('/etc/passwd'), false);
    assert.equal(isSafeRelativeRestorePath('C:\\Windows\\System32\\cmd.exe'), false);
    assert.equal(isSafeRelativeRestorePath('bad\0path.txt'), false);

    assert.equal(validateRestoreTarget('D:\\Repo\\2026-12-24_030000', 'D:\\Restore_Out').valid, true);
    assert.equal(validateRestoreTarget('D:\\Repo\\2026-12-24_030000', 'D:\\').valid, false);
    assert.equal(validateRestoreTarget('D:\\Repo\\2026-12-24_030000', 'D:\\Repo\\2026-12-24_030000').valid, false);
    assert.equal(validateRestoreTarget('D:\\Repo\\2026-12-24_030000', 'D:\\Repo\\2026-12-24_030000\\nested').valid, false);
    assert.equal(validateRestoreTarget('D:\\Repo\\2026-12-24_030000', 'D:\\Repo').valid, false);
  });

  it('TS-34: builds selective restore diff plan with new/overwrite/identical classification and skips unsafe paths', () => {
    const plan = buildRestorePlan(
      [
        { relativePath: 'Docs/new.txt', sizeBytes: 1024, lastModifiedMs: 10000 },
        { relativePath: 'Docs/changed.txt', sizeBytes: 2048, lastModifiedMs: 20000 },
        { relativePath: 'Docs/same.txt', sizeBytes: 512, lastModifiedMs: 30000 },
        { relativePath: '../evil.txt', sizeBytes: 999, lastModifiedMs: 40000 },
      ],
      [
        { relativePath: 'Docs\\changed.txt', sizeBytes: 1024, lastModifiedMs: 15000 },
        { relativePath: 'Docs\\same.txt', sizeBytes: 512, lastModifiedMs: 31500 },
      ]
    );

    assert.equal(plan.total, 3);
    assert.equal(plan.newCount, 1);
    assert.equal(plan.overwriteCount, 1);
    assert.equal(plan.identicalCount, 1);
    assert.equal(plan.selectedCount, 2);
    assert.equal(plan.selectedBytes, 3072);
    assert.equal(formatRestoreBytes(2048), '2.0 KB');
  });

  it('TS-35: enforces HTTPS webhook validation, masking, and zero-plaintext sanitization for storage', () => {
    assert.equal(isValidWebhookUrl('https://discord.com/api/webhooks/12345/abcdef'), true);
    assert.equal(isValidWebhookUrl('http://discord.com/api/webhooks/12345/abcdef'), false);
    assert.equal(isValidWebhookUrl('https://localhost/hook'), false);
    assert.equal(isValidWebhookUrl('https://127.0.0.1/hook'), false);
    assert.equal(isValidWebhookUrl('https://user:pass@example.com/hook'), false);
    assert.equal(isValidWebhookUrl('https://example.com/hook with space'), false);

    assert.equal(maskSecret(''), '');
    assert.equal(maskSecret('shortkey'), '••••••••');
    assert.equal(maskSecret('https://hooks.slack.com/services/T000/B000/XXXX'), 'https:••••••XXXX');

    const cfg = {
      ...createEmptyWebhookConfig(),
      enabled: true,
      provider: 'telegram' as const,
      webhookUrl: 'https://discord.com/api/webhooks/999/secret',
      telegramBotToken: '123456:ABCDEF-SECRET-TOKEN',
      telegramChatId: '-100123456789\r\n',
    };
    const sanitized = sanitizeWebhookConfigForStorage(cfg);
    assert.equal(sanitized.webhookUrl, '');
    assert.equal(sanitized.telegramBotToken, '');
    assert.equal(sanitized.telegramChatId, '-100123456789');
  });

  it('TS-36: builds Discord/Slack/Telegram/Generic payloads and applies triggerMode policy correctly', () => {
    const baseCfg = {
      ...createEmptyWebhookConfig(),
      enabled: true,
      triggerMode: 'both' as const,
      webhookUrl: 'https://discord.com/api/webhooks/1/tok',
      telegramBotToken: '98765:TOKEN_VALUE',
      telegramChatId: '-100777',
    };

    const okEv = { title: 'Backup Done', success: true, jobName: 'Docs', summaryText: 'All OK' };
    const failEv = { title: 'Backup Error', success: false, jobName: 'Docs', summaryText: 'Exit 16' };
    const testEv = { title: 'Test', success: true, jobName: 'Test', summaryText: 'Ping', isTest: true };

    assert.equal(shouldSendWebhook(baseCfg, okEv), true);
    assert.equal(shouldSendWebhook({ ...baseCfg, triggerMode: 'failure_only' }, okEv), false);
    assert.equal(shouldSendWebhook({ ...baseCfg, triggerMode: 'failure_only' }, failEv), true);
    assert.equal(shouldSendWebhook({ ...baseCfg, enabled: false }, okEv), false);
    assert.equal(shouldSendWebhook({ ...baseCfg, enabled: false }, testEv), true);

    assert.equal(resolveWebhookEndpoint({ ...baseCfg, provider: 'discord' }), 'https://discord.com/api/webhooks/1/tok');
    assert.equal(
      resolveWebhookEndpoint({ ...baseCfg, provider: 'telegram' }),
      'https://api.telegram.org/bot98765:TOKEN_VALUE/sendMessage'
    );
    assert.equal(
      resolveWebhookEndpoint({ ...baseCfg, provider: 'telegram', telegramBotToken: 'bad/token?x=1' }),
      ''
    );

    const discord = buildWebhookPayload({ ...baseCfg, provider: 'discord' }, okEv);
    assert.equal(discord.username, 'RoboBackup Studio');
    assert.ok(Array.isArray(discord.embeds));

    const slack = buildWebhookPayload({ ...baseCfg, provider: 'slack' }, failEv);
    assert.ok(String(slack.text).includes('[FAILED]'));

    const telegram = buildWebhookPayload({ ...baseCfg, provider: 'telegram' }, okEv);
    assert.equal(telegram.chat_id, '-100777');

    const generic = buildWebhookPayload({ ...baseCfg, provider: 'generic' }, failEv);
    assert.equal(generic.version, 'v2.23.4');
    assert.equal(generic.status, 'FAILED');
  });

  it('TS-37: extracts distinct failed/skipped profile IDs for retry and validates v2.23.4 KO/EN i18n keys', () => {
    const failedIds = getFailedProfileIds([
      { profileId: 'job-1', status: 'success' },
      { profileId: 'job-2', status: 'failed' },
      { profileId: 'job-3', status: 'skipped' },
      { profileId: 'job-2', status: 'failed' },
      { profileId: 'job-4', status: 'pending' },
    ]);
    assert.deepEqual(failedIds, ['job-2', 'job-3']);

    const requiredKeys: I18nKey[] = [
      'queue.retry_failed',
      'restore.title',
      'restore.execute_btn',
      'restore.bak_option',
      'webhook.title',
      'webhook.trigger_both',
      'webhook.test_btn',
    ];
    for (const key of requiredKeys) {
      assert.ok(t('ko', key).length > 0);
      assert.ok(t('en', key).length > 0);
      assert.ok(Object.prototype.hasOwnProperty.call(I18N_MESSAGES.en, key));
    }
  });

  it('TS-38: filters restore plan items by changeType/query and computes selected restore stats accurately', () => {
    const plan = buildRestorePlan(
      [
        { relativePath: 'Reports\\Q4.xlsx', sizeBytes: 2048, lastModifiedMs: 20000 },
        { relativePath: 'Docs\\NewNote.md', sizeBytes: 1024, lastModifiedMs: 20000 },
        { relativePath: 'Config\\same.json', sizeBytes: 256, lastModifiedMs: 30000 },
      ],
      [
        { relativePath: 'Reports\\Q4.xlsx', sizeBytes: 1024, lastModifiedMs: 10000 },
        { relativePath: 'Config\\same.json', sizeBytes: 256, lastModifiedMs: 30500 },
      ]
    );

    assert.equal(filterRestorePlanItems(plan.items, 'overwrite', '').length, 1);
    assert.equal(filterRestorePlanItems(plan.items, 'all', 'newnote').length, 1);
    assert.equal(filterRestorePlanItems(plan.items, 'identical', 'q4').length, 0);

    const selected = new Set(['Reports\\Q4.xlsx', 'Docs\\NewNote.md']);
    const stats = computeSelectedRestoreStats(plan.items, selected);
    assert.deepEqual(stats, {
      selectedCount: 2,
      overwriteCount: 1,
      newCount: 1,
      identicalCount: 0,
      totalBytes: 3072,
    });

    const wizardKeys: I18nKey[] = [
      'restore.step_browse',
      'restore.step_compare',
      'restore.step_restore',
      'restore.search_placeholder',
      'restore.select_changed',
      'restore.select_all',
      'restore.clear_all',
      'restore.safety_ok',
      'restore.confirm_title',
    ];
    for (const key of wizardKeys) {
      assert.ok(t('ko', key).length > 0);
      assert.ok(t('en', key).length > 0);
    }
  });

  it('TS-39: analyzes 5-bit Robocopy exit-code bitmask accurately and blocks failure/fatal/cancelled/extended codes', () => {
    for (const safeCode of [0, 1, 2, 3, 4]) {
      const res = analyzeRobocopyExitCodeBitmask(safeCode);
      assert.equal(res.isSafeToCommit, true, `Expected exitCode ${safeCode} to be safe`);
      assert.equal(res.hasFailures, false);
      assert.equal(res.isFatal, false);
      assert.equal(res.isCancelled, false);
      assert.equal(res.bits.length, 5);
    }

    const code11 = analyzeRobocopyExitCodeBitmask(11);
    assert.equal(code11.bitmaskBinary, '0b01011');
    assert.equal(code11.isSafeToCommit, false);
    assert.equal(code11.hasFailures, true);
    assert.equal(code11.isFatal, false);
    assert.deepEqual(
      code11.bits.filter((b) => b.active).map((b) => b.bitValue),
      [1, 2, 8]
    );

    const code8 = analyzeRobocopyExitCodeBitmask(8);
    assert.equal(code8.isSafeToCommit, false);
    assert.equal(code8.hasFailures, true);

    const code16 = analyzeRobocopyExitCodeBitmask(16);
    assert.equal(code16.bitmaskBinary, '0b10000');
    assert.equal(code16.isSafeToCommit, false);
    assert.equal(code16.isFatal, true);

    const code32 = analyzeRobocopyExitCodeBitmask(32);
    assert.equal(code32.isSafeToCommit, false);
    assert.equal(code32.isFatal, true);
    assert.ok(code32.bitmaskSummary.includes('32'));

    const cancelled = analyzeRobocopyExitCodeBitmask(-1);
    assert.equal(cancelled.isCancelled, true);
    assert.equal(cancelled.isSafeToCommit, false);
    assert.equal(cancelled.bitmaskBinary, 'CANCELLED');

    const crash = analyzeRobocopyExitCodeBitmask(-2);
    assert.equal(crash.isFatal, true);
    assert.equal(crash.isSafeToCommit, false);
    assert.equal(crash.bitmaskBinary, 'ERR');
  });

  it('TS-40: builds /L dry-run robocopy CLI safely with quoting, root preservation, and traversal filtering', () => {
    const cmd = buildRestoreDryRunCommand(
      'D:\\Time Machine\\2026-12-24_030000\\',
      'E:\\',
      ['Docs\\My Report.pdf', '..\\escape.txt', 'clean.txt', 'bad\r\n"name.txt']
    );
    assert.ok(cmd.startsWith('robocopy.exe '));
    assert.ok(cmd.includes('"D:\\Time Machine\\2026-12-24_030000"'));
    assert.ok(cmd.includes('"E:\\\\"'));
    assert.ok(cmd.includes('"Docs\\My Report.pdf"'));
    assert.ok(cmd.includes('clean.txt'));
    assert.ok(cmd.includes(' /L '));
    assert.ok(!cmd.includes('escape.txt'));
    assert.ok(!cmd.includes('\r') && !cmd.includes('\n'));

    const fallbackCmd = buildRestoreDryRunCommand('D:\\Snap', 'D:\\Restore', ['..\\bad.txt']);
    assert.ok(fallbackCmd.includes(' * /L '));
  });

  it('TS-41: evaluates /L dry-run simulation gate, blocks unsafe paths/faults, and checks v2.23.4 KO/EN keys', () => {
    const plan = buildRestorePlan(
      [
        { relativePath: 'Docs\\a.txt', sizeBytes: 1024, lastModifiedMs: 20000 },
        { relativePath: 'Docs\\b.txt', sizeBytes: 2048, lastModifiedMs: 20000 },
      ],
      [{ relativePath: 'Docs\\a.txt', sizeBytes: 512, lastModifiedMs: 10000 }]
    );

    const safeSelected = new Set(['Docs\\a.txt', 'Docs\\b.txt']);
    const okRun = evaluateRestoreDryRunSimulation('D:\\Repo\\2026-12-24_030000', 'D:\\Restore', plan.items, safeSelected);
    assert.equal(okRun.passedGate, true);
    assert.equal(okRun.blockedPathCount, 0);
    assert.equal(okRun.overwriteCount, 1);
    assert.equal(okRun.newCount, 1);
    assert.equal(okRun.exitAnalysis.rawExitCode, 3);
    assert.ok(okRun.commandLine.includes(' /L '));

    const badTarget = evaluateRestoreDryRunSimulation('D:\\Repo\\2026-12-24_030000', 'D:\\', plan.items, safeSelected);
    assert.equal(badTarget.passedGate, false);
    assert.equal(badTarget.exitAnalysis.rawExitCode, 16);

    const traversalRun = evaluateRestoreDryRunSimulation(
      'D:\\Repo\\2026-12-24_030000',
      'D:\\Restore',
      plan.items,
      new Set(['Docs\\a.txt', '..\\secret.txt'])
    );
    assert.equal(traversalRun.passedGate, false);
    assert.equal(traversalRun.blockedPathCount, 1);
    assert.equal(traversalRun.exitAnalysis.rawExitCode, 16);

    for (const faultCode of [8, 11, 16]) {
      const faultRun = evaluateRestoreDryRunSimulation(
        'D:\\Repo\\2026-12-24_030000',
        'D:\\Restore',
        plan.items,
        safeSelected,
        faultCode
      );
      assert.equal(faultRun.passedGate, false, `Expected faultCode ${faultCode} to block commit`);
      assert.equal(faultRun.exitAnalysis.rawExitCode, faultCode);
    }

    const dryRunKeys: I18nKey[] = [
      'restore.dryrun_btn',
      'restore.dryrun_running',
      'restore.dryrun_required',
      'restore.dryrun_passed',
      'restore.dryrun_blocked',
      'restore.commit_btn',
      'restore.copy_cmd',
    ];
    for (const key of dryRunKeys) {
      assert.ok(t('ko', key).length > 0);
      assert.ok(t('en', key).length > 0);
    }
  });

  it('TS-42: formats signed file size deltas for diff highlight badges across new, overwrite, and identical items', () => {
    const added = formatRestoreSizeDelta(0, 2048, 'new');
    assert.deepEqual(added, { deltaBytes: 2048, direction: 'added', label: '+2.0 KB' });

    const larger = formatRestoreSizeDelta(1024, 3072, 'overwrite');
    assert.deepEqual(larger, { deltaBytes: 2048, direction: 'increase', label: '+2.0 KB' });

    const smaller = formatRestoreSizeDelta(3072, 1024, 'overwrite');
    assert.deepEqual(smaller, { deltaBytes: -2048, direction: 'decrease', label: '−2.0 KB' });

    const sameSizeOverwrite = formatRestoreSizeDelta(1024, 1024, 'overwrite');
    assert.deepEqual(sameSizeOverwrite, { deltaBytes: 0, direction: 'unchanged', label: 'Δ0 B' });

    const identical = formatRestoreSizeDelta(1024, 1024, 'identical');
    assert.deepEqual(identical, { deltaBytes: 0, direction: 'unchanged', label: 'Δ0 B' });
  });

  it('TS-43: builds hierarchical side-by-side dual-snapshot tree diff with folder rollups and traversal filtering', () => {
    const diff = buildSnapshotTreeDiff(
      '2026-12-23_030000',
      [
        { relativePath: 'Docs\\report.pdf', sizeBytes: 1024, lastModifiedMs: 10000 },
        { relativePath: 'Old\\legacy.txt', sizeBytes: 512, lastModifiedMs: 10000 },
        { relativePath: 'Same\\keep.json', sizeBytes: 256, lastModifiedMs: 20000 },
      ],
      '2026-12-24_030000',
      [
        { relativePath: 'Docs\\report.pdf', sizeBytes: 3072, lastModifiedMs: 30000 },
        { relativePath: 'NewDir\\added.md', sizeBytes: 1024, lastModifiedMs: 30000 },
        { relativePath: 'Same\\keep.json', sizeBytes: 256, lastModifiedMs: 21000 },
        { relativePath: '..\\escape.txt', sizeBytes: 999, lastModifiedMs: 30000 },
      ]
    );

    assert.equal(diff.addedFiles, 1);
    assert.equal(diff.removedFiles, 1);
    assert.equal(diff.modifiedFiles, 1);
    assert.equal(diff.unchangedFiles, 1);
    assert.equal(diff.totalBytesDelta, 2048 + 1024 - 512);

    const docsDir = diff.rows.find((r) => r.key === 'dir:docs');
    assert.ok(docsDir);
    assert.equal(docsDir.status, 'modified');
    assert.equal(docsDir.childChangedCount, 1);
    assert.equal(docsDir.deltaLabel, '+2.0 KB');

    const newDir = diff.rows.find((r) => r.key === 'dir:newdir');
    assert.ok(newDir);
    assert.equal(newDir.status, 'added');
    assert.equal(newDir.leftSizeBytes, null);

    const oldDir = diff.rows.find((r) => r.key === 'dir:old');
    assert.ok(oldDir);
    assert.equal(oldDir.status, 'removed');
    assert.equal(oldDir.rightSizeBytes, null);

    assert.ok(!diff.rows.some((r) => r.relativePath.includes('escape.txt')));
  });

  it('TS-44: filters visible side-by-side tree rows by status/search/collapse state and checks compare KO/EN keys', () => {
    const diff = buildSnapshotTreeDiff(
      'A',
      [
        { relativePath: 'Docs\\a.txt', sizeBytes: 100, lastModifiedMs: 10000 },
        { relativePath: 'Docs\\b.txt', sizeBytes: 100, lastModifiedMs: 10000 },
      ],
      'B',
      [
        { relativePath: 'Docs\\a.txt', sizeBytes: 100, lastModifiedMs: 10000 },
        { relativePath: 'Docs\\b.txt', sizeBytes: 300, lastModifiedMs: 20000 },
        { relativePath: 'New\\c.md', sizeBytes: 50, lastModifiedMs: 20000 },
      ]
    );

    const collapsed = filterVisibleTreeRows(diff.rows, 'all', '', new Set(['dir:docs']));
    assert.ok(collapsed.some((r) => r.key === 'dir:docs'));
    assert.ok(!collapsed.some((r) => r.relativePath === 'Docs\\a.txt'));
    assert.ok(collapsed.some((r) => r.relativePath === 'New\\c.md'));

    const changedOnly = filterVisibleTreeRows(diff.rows, 'changed', '', new Set(['dir:docs']));
    assert.ok(changedOnly.some((r) => r.key === 'dir:docs'));
    assert.ok(changedOnly.some((r) => r.relativePath === 'Docs\\b.txt'));
    assert.ok(!changedOnly.some((r) => r.relativePath === 'Docs\\a.txt'));

    const searched = filterVisibleTreeRows(diff.rows, 'all', 'c.md', new Set());
    assert.equal(searched.filter((r) => !r.isDirectory).length, 1);
    assert.equal(searched[0].key, 'dir:new');

    const compareKeys: I18nKey[] = [
      'restore.mode_browse',
      'restore.mode_compare',
      'restore.compare_title',
      'restore.compare_swap',
      'restore.compare_changed_only',
      'restore.compare_use_right',
    ];
    for (const key of compareKeys) {
      assert.ok(t('ko', key).length > 0);
      assert.ok(t('en', key).length > 0);
    }
  });
});
