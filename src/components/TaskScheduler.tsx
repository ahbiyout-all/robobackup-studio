import React, { useState, useEffect } from 'react';
import { 
  Calendar, 
  Clock, 
  ShieldAlert, 
  Copy, 
  Check, 
  Code, 
  CheckCircle, 
  Play, 
  Plus, 
  Trash2, 
  FileCode2,
  Bell,
  Download,
  Terminal,
  Sparkles,
  Folder,
  ArrowLeftRight,
  HardDrive,
  AlertTriangle,
  List,
  Search,
  RefreshCw,
  Sliders,
  ExternalLink,
  ChevronRight,
  CheckCircle2,
  Info
} from 'lucide-react';
import { BackupJob, ScheduleConfig, RegisteredTaskItem } from '../types';
import { AppLanguage } from '../utils/i18n';
import { generateSchtasksCommand, generateTaskSchedulerXml, buildRobocopyCommand, calculateNextScheduleRun, resolveScheduleTaskName, escapeBatchEcho, escapeBatchCommandLine, validateBackupPaths } from '../utils/robocopy';
import {
  AUTOMATION_POLICY_STORAGE_KEY,
  GLOBAL_POLICY_CHANGED_EVENT,
  GlobalAutomationPolicy,
  loadGlobalAutomationPolicy,
  resolveScheduledTaskAction,
  saveGlobalAutomationPolicy,
  splitCommandLineForTaskXml,
} from '../utils/operationsHub';

interface TaskSchedulerProps {
  currentJob: BackupJob;
  setCurrentJob: React.Dispatch<React.SetStateAction<BackupJob>>;
  language?: AppLanguage;
}

const getSampleRegisteredTasks = (isEn: boolean): RegisteredTaskItem[] => [
  {
    id: 'task_daily_sync',
    taskName: 'RoboBackup_DailySync',
    displayName: isEn ? 'Daily Docs & Projects Incremental Backup' : '일일 문서 & 프로젝트 증분 백업',
    sourcePath: 'D:\\Projects\\Workspace',
    targetPath: 'E:\\BackupStore\\DailyProjects',
    frequency: 'daily',
    timeInfo: isEn ? 'Daily 03:00' : '매일 03:00',
    status: 'Ready',
    nextRunTime: isEn ? 'Tomorrow 03:00:00 (Pending)' : '내일 03:00:00 (대기 중)',
    lastRunTime: isEn ? 'Today 03:00:15' : '오늘 03:00:15',
    lastResult: isEn ? '0 (Success - 42 files copied)' : '0 (성공 - 42개 파일 복사됨)',
    runWithHighestPrivileges: true,
    commandSummary: 'robocopy "D:\\Projects\\Workspace" "E:\\BackupStore\\DailyProjects" /MIR /MT:16 /R:2 /W:3 /NP',
    description: isEn
      ? 'High-speed incremental sync of changed project sources and documents to a local backup drive at 3:00 AM daily.'
      : '매일 새벽 3시에 변경된 프로젝트 소스 및 문서를 로컬 백업 드라이브로 고속 증분 동기화합니다.',
    createdAt: '2026-09-01 10:00',
  },
  {
    id: 'task_weekly_mirror',
    taskName: 'RoboBackup_WeeklyFullMirror',
    displayName: isEn ? 'Weekly NAS Mega Mirror Backup' : '주간 NAS 메가 미러링 백업',
    sourcePath: 'D:\\Database_Data',
    targetPath: '\\\\NAS-SERVER\\MainBackup\\DB_Weekly',
    frequency: 'weekly',
    timeInfo: isEn ? 'Every Sun 04:00' : '매주 일요일 04:00',
    status: 'Ready',
    nextRunTime: isEn ? 'This Sunday 04:00:00' : '이번 주 일요일 04:00:00',
    lastRunTime: isEn ? 'Last Sunday 04:12:40' : '지난 주 일요일 04:12:40',
    lastResult: isEn ? '0 (Success - Verified Mirror Complete)' : '0 (성공 - 무결성 보장 미러링 완료)',
    runWithHighestPrivileges: true,
    commandSummary: 'robocopy "D:\\Database_Data" "\\\\NAS-SERVER\\MainBackup\\DB_Weekly" /MIR /FFT /MT:32 /ZB /R:3 /W:5',
    description: isEn
      ? 'Full mirror of large databases to remote NAS share every Sunday at 4:00 AM.'
      : '매주 일요일 새벽 4시 대용량 데이터베이스를 원격 NAS 공유 폴더로 전체 미러링합니다.',
    createdAt: '2026-09-02 15:30',
  }
];

export const TaskScheduler: React.FC<TaskSchedulerProps> = ({ currentJob, setCurrentJob, language = 'ko' }) => {
  const isEn = language === 'en';
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedXml, setCopiedXml] = useState(false);
  const [activeTab, setActiveTab] = useState<'schtasks' | 'xml' | 'bat'>('schtasks');
  const [statusNotification, setStatusNotification] = useState<string | null>(null);

  // Real-Time Folder Watch (RoboSyncWatch, v2.27.4)
  const [watchFolderPath, setWatchFolderPath] = useState(currentJob.sourcePath || 'C:\\Users\\Public\\Documents');
  const [watchDebounceSec, setWatchDebounceSec] = useState(5);
  const [isWatchRunning, setIsWatchRunning] = useState(false);
  const [watchLogs, setWatchLogs] = useState<string[]>([]);
  const lastSyncedSourceRef = React.useRef<string>(currentJob.sourcePath || '');
  const runDemoTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const [globalPolicy, setGlobalPolicy] = useState<GlobalAutomationPolicy>(() =>
    loadGlobalAutomationPolicy()
  );

  // System Tray & Background Notification States (persisted via GlobalAutomationPolicy)
  const isMinimizeToTrayEnabled = globalPolicy.isMinimizeToTrayEnabled;
  const isTrayNotificationEnabled = globalPolicy.isTrayNotificationEnabled;
  const isBackupTriggerNotifyEnabled = globalPolicy.isBackupTriggerNotifyEnabled;
  const isBackupCompleteNotifyEnabled = globalPolicy.isBackupCompleteNotifyEnabled;
  const isScheduledBackupNotifyEnabled = globalPolicy.isScheduledBackupNotifyEnabled;

  useEffect(() => {
    const nextSource = currentJob.sourcePath || '';
    if (nextSource && nextSource !== lastSyncedSourceRef.current && !isWatchRunning) {
      setWatchFolderPath(nextSource);
    }
    lastSyncedSourceRef.current = nextSource;
  }, [currentJob.sourcePath, isWatchRunning]);

  useEffect(() => {
    return () => {
      if (runDemoTimeoutRef.current) {
        clearTimeout(runDemoTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const syncPolicy = () => setGlobalPolicy(loadGlobalAutomationPolicy());
    const onStorage = (e: StorageEvent) => {
      if (e.key === AUTOMATION_POLICY_STORAGE_KEY) syncPolicy();
    };
    window.addEventListener(GLOBAL_POLICY_CHANGED_EVENT, syncPolicy);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(GLOBAL_POLICY_CHANGED_EVENT, syncPolicy);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateGlobalPolicy = (patch: Partial<GlobalAutomationPolicy>) => {
    const saved = saveGlobalAutomationPolicy({ ...globalPolicy, ...patch });
    setGlobalPolicy(saved);
  };

  const setIsMinimizeToTrayEnabled = (val: boolean) => updateGlobalPolicy({ isMinimizeToTrayEnabled: val });
  const setIsTrayNotificationEnabled = (val: boolean) => updateGlobalPolicy({ isTrayNotificationEnabled: val });
  const setIsBackupTriggerNotifyEnabled = (val: boolean) => updateGlobalPolicy({ isBackupTriggerNotifyEnabled: val });
  const setIsBackupCompleteNotifyEnabled = (val: boolean) => updateGlobalPolicy({ isBackupCompleteNotifyEnabled: val });
  const setIsScheduledBackupNotifyEnabled = (val: boolean) => updateGlobalPolicy({ isScheduledBackupNotifyEnabled: val });

  // Registered Tasks List & Selection States (Starts empty; only user registered tasks)
  const [registeredTasks, setRegisteredTasks] = useState<RegisteredTaskItem[]>(() => {
    try {
      const saved = localStorage.getItem('robobackup_registered_tasks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [selectedTaskId, setSelectedTaskId] = useState<string>('');

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'ready' | 'running'>('all');

  // Save registered tasks to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('robobackup_registered_tasks', JSON.stringify(registeredTasks));
    } catch {
      // ignore
    }
  }, [registeredTasks]);

  // Keep selected ID valid
  useEffect(() => {
    if (registeredTasks.length > 0 && !registeredTasks.some(t => t.id === selectedTaskId)) {
      setSelectedTaskId(registeredTasks[0].id);
    } else if (registeredTasks.length === 0) {
      setSelectedTaskId('');
    }
  }, [registeredTasks, selectedTaskId]);

  const schedule = currentJob.schedule;

  const updateSchedule = (updates: Partial<ScheduleConfig>) => {
    setCurrentJob((prev) => ({
      ...prev,
      schedule: {
        ...prev.schedule,
        ...updates,
      },
    }));
  };

  const taskNameForPreview = resolveScheduleTaskName(currentJob);
  const resolvedAction = resolveScheduledTaskAction({
    exePath: 'C:\\Program Files\\RoboBackupStudio\\RoboBackupStudio.exe',
    exeExists: true,
    profileName: currentJob.name || 'Default Backup',
    fallbackBatPath: `%LOCALAPPDATA%\\RoboBackupStudio\\Tasks\\${taskNameForPreview}.bat`,
    policy: globalPolicy,
  });
  const schtasksCmd = generateSchtasksCommand(currentJob);
  const cliSchtasksCmd = (() => {
    const base = schtasksCmd;
    const escapedTr = resolvedAction.commandLine.replace(/"/g, '\\"');
    return base.replace(/\/tr\s+"(?:\\.|[^"])*"/i, () => `/tr "${escapedTr}"`);
  })();
  const xmlContent = generateTaskSchedulerXml(
    currentJob,
    splitCommandLineForTaskXml(resolvedAction.commandLine)
  );
  const robocopyCmd = buildRobocopyCommand(currentJob.sourcePath, currentJob.targetPath, currentJob.flags);

  const batchScriptContent = `@echo off
chcp 65001 >nul
:: ====================================================================
:: [RoboBackup Studio] Windows Task Scheduler Execution Batch
:: Job: ${(currentJob.name || '').replace(/[\r\n]+/g, ' ')}
:: Generated At: ${new Date().toLocaleString()}
:: ====================================================================
echo [INFO] Starting RoboBackup Task: ${escapeBatchEcho(currentJob.name)}
echo [INFO] Robocopy Source: ${escapeBatchEcho(currentJob.sourcePath)}
echo [INFO] Robocopy Target: ${escapeBatchEcho(currentJob.targetPath)}
echo.

${escapeBatchCommandLine(robocopyCmd)}

set RC_EXIT=%ERRORLEVEL%
echo.
echo [ROBOCOPY RESULT] Exit Code: %RC_EXIT%
if %RC_EXIT% GEQ 0 if %RC_EXIT% LEQ 7 (
  echo [SUCCESS] Backup completed successfully.
  exit /b 0
)
echo [ERROR] Robocopy encountered fatal errors.
exit /b %RC_EXIT%
`;

  const copySchtasks = () => {
    navigator.clipboard.writeText(cliSchtasksCmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const copyXml = () => {
    navigator.clipboard.writeText(xmlContent);
    setCopiedXml(true);
    setTimeout(() => setCopiedXml(false), 2000);
  };

  const downloadXmlFile = () => {
    const taskName = resolveScheduleTaskName(currentJob);
    const blob = new Blob([xmlContent], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${taskName}.xml`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotification(
      isEn
        ? `'${taskName}.xml' downloaded. You can import it via taskschd.msc.`
        : `'${taskName}.xml' 파일이 다운로드되었습니다. taskschd.msc 에서 가져오기 할 수 있습니다.`
    );
  };

  const downloadBatFile = () => {
    const taskName = resolveScheduleTaskName(currentJob);
    const blob = new Blob([batchScriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${taskName}_runner.bat`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotification(
      isEn
        ? `'${taskName}_runner.bat' batch script downloaded.`
        : `'${taskName}_runner.bat' 배치 스크립트가 다운로드되었습니다.`
    );
  };

  const nextRun = calculateNextScheduleRun(schedule);

  // Register or Update Task into list
  const handleRegisterTask = () => {
    const validation = validateBackupPaths(
      currentJob.sourcePath,
      currentJob.targetPath,
      isEn ? 'en' : 'ko'
    );
    if (!validation.isValid) {
      setStatusNotification(`⚠️ ${validation.message}`);
      return;
    }

    const taskName = resolveScheduleTaskName(currentJob);
    const existingIndex = registeredTasks.findIndex(t => t.taskName.toLowerCase() === taskName.toLowerCase());

    const freqText = schedule.frequency === 'daily' 
      ? (isEn ? `Daily ${schedule.dailyTime}` : `매일 ${schedule.dailyTime}`)
      : schedule.frequency === 'weekly' 
      ? (isEn
        ? `Weekly (${(schedule.weeklyDays && schedule.weeklyDays.length > 0 ? schedule.weeklyDays : ['Mon', 'Wed', 'Fri']).join(',')}) ${schedule.dailyTime}`
        : `매주 (${(schedule.weeklyDays && schedule.weeklyDays.length > 0 ? schedule.weeklyDays : ['Mon', 'Wed', 'Fri']).join(',')}) ${schedule.dailyTime}`)
      : schedule.frequency === 'hourly'
      ? (isEn ? `Hourly (starts ${schedule.dailyTime || '00:00'})` : `매시간 실행 (시작 ${schedule.dailyTime || '00:00'})`)
      : schedule.frequency === 'interval' 
      ? (isEn ? `Every ${schedule.intervalMinutes} min` : `${schedule.intervalMinutes}분 주기 반복`)
      : (isEn ? 'On Logon' : '로그인 시');

    const newTaskItem: RegisteredTaskItem = {
      id: existingIndex >= 0 ? registeredTasks[existingIndex].id : `task_${Date.now()}`,
      taskName,
      displayName: currentJob.name || (isEn ? 'Custom Scheduled Backup' : '사용자 정의 예약 백업'),
      sourcePath: currentJob.sourcePath.trim(),
      targetPath: currentJob.targetPath.trim(),
      frequency: schedule.frequency,
      timeInfo: freqText,
      status: 'Ready',
      nextRunTime: nextRun.nextRunStr,
      lastRunTime: isEn ? 'Just registered' : '방금 전 등록됨',
      lastResult: isEn ? '0 (Registered)' : '0 (신규 등록 완료)',
      runWithHighestPrivileges: schedule.runWithHighestPrivileges,
      commandSummary: robocopyCmd,
      description: currentJob.description || (isEn ? `${taskName} backup task` : `${taskName} 백업 작업`),
      createdAt: new Date().toLocaleDateString() + ' ' + new Date().toLocaleTimeString(),
    };

    if (existingIndex >= 0) {
      const updated = [...registeredTasks];
      updated[existingIndex] = newTaskItem;
      setRegisteredTasks(updated);
    } else {
      setRegisteredTasks(prev => [newTaskItem, ...prev]);
    }

    setSelectedTaskId(newTaskItem.id);
    setStatusNotification(
      isEn
        ? `[Web Preview] Added '${taskName}' to preview list. Actual Windows Task Scheduler (schtasks.exe) registration runs in the WPF desktop app (.exe).`
        : `[웹 레이아웃 미리보기] '${taskName}' 항목이 화면 목록에 추가되었습니다. 실제 Windows 작업 스케줄러(schtasks.exe) 등록은 WPF 데스크탑 앱(.exe)에서 수행됩니다.`
    );
  };

  // Run Selected Task Immediately (UI Preview Demo)
  const handleRunTaskNow = (task: RegisteredTaskItem) => {
    setStatusNotification(
      isEn
        ? `[Web Preview] Simulated run status demo for '${task.taskName}'. Actual /run execution runs only in the Windows WPF app (.exe).`
        : `[웹 레이아웃 미리보기] '${task.taskName}' 실행 상태 표시 데모입니다. 실제 /run 명령은 Windows WPF 앱(.exe)에서만 실행됩니다.`
    );
    
    // UI preview status demo only (no real OS execution in browser)
    const isSuccess = Math.random() > 0.15;

    setRegisteredTasks(prev => prev.map(t => {
      if (t.id === task.id) {
        return {
          ...t,
          status: 'Running',
          lastRunTime: new Date().toLocaleTimeString(),
          lastResult: isEn ? 'Preview running...' : '미리보기 실행 중...',
          hasError: false
        };
      }
      return t;
    }));

    if (runDemoTimeoutRef.current) {
      clearTimeout(runDemoTimeoutRef.current);
    }
    runDemoTimeoutRef.current = setTimeout(() => {
      runDemoTimeoutRef.current = null;
      setRegisteredTasks(prev => prev.map(t => {
        if (t.id === task.id) {
          return { 
            ...t, 
            status: 'Ready',
            lastResult: isSuccess
              ? (isEn ? 'Demo 0 (Completed sample)' : '데모 0 (정상 완료 예시)')
              : (isEn ? 'Demo 1 (Error sample)' : '데모 1 (오류 표시 예시)'),
            hasError: !isSuccess
          };
        }
        return t;
      }));
      
      if (!isSuccess) {
        setStatusNotification(
          isEn
            ? `[Web Preview] Error badge sample: '${task.taskName}' (not a real OS execution)`
            : `[웹 레이아웃 미리보기] 오류 배지 표시 예시: '${task.taskName}' (실제 실행 아님)`
        );
      }
    }, 4000);
  };

  // Delete Task
  const handleDeleteTask = (taskId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const target = registeredTasks.find(t => t.id === taskId);
    if (!target) return;

    const remaining = registeredTasks.filter(t => t.id !== taskId);
    setRegisteredTasks(remaining);
    if (selectedTaskId === taskId && remaining.length > 0) {
      setSelectedTaskId(remaining[0].id);
    }
    setStatusNotification(
      isEn
        ? `'${target.taskName}' removed from scheduled task list.`
        : `'${target.taskName}' 스케줄 작업이 Windows 작업 스케줄러에서 안전하게 삭제되었습니다.`
    );
  };

  // Load Task to Job Designer
  const handleLoadTaskToDesigner = (task: RegisteredTaskItem) => {
    setCurrentJob(prev => ({
      ...prev,
      name: task.displayName,
      sourcePath: task.sourcePath,
      targetPath: task.targetPath,
      schedule: {
        ...prev.schedule,
        taskName: task.taskName,
        frequency: task.frequency,
      }
    }));
    setStatusNotification(
      isEn
        ? `Source/target paths and schedule settings from '${task.displayName}' synced to the active profile.`
        : `'${task.displayName}'의 원본/대상 경로 및 스케줄러 설정이 현재 백업 프로필로 동기화되었습니다.`
    );
  };

  // Filter registered tasks
  const filteredTasks = registeredTasks.filter(t => {
    const matchesSearch = t.taskName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          t.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          t.sourcePath.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          t.targetPath.toLowerCase().includes(searchTerm.toLowerCase());
    if (filterStatus === 'ready') return matchesSearch && t.status === 'Ready';
    if (filterStatus === 'running') return matchesSearch && t.status === 'Running';
    return matchesSearch;
  });

  const selectedTask = registeredTasks.find(t => t.id === selectedTaskId) || registeredTasks[0] || null;

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 text-white shadow-xl">
        <div className="flex items-center space-x-3 mb-2">
          <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {isEn ? 'Windows Scheduled Backup & Task Scheduler Center' : 'Windows 예약 백업 & 작업 스케줄러 관리 센터'}
            </h1>
            <p className="text-slate-300 text-sm">
              {isEn
                ? 'Inspect all backup tasks registered in Windows Task Scheduler (schtasks.exe), control execution, and automate unattended backups.'
                : 'Windows 작업 스케줄러(schtasks.exe)에 등록된 모든 백업 작업을 리스트로 조회하고 상세 제어 및 무인 자동 백업을 구동합니다.'}
            </p>
          </div>
        </div>
      </div>

      {/* Background Execution, Real-Time Folder Watch (RoboSyncWatch) & System Tray Card (v2.27.4) */}
      <div className="p-6 rounded-2xl bg-slate-900/90 border border-blue-500/40 shadow-xl space-y-4">
        <div className="p-4 rounded-xl bg-slate-950/80 border border-emerald-500/35 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <div className="flex items-center space-x-2">
                <RefreshCw className={`w-4 h-4 text-emerald-400 ${isWatchRunning ? 'animate-spin' : ''}`} />
                <span className="font-bold text-sm text-emerald-300">
                  {isEn
                    ? '👁️ Real-Time Folder Watch & Auto Sync (RoboSyncWatch)'
                    : '👁️ 실시간 폴더 변경 감시 & 자동 동기화 (RoboSyncWatch)'}
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                  isWatchRunning
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}>
                  {isWatchRunning
                    ? (isEn ? '🟢 Watching' : '🟢 감시 가동 중')
                    : (isEn ? '⚪ Idle' : '⚪ 대기 중')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {isEn
                  ? 'Uses a 64KB FileSystemWatcher buffer and debounce queue to filter temp files (~$, .tmp) and trigger a safe single Robocopy session.'
                  : 'FileSystemWatcher 64KB 버퍼와 디바운스(Quiet Period) 큐로 임시파일(~$, .tmp) 노이즈를 걸러내고 변경 완료 후 안전하게 단일 Robocopy 세션을 실행합니다.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !isWatchRunning;
                  setIsWatchRunning(next);
                  const stamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR', { hour12: false });
                  setWatchLogs((prev) => [
                    `[${stamp}] ${next
                      ? (isEn ? `Watch started: ${watchFolderPath} (debounce ${watchDebounceSec}s)` : `감시 시작: ${watchFolderPath} (유예 ${watchDebounceSec}초)`)
                      : (isEn ? 'Watch stopped' : '감시 중지됨')}`,
                    ...prev.slice(0, 19),
                  ]);
                  setStatusNotification(
                    next
                      ? (isEn
                        ? `👁️ RoboSyncWatch real-time watch started (${watchFolderPath}, debounce ${watchDebounceSec}s)`
                        : `👁️ RoboSyncWatch 실시간 감시 시작 (${watchFolderPath}, 디바운스 ${watchDebounceSec}s)`)
                      : (isEn
                        ? '⏹️ RoboSyncWatch real-time watch stopped.'
                        : '⏹️ RoboSyncWatch 실시간 감시가 중지되었습니다.')
                  );
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  isWatchRunning
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {isWatchRunning
                  ? (isEn ? '⏹️ Stop Watch' : '⏹️ 감시 중지')
                  : (isEn ? '▶️ Start Real-Time Watch' : '▶️ 실시간 감시 시작')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-400">
                {isEn ? 'Watched Source Folder' : '감시 대상 원본 폴더'}
              </label>
              <input
                type="text"
                value={watchFolderPath}
                onChange={(e) => setWatchFolderPath(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400">
                {isEn ? 'Debounce Quiet Period (1–60s)' : '디바운스 유예 시간 (1~60초)'}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={watchDebounceSec}
                onChange={(e) => setWatchDebounceSec(Math.min(60, Math.max(1, Number(e.target.value) || 5)))}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-emerald-300 font-mono text-xs"
              />
            </div>
          </div>

          {watchLogs.length > 0 && (
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 font-mono text-[11px] text-emerald-300 space-y-0.5 max-h-24 overflow-y-auto">
              {watchLogs.map((log, i) => (
                <div key={i}>{log}</div>
              ))}
            </div>
          )}
        </div>

        {/* System Tray Background Execution & Balloon Notification Control Card (v2.17.0) */}
        <div className="p-4 rounded-xl bg-slate-950/80 border border-blue-500/30 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-sm text-blue-400 flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-blue-400" />
                  <span>
                    {isEn
                      ? '🛡️ System Tray Background Execution & Notifications'
                      : '🛡️ 시스템 트레이 백그라운드 구동 & 알림 설정'}
                  </span>
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/30">
                  {isEn ? 'v2.17.0+' : 'v2.17.0 신규'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isEn
                  ? 'Keep the app running in the Windows system tray when minimized or closed, and show bottom-right balloon tooltips when scheduled backups start or complete.'
                  : '창을 닫거나 최소화하더라도 백그라운드 트레이 영역에서 애플리케이션이 계속 가동하며, 예약 백업 시작/완료 시 우측 하단 풍선 알림(Balloon Tooltip)을 전송합니다.'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setStatusNotification(
                    isEn
                      ? '🔔 [RoboBackup Studio] System Tray Test Alert: Tray engine and balloon notifications are active.'
                      : '🔔 [RoboBackup Studio] 시스템 트레이 테스트 알림: 트레이 알림 엔진 및 풍선 알림이 정상 가동 중입니다.'
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-950/50 transition flex items-center gap-1 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isEn ? 'Test Tray Alert' : '트레이 알림 테스트'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isMinimizeToTrayEnabled}
                onChange={(e) => setIsMinimizeToTrayEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-200 font-medium">
                {isEn ? 'Hide to tray on close / minimize' : '창 닫기/최소화 시 트레이로 숨김 구동'}
              </span>
            </label>

            <label className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isTrayNotificationEnabled}
                onChange={(e) => setIsTrayNotificationEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-200 font-medium">
                {isEn ? 'Enable system tray balloon alerts' : '시스템 트레이 풍선 알림 전체 활성화'}
              </span>
            </label>

            <label className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isBackupTriggerNotifyEnabled}
                onChange={(e) => setIsBackupTriggerNotifyEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-200 font-medium">
                {isEn ? 'Notify on backup start ([Started])' : '백업 시작 시 알림 받기 ([백업 시작])'}
              </span>
            </label>

            <label className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isBackupCompleteNotifyEnabled}
                onChange={(e) => setIsBackupCompleteNotifyEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-200 font-medium">
                {isEn ? 'Notify on completion / result' : '백업 완료/결과 알림 받기 ([백업 완료])'}
              </span>
            </label>

            <label
              title={isEn ? 'Applies when the desktop tray host handles scheduled runs. Headless schtasks CLI runs use logs and webhooks (no tray icon).' : '트레이 호스트를 통한 예약 실행 시 표시됩니다. Windows 작업 스케줄러의 무인 CLI 실행은 트레이 대신 로그와 웹훅 알림을 사용합니다.'}
              className="flex items-center space-x-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={isScheduledBackupNotifyEnabled}
                onChange={(e) => setIsScheduledBackupNotifyEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-950 border-slate-700"
              />
              <span className="text-slate-200 font-medium">
                {isEn ? 'Notify on scheduled tray runs (CLI uses logs/webhooks)' : '예약 백업 트레이 알림 (무인 CLI는 로그/웹훅 사용)'}
              </span>
            </label>
          </div>
        </div>

        {/* Status Notification Banner */}
        {statusNotification && (
          <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-800/80 text-xs text-blue-200 flex items-center justify-between animate-fadeIn">
            <span className="flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 text-blue-400" />
              <span>{statusNotification}</span>
            </span>
            <button onClick={() => setStatusNotification(null)} className="text-slate-400 hover:text-white">✕</button>
          </div>
        )}

        {/* Real-time Task Error Alert Banner (v2.17.8) */}
        {registeredTasks.some(t => t.hasError) && (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-100 flex flex-col md:flex-row items-center justify-between gap-4 animate-pulse">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <p className="font-bold text-sm">
                  {isEn ? '⚠️ Scheduled Backup Task Error Detected' : '⚠️ 스케줄 백업 작업 오류 감지'}
                </p>
                <p className="text-xs text-rose-300/80">
                  {isEn
                    ? 'One or more scheduled backup tasks terminated abnormally or failed to start. Check the logs.'
                    : '일부 예약된 백업 작업이 비정상 종료되었거나 시작되지 못했습니다. 로그를 확인하세요.'}
                </p>
              </div>
            </div>
            <button 
              onClick={() => {
                setRegisteredTasks(prev => prev.map(t => ({ ...t, hasError: false })));
                setStatusNotification(isEn ? 'Cleared all error alerts.' : '모든 오류 알림을 일시적으로 무시 처리했습니다.');
              }}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              {isEn ? 'Dismiss All Alerts' : '알림 모두 지우기'}
            </button>
          </div>
        )}

      </div>

      {/* STEP 1: Backup Path Configuration Card */}
      <div className="p-6 rounded-2xl bg-slate-900 border-2 border-indigo-500/40 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <Folder className="w-5 h-5 text-indigo-400" />
            <h3 className="font-bold text-slate-100 text-base">
              {isEn ? '📂 Step 1: Backup Source & Target Paths' : '📂 1단계: 백업 원본(Source) 및 대상(Target) 위치 지정'}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              {isEn ? 'Required' : '필수 확인'}
            </span>
          </div>
          <button
            onClick={() => {
              setCurrentJob(prev => ({
                ...prev,
                sourcePath: prev.targetPath,
                targetPath: prev.sourcePath,
              }));
            }}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-colors border border-slate-700 self-start sm:self-auto"
            title={isEn ? 'Swap Source and Target paths' : '원본과 대상 경로 위치 맞교환'}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-400" />
            <span>{isEn ? 'Swap Paths' : '경로 맞교환'}</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          {isEn
            ? '💡 Synced live with the [Job Designer] tab. You can enter or adjust source and target folders directly before registering the task.'
            : '💡 안내: 첫 번째 탭 [🎯 백업 프로필 설계]의 원본/대상 경로와 100% 실시간 연동됩니다. 스케줄러 등록 전 여기서 직접 경로를 입력하거나 수정할 수 있습니다.'}
        </p>

        {(!currentJob.sourcePath.trim() || !currentJob.targetPath.trim()) && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200 flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {isEn
                ? '⚠️ Please specify both Source and Target folders before registering in Task Scheduler.'
                : '⚠️ 스케줄러에 등록하기 전에 반드시 백업할 원본 폴더와 백업본이 저장될 대상 폴더를 입력해야 합니다.'}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Source Path */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-200 flex items-center space-x-1.5">
                <span className="text-blue-400 font-bold">📁</span>
                <span>{isEn ? 'Source Folder (Source Path)' : '백업 원본 폴더 (Source Path)'}</span>
              </label>
              <span className="text-[11px] text-slate-500">{isEn ? 'Data folder to back up' : '복사해올 데이터 폴더'}</span>
            </div>
            <input
              type="text"
              value={currentJob.sourcePath}
              onChange={(e) => setCurrentJob(prev => ({ ...prev, sourcePath: e.target.value }))}
              placeholder={isEn ? 'e.g. D:\\MyDocuments or \\\\NAS\\Data' : '예: D:\\MyDocuments 또는 \\\\NAS\\Data'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-blue-300 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Target Path */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-200 flex items-center space-x-1.5">
                <span className="text-emerald-400 font-bold">💾</span>
                <span>{isEn ? 'Target Storage (Target Path)' : '백업 대상 저장소 (Target Path)'}</span>
              </label>
              <span className="text-[11px] text-slate-500">{isEn ? 'Destination folder for backups' : '백업 저장될 목적지 폴더'}</span>
            </div>
            <input
              type="text"
              value={currentJob.targetPath}
              onChange={(e) => setCurrentJob(prev => ({ ...prev, targetPath: e.target.value }))}
              placeholder={isEn ? 'e.g. E:\\Backup or \\\\NAS\\BackupStore' : '예: E:\\Backup 또는 \\\\NAS\\BackupStore'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Real-time Command Preview Strip */}
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs font-mono">
          <div className="flex items-center space-x-2 overflow-hidden text-slate-400 truncate mr-3">
            <span className="text-indigo-400 font-bold shrink-0">Command:</span>
            <span className="truncate text-indigo-200">{robocopyCmd}</span>
          </div>
          <span className="text-[10px] text-slate-500 shrink-0 font-sans">
            {isEn ? 'Live Robocopy Command Sync' : '실시간 Robocopy 명령 연동'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Schedule Controls Form */}
        <div className="lg:col-span-1 p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5">
          
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <span className="font-bold text-slate-100 flex items-center space-x-2">
              <Clock className="w-4 h-4 text-indigo-400" />
              <span>{isEn ? 'Step 2: Schedule & Frequency' : '2단계: 예약 주기 및 시간 설정'}</span>
            </span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={schedule.enabled}
                onChange={(e) => updateSchedule({ enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {/* Next Run Time Real Calculation Card */}
          <div className="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-800/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-indigo-300 font-semibold flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>{isEn ? 'Next Scheduled Run' : '다음 예약 실행 예정 일시'}</span>
              </span>
              <span className="text-indigo-400 font-bold font-mono">{nextRun.timeRemainingStr}</span>
            </div>
            <div className="text-sm font-bold text-white font-mono">
              {nextRun.nextRunStr}
            </div>
          </div>

          <div className="space-y-4">
            
            {/* Task Name Configuration */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1">
                  <span className="text-indigo-400 font-bold">🏷️</span>
                  <span>{isEn ? 'Task Name' : '스케줄러 작업 이름 (Task Name)'}</span>
                </label>
                <span className="text-[10px] text-slate-500">schtasks /tn</span>
              </div>
              <input
                type="text"
                value={schedule.taskName ?? ''}
                onChange={(e) => updateSchedule({ taskName: e.target.value })}
                placeholder={`${isEn ? 'e.g. ' : '예: '}${resolveScheduleTaskName({ ...currentJob, schedule: { ...schedule, taskName: '' } })}`}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-indigo-300 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Frequency Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                {isEn ? 'Run Frequency' : '실행 주기 선택'}
              </label>
              <select
                value={schedule.frequency}
                onChange={(e) => updateSchedule({ frequency: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="daily">{isEn ? 'Daily at fixed time (Daily)' : '매일 지정 시각 실행 (Daily)'}</option>
                <option value="weekly">{isEn ? 'Weekly on selected days (Weekly)' : '매주 특정 요일 실행 (Weekly)'}</option>
                <option value="hourly">{isEn ? 'Every hour (Hourly)' : '매시간 실행 (Hourly)'}</option>
                <option value="interval">{isEn ? 'Repeat every N minutes (Interval)' : '지정 분 주기 반복 (Interval)'}</option>
                <option value="logon">{isEn ? 'At user logon (On Logon)' : '윈도우 사용자 로그인 시 (On Logon)'}</option>
              </select>
            </div>

            {/* Daily / Weekly / Hourly Start Time */}
            {(schedule.frequency === 'daily' || schedule.frequency === 'weekly' || schedule.frequency === 'hourly') && (
              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                  {schedule.frequency === 'hourly'
                    ? (isEn ? 'Hourly Anchor Start Time' : '매시간 기준 시작 시각')
                    : (isEn ? 'Backup Start Time' : '백업 시작 시각')}
                </label>
                <input
                  type="time"
                  value={schedule.dailyTime}
                  onChange={(e) => updateSchedule({ dailyTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {/* Weekly Days Selector */}
            {schedule.frequency === 'weekly' && (
              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                  {isEn ? 'Select Days of Week (Multi-select)' : '실행 요일 선택 (다중 선택 가능)'}
                </label>
                <div className="grid grid-cols-7 gap-1">
                  {[
                    { key: 'Mon', label: isEn ? 'Mon' : '월' },
                    { key: 'Tue', label: isEn ? 'Tue' : '화' },
                    { key: 'Wed', label: isEn ? 'Wed' : '수' },
                    { key: 'Thu', label: isEn ? 'Thu' : '목' },
                    { key: 'Fri', label: isEn ? 'Fri' : '금' },
                    { key: 'Sat', label: isEn ? 'Sat' : '토' },
                    { key: 'Sun', label: isEn ? 'Sun' : '일' },
                  ].map((d) => {
                    const activeDays = schedule.weeklyDays && schedule.weeklyDays.length > 0 ? schedule.weeklyDays : ['Mon', 'Wed', 'Fri'];
                    const isSelected = activeDays.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => {
                          const nextDays = isSelected
                            ? activeDays.filter((x) => x !== d.key)
                            : [...activeDays, d.key];
                          if (nextDays.length > 0) {
                            updateSchedule({ weeklyDays: nextDays });
                          }
                        }}
                        className={`py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Hourly Info Banner */}
            {schedule.frequency === 'hourly' && (
              <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/30 text-xs text-indigo-200 flex items-center space-x-2">
                <Clock className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>
                  {isEn
                    ? <>Windows Task Scheduler (<code className="font-mono text-indigo-300">/sc HOURLY /mo 1</code>) runs backups every 60 minutes.</>
                    : <>매 1시간(60분) 간격으로 Windows 작업 스케줄러(<code className="font-mono text-indigo-300">/sc HOURLY /mo 1</code>)가 백업을 자동 실행합니다.</>}
                </span>
              </div>
            )}

            {/* Interval Minutes */}
            {schedule.frequency === 'interval' && (
              <div>
                <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                  {isEn ? 'Repeat Interval (Minutes)' : '반복 주기 (분)'}
                </label>
                <input
                  type="number"
                  min="5"
                  max="1440"
                  value={schedule.intervalMinutes}
                  onChange={(e) => updateSchedule({ intervalMinutes: parseInt(e.target.value) || 30 })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {/* Highest Admin Privileges */}
            <label 
              title={isEn ? 'Run with highest privileges (/RL HIGHEST): handles system files and bypasses UAC prompts.' : '최고 관리자 권한으로 실행 (Highest Privileges): 시스템 권한 파일 및 UAC 승인 우회 백업을 수행합니다.'}
              className="flex items-center justify-between p-3 rounded-xl bg-slate-800/40 hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <span className="text-xs font-semibold text-slate-200 flex items-center space-x-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                <span>{isEn ? 'Run with Highest Privileges (/RL HIGHEST)' : '최고 관리자 권한으로 실행 (/RL HIGHEST)'}</span>
              </span>
              <input
                type="checkbox"
                checked={schedule.runWithHighestPrivileges}
                onChange={(e) => updateSchedule({ runWithHighestPrivileges: e.target.checked })}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            {/* Execution Engine Mode Toggle (v2.27.4) */}
            <label className="flex items-start justify-between gap-2 p-3 rounded-xl bg-sky-950/35 border border-sky-500/35 hover:border-sky-400/60 cursor-pointer transition-colors">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-sky-200 flex items-center space-x-1.5">
                  <Terminal className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isEn ? 'Register as Headless CLI Mode (Default)' : '헤드리스 CLI 무인 모드로 등록 (기본)'}</span>
                </div>
                <p className="text-[10px] text-slate-400">
                  {resolvedAction.modeLabel} · {isEn ? 'Falls back to .bat if executable not found' : '실행 파일 미감지 시 .bat 폴백'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={globalPolicy.useHeadlessCliDefault}
                onChange={(e) => updateGlobalPolicy({ useHeadlessCliDefault: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded text-sky-500 focus:ring-sky-400"
              />
            </label>

            {/* Action Register Button */}
            <button
              onClick={handleRegisterTask}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center space-x-2 shadow-lg shadow-blue-900/30 transition-all cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              <span>{isEn ? '📅 Register to Task Scheduler' : '📅 작업 스케줄러에 등록하기'}</span>
            </button>

          </div>

        </div>

        {/* Generated Windows Task Scheduler CLI & XML Export */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center space-x-2">
              <button
                onClick={() => setActiveTab('schtasks')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'schtasks'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {isEn ? 'schtasks CLI' : 'schtasks CLI 명령'}
              </button>
              <button
                onClick={() => setActiveTab('xml')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'xml'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {isEn ? 'Task Scheduler XML' : 'Task Scheduler XML 규격'}
              </button>
              <button
                onClick={() => setActiveTab('bat')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'bat'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {isEn ? 'Runner Batch (.bat)' : '실행 배치 (.bat)'}
              </button>
            </div>

            <div className="flex items-center space-x-2">
              {activeTab === 'schtasks' && (
                <button
                  onClick={copySchtasks}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 text-xs font-semibold transition-colors"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCmd ? (isEn ? 'Copied!' : '복사 완료!') : (isEn ? 'Copy CLI' : 'CLI 복사')}</span>
                </button>
              )}
              {activeTab === 'xml' && (
                <>
                  <button
                    onClick={copyXml}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 text-xs font-semibold transition-colors"
                  >
                    {copiedXml ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedXml ? (isEn ? 'XML Copied!' : 'XML 복사 완료!') : (isEn ? 'Copy XML' : 'XML 복사')}</span>
                  </button>
                  <button
                    onClick={downloadXmlFile}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Download XML' : 'XML 파일 다운로드'}</span>
                  </button>
                </>
              )}
              {activeTab === 'bat' && (
                <button
                  onClick={downloadBatFile}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Download Batch (.bat)' : '배치 (.bat) 다운로드'}</span>
                </button>
              )}
            </div>
          </div>

          {activeTab === 'schtasks' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-400">
                  {isEn
                    ? 'Open Command Prompt (CMD) or PowerShell as Administrator and run the command below to register the scheduled task.'
                    : '윈도우 명령 프롬프트(CMD) 또는 PowerShell을 관리자 권한으로 열고 아래 명령어를 실행하면 예약 작업이 자동 등록됩니다.'}
                </p>
                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-300">
                  {resolvedAction.modeLabel}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-indigo-300 leading-relaxed overflow-x-auto select-all">
                {cliSchtasksCmd}
              </div>
              <div className="text-[11px] text-slate-400 font-mono bg-slate-950/60 border border-slate-800/70 rounded-lg px-3 py-2 break-all">
                <span className="text-sky-400 font-bold">/tr Action: </span>
                {resolvedAction.commandLine}
              </div>
            </div>
          ) : activeTab === 'xml' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                {isEn
                  ? <>Schema format ready to save and import in Windows Task Scheduler (<code className="text-indigo-400">taskschd.msc</code>).</>
                  : <>윈도우 작업 스케줄러 UI (<code className="text-indigo-400">taskschd.msc</code>)의 '작업 가져오기' 기능에서 파일로 저장 후 임포트할 수 있는 스키마 구조입니다.</>}
              </p>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-300 h-64 overflow-y-auto leading-relaxed select-all">
                <pre>{xmlContent}</pre>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'Standalone batch script ready to execute directly or attach to a scheduled task.'
                  : '스케줄러 작업 또는 독립 프로세스로 즉시 구동할 수 있는 자동 실행 배치 스크립트입니다.'}
              </p>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-300 h-64 overflow-y-auto leading-relaxed select-all">
                <pre>{batchScriptContent}</pre>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* ==================================================================== */}
      {/* 🚀 STEP 3: MASTER-DETAIL REGISTERED TASKS LIST & INSPECTOR PANEL     */}
      {/* ==================================================================== */}
      <div className="p-6 rounded-2xl bg-slate-900 border-2 border-emerald-500/40 shadow-xl space-y-5">
        
        {/* Panel Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                <List className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                <span>{isEn ? '📋 Registered Windows Scheduled Tasks' : '📋 Windows 작업 스케줄러 등록 현황'}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {isEn ? `${registeredTasks.length} Task(s)` : `총 ${registeredTasks.length}개 작업 등록됨`}
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Select a task from the list to inspect its paths, schedule, command, and runtime status on the right.'
                : '목록에서 작업 이름을 클릭하면 우측(하단)에 해당 작업의 세부 백업 경로, 실행 주기, 명령어 및 시스템 상태가 상세하게 표시됩니다.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setStatusNotification(
                  isEn
                    ? '[Web Preview] Refreshed browser-stored task list. (Live schtasks queries run in the Windows .exe.)'
                    : '[웹 레이아웃 미리보기] 브라우저 저장 작업 목록을 새로고침했습니다. (실제 schtasks 조회는 Windows .exe에서 실행됩니다.)'
                );
              }}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              <span>{isEn ? 'Refresh' : '새로고침'}</span>
            </button>
            {registeredTasks.length === 0 && (
              <button
                onClick={() => {
                  const samples = getSampleRegisteredTasks(isEn);
                  setRegisteredTasks(samples);
                  setSelectedTaskId(samples[0]?.id || '');
                  setStatusNotification(
                    isEn ? 'Loaded 2 recommended sample backup tasks.' : '권장 백업 스케줄 예제 작업 2건을 불러왔습니다.'
                  );
                }}
                className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 text-xs font-semibold transition-colors"
                title={isEn ? 'Load recommended sample scheduled tasks' : '권장 백업 스케줄 샘플 작업 불러오기'}
              >
                <span>{isEn ? '💡 Load Sample Tasks' : '💡 예시 작업 불러오기'}</span>
              </button>
            )}
            <button
              onClick={handleRegisterTask}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEn ? 'Register Current' : '현재 설정 등록'}</span>
            </button>
          </div>
        </div>

        {/* Master-Detail Layout Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* LEFT LIST COLUMN (5 Cols) */}
          <div className="lg:col-span-5 space-y-3">
            
            {/* Search & Filter Header */}
            <div className="flex items-center space-x-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={isEn ? 'Search task name or path...' : '작업 이름, 경로 검색...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-[11px]">
                <button
                  onClick={() => setFilterStatus('all')}
                  className={`px-2 py-1 rounded-lg font-semibold transition-colors ${filterStatus === 'all' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  {isEn ? 'All' : '전체'}
                </button>
                <button
                  onClick={() => setFilterStatus('ready')}
                  className={`px-2 py-1 rounded-lg font-semibold transition-colors ${filterStatus === 'ready' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  {isEn ? 'Ready' : '준비'}
                </button>
              </div>
            </div>

            {/* Task List Items Container */}
            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
              {filteredTasks.length === 0 ? (
                <div className="p-8 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
                    <List className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-300">
                      {registeredTasks.length === 0
                        ? (isEn ? 'No scheduled backup tasks registered.' : '등록된 백업 스케줄 작업이 없습니다.')
                        : (isEn ? 'No scheduled tasks match your search filter.' : '검색 조건과 일치하는 스케줄 작업이 없습니다.')}
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                      {registeredTasks.length === 0
                        ? (isEn ? 'Configure paths and schedule above, then click [Register to Task Scheduler].' : '상단에서 원본/대상 및 일정을 설정한 후 [작업 스케줄러에 등록하기]를 클릭하세요.')
                        : (isEn ? 'Try adjusting your search keyword or clearing filters.' : '검색어를 변경하거나 필터를 초기화하세요.')}
                    </p>
                  </div>
                </div>
              ) : (
                filteredTasks.map((task) => {
                  const isSelected = selectedTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTaskId(task.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? (task.hasError ? 'bg-rose-950/40 border-rose-500 ring-1 ring-rose-500 shadow-md' : 'bg-slate-800/90 border-emerald-500 ring-1 ring-emerald-500 shadow-md')
                          : (task.hasError ? 'bg-rose-950/20 border-rose-900/50 hover:bg-rose-900/40 hover:border-rose-700' : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-900 hover:border-slate-700')
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="flex items-center space-x-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${
                            task.hasError ? 'bg-rose-500' : (task.status === 'Running' ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400')
                          }`} />
                          <span className={`text-xs font-bold truncate font-mono ${task.hasError ? 'text-rose-300' : 'text-slate-100'}`}>
                            {task.taskName}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          task.hasError 
                            ? 'bg-rose-600 text-white shadow-sm'
                            : (task.status === 'Running' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30')
                        }`}>
                          {task.hasError ? '🚨 ERROR' : (task.status === 'Running' ? (isEn ? 'Running' : '실행 중') : (isEn ? 'Ready' : '준비 완료'))}
                        </span>
                      </div>

                      <div className="text-[11px] font-medium text-slate-300 truncate mb-1">
                        {task.displayName}
                      </div>

                      <div className="flex flex-wrap items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/60 mt-1">
                        <span className="text-indigo-300 font-semibold">{task.timeInfo}</span>
                        <span className="text-slate-500">{task.nextRunTime}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <p className="text-[11px] text-slate-500">
              {isEn
                ? '💡 Click a task to inspect its command, XML spec, source/target paths, and run or delete it.'
                : '💡 작업을 클릭하면 우측에서 세부 명령어, XML 규격, 원본/대상 경로를 즉시 확인하고 수동 실행/삭제할 수 있습니다.'}
            </p>

          </div>

          {/* RIGHT DETAIL INSPECTOR COLUMN (7 Cols) */}
          <div className="lg:col-span-7 bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-4">
            
            {selectedTask ? (
              <>
                {/* Selected Task Top Banner */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                  <div>
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="text-emerald-400 font-bold text-sm font-mono">{selectedTask.taskName}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {selectedTask.status === 'Running' ? (isEn ? '🟢 Running' : '🟢 실행 중 (Running)') : (isEn ? '🟢 Ready' : '🟢 준비 완료 (Ready)')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 font-semibold">{selectedTask.displayName}</div>
                  </div>

                  {/* Task Quick Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                    <button
                      onClick={() => handleRunTaskNow(selectedTask)}
                      className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-sm"
                      title={isEn ? 'Run selected task now' : '선택된 작업 즉시 실행'}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isEn ? 'Run Now' : '즉시 실행'}</span>
                    </button>
                    <button
                      onClick={() => handleLoadTaskToDesigner(selectedTask)}
                      className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
                      title={isEn ? 'Load this task configuration into active job' : '이 작업의 설정을 현재 백업 설정으로 가져오기'}
                    >
                      <span>{isEn ? 'Load Settings' : '설정 불러오기'}</span>
                    </button>
                    <button
                      onClick={(e) => handleDeleteTask(selectedTask.id, e)}
                      className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/60 text-xs font-semibold transition-colors"
                      title={isEn ? 'Delete task from list' : '스케줄러에서 이 작업 삭제'}
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{isEn ? 'Delete' : '삭제'}</span>
                    </button>
                  </div>
                </div>

                {/* Properties Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  
                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '📁 Source Path' : '📁 백업 원본 (Source)'}</span>
                    <span className="font-mono text-blue-300 text-[11px] break-all">{selectedTask.sourcePath}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '💾 Target Path' : '💾 백업 대상 (Target)'}</span>
                    <span className="font-mono text-emerald-300 text-[11px] break-all">{selectedTask.targetPath}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '⏰ Frequency & Time' : '⏰ 실행 주기 & 시각'}</span>
                    <span className="text-slate-200 font-semibold">{selectedTask.timeInfo}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '⏱️ Next Scheduled Run' : '⏱️ 다음 실행 예정 일시'}</span>
                    <span className="text-indigo-300 font-semibold">{selectedTask.nextRunTime}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '📊 Last Run Result' : '📊 최근 실행 결과'}</span>
                    <span className="text-emerald-400 font-semibold">{selectedTask.lastResult}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '🛡️ Privilege Level' : '🛡️ 실행 권한 수준'}</span>
                    <span className="text-amber-300 font-semibold">
                      {selectedTask.runWithHighestPrivileges
                        ? (isEn ? 'Highest Privileges (/RL HIGHEST)' : '최고 관리자 권한 (/RL HIGHEST)')
                        : (isEn ? 'Standard User' : '일반 사용자 권한')}
                    </span>
                  </div>

                </div>

                {/* Robocopy Execution Command */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300 flex items-center space-x-1">
                      <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isEn ? 'Linked Robocopy Command' : '연동 Robocopy 명령어'}</span>
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(selectedTask.commandSummary);
                        setStatusNotification(
                          isEn
                            ? `Copied command for '${selectedTask.taskName}'.`
                            : `'${selectedTask.taskName}' 명령어가 클립보드에 복사되었습니다.`
                        );
                      }}
                      className="text-[11px] text-emerald-400 hover:underline flex items-center space-x-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{isEn ? 'Copy' : '복사'}</span>
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 font-mono text-[11px] text-emerald-300 break-all select-all">
                    {selectedTask.commandSummary}
                  </div>
                </div>

                {/* Windows schtasks query raw simulation box */}
                <div className="space-y-1.5">
                  <span className="font-bold text-slate-300 text-xs flex items-center space-x-1">
                    <Info className="w-3.5 h-3.5 text-blue-400" />
                    <span>{isEn ? 'Windows schtasks.exe Query Details' : 'Windows schtasks.exe 쿼리 상세 출력'}</span>
                  </span>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 font-mono text-[10.5px] text-slate-300 space-y-1 h-36 overflow-y-auto leading-relaxed select-all">
                    <div>{isEn ? 'TaskName' : '작업 이름'}: \{selectedTask.taskName}</div>
                    <div>{isEn ? 'Next Run Time' : '다음 실행 시간'}: {selectedTask.nextRunTime}</div>
                    <div>{isEn ? 'Status' : '상태'}: {selectedTask.status}</div>
                    <div>{isEn ? 'Logon Mode: Run whether user is logged on or not (Non-interactive)' : '로그온 모드: 사용자 로그온 여부와 관계없이 실행 (대화형 비활성)'}</div>
                    <div>{isEn ? 'Last Run Time' : '마지막 실행 시간'}: {selectedTask.lastRunTime}</div>
                    <div>{isEn ? 'Last Result' : '마지막 결과'}: {selectedTask.lastResult}</div>
                    <div>{isEn ? 'Author' : '작성자'}: RoboBackup Studio (v2.28.5)</div>
                    <div>{isEn ? 'Task To Run' : '작업 실행'}: cmd.exe /c "C:\ProgramData\RoboBackupStudio\tasks\{selectedTask.taskName}_runner.bat"</div>
                    <div>{isEn ? 'Schedule Type' : '예약 유형'}: {selectedTask.frequency.toUpperCase()} ({selectedTask.timeInfo})</div>
                  </div>
                </div>

              </>
            ) : (
              <div className="p-12 text-center text-slate-500 text-xs">
                {isEn
                  ? 'No scheduled tasks registered. Register a backup task in Step 2 above.'
                  : '등록된 작업이 없습니다. 상단 [2단계]에서 백업 작업을 등록해 주세요.'}
              </div>
            )}

          </div>

        </div>

      </div>

    </div>
  );
};
