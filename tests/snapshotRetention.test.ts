import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_RETENTION_POLICY,
  DEFAULT_TIME_MACHINE_SNAPSHOTS,
  computeRetentionSignature,
  evaluateRetentionPlan,
  exportRetentionReportToCsv,
  exportRetentionReportToJson,
  extractSnapshotsFromFiles,
  filterRetentionDecisions,
  normalizeRetentionPolicy,
  sanitizeCsvCell,
  validateRetentionRepoPath,
  type SnapshotRetentionInput,
} from '../src/utils/snapshotRetention';
import { parseSnapshotFolderTimestamp, sortSnapshotNamesDesc } from '../src/utils/snapshotRestore';
import { I18N_MESSAGES, t, type I18nKey } from '../src/utils/i18n';

const MB = 1024 * 1024;

test('TS-45: GFS retention buckets keep minKeepLatest, daily/weekly/monthly representatives, and protect unrecognized folders', () => {
  const snapshots: SnapshotRetentionInput[] = [
    { name: '2026-12-24_180000', sizeBytes: 10 * MB, fileCount: 10 }, // latest #1 (day 12-24, W52, M12)
    { name: '2026-12-24_120000', sizeBytes: 10 * MB, fileCount: 10 }, // latest #2 (same day -> still min_keep_latest)
    { name: '2026-12-24_060000', sizeBytes: 10 * MB, fileCount: 10 }, // same day/week/month -> PRUNE (expired_gfs)
    { name: '2026-12-23_120000', sizeBytes: 10 * MB, fileCount: 10 }, // day 12-23 (daily #2)
    { name: '2026-12-16_120000', sizeBytes: 10 * MB, fileCount: 10 }, // W51 (weekly #2)
    { name: '2026-11-20_120000', sizeBytes: 10 * MB, fileCount: 10 }, // M11 (monthly #2)
    { name: '2026-10-10_120000', sizeBytes: 10 * MB, fileCount: 10 }, // M10 (outside daily/weekly/monthly caps -> PRUNE)
    { name: 'manual_archive_keep', sizeBytes: 5 * MB, fileCount: 3 }, // unrecognized -> ALWAYS KEEP (protected)
  ];

  const normalized = normalizeRetentionPolicy({
    minKeepLatest: 0, // clamped to >= 1
    keepDaily: 2,
    keepWeekly: 2,
    keepMonthly: 2,
    maxTotalSizeMb: 0,
  });
  assert.equal(normalized.minKeepLatest, 1);

  const plan = evaluateRetentionPlan('D:\\Backups\\Snapshots', snapshots, {
    minKeepLatest: 2,
    keepDaily: 2,
    keepWeekly: 2,
    keepMonthly: 2,
    maxTotalSizeMb: 0,
  });

  assert.equal(plan.validation.valid, true);
  assert.equal(plan.totalSnapshots, 8);

  const byName = new Map(plan.decisions.map((d) => [d.name, d]));
  assert.equal(byName.get('2026-12-24_180000')?.action, 'keep');
  assert.equal(byName.get('2026-12-24_180000')?.protected, true);
  assert.ok(byName.get('2026-12-24_180000')?.reasons.includes('min_keep_latest'));

  assert.equal(byName.get('2026-12-24_120000')?.action, 'keep');
  assert.equal(byName.get('2026-12-24_120000')?.protected, true);

  assert.equal(byName.get('2026-12-24_060000')?.action, 'prune');
  assert.deepEqual(byName.get('2026-12-24_060000')?.reasons, ['expired_gfs']);

  assert.equal(byName.get('2026-12-23_120000')?.action, 'keep');
  assert.equal(byName.get('2026-12-16_120000')?.action, 'keep');
  assert.equal(byName.get('2026-11-20_120000')?.action, 'keep');
  assert.equal(byName.get('2026-10-10_120000')?.action, 'prune');

  assert.equal(byName.get('manual_archive_keep')?.action, 'keep');
  assert.equal(byName.get('manual_archive_keep')?.protected, true);
  assert.deepEqual(byName.get('manual_archive_keep')?.reasons, ['unrecognized_name']);

  assert.equal(plan.keepCount, 6);
  assert.equal(plan.pruneCount, 2);
  assert.equal(plan.reclaimableBytes, 20 * MB);
});

test('TS-46: maxTotalSizeMb prunes oldest unprotected snapshots first and validateRetentionRepoPath blocks unsafe roots', () => {
  assert.equal(validateRetentionRepoPath('').valid, false);
  assert.equal(validateRetentionRepoPath('D:\\').valid, false);
  assert.equal(validateRetentionRepoPath('D:\\Backups\\..\\Windows').valid, false);
  assert.equal(validateRetentionRepoPath('D:\\Backups\\Repo\\').valid, true);

  const snapshots: SnapshotRetentionInput[] = [
    { name: '2026-12-24_120000', sizeBytes: 40 * MB, fileCount: 1 }, // protected
    { name: '2026-12-23_120000', sizeBytes: 40 * MB, fileCount: 1 }, // protected
    { name: '2026-12-22_120000', sizeBytes: 30 * MB, fileCount: 1 }, // unprotected -> pruned if over budget
    { name: '2026-12-21_120000', sizeBytes: 30 * MB, fileCount: 1 }, // oldest unprotected -> pruned first
  ];

  // Budget of 50 MB is less than the two protected snapshots (80 MB),
  // so both older unprotected snapshots are pruned, while protected stay KEEP.
  const plan = evaluateRetentionPlan('D:\\Backups\\Repo', snapshots, {
    minKeepLatest: 2,
    keepDaily: 10,
    keepWeekly: 4,
    keepMonthly: 6,
    maxTotalSizeMb: 50,
  });

  const byName = new Map(plan.decisions.map((d) => [d.name, d]));
  assert.equal(byName.get('2026-12-24_120000')?.action, 'keep');
  assert.equal(byName.get('2026-12-23_120000')?.action, 'keep');
  assert.equal(byName.get('2026-12-22_120000')?.action, 'prune');
  assert.deepEqual(byName.get('2026-12-22_120000')?.reasons, ['size_budget_exceeded']);
  assert.equal(byName.get('2026-12-21_120000')?.action, 'prune');
  assert.deepEqual(byName.get('2026-12-21_120000')?.reasons, ['size_budget_exceeded']);
  assert.equal(plan.reclaimableBytes, 60 * MB);
});

test('TS-47: computeRetentionSignature invalidates on change and CSV/JSON exports neutralize formula injection', () => {
  const snaps: SnapshotRetentionInput[] = [
    { name: '2026-12-24_120000', sizeBytes: 1024, fileCount: 2 },
    { name: '=cmd|"/c calc"!A0', sizeBytes: 512, fileCount: 1 },
  ];

  const sig1 = computeRetentionSignature('D:\\Repo', DEFAULT_RETENTION_POLICY, snaps);
  const sig2 = computeRetentionSignature('D:\\Repo', { ...DEFAULT_RETENTION_POLICY, keepDaily: 3 }, snaps);
  const sig3 = computeRetentionSignature('E:\\Repo', DEFAULT_RETENTION_POLICY, snaps);
  assert.notEqual(sig1, sig2);
  assert.notEqual(sig1, sig3);

  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('+1+2'), "'+1+2");
  assert.equal(sanitizeCsvCell('@alert'), "'@alert");
  assert.equal(sanitizeCsvCell('a,"b"'), '"a,""b"""');

  const plan = evaluateRetentionPlan('D:\\Repo', snaps, DEFAULT_RETENTION_POLICY);
  const csv = exportRetentionReportToCsv(plan);
  assert.ok(csv.startsWith('SnapshotName,Action,Reasons,Protected,FileCount,SizeBytes,SizeFormatted,DayBucket,WeekBucket,MonthBucket\r\n'));
  assert.ok(csv.includes("\"'=cmd|\"\"/c calc\"\"!A0\""));

  const jsonRaw = exportRetentionReportToJson(plan);
  const parsed = JSON.parse(jsonRaw) as {
    schema: string;
    version: string;
    summary: { totalSnapshots: number; keepCount: number };
    decisions: Array<{ name: string }>;
  };
  assert.equal(parsed.schema, 'robobackup-retention-report');
  assert.equal(parsed.version, 'v2.23.4');
  assert.equal(parsed.summary.totalSnapshots, 2);
  assert.equal(parsed.summary.keepCount, 2);
});

test('TS-48: Full KO/EN localization parity for retention.* and restore.mode_retention keys', () => {
  const koKeys = (Object.keys(I18N_MESSAGES.ko) as I18nKey[]).filter(
    (k) => k.startsWith('retention.') || k === 'restore.mode_retention'
  );
  const enKeys = (Object.keys(I18N_MESSAGES.en) as I18nKey[]).filter(
    (k) => k.startsWith('retention.') || k === 'restore.mode_retention'
  );

  assert.deepEqual(koKeys.sort(), enKeys.sort());
  assert.ok(koKeys.length >= 15);
  for (const key of koKeys) {
    assert.ok(t('ko', key).trim().length > 0, `Empty KO value for ${key}`);
    assert.ok(t('en', key).trim().length > 0, `Empty EN value for ${key}`);
  }
});

test('TS-49: Audit guards reject calendar rollover dates, UNC/system roots, track fileCount signature, and sort valid snapshots first', () => {
  assert.equal(parseSnapshotFolderTimestamp('2026-02-31_120000'), null);
  assert.equal(parseSnapshotFolderTimestamp('2025-02-29_090000'), null);
  assert.ok(parseSnapshotFolderTimestamp('2024-02-29_090000'));

  const plan = evaluateRetentionPlan('D:\\Backups\\Repo', [
    { name: '2026-02-31_120000', sizeBytes: 1024, fileCount: 1 },
    { name: '2026-12-24_120000', sizeBytes: 1024, fileCount: 1 },
  ]);
  const invalidEntry = plan.decisions.find((d) => d.name === '2026-02-31_120000');
  assert.ok(invalidEntry);
  assert.equal(invalidEntry.action, 'keep');
  assert.equal(invalidEntry.protected, true);
  assert.deepEqual(invalidEntry.reasons, ['unrecognized_name']);

  assert.equal(validateRetentionRepoPath('\\\\').valid, false);
  assert.equal(validateRetentionRepoPath('\\\\nas-server').valid, false);
  assert.equal(validateRetentionRepoPath('C:\\Windows').valid, false);
  assert.equal(validateRetentionRepoPath('C:\\Windows\\System32\\drivers').valid, false);
  assert.equal(validateRetentionRepoPath('C:\\Program Files').valid, false);
  assert.equal(validateRetentionRepoPath('\\\\nas-server\\Backups\\Snapshots').valid, true);

  const sigA = computeRetentionSignature('D:\\Repo', DEFAULT_RETENTION_POLICY, [
    { name: '2026-12-24_120000', sizeBytes: 1024, fileCount: 2 },
  ]);
  const sigB = computeRetentionSignature('D:\\Repo', DEFAULT_RETENTION_POLICY, [
    { name: '2026-12-24_120000', sizeBytes: 1024, fileCount: 3 },
  ]);
  assert.notEqual(sigA, sigB);

  const sorted = sortSnapshotNamesDesc([
    'zzz_manual_keep',
    '2026-12-20_010000',
    '2026-12-24_010000',
    '2026-02-31_120000',
  ]);
  assert.equal(sorted[0], '2026-12-24_010000');
  assert.equal(sorted[1], '2026-12-20_010000');
});

test('TS-50: Newly bound retention field label keys exist in both KO and EN translations', () => {
  const auditKeys: I18nKey[] = [
    'retention.subtitle',
    'retention.min_latest',
    'retention.keep_daily',
    'retention.keep_weekly',
    'retention.keep_monthly',
    'retention.max_size_mb',
  ];
  for (const key of auditKeys) {
    assert.ok(t('ko', key).trim().length > 0, `Empty KO value for ${key}`);
    assert.ok(t('en', key).trim().length > 0, `Empty EN value for ${key}`);
    assert.notEqual(t('ko', key), key);
    assert.notEqual(t('en', key), key);
  }
});

test('TS-51: filterRetentionDecisions filters prune/keep/protected/search and extractSnapshotsFromFiles groups subfolders', () => {
  const plan = evaluateRetentionPlan(
    'D:\\TimeMachine_Repo',
    DEFAULT_TIME_MACHINE_SNAPSHOTS,
    { minKeepLatest: 2, keepDaily: 3, keepWeekly: 2, keepMonthly: 2, maxTotalSizeMb: 0 }
  );

  assert.ok(plan.pruneCount > 0, 'Expected default Time Machine snapshots to produce prune candidates');
  assert.equal(filterRetentionDecisions(plan.decisions, 'all').length, plan.totalSnapshots);
  assert.equal(filterRetentionDecisions(plan.decisions, 'prune').length, plan.pruneCount);
  assert.equal(filterRetentionDecisions(plan.decisions, 'keep').length, plan.keepCount);
  assert.ok(filterRetentionDecisions(plan.decisions, 'prune').every((d) => d.action === 'prune'));
  assert.ok(filterRetentionDecisions(plan.decisions, 'keep').every((d) => d.action === 'keep'));
  assert.ok(filterRetentionDecisions(plan.decisions, 'protected').every((d) => d.protected));

  const manualHits = filterRetentionDecisions(plan.decisions, 'protected', 'manual_archive');
  assert.equal(manualHits.length, 1);
  assert.equal(manualHits[0].name, 'manual_archive_golden');

  const extracted = extractSnapshotsFromFiles([
    { relativePath: 'TimeMachineRepo/2026-12-24_180000/Docs/a.pdf', sizeBytes: 1000 },
    { relativePath: 'TimeMachineRepo/2026-12-24_180000/Docs/b.pdf', sizeBytes: 2000 },
    { relativePath: 'TimeMachineRepo/2026-11-10_030000/old.bak', sizeBytes: 500 },
    { relativePath: 'root-only.txt', sizeBytes: 999 },
  ]);
  const byName = new Map(extracted.map((s) => [s.name, s]));
  assert.equal(byName.size, 2);
  assert.equal(byName.get('2026-12-24_180000')?.sizeBytes, 3000);
  assert.equal(byName.get('2026-12-24_180000')?.fileCount, 2);
  assert.equal(byName.get('2026-11-10_030000')?.sizeBytes, 500);
  assert.equal(byName.get('2026-11-10_030000')?.fileCount, 1);
});

test('TS-52: Retention dry-run preview modal localization keys exist in both KO and EN', () => {
  const modalKeys: I18nKey[] = [
    'retention.modal_badge',
    'retention.modal_title',
    'retention.modal_subtitle',
    'retention.modal_filter_all',
    'retention.modal_filter_prune',
    'retention.modal_filter_keep',
    'retention.modal_filter_protected',
    'retention.modal_search_placeholder',
    'retention.modal_cancel_btn',
    'retention.modal_apply_btn',
    'retention.modal_empty_prune',
    'retention.modal_empty_filter',
    'retention.modal_open_btn',
    'retention.modal_load_repo',
    'retention.modal_sample_notice',
  ];
  for (const key of modalKeys) {
    assert.ok(t('ko', key).trim().length > 0, `Empty KO value for ${key}`);
    assert.ok(t('en', key).trim().length > 0, `Empty EN value for ${key}`);
    assert.notEqual(t('ko', key), key);
    assert.notEqual(t('en', key), key);
  }
});

test('TS-53: maxAgeDays and maxSnapshots prune oldest unprotected snapshots with deterministic referenceDate while protecting latest and manual folders', () => {
  const refDate = new Date('2026-12-24T12:00:00');
  const snaps: SnapshotRetentionInput[] = [
    { name: '2026-12-24_100000', sizeBytes: 10 * MB, fileCount: 5 }, // protected latest #1 (0d)
    { name: '2026-12-23_100000', sizeBytes: 10 * MB, fileCount: 5 }, // protected latest #2 (1d)
    { name: '2026-12-20_100000', sizeBytes: 10 * MB, fileCount: 5 }, // 4d old
    { name: '2026-12-10_100000', sizeBytes: 10 * MB, fileCount: 5 }, // 14d old
    { name: '2026-10-01_100000', sizeBytes: 10 * MB, fileCount: 5 }, // 84d old -> exceeds 30d
    { name: 'manual_golden_backup', sizeBytes: 5 * MB, fileCount: 2 }, // unrecognized -> ALWAYS protected
  ];

  // Clamp checks
  const clamped = normalizeRetentionPolicy({ maxSnapshots: 9999, maxAgeDays: -5 });
  assert.equal(clamped.maxSnapshots, 1000);
  assert.equal(clamped.maxAgeDays, 0);

  // Days-to-keep = 30 -> only 2026-10-01 is > 30d old
  const agePlan = evaluateRetentionPlan(
    'D:\\TimeMachine_Repo',
    snaps,
    { minKeepLatest: 2, keepDaily: 10, keepWeekly: 10, keepMonthly: 10, maxSnapshots: 0, maxAgeDays: 30, maxTotalSizeMb: 0 },
    refDate
  );
  const ageByName = new Map(agePlan.decisions.map((d) => [d.name, d]));
  assert.equal(ageByName.get('2026-10-01_100000')?.action, 'prune');
  assert.deepEqual(ageByName.get('2026-10-01_100000')?.reasons, ['max_age_exceeded']);
  assert.equal(ageByName.get('2026-10-01_100000')?.ageDays, 84);
  assert.equal(ageByName.get('2026-12-10_100000')?.action, 'keep');
  assert.equal(ageByName.get('manual_golden_backup')?.action, 'keep');
  assert.equal(ageByName.get('manual_golden_backup')?.protected, true);

  // Max snapshot count = 4 (manual + 2 latest = 3 protected + 1 newest unprotected = 4 kept)
  const countPlan = evaluateRetentionPlan(
    'D:\\TimeMachine_Repo',
    snaps,
    { minKeepLatest: 2, keepDaily: 10, keepWeekly: 10, keepMonthly: 10, maxSnapshots: 4, maxAgeDays: 0, maxTotalSizeMb: 0 },
    refDate
  );
  const countByName = new Map(countPlan.decisions.map((d) => [d.name, d]));
  assert.equal(countPlan.keepCount, 4);
  assert.equal(countPlan.pruneCount, 2);
  assert.equal(countByName.get('2026-12-20_100000')?.action, 'keep');
  assert.equal(countByName.get('2026-12-10_100000')?.action, 'prune');
  assert.deepEqual(countByName.get('2026-12-10_100000')?.reasons, ['max_count_exceeded']);
  assert.equal(countByName.get('2026-10-01_100000')?.action, 'prune');
  assert.deepEqual(countByName.get('2026-10-01_100000')?.reasons, ['max_count_exceeded']);
  assert.equal(countByName.get('manual_golden_backup')?.action, 'keep');

  // Safety invariant: even if maxSnapshots=1 < minKeepLatest=2, protected latest & manual stay KEEP
  const strictCountPlan = evaluateRetentionPlan(
    'D:\\TimeMachine_Repo',
    snaps,
    { minKeepLatest: 2, keepDaily: 10, keepWeekly: 10, keepMonthly: 10, maxSnapshots: 1, maxAgeDays: 0, maxTotalSizeMb: 0 },
    refDate
  );
  assert.equal(strictCountPlan.keepCount, 3);
  assert.equal(strictCountPlan.pruneCount, 3);
});

test('TS-54: Retention policy configuration sub-panel localization keys exist in both KO and EN', () => {
  const subPanelKeys: I18nKey[] = [
    'retention.max_snapshots',
    'retention.max_age_days',
    'retention.subpanel_badge',
    'retention.subpanel_title',
    'retention.subpanel_subtitle',
    'retention.subpanel_toggle_advanced',
    'retention.subpanel_reset_btn',
    'retention.subpanel_save_notice',
    'retention.subpanel_limit_unlimited',
    'retention.subpanel_count_summary',
    'retention.subpanel_protected_note',
  ];
  for (const key of subPanelKeys) {
    assert.ok(t('ko', key).trim().length > 0, `Empty KO value for ${key}`);
    assert.ok(t('en', key).trim().length > 0, `Empty EN value for ${key}`);
    assert.notEqual(t('ko', key), key);
    assert.notEqual(t('en', key), key);
  }
});

test('TS-55: Combined maxAgeDays -> maxSnapshots -> maxTotalSizeMb precedence preserves protected snapshots and handles empty filters', () => {
  const refDate = new Date('2026-12-24T12:00:00');
  const snaps: SnapshotRetentionInput[] = [
    { name: '2026-12-24_180000', sizeBytes: 40 * MB, fileCount: 10 }, // protected latest #1 (0d)
    { name: '2026-12-24_060000', sizeBytes: 40 * MB, fileCount: 10 }, // protected latest #2 (0d)
    { name: '2026-12-22_120000', sizeBytes: 30 * MB, fileCount: 10 }, // keep (2d) -> pruned by size budget
    { name: '2026-12-18_120000', sizeBytes: 30 * MB, fileCount: 10 }, // keep (6d) -> pruned by maxSnapshots (count=4)
    { name: '2026-11-01_120000', sizeBytes: 30 * MB, fileCount: 10 }, // 53d -> pruned by maxAgeDays (30d)
    { name: 'manual_golden_archive', sizeBytes: 25 * MB, fileCount: 5 }, // unrecognized -> protected
  ];

  // Protected total = 40 + 40 + 25 = 105 MB. Budget = 110 MB -> 12-22 (30 MB) exceeds budget (105+30 = 135 > 110).
  const plan = evaluateRetentionPlan(
    'D:\\TimeMachine_Repo',
    snaps,
    {
      minKeepLatest: 2,
      keepDaily: 10,
      keepWeekly: 10,
      keepMonthly: 10,
      maxSnapshots: 4,
      maxAgeDays: 30,
      maxTotalSizeMb: 110,
    },
    refDate
  );

  const byName = new Map(plan.decisions.map((d) => [d.name, d]));
  assert.deepEqual(byName.get('2026-11-01_120000')?.reasons, ['max_age_exceeded']);
  assert.equal(byName.get('2026-11-01_120000')?.ageDays, 53);
  assert.deepEqual(byName.get('2026-12-18_120000')?.reasons, ['max_count_exceeded']);
  assert.deepEqual(byName.get('2026-12-22_120000')?.reasons, ['size_budget_exceeded']);
  assert.equal(byName.get('2026-12-24_180000')?.action, 'keep');
  assert.equal(byName.get('2026-12-24_060000')?.action, 'keep');
  assert.equal(byName.get('manual_golden_archive')?.action, 'keep');
  assert.equal(plan.keepCount, 3);
  assert.equal(plan.pruneCount, 3);

  // When search matches nothing, filterRetentionDecisions safely returns []
  assert.equal(filterRetentionDecisions(plan.decisions, 'prune', 'no-such-snapshot').length, 0);
  assert.equal(JSON.parse(exportRetentionReportToJson(plan)).version, 'v2.23.4');
});
