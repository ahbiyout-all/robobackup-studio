import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BackupJob } from '../src/types';
import { DEFAULT_FLAGS } from '../src/utils/robocopy';
import {
  I18N_MESSAGES,
  I18nKey,
  normalizeLanguage,
  t,
} from '../src/utils/i18n';
import {
  PROFILE_EXPORT_APP_VERSION,
  deleteProfileSafe,
  executeSequentialQueue,
  exportProfilesToJson,
  formatQueueDuration,
  generateUniqueProfileId,
  importProfilesFromJson,
  moveProfileOrder,
} from '../src/utils/profileQueue';

function makeProfile(overrides: Partial<BackupJob> = {}): BackupJob {
  return {
    id: overrides.id ?? 'job-1',
    name: overrides.name ?? 'Docs Backup',
    description: overrides.description ?? 'Daily mirror backup',
    sourcePath: overrides.sourcePath ?? 'C:\\Docs',
    targetPath: overrides.targetPath ?? 'D:\\Backup\\Docs',
    flags: overrides.flags ?? { ...DEFAULT_FLAGS },
    schedule: overrides.schedule ?? {
      enabled: true,
      frequency: 'daily',
      intervalMinutes: 60,
      dailyTime: '03:00',
      weeklyDays: ['Mon', 'Wed', 'Fri'],
      runWithHighestPrivileges: true,
    },
    nasAuth: overrides.nasAuth,
    status: 'idle',
    totalFiles: 0,
    copiedFiles: 0,
    totalBytes: 0,
    copiedBytes: 0,
    currentSpeedMbps: 0,
    progressPercent: 0,
    logEntries: [],
  };
}

describe('v2.21.0 Multi-Profile Manager, Sequential Queue & i18n (TS-23 ~ TS-30)', () => {
  it('TS-23: deleteProfileSafe prevents deleting the last profile and shifts active ID safely', () => {
    const single = [makeProfile({ id: 'only' })];
    const blocked = deleteProfileSafe(single, 'only');
    assert.equal(blocked.deleted, false);
    assert.equal(blocked.profiles.length, 1);
    assert.equal(blocked.nextActiveId, 'only');

    const pair = [makeProfile({ id: 'a' }), makeProfile({ id: 'b' }), makeProfile({ id: 'c' })];
    const removed = deleteProfileSafe(pair, 'b');
    assert.equal(removed.deleted, true);
    assert.deepEqual(removed.profiles.map((p) => p.id), ['a', 'c']);
    assert.equal(removed.nextActiveId, 'c');
  });

  it('TS-24: moveProfileOrder reorders profiles safely and ignores out-of-bounds moves', () => {
    const items = ['A', 'B', 'C'];
    assert.deepEqual(moveProfileOrder(items, 0, -1), ['A', 'B', 'C']);
    assert.deepEqual(moveProfileOrder(items, 2, 1), ['A', 'B', 'C']);
    assert.deepEqual(moveProfileOrder(items, 0, 1), ['B', 'A', 'C']);
    assert.deepEqual(moveProfileOrder(items, 2, -1), ['A', 'C', 'B']);
  });

  it('TS-25: exportProfilesToJson strips plaintext NAS passwords and stamps v2.23.4 metadata', () => {
    const nasJob = makeProfile({
      id: 'nas-1',
      name: 'NAS Nightly',
      targetPath: '\\\\192.168.1.50\\Share',
      nasAuth: {
        isNasDetected: true,
        server: '192.168.1.50',
        sharePath: '\\\\192.168.1.50\\Share',
        username: 'backup_user',
        password: 'SUPER_SECRET_PASSWORD_123!',
        authMode: 'cmdkey',
        isConnected: true,
        autoDisconnect: false,
      },
    });
    const raw = exportProfilesToJson([nasJob], ['nas-1']);
    assert.equal(raw.includes('SUPER_SECRET_PASSWORD_123!'), false);

    const parsed = JSON.parse(raw);
    assert.equal(parsed.appVersion, PROFILE_EXPORT_APP_VERSION);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.profiles[0].nasAuth.username, 'backup_user');
    assert.equal(parsed.profiles[0].nasAuth.password, '');
    assert.equal(parsed.profiles[0].nasAuth.isConnected, false);
  });

  it('TS-26: importProfilesFromJson rejects invalid JSON, null bytes, and empty lists', () => {
    assert.equal(importProfilesFromJson('').ok, false);
    assert.equal(importProfilesFromJson('{bad json').ok, false);
    assert.equal(importProfilesFromJson('{"profiles":[{"name":"a\0b"}]}').ok, false);
    assert.equal(importProfilesFromJson('{"profiles":[]}').ok, false);
    assert.equal(importProfilesFromJson('{"profiles":[{"id":"x"}]}').ok, false);
  });

  it('TS-27: importProfilesFromJson resolves ID collisions in merge mode and preserves per-job NAS/schedule', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      profiles: [
        {
          id: 'job-1',
          name: 'Imported NAS',
          sourcePath: 'C:\\Work',
          targetPath: '\\\\nas\\work',
          nasAuth: {
            isNasDetected: true,
            server: 'nas',
            sharePath: '\\\\nas\\work',
            username: 'svc_backup',
            password: 'LEAKED_PASSWORD',
            authMode: 'net_use',
          },
          schedule: {
            enabled: true,
            frequency: 'weekly',
            intervalMinutes: 120,
            dailyTime: '02:30',
            weeklyDays: ['Mon', 'Fri'],
            runWithHighestPrivileges: true,
          },
        },
      ],
    });
    const res = importProfilesFromJson(raw, ['job-1'], 'merge');
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.notEqual(res.profiles[0].id, 'job-1');
    assert.equal(res.profiles[0].nasAuth?.username, 'svc_backup');
    assert.equal(res.profiles[0].nasAuth?.password, '');
    assert.equal(res.profiles[0].nasAuth?.authMode, 'net_use');
    assert.equal(res.profiles[0].schedule.frequency, 'weekly');
    assert.equal(res.profiles[0].schedule.dailyTime, '02:30');
  });

  it('TS-28: executeSequentialQueue skips failed & thrown jobs when continueOnError is true and builds summary', async () => {
    const profiles = [
      makeProfile({ id: 'p1', name: 'Job 1' }),
      makeProfile({ id: 'p2', name: 'Job 2 (Fail)' }),
      makeProfile({ id: 'p3', name: 'Job 3 (Throw)' }),
      makeProfile({ id: 'p4', name: 'Job 4 (OK)' }),
    ];

    const summary = await executeSequentialQueue(
      profiles,
      async (p) => {
        if (p.id === 'p2') return { success: false, exitCode: 16, errorMessage: 'Access denied' };
        if (p.id === 'p3') throw new Error('Network disconnected');
        return { success: true, exitCode: 1, copiedFiles: 10 };
      },
      { continueOnError: true }
    );

    assert.equal(summary.total, 4);
    assert.equal(summary.succeeded, 2);
    assert.equal(summary.failed, 2);
    assert.equal(summary.skipped, 0);
    assert.equal(summary.results[1].errorMessage, 'Access denied');
    assert.equal(summary.results[2].errorMessage, 'Network disconnected');
    assert.equal(summary.results[3].status, 'success');
  });

  it('TS-29: executeSequentialQueue halts subsequent jobs when continueOnError is false or aborted', async () => {
    const profiles = [
      makeProfile({ id: 'p1', name: 'Job 1' }),
      makeProfile({ id: 'p2', name: 'Job 2 (Fail)' }),
      makeProfile({ id: 'p3', name: 'Job 3 (Never)' }),
    ];

    const summary = await executeSequentialQueue(
      profiles,
      async (p) => (p.id === 'p2' ? { success: false, exitCode: 16 } : { success: true, exitCode: 1 }),
      { continueOnError: false }
    );
    assert.equal(summary.succeeded, 1);
    assert.equal(summary.failed, 1);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.results[2].status, 'skipped');
    assert.equal(formatQueueDuration(65000), '1m 5s');
    assert.equal(generateUniqueProfileId(['job-1', 'job-1-1'], 'job-1'), 'job-1-2');
  });

  it('TS-30: i18n KO and EN dictionaries maintain 100% key parity and safe language normalization', () => {
    assert.equal(normalizeLanguage('en-US'), 'en');
    assert.equal(normalizeLanguage('ko-KR'), 'ko');
    assert.equal(normalizeLanguage(null), 'ko');

    const koKeys = Object.keys(I18N_MESSAGES.ko).sort();
    const enKeys = Object.keys(I18N_MESSAGES.en).sort();
    assert.deepEqual(koKeys, enKeys);

    for (const key of koKeys as I18nKey[]) {
      assert.ok(t('ko', key).length > 0, `Missing KO text for ${key}`);
      assert.ok(t('en', key).length > 0, `Missing EN text for ${key}`);
    }
  });

  it('TS-31: importProfilesFromJson normalizes invalid clock times, bogus frequencies, extreme flags, and prototype keys', () => {
    const hostileJson =
      '{"profiles":[{"id":"sec-1","name":"Hardened","sourcePath":"C:\\\\A","targetPath":"D:\\\\B","flags":{"threads":9999,"retryCount":-4,"waitTime":-2,"ipg":-50,"excludeFiles":"not-array","excludeDirs":123,"__proto__":{"polluted":true}},"schedule":{"enabled":true,"frequency":"every_century","intervalMinutes":-10,"dailyTime":"99:99"}}]}';
    const res = importProfilesFromJson(hostileJson, [], 'replace');
    assert.equal(res.ok, true);
    if ('error' in res) return;
    const p = res.profiles[0];
    assert.equal(p.flags.threads, 128);
    assert.equal(p.flags.retryCount, 0);
    assert.equal(p.flags.waitTime, 0);
    assert.equal(p.flags.ipg, 0);
    assert.ok(Array.isArray(p.flags.excludeFiles));
    assert.ok(Array.isArray(p.flags.excludeDirs));
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(p.schedule.frequency, 'daily');
    assert.equal(p.schedule.intervalMinutes, 1);
    assert.equal(p.schedule.dailyTime, '03:00');
  });
});
