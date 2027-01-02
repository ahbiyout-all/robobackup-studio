import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { JobDesigner } from './components/JobDesigner';
import { LiveRunner } from './components/LiveRunner';
import { TaskScheduler } from './components/TaskScheduler';
import { AutoCleanup } from './components/AutoCleanup';
import { HelpAndLicense } from './components/HelpAndLicense';
import { EasyBackupWizardModal } from './components/EasyBackupWizardModal';
import { BackupJob } from './types';
import { DEFAULT_FLAGS } from './utils/robocopy';
import { THEMES, ThemeId } from './themes';
import { AppLanguage, loadSavedLanguage, saveLanguagePreference, t } from './utils/i18n';
import {
  PostBackupIntegritySummary,
  UiMode,
  loadSavedUiMode,
  saveUiModePreference,
} from './utils/integritySummary';
import {
  PROFILES_STORAGE_KEY,
  QueueExecutionSummary,
  QueueItemResult,
  deleteProfileSafe,
  executeSequentialQueue,
  exportProfilesToJson,
  generateUniqueProfileId,
  hydrateStoredProfileToJob,
  importProfilesFromJson,
  moveProfileOrder,
  sanitizeNasAuthForStorage,
  serializeJobToStoredProfile,
} from './utils/profileQueue';
import {
  WebhookNotificationConfig,
  createEmptyWebhookConfig,
  getFailedProfileIds,
  maskSecret,
  resolveWebhookEndpoint,
  shouldSendWebhook,
} from './utils/webhookNotifier';

const AUTO_SAVE_ENABLED_KEY = 'robobackup_autosave_enabled';
const AUTO_SAVE_PROFILE_KEY = 'robobackup_profile_autosave';
const AUTO_SAVE_INTERVAL_MS = 10000;
const AUTO_SAVE_DEBOUNCE_MS = 900;

function createDefaultJob(): BackupJob {
  return {
    id: 'job-1',
    name: '중요 문서 고속 미러 백업',
    description: '16스레드 다중 처리와 FAT 시간 오차 허용으로 초고속 자동 백업',
    sourcePath: 'C:\\Users\\Public\\Documents',
    targetPath: 'D:\\Backup_Storage\\Public_Documents',
    flags: { ...DEFAULT_FLAGS },
    schedule: {
      enabled: true,
      frequency: 'daily',
      intervalMinutes: 60,
      dailyTime: '03:00',
      weeklyDays: ['Mon', 'Wed', 'Fri'],
      runWithHighestPrivileges: true,
    },
    status: 'idle',
    totalFiles: 0,
    copiedFiles: 0,
    totalDirs: 0,
    copiedDirs: 0,
    totalBytes: 0,
    copiedBytes: 0,
    currentSpeedMbps: 0,
    progressPercent: 0,
    logEntries: [],
    runHistory: [],
  };
}

function createSampleNasJob(existingIds: Iterable<string>): BackupJob {
  return {
    id: generateUniqueProfileId(existingIds, 'job-nas'),
    name: '업무 프로젝트 NAS 증분 백업',
    description: '네트워크 공유 폴더 대상 안정 증분 백업 (/E /FFT /ZB)',
    sourcePath: 'C:\\Work\\Projects',
    targetPath: '',
    flags: {
      ...DEFAULT_FLAGS,
      mirror: false,
      copySubdirsWithEmpty: true,
      fft: true,
      restartableBackupMode: true,
      retryCount: 2,
      waitTime: 3,
    },
    schedule: {
      enabled: false,
      frequency: 'daily',
      intervalMinutes: 60,
      dailyTime: '22:00',
      weeklyDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      runWithHighestPrivileges: true,
    },
    nasAuth: {
      isNasDetected: true,
      server: '',
      sharePath: '',
      username: '',
      password: '',
      authMode: 'cmdkey',
      isConnected: false,
      autoDisconnect: false,
      lastTestedStatus: 'idle',
      lastTestedMessage: '',
    },
    status: 'idle',
    totalFiles: 0,
    copiedFiles: 0,
    totalDirs: 0,
    copiedDirs: 0,
    totalBytes: 0,
    copiedBytes: 0,
    currentSpeedMbps: 0,
    progressPercent: 0,
    logEntries: [],
    runHistory: [],
  };
}

function serializeProfileCore(job: BackupJob) {
  return {
    id: job.id,
    name: job.name,
    description: job.description,
    sourcePath: job.sourcePath,
    targetPath: job.targetPath,
    flags: job.flags,
    schedule: job.schedule,
    nasAuth: sanitizeNasAuthForStorage(job.nasAuth),
    autoVerifyAfterBackup: job.autoVerifyAfterBackup !== false,
    autoVssPreflight: Boolean(job.autoVssPreflight),
  };
}

function formatSavedTime(date: Date): string {
  return date.toLocaleTimeString('ko-KR', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function loadAutoSaveSetting(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SAVE_ENABLED_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // localStorage not accessible
  }
  return true;
}

interface InitialProfilesState {
  profiles: BackupJob[];
  activeProfileId: string;
  queueSelectedIds: string[];
  savedAtLabel: string | null;
}

function loadInitialProfilesState(autoSaveEnabled: boolean): InitialProfilesState {
  const defaultJob = createDefaultJob();
  const sampleNas = createSampleNasJob([defaultJob.id]);
  const fallback: InitialProfilesState = {
    profiles: [defaultJob, sampleNas],
    activeProfileId: defaultJob.id,
    queueSelectedIds: [defaultJob.id],
    savedAtLabel: null,
  };
  if (!autoSaveEnabled) return fallback;

  try {
    // 1. Prefer v2.28.5 multi-profile storage
    const multiRaw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (multiRaw) {
      const parsed = JSON.parse(multiRaw);
      if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        const hydrated: BackupJob[] = parsed.profiles.map((item: Parameters<typeof hydrateStoredProfileToJob>[0]) =>
          hydrateStoredProfileToJob(item, [])
        );
        const activeId =
          typeof parsed.activeProfileId === 'string' && hydrated.some((p) => p.id === parsed.activeProfileId)
            ? parsed.activeProfileId
            : hydrated[0].id;
        const queueIds = Array.isArray(parsed.queueSelectedIds)
          ? parsed.queueSelectedIds.filter((id: string) => hydrated.some((p) => p.id === id))
          : hydrated.map((p) => p.id);
        let savedAtLabel: string | null = null;
        if (typeof parsed.savedAt === 'string') {
          const dt = new Date(parsed.savedAt);
          if (!Number.isNaN(dt.getTime())) savedAtLabel = formatSavedTime(dt);
        }
        return {
          profiles: hydrated,
          activeProfileId: activeId,
          queueSelectedIds: queueIds.length > 0 ? queueIds : [hydrated[0].id],
          savedAtLabel,
        };
      }
    }

    // 2. Legacy single-profile migration
    const legacyRaw = localStorage.getItem(AUTO_SAVE_PROFILE_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (parsed && typeof parsed === 'object') {
        const hydratedJob = hydrateStoredProfileToJob(
          {
            id: typeof parsed.id === 'string' && parsed.id ? parsed.id : defaultJob.id,
            name: typeof parsed.name === 'string' && parsed.name ? parsed.name : defaultJob.name,
            description: typeof parsed.description === 'string' ? parsed.description : defaultJob.description,
            sourcePath: typeof parsed.sourcePath === 'string' ? parsed.sourcePath : defaultJob.sourcePath,
            targetPath: typeof parsed.targetPath === 'string' ? parsed.targetPath : defaultJob.targetPath,
            flags: { ...DEFAULT_FLAGS, ...(parsed.flags && typeof parsed.flags === 'object' ? parsed.flags : {}) },
            schedule: { ...defaultJob.schedule, ...(parsed.schedule && typeof parsed.schedule === 'object' ? parsed.schedule : {}) },
            nasAuth: parsed.nasAuth && typeof parsed.nasAuth === 'object' ? parsed.nasAuth : undefined,
            autoVerifyAfterBackup: parsed.autoVerifyAfterBackup !== false,
            autoVssPreflight: Boolean(parsed.autoVssPreflight),
          },
          []
        );
        const nasPeer = createSampleNasJob([hydratedJob.id]);
        let savedAtLabel: string | null = null;
        if (typeof parsed.savedAt === 'string') {
          const dt = new Date(parsed.savedAt);
          if (!Number.isNaN(dt.getTime())) savedAtLabel = formatSavedTime(dt);
        }
        return {
          profiles: [hydratedJob, nasPeer],
          activeProfileId: hydratedJob.id,
          queueSelectedIds: [hydratedJob.id],
          savedAtLabel,
        };
      }
    }
  } catch {
    // ignore storage parse error
  }
  return fallback;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('designer');
  const [isEasyWizardOpen, setIsEasyWizardOpen] = useState<boolean>(false);

  // Language State (KO / EN)
  const [language, setLanguage] = useState<AppLanguage>(() => loadSavedLanguage());
  const handleLanguageChange = useCallback((lang: AppLanguage) => {
    setLanguage(lang);
    saveLanguagePreference(lang);
  }, []);

  // Persistent Auto-Save Toggle & Multi-Profile Hydration
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => loadAutoSaveSetting());
  const [uiMode, setUiMode] = useState<UiMode>(() => loadSavedUiMode());
  const initialHydration = useMemo(() => loadInitialProfilesState(loadAutoSaveSetting()), []);

  const handleUiModeChange = useCallback((nextMode: UiMode) => {
    setUiMode(nextMode);
    saveUiModePreference(nextMode);
  }, []);

  // Multi-Theme State (4 Core Themes)
  const [currentThemeId, setCurrentThemeId] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('robobackup_theme') as ThemeId;
      if (saved && THEMES[saved]) return saved;
    } catch {
      // localStorage not accessible
    }
    return 'grey';
  });

  const theme = THEMES[currentThemeId] || THEMES.grey;

  const handleThemeChange = (newThemeId: ThemeId) => {
    setCurrentThemeId(newThemeId);
    try {
      localStorage.setItem('robobackup_theme', newThemeId);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', currentThemeId);
    if (theme.isLight) {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }
  }, [currentThemeId, theme.isLight]);

  // Multi-Profile Store
  const [profiles, setProfiles] = useState<BackupJob[]>(initialHydration.profiles);
  const [activeProfileId, setActiveProfileId] = useState<string>(initialHydration.activeProfileId);
  const [queueSelectedIds, setQueueSelectedIds] = useState<string[]>(initialHydration.queueSelectedIds);

  // Sequential Queue Runtime State
  const [isQueueRunning, setIsQueueRunning] = useState<boolean>(false);
  const [queueItemResults, setQueueItemResults] = useState<QueueItemResult[]>([]);
  const [queueSummary, setQueueSummary] = useState<QueueExecutionSummary | null>(null);
  const abortQueueRef = useRef<boolean>(false);

  // Memory-only external alert settings (NEVER persisted to localStorage or JSON)
  const [webhookConfig, setWebhookConfig] = useState<WebhookNotificationConfig>(() =>
    createEmptyWebhookConfig()
  );

  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(initialHydration.savedAtLabel);
  const [isAutoSaveDirty, setIsAutoSaveDirty] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  const currentJob = useMemo(() => {
    return profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? createDefaultJob();
  }, [profiles, activeProfileId]);

  const setCurrentJob: React.Dispatch<React.SetStateAction<BackupJob>> = useCallback(
    (updater) => {
      setProfiles((prev) =>
        prev.map((p) => {
          if (p.id !== activeProfileId) return p;
          const next = typeof updater === 'function' ? updater(p) : updater;
          return { ...next, id: p.id };
        })
      );
    },
    [activeProfileId]
  );

  const latestStateRef = useRef({ profiles, activeProfileId, queueSelectedIds });
  latestStateRef.current = { profiles, activeProfileId, queueSelectedIds };
  const hasPendingAutoSaveRef = useRef<boolean>(false);
  const isInitialMountRef = useRef<boolean>(true);

  const persistStoreNow = useCallback(
    (nextProfiles: BackupJob[], nextActiveId: string, nextQueueIds: string[]) => {
      try {
        const activeJob = nextProfiles.find((p) => p.id === nextActiveId) ?? nextProfiles[0];
        const savedAt = new Date().toISOString();
        const queueSet = new Set(nextQueueIds);

        // Save multi-profile store (passwords always stripped)
        localStorage.setItem(
          PROFILES_STORAGE_KEY,
          JSON.stringify({
            schemaVersion: 1,
            activeProfileId: nextActiveId,
            queueSelectedIds: nextQueueIds,
            profiles: nextProfiles.map((p, idx) => serializeJobToStoredProfile(p, queueSet.has(p.id), idx)),
            savedAt,
          })
        );

        // Keep legacy single-profile key in sync for backwards compatibility
        if (activeJob) {
          localStorage.setItem(
            AUTO_SAVE_PROFILE_KEY,
            JSON.stringify({ ...serializeProfileCore(activeJob), savedAt })
          );
        }

        hasPendingAutoSaveRef.current = false;
        setIsAutoSaveDirty(false);
        setLastAutoSavedAt(formatSavedTime(new Date()));
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const handleToggleAutoSave = useCallback(
    (enabled: boolean) => {
      setAutoSaveEnabled(enabled);
      try {
        localStorage.setItem(AUTO_SAVE_ENABLED_KEY, enabled ? 'true' : 'false');
      } catch {
        // ignore
      }
      if (enabled) {
        const s = latestStateRef.current;
        persistStoreNow(s.profiles, s.activeProfileId, s.queueSelectedIds);
      } else {
        hasPendingAutoSaveRef.current = false;
        setIsAutoSaveDirty(false);
      }
    },
    [persistStoreNow]
  );

  const storeFingerprint = useMemo(
    () =>
      JSON.stringify({
        activeProfileId,
        queueSelectedIds,
        profiles: profiles.map((p) => serializeProfileCore(p)),
      }),
    [profiles, activeProfileId, queueSelectedIds]
  );

  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    if (!autoSaveEnabled) return;

    hasPendingAutoSaveRef.current = true;
    setIsAutoSaveDirty(true);

    const debounceTimer = window.setTimeout(() => {
      const s = latestStateRef.current;
      persistStoreNow(s.profiles, s.activeProfileId, s.queueSelectedIds);
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(debounceTimer);
  }, [storeFingerprint, autoSaveEnabled, persistStoreNow]);

  useEffect(() => {
    if (!autoSaveEnabled) return;
    const intervalId = window.setInterval(() => {
      if (hasPendingAutoSaveRef.current) {
        const s = latestStateRef.current;
        persistStoreNow(s.profiles, s.activeProfileId, s.queueSelectedIds);
      }
    }, AUTO_SAVE_INTERVAL_MS);

    const handleBeforeUnload = () => {
      if (hasPendingAutoSaveRef.current) {
        const s = latestStateRef.current;
        persistStoreNow(s.profiles, s.activeProfileId, s.queueSelectedIds);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [autoSaveEnabled, persistStoreNow]);

  // Multi-Profile CRUD Handlers
  const handleAddProfile = useCallback(() => {
    const existingIds = profiles.map((p) => p.id);
    const newId = generateUniqueProfileId(existingIds, `job-${profiles.length + 1}`);
    const newJob: BackupJob = {
      ...createDefaultJob(),
      id: newId,
      name: `${t(language, 'profile.default_new_name')} #${profiles.length + 1}`,
      description: t(language, 'profile.default_new_desc'),
      sourcePath: '',
      targetPath: '',
      schedule: { ...createDefaultJob().schedule, enabled: false },
      nasAuth: undefined,
      runHistory: [],
    };
    setProfiles((prev) => [...prev, newJob]);
    setActiveProfileId(newId);
    setQueueSelectedIds((prev) => [...prev, newId]);
  }, [profiles, language]);

  const handleDuplicateProfile = useCallback(
    (targetId: string) => {
      const source = profiles.find((p) => p.id === targetId);
      if (!source) return;
      const newId = generateUniqueProfileId(
        profiles.map((p) => p.id),
        `${source.id}-copy`
      );
      const clone: BackupJob = {
        ...source,
        id: newId,
        name: `${source.name} (Copy)`,
        flags: { ...source.flags, excludeFiles: [...source.flags.excludeFiles], excludeDirs: [...source.flags.excludeDirs] },
        schedule: { ...source.schedule, weeklyDays: [...source.schedule.weeklyDays] },
        nasAuth: source.nasAuth ? { ...source.nasAuth, password: '', isConnected: false } : undefined,
        status: 'idle',
        logEntries: [],
        runHistory: [],
      };
      setProfiles((prev) => [...prev, clone]);
      setActiveProfileId(newId);
      setQueueSelectedIds((prev) => [...prev, newId]);
    },
    [profiles]
  );

  const handleDeleteProfile = useCallback(
    (targetId: string) => {
      const outcome = deleteProfileSafe(profiles, targetId);
      if (!outcome.deleted) {
        showToast(t(language, 'profile.delete_last_warn'));
        return;
      }
      setProfiles(outcome.profiles);
      setQueueSelectedIds((prev) => prev.filter((id) => id !== targetId));
      if (activeProfileId === targetId && outcome.nextActiveId) {
        setActiveProfileId(outcome.nextActiveId);
      }
    },
    [profiles, activeProfileId, language, showToast]
  );

  const handleMoveProfile = useCallback((index: number, delta: -1 | 1) => {
    setProfiles((prev) => moveProfileOrder(prev, index, delta));
  }, []);

  const handleToggleQueueItem = useCallback((id: string) => {
    setQueueSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handleSelectAllQueue = useCallback(() => {
    setQueueSelectedIds(profiles.map((p) => p.id));
  }, [profiles]);

  const handleClearAllQueue = useCallback(() => {
    setQueueSelectedIds([]);
  }, []);

  const handleExportProfilesJson = useCallback(() => {
    const json = exportProfilesToJson(profiles, queueSelectedIds);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `robobackup-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(t(language, 'profile.exported_toast'));
  }, [profiles, queueSelectedIds, language, showToast]);

  const handleImportProfilesJson = useCallback(
    (rawJson: string, mode: 'merge' | 'replace') => {
      const result = importProfilesFromJson(
        rawJson,
        profiles.map((p) => p.id),
        mode
      );
      if ('error' in result) {
        showToast(`⚠️ ${result.error}`);
        return;
      }
      if (mode === 'replace') {
        setProfiles(result.profiles);
        setActiveProfileId(result.profiles[0].id);
        setQueueSelectedIds(result.queueIds.length > 0 ? result.queueIds : [result.profiles[0].id]);
      } else {
        setProfiles((prev) => [...prev, ...result.profiles]);
        setQueueSelectedIds((prev) => Array.from(new Set([...prev, ...result.queueIds])));
        setActiveProfileId(result.profiles[0].id);
      }
      showToast(`${result.count}${t(language, 'profile.imported_toast')}`);
    },
    [profiles, language, showToast]
  );

  const handleRunQueue = useCallback(
    async (overrideProfileIds?: string[]) => {
      const targetIds = overrideProfileIds ?? queueSelectedIds;
      const queueSet = new Set(targetIds);
      const selectedProfiles = profiles.filter((p) => queueSet.has(p.id));
      if (selectedProfiles.length === 0) {
        showToast(t(language, 'profile.empty_queue_warn'));
        return;
      }

      abortQueueRef.current = false;
      setQueueSummary(null);
      setIsQueueRunning(true);
      setActiveTab('runner');

      const summary = await executeSequentialQueue(
        selectedProfiles,
        async (profile) => {
          setActiveProfileId(profile.id);
          await new Promise((r) => window.setTimeout(r, 420));

          // Realistic validation: empty, identical, or self-nested paths fail cleanly and skip to the next job
          const normSrc = profile.sourcePath.trim().replace(/[\\/]+$/g, '').toLowerCase();
          const normDst = profile.targetPath.trim().replace(/[\\/]+$/g, '').toLowerCase();
          if (!normSrc || !normDst) {
            return {
              success: false,
              exitCode: 16,
              copiedFiles: 0,
              errorMessage:
                language === 'en'
                  ? 'Source or target path is empty (skipped to next profile).'
                  : '원본 또는 대상 경로가 비어 있습니다 (다음 프로필로 건너뜀).',
            };
          }
          if (normSrc === normDst || normDst.startsWith(normSrc + '\\') || normDst.startsWith(normSrc + '/')) {
            return {
              success: false,
              exitCode: 16,
              copiedFiles: 0,
              errorMessage:
                language === 'en'
                  ? 'Target path equals or is inside source path (skipped safely).'
                  : '대상 경로가 원본과 동일하거나 하위 경로입니다 (안전 건너뜀).',
            };
          }

          const simFiles = profile.realFiles?.length ? profile.realFiles.length : Math.max(12, Math.min(85, profile.name.length * 4));
          const timestamp = new Date().toLocaleTimeString('ko-KR', { hour12: false });
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === profile.id
                ? {
                    ...p,
                    lastRun: new Date().toISOString(),
                    lastRunStatus: 'success',
                    status: 'completed',
                    copiedFiles: simFiles,
                    totalFiles: simFiles,
                    progressPercent: 100,
                    logEntries: [
                      ...p.logEntries,
                      {
                        id: `q-${Date.now()}-${profile.id}`,
                        timestamp,
                        level: 'SUCCESS',
                        message: `[Queue] ${profile.name}: ${profile.sourcePath} → ${profile.targetPath} (${simFiles} files, Exit 1)`,
                      },
                    ],
                  }
                : p
            )
          );
          return { success: true, exitCode: 1, copiedFiles: simFiles };
        },
        {
          continueOnError: true,
          onProgress: (results) => setQueueItemResults(results),
          shouldAbort: () => abortQueueRef.current,
        }
      );

      setQueueSummary(summary);
      setIsQueueRunning(false);

      const alertEvent = {
        title: summary.failed === 0 && summary.skipped === 0 ? 'Queue Completed' : 'Queue Completed with Issues',
        success: summary.failed === 0 && summary.skipped === 0,
        jobName: `Queue (${summary.total})`,
        summaryText: `Total ${summary.total}, OK ${summary.succeeded}, Failed ${summary.failed}, Skipped ${summary.skipped}`,
      };
      const endpoint = resolveWebhookEndpoint(webhookConfig);
      if (shouldSendWebhook(webhookConfig, alertEvent) && endpoint) {
        const masked =
          webhookConfig.provider === 'telegram'
            ? maskSecret(webhookConfig.telegramBotToken)
            : maskSecret(webhookConfig.webhookUrl);
        showToast(
          language === 'en'
            ? `${t(language, 'queue.completed_toast')} (Webhook ready: ${masked})`
            : `${t(language, 'queue.completed_toast')} (알림 채널 검증됨: ${masked})`
        );
      } else {
        showToast(t(language, 'queue.completed_toast'));
      }
    },
    [profiles, queueSelectedIds, language, showToast, webhookConfig]
  );

  const handleRetryFailedQueue = useCallback(() => {
    const failedIds = getFailedProfileIds(queueItemResults);
    if (failedIds.length === 0) {
      showToast(t(language, 'profile.empty_queue_warn'));
      return;
    }
    void handleRunQueue(failedIds);
  }, [queueItemResults, handleRunQueue, showToast, language]);

  const handleStopQueue = useCallback(() => {
    abortQueueRef.current = true;
  }, []);

  const handleStartJobFromDesigner = () => {
    setActiveTab('runner');
  };

  const handleSaveJob = () => {
    const saved = persistStoreNow(profiles, activeProfileId, queueSelectedIds);
    showToast(saved ? t(language, 'profile.saved_toast') : t(language, 'profile.save_fail_toast'));
  };

  return (
    <div 
      data-theme={currentThemeId} 
      className={`min-h-screen ${theme.bgTo} ${theme.text} transition-colors duration-300`}
    >

      {/* Top Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        currentThemeId={currentThemeId}
        onThemeChange={handleThemeChange}
        language={language}
        onLanguageChange={handleLanguageChange}
        uiMode={uiMode}
        onUiModeChange={handleUiModeChange}
        onOpenEasyWizard={() => setIsEasyWizardOpen(true)}
      />

      {/* Main Content Workspace Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 overflow-y-auto">
        {activeTab === 'designer' && (
          <JobDesigner
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
            onStartJob={handleStartJobFromDesigner}
            onSaveJob={handleSaveJob}
            onOpenEasyWizard={() => setIsEasyWizardOpen(true)}
            autoSaveEnabled={autoSaveEnabled}
            onToggleAutoSave={handleToggleAutoSave}
            lastAutoSavedAt={lastAutoSavedAt}
            isAutoSaveDirty={isAutoSaveDirty}
            profiles={profiles}
            activeProfileId={activeProfileId}
            queueSelectedIds={queueSelectedIds}
            language={language}
            uiMode={uiMode}
            onUiModeChange={handleUiModeChange}
            onSelectProfile={setActiveProfileId}
            onAddProfile={handleAddProfile}
            onDuplicateProfile={handleDuplicateProfile}
            onDeleteProfile={handleDeleteProfile}
            onMoveProfile={handleMoveProfile}
            onToggleQueueItem={handleToggleQueueItem}
            onSelectAllQueue={handleSelectAllQueue}
            onClearAllQueue={handleClearAllQueue}
            onExportProfilesJson={handleExportProfilesJson}
            onImportProfilesJson={handleImportProfilesJson}
            onRunQueue={() => void handleRunQueue()}
            isQueueRunning={isQueueRunning}
            webhookConfig={webhookConfig}
            onWebhookConfigChange={setWebhookConfig}
          />
        )}

        {activeTab === 'runner' && (
          <LiveRunner
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
            language={language}
            uiMode={uiMode}
            isQueueRunning={isQueueRunning}
            queueItemResults={queueItemResults}
            queueSummary={queueSummary}
            onStopQueue={handleStopQueue}
            onClearQueueSummary={() => {
              setQueueItemResults([]);
              setQueueSummary(null);
            }}
            onRetryFailed={handleRetryFailedQueue}
            onJumpToIntegrityHub={() => setActiveTab('cleanup')}
            onIntegrityAlert={(summary: PostBackupIntegritySummary) => {
              if (summary.needsAttention) {
                showToast(summary.headline);
              }
            }}
          />
        )}

        {activeTab === 'scheduler' && (
          <TaskScheduler
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
            language={language}
          />
        )}

        {activeTab === 'cleanup' && <AutoCleanup currentJob={currentJob} language={language} uiMode={uiMode} />}

        {activeTab === 'help_license' && <HelpAndLicense language={language} />}
      </main>

      {/* Easy Backup Wizard Modal Overlay */}
      <EasyBackupWizardModal
        isOpen={isEasyWizardOpen}
        onClose={() => setIsEasyWizardOpen(false)}
        currentJob={currentJob}
        setCurrentJob={setCurrentJob}
        language={language}
        onStartJob={handleStartJobFromDesigner}
        onOpenScheduler={() => setActiveTab('scheduler')}
      />

      {/* Footer */}
      <footer className="border-t border-slate-800/60 py-4 text-xs text-slate-400 bg-slate-900/40">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-300">RoboBackup Studio &copy; {new Date().getFullYear()}</span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <span className="text-slate-400">{t(language, 'footer.developer')}: <strong className="text-slate-300 font-medium">AhBiYout</strong></span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <a 
              href="https://github.com/AhBiYout-all/robobackup-studio" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-blue-400 hover:text-blue-300 transition-colors inline-flex items-center gap-1 hover:underline"
            >
              <span>{t(language, 'footer.github')}</span>
            </a>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <a 
              href="https://ahbiyoutvibe.blogspot.com/" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-blue-400 hover:text-blue-300 transition-colors inline-flex items-center gap-1 hover:underline"
            >
              <span>{t(language, 'footer.blog')}</span>
            </a>
          </div>
          <div className="flex items-center space-x-3 shrink-0">
            <span className="font-mono text-xs text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-md border border-slate-700/60 font-semibold">v2.28.5</span>
          </div>
        </div>
      </footer>

      {/* Global In-App Toast Banner */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-emerald-950/95 border border-emerald-500/60 text-emerald-100 text-xs font-semibold shadow-2xl flex items-center space-x-3 backdrop-blur-md animate-fadeIn">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-300 hover:text-white font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

    </div>
  );
}
