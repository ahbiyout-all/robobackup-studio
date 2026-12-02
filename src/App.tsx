import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { JobDesigner } from './components/JobDesigner';
import { LiveRunner } from './components/LiveRunner';
import { TaskScheduler } from './components/TaskScheduler';
import { AutoCleanup } from './components/AutoCleanup';
import { CoreDllStudio } from './components/CoreDllStudio';
import { PerformanceAnalytics } from './components/PerformanceAnalytics';
import { HelpAndLicense } from './components/HelpAndLicense';
import { EasyBackupWizardModal } from './components/EasyBackupWizardModal';
import { BackupJob } from './types';
import { DEFAULT_FLAGS } from './utils/robocopy';
import { getDefaultRunHistory } from './utils/telemetryHelper';
import { THEMES, ThemeId } from './themes';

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
    runHistory: getDefaultRunHistory(),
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
    nasAuth: job.nasAuth
      ? {
          ...job.nasAuth,
          password: '',
        }
      : undefined,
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

function loadInitialJobState(autoSaveEnabled: boolean): { job: BackupJob; savedAtLabel: string | null } {
  const baseJob = createDefaultJob();
  if (!autoSaveEnabled) {
    return { job: baseJob, savedAtLabel: null };
  }
  try {
    const raw = localStorage.getItem(AUTO_SAVE_PROFILE_KEY);
    if (!raw) return { job: baseJob, savedAtLabel: null };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { job: baseJob, savedAtLabel: null };
    }
    const hydratedJob: BackupJob = {
      ...baseJob,
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : baseJob.id,
      name: typeof parsed.name === 'string' && parsed.name ? parsed.name : baseJob.name,
      description: typeof parsed.description === 'string' ? parsed.description : baseJob.description,
      sourcePath: typeof parsed.sourcePath === 'string' ? parsed.sourcePath : baseJob.sourcePath,
      targetPath: typeof parsed.targetPath === 'string' ? parsed.targetPath : baseJob.targetPath,
      flags: {
        ...DEFAULT_FLAGS,
        ...(parsed.flags && typeof parsed.flags === 'object' ? parsed.flags : {}),
      },
      schedule: {
        ...baseJob.schedule,
        ...(parsed.schedule && typeof parsed.schedule === 'object' ? parsed.schedule : {}),
      },
      nasAuth: parsed.nasAuth && typeof parsed.nasAuth === 'object' ? parsed.nasAuth : baseJob.nasAuth,
    };
    let savedAtLabel: string | null = null;
    if (typeof parsed.savedAt === 'string') {
      const dt = new Date(parsed.savedAt);
      if (!Number.isNaN(dt.getTime())) {
        savedAtLabel = formatSavedTime(dt);
      }
    }
    return { job: hydratedJob, savedAtLabel };
  } catch {
    return { job: baseJob, savedAtLabel: null };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('designer');
  const [isEasyWizardOpen, setIsEasyWizardOpen] = useState<boolean>(false);

  // Persistent Auto-Save Toggle & Initial Profile Hydration
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => loadAutoSaveSetting());
  const initialHydration = useMemo(() => loadInitialJobState(loadAutoSaveSetting()), []);

  // Multi-Theme State (13 Themes: 9 Dark + 4 Light)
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

  // Sync data-theme and dark/light classes on <html>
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

  // Main Active Backup Job State
  const [currentJob, setCurrentJob] = useState<BackupJob>(initialHydration.job);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(initialHydration.savedAtLabel);
  const [isAutoSaveDirty, setIsAutoSaveDirty] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const latestJobRef = useRef<BackupJob>(currentJob);
  latestJobRef.current = currentJob;
  const hasPendingAutoSaveRef = useRef<boolean>(false);
  const isInitialMountRef = useRef<boolean>(true);

  const persistProfileNow = useCallback((jobToSave: BackupJob) => {
    try {
      const payload = {
        ...serializeProfileCore(jobToSave),
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(AUTO_SAVE_PROFILE_KEY, JSON.stringify(payload));
      hasPendingAutoSaveRef.current = false;
      setIsAutoSaveDirty(false);
      setLastAutoSavedAt(formatSavedTime(new Date()));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleToggleAutoSave = useCallback(
    (enabled: boolean) => {
      setAutoSaveEnabled(enabled);
      try {
        localStorage.setItem(AUTO_SAVE_ENABLED_KEY, enabled ? 'true' : 'false');
      } catch {
        // ignore
      }
      if (enabled) {
        persistProfileNow(latestJobRef.current);
      } else {
        hasPendingAutoSaveRef.current = false;
        setIsAutoSaveDirty(false);
      }
    },
    [persistProfileNow]
  );

  // Track profile modifications and save after short debounce when Auto-save is enabled
  const profileFingerprint = useMemo(
    () => JSON.stringify(serializeProfileCore(currentJob)),
    [currentJob]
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
      persistProfileNow(latestJobRef.current);
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(debounceTimer);
  }, [profileFingerprint, autoSaveEnabled, persistProfileNow]);

  // Periodic background auto-save interval (ensures periodic localStorage sync during continuous edits)
  useEffect(() => {
    if (!autoSaveEnabled) return;

    const intervalId = window.setInterval(() => {
      if (hasPendingAutoSaveRef.current) {
        persistProfileNow(latestJobRef.current);
      }
    }, AUTO_SAVE_INTERVAL_MS);

    const handleBeforeUnload = () => {
      if (hasPendingAutoSaveRef.current) {
        persistProfileNow(latestJobRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [autoSaveEnabled, persistProfileNow]);

  const handleStartJobFromDesigner = () => {
    setActiveTab('runner');
  };

  const handleSaveJob = () => {
    const saved = persistProfileNow(currentJob);
    setToastMessage(
      saved
        ? '백업 프로필 설정이 localStorage에 저장되었습니다!'
        : '브라우저 저장소에 접근할 수 없어 설정을 저장하지 못했습니다.'
    );
    setTimeout(() => setToastMessage(null), 3500);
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
          />
        )}

        {activeTab === 'runner' && (
          <LiveRunner
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
          />
        )}

        {activeTab === 'analytics' && (
          <PerformanceAnalytics
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
          />
        )}

        {activeTab === 'scheduler' && (
          <TaskScheduler
            currentJob={currentJob}
            setCurrentJob={setCurrentJob}
          />
        )}

        {activeTab === 'cleanup' && <AutoCleanup currentJob={currentJob} />}

        {activeTab === 'core_dlls' && (
          <CoreDllStudio 
            currentJob={currentJob} 
            setCurrentJob={setCurrentJob} 
          />
        )}

        {activeTab === 'help_license' && <HelpAndLicense />}
      </main>

      {/* Easy Backup Wizard Modal Overlay */}
      <EasyBackupWizardModal
        isOpen={isEasyWizardOpen}
        onClose={() => setIsEasyWizardOpen(false)}
        currentJob={currentJob}
        setCurrentJob={setCurrentJob}
        onStartJob={handleStartJobFromDesigner}
        onOpenScheduler={() => setActiveTab('scheduler')}
      />

      {/* Footer */}
      <footer className="border-t border-slate-800/60 py-4 text-xs text-slate-400 bg-slate-900/40">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-300">RoboBackup Studio &copy; {new Date().getFullYear()}</span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <span className="text-slate-400">개발자: <strong className="text-slate-300 font-medium">AhBiYout</strong></span>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <a 
              href="https://github.com/AhBiYout-all/robobackup-studio" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-blue-400 hover:text-blue-300 transition-colors inline-flex items-center gap-1 hover:underline"
            >
              <span>GitHub 저장소</span>
            </a>
            <span className="text-slate-600 hidden sm:inline">•</span>
            <a 
              href="https://ahbiyoutvibe.blogspot.com/" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-blue-400 hover:text-blue-300 transition-colors inline-flex items-center gap-1 hover:underline"
            >
              <span>공식블로그</span>
            </a>
          </div>
          <div className="flex items-center space-x-3 shrink-0">
            <span className="font-mono text-xs text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-md border border-slate-700/60 font-semibold">v2.20.10</span>
          </div>
        </div>
      </footer>

      {/* Global In-App Toast Banner (iFrame-safe replacement for window.alert) */}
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

