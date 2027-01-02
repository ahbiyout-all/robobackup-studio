import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Trash2, 
  Folder, 
  Clock, 
  HardDrive, 
  AlertTriangle, 
  CheckCircle2, 
  Search, 
  Info,
  Calendar,
  Shield,
  Copy,
  Check,
  RefreshCw,
  Zap,
  Terminal,
  Activity,
  Upload,
  Download,
  FileCheck,
  List,
  Plus,
  Play,
  ExternalLink,
  ChevronRight,
  ShieldAlert
} from 'lucide-react';
import { BackupJob, RegisteredCleanupTaskItem } from '../types';
import { escapeXml, formatLocalDateIso } from '../utils/robocopy';
import {
  buildCleanupPowerShellBody,
  buildCleanupSchtasksAction,
  buildCleanupTaskTriggersXml,
  encodePowerShellEncodedCommand,
  isDangerousCleanupPath,
  resolveCleanupScriptFileName,
} from '../utils/cleanup';
import { AppLanguage, t } from '../utils/i18n';
import { UiMode } from '../utils/integritySummary';
import { formatRestoreBytes } from '../utils/snapshotRestore';
import {
  DEFAULT_RETENTION_POLICY,
  DEFAULT_TIME_MACHINE_SNAPSHOTS,
  RetentionPlanSummary,
  RetentionPolicy,
  SnapshotRetentionInput,
  evaluateRetentionPlan,
  extractSnapshotsFromFiles,
  normalizeRetentionPolicy,
} from '../utils/snapshotRetention';
import { RetentionDryRunModal } from './RetentionDryRunModal';
import { RetentionPolicySubPanel } from './RetentionPolicySubPanel';
import { TimeMachineRestoreWizard } from './TimeMachineRestoreWizard';
import { OperationsHubPanel } from './OperationsHubPanel';
import {
  AUTOMATION_POLICY_STORAGE_KEY,
  GLOBAL_POLICY_CHANGED_EVENT,
  GlobalAutomationPolicy,
  loadGlobalAutomationPolicy,
  saveGlobalAutomationPolicy,
  toRetentionPolicyFromGlobal,
} from '../utils/operationsHub';

const RETENTION_POLICY_STORAGE_KEY = 'robobackup_retention_policy_v1';

interface FileItem {
  id: string;
  name: string;
  path: string;
  sizeMb: number;
  lastModifiedDaysAgo: number;
  lastModifiedDate?: string;
  isRealFile?: boolean;
  selected: boolean;
}

export interface AutoCleanupProps {
  currentJob?: BackupJob;
  language?: AppLanguage;
  uiMode?: UiMode;
}

const getSampleCleanupTasks = (isEn: boolean): RegisteredCleanupTaskItem[] => [
  {
    id: 'cleanup_logs_30d',
    taskName: 'RoboBackup_AutoCleanup_Logs',
    displayName: isEn ? 'Prune 30+ day old backup logs & temp files' : '30일 경과 백업 로그 및 임시파일 정리',
    targetFolder: 'D:\\Backup_Storage\\Logs',
    ruleDescription: isEn ? 'Auto-delete *.log, *.tmp files older than 30 days' : '30일 이상 지난 *.log, *.tmp 파일 자동 삭제',
    frequency: 'DAILY',
    timeInfo: isEn ? 'Daily 23:30' : '매일 23:30',
    status: 'Ready',
    nextRunTime: isEn ? 'Today 23:30:00 (Pending)' : '오늘 23:30:00 (대기 중)',
    lastRunTime: isEn ? 'Yesterday 23:30:12' : '어제 23:30:12',
    lastResult: isEn ? '0 (Success - 18 files cleaned)' : '0 (성공 - 18개 파일 정리됨)',
    runWithHighestPrivileges: true,
    powershellCommand: `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-ChildItem -Path 'D:\\Backup_Storage\\Logs' -Recurse -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force"`,
    createdAt: '2026-09-01 10:00',
  },
  {
    id: 'cleanup_arch_size',
    taskName: 'RoboBackup_AutoCleanup_Archives',
    displayName: isEn ? 'Rolling cleanup when archive store exceeds 50 GB' : '아카이브 저장소 50GB 초과분 롤링 정리',
    targetFolder: 'E:\\BackupStore\\ArchiveSnapshots',
    ruleDescription: isEn ? 'Delete oldest backups sequentially when store exceeds 50 GB' : '저장소 총 용량 50GB 초과 시 가장 오래된 백업본 순차 삭제',
    frequency: 'WEEKLY',
    timeInfo: isEn ? 'Weekly Sun 04:30' : '매주 일요일 04:30',
    status: 'Ready',
    nextRunTime: isEn ? 'This Sunday 04:30:00' : '이번 주 일요일 04:30:00',
    lastRunTime: isEn ? 'Last Sunday 04:30:08' : '지난 주 일요일 04:30:08',
    lastResult: isEn ? '0 (Success - 4.2 GB reclaimed)' : '0 (성공 - 4.2 GB 공간 확보됨)',
    runWithHighestPrivileges: true,
    powershellCommand: `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$maxBytes=50GB; $files=Get-ChildItem -Path 'E:\\BackupStore\\ArchiveSnapshots' -Recurse -File | Sort-Object LastWriteTime; $total=($files | Measure-Object -Property Length -Sum).Sum; if($total -gt $maxBytes){ $purge=$total-$maxBytes; $acc=0; foreach($f in $files){ if($acc -ge $purge){break}; Remove-Item $f.FullName -Force; if($?){ $acc+=$f.Length } } }"`,
    createdAt: '2026-09-02 14:00',
  }
];

export const AutoCleanup: React.FC<AutoCleanupProps> = ({ currentJob, language: rawLanguage, uiMode = 'simple' }) => {
  const language: AppLanguage = rawLanguage === 'en' ? 'en' : 'ko';
  const isEn = language === 'en';
  // Config States
  const [cleanupFolder, setCleanupFolder] = useState(currentJob?.targetPath || 'D:\\Backup_Storage\\Public_Documents');
  const lastSyncedJobIdRef = useRef<string>(currentJob?.id || '');
  const lastSyncedTargetRef = useRef<string>(currentJob?.targetPath || '');
  const [cleanupType, setCleanupType] = useState<'days' | 'size' | 'both'>('days');
  const [cleanupDays, setCleanupDays] = useState(30);
  const [cleanupSizeGb, setCleanupSizeGb] = useState(50);
  const [includeSubdirs, setIncludeSubdirs] = useState(true);
  const [filePattern, setFilePattern] = useState('*.*');

  // Shared Global Automation & Retention Policy (v2.27.4)
  const [globalPolicy, setGlobalPolicy] = useState<GlobalAutomationPolicy>(() => {
    const loaded = loadGlobalAutomationPolicy();
    try {
      const legacy = localStorage.getItem(RETENTION_POLICY_STORAGE_KEY);
      if (!loaded.updatedAtUtc && legacy) {
        const lp = normalizeRetentionPolicy(JSON.parse(legacy) as Partial<RetentionPolicy>);
        return {
          ...loaded,
          retentionMinKeepLatest: lp.minKeepLatest,
          retentionKeepDaily: lp.keepDaily,
          retentionKeepWeekly: lp.keepWeekly,
          retentionKeepMonthly: lp.keepMonthly,
          retentionMaxSnapshots: lp.maxSnapshots,
          retentionMaxAgeDays: lp.maxAgeDays,
          retentionMaxTotalSizeMb: lp.maxTotalSizeMb,
        };
      }
    } catch {
      // ignore storage errors
    }
    return loaded;
  });

  // Time Machine Snapshot Retention Policy & Dry-Run Preview Modal States (v2.27.4)
  const [retentionRepoPath, setRetentionRepoPath] = useState(currentJob?.targetPath || 'D:\\TimeMachine_Repo');
  const retentionPolicy = useMemo<RetentionPolicy>(
    () => toRetentionPolicyFromGlobal(globalPolicy),
    [globalPolicy]
  );

  const handleGlobalPolicyChange = (next: GlobalAutomationPolicy) => {
    const saved = saveGlobalAutomationPolicy(next);
    setGlobalPolicy(saved);
  };

  const setRetentionPolicy = (next: RetentionPolicy) => {
    const n = normalizeRetentionPolicy(next);
    handleGlobalPolicyChange({
      ...globalPolicy,
      retentionMinKeepLatest: n.minKeepLatest,
      retentionKeepDaily: n.keepDaily,
      retentionKeepWeekly: n.keepWeekly,
      retentionKeepMonthly: n.keepMonthly,
      retentionMaxSnapshots: n.maxSnapshots,
      retentionMaxAgeDays: n.maxAgeDays,
      retentionMaxTotalSizeMb: n.maxTotalSizeMb,
    });
  };

  const [snapshotCandidates, setSnapshotCandidates] = useState<SnapshotRetentionInput[]>(DEFAULT_TIME_MACHINE_SNAPSHOTS);
  const [isSampleSnapshots, setIsSampleSnapshots] = useState(true);
  const [retentionDryRunPlan, setRetentionDryRunPlan] = useState<RetentionPlanSummary | null>(null);
  const [isRetentionModalOpen, setIsRetentionModalOpen] = useState(false);
  const retentionRepoInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    try {
      localStorage.setItem(RETENTION_POLICY_STORAGE_KEY, JSON.stringify(retentionPolicy));
    } catch {
      // ignore storage errors
    }
  }, [retentionPolicy]);

  const liveRetentionPlan = useMemo(
    () => evaluateRetentionPlan(retentionRepoPath, snapshotCandidates, retentionPolicy),
    [retentionRepoPath, snapshotCandidates, retentionPolicy]
  );
  
  // Scheduler States for Auto Cleanup
  const [cleanupTaskName, setCleanupTaskName] = useState('RoboBackupStudio_AutoCleanup');
  const [scheduleFreq, setScheduleFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'HOURLY' | 'ONSTART' | 'ONLOGON'>('WEEKLY');
  const [scheduleDayOfWeek, setScheduleDayOfWeek] = useState<string>('MON');
  const [scheduleDayOfMonth, setScheduleDayOfMonth] = useState<number>(1);
  const [scheduleIntervalHours, setScheduleIntervalHours] = useState<number>(2);
  const [scheduleStartDate, setScheduleStartDate] = useState(() => formatLocalDateIso());
  const [scheduleHour, setScheduleHour] = useState(4);
  const [scheduleMinute, setScheduleMinute] = useState(0);
  const [runWithHighest, setRunWithHighest] = useState(true);
  const [enableAutoLogging, setEnableAutoLogging] = useState(true);
  const [cleanupLogFilePath, setCleanupLogFilePath] = useState('C:\\RoboBackupStudio\\Logs\\AutoCleanup.log');
  const [copiedScript, setCopiedScript] = useState(false);

  // Master-Detail Scheduler State for Auto Cleanup (Starts empty; only user registered tasks)
  const [registeredCleanupTasks, setRegisteredCleanupTasks] = useState<RegisteredCleanupTaskItem[]>(() => {
    try {
      const saved = localStorage.getItem('robobackup_cleanup_tasks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [selectedCleanupTaskId, setSelectedCleanupTaskId] = useState<string>('');
  const [cleanupSearchTerm, setCleanupSearchTerm] = useState('');
  const [cleanupFilterStatus, setCleanupFilterStatus] = useState<'all' | 'ready'>('all');
  const [statusNotification, setStatusNotification] = useState<string | null>(null);

  // Save registered tasks to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('robobackup_cleanup_tasks', JSON.stringify(registeredCleanupTasks));
    } catch {
      // ignore
    }
  }, [registeredCleanupTasks]);

  // Keep selected ID valid
  useEffect(() => {
    if (registeredCleanupTasks.length > 0 && !registeredCleanupTasks.some(t => t.id === selectedCleanupTaskId)) {
      setSelectedCleanupTaskId(registeredCleanupTasks[0].id);
    } else if (registeredCleanupTasks.length === 0) {
      setSelectedCleanupTaskId('');
    }
  }, [registeredCleanupTasks, selectedCleanupTaskId]);

  // Active files under management (Real user uploaded files or current directory items)
  const [activeFiles, setActiveFiles] = useState<FileItem[]>([]);
  const [isRealFilesLoaded, setIsRealFilesLoaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isUserLoadedFolderRef = useRef<boolean>(false);
  const cleanupFolderRef = useRef<string>(cleanupFolder);
  const isEnRef = useRef<boolean>(isEn);
  const isRealFilesLoadedRef = useRef<boolean>(isRealFilesLoaded);
  cleanupFolderRef.current = cleanupFolder;
  isEnRef.current = isEn;
  isRealFilesLoadedRef.current = isRealFilesLoaded;

  const [scanResult, setScanResult] = useState<FileItem[]>([]);
  const [hasScanned, setHasScanned] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(() =>
    rawLanguage === 'en'
      ? 'Load a real local directory or enter a path and run a scan.'
      : '실제 로컬 디렉터리를 불러오거나 경로를 입력하고 스캔을 실행하세요.'
  );
  const [confirmExecuteCleanup, setConfirmExecuteCleanup] = useState(false);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);

  // Sync default idle status message when switching language
  useEffect(() => {
    const koIdle = '실제 로컬 디렉터리를 불러오거나 경로를 입력하고 스캔을 실행하세요.';
    const enIdle = 'Load a real local directory or enter a path and run a scan.';
    setStatusMessage((prev) => {
      if (prev === koIdle || prev === enIdle) {
        return isEn ? enIdle : koIdle;
      }
      return prev;
    });
  }, [isEn]);

  // Sync cleanupFolder, retentionRepoPath, and realFiles when active backup profile changes
  useEffect(() => {
    const nextJobId = currentJob?.id || '';
    const nextTarget = currentJob?.targetPath || '';
    const jobChanged = nextJobId !== lastSyncedJobIdRef.current;
    const targetChanged = nextTarget !== lastSyncedTargetRef.current;

    if (jobChanged || targetChanged) {
      if (nextTarget) {
        setCleanupFolder(nextTarget);
        setRetentionRepoPath(nextTarget);
      }
      if (jobChanged) {
        isUserLoadedFolderRef.current = false;
      }
      lastSyncedJobIdRef.current = nextJobId;
      lastSyncedTargetRef.current = nextTarget;
    }

    if (isUserLoadedFolderRef.current && !jobChanged) {
      return;
    }

    const effectiveFolder = nextTarget || cleanupFolderRef.current;
    if (currentJob?.realFiles && currentJob.realFiles.length > 0) {
      const now = Date.now();
      const parsed: FileItem[] = currentJob.realFiles.map((rf, idx) => {
        const daysAgo = rf.lastModifiedMs ? Math.max(0, Math.floor((now - rf.lastModifiedMs) / (1000 * 60 * 60 * 24))) : 0;
        return {
          id: rf.id || `real-job-${nextJobId}-${idx}`,
          name: rf.name,
          path: `${effectiveFolder}\\${rf.relativePath.replace(/\//g, '\\')}`,
          sizeMb: parseFloat((rf.sizeBytes / (1024 * 1024)).toFixed(3)),
          lastModifiedDaysAgo: daysAgo,
          lastModifiedDate: rf.lastModifiedMs ? new Date(rf.lastModifiedMs).toLocaleDateString() : undefined,
          isRealFile: true,
          selected: false,
        };
      });
      setActiveFiles(parsed);
      setIsRealFilesLoaded(true);
      if (jobChanged) {
        setHasScanned(false);
        setScanResult([]);
      }
      const totalSize = (parsed.reduce((sum, f) => sum + f.sizeMb, 0)).toFixed(2);
      setStatusMessage(
        isEnRef.current
          ? `Loaded ${parsed.length} real file(s) from Job Designer (total ${totalSize} MB). Configure cleanup rules and run a scan.`
          : `작업 디자이너에서 스캔된 실제 파일 ${parsed.length}개 로드 완료 (총 ${totalSize} MB). 정리 조건을 설정하고 스캔하세요.`
      );
    } else if (jobChanged && isRealFilesLoadedRef.current) {
      setActiveFiles([]);
      setIsRealFilesLoaded(false);
      setHasScanned(false);
      setScanResult([]);
    }
  }, [currentJob?.id, currentJob?.targetPath, currentJob?.realFiles]);

  // Handle Real Local Folder / Files Upload via HTML5 Directory Picker
  const handleFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const parsed: FileItem[] = [];
    const now = Date.now();
    let sampleDirName = '';

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const relPath = f.webkitRelativePath || f.name;
      if (!sampleDirName && f.webkitRelativePath) {
        sampleDirName = f.webkitRelativePath.split('/')[0];
      }
      const daysAgo = Math.max(0, Math.floor((now - f.lastModified) / (1000 * 60 * 60 * 24)));
      parsed.push({
        id: `real-file-${i}-${f.name}`,
        name: f.name,
        path: relPath.replace(/\//g, '\\'),
        sizeMb: parseFloat((f.size / (1024 * 1024)).toFixed(3)),
        lastModifiedDaysAgo: daysAgo,
        lastModifiedDate: new Date(f.lastModified).toLocaleDateString(),
        isRealFile: true,
        selected: false,
      });
    }

    if (sampleDirName) {
      setCleanupFolder(`D:\\Backup_Storage\\${sampleDirName}`);
    }

    isUserLoadedFolderRef.current = true;
    setActiveFiles(parsed);
    setIsRealFilesLoaded(true);
    setHasScanned(false);
    setScanResult([]);
    const totalSize = (parsed.reduce((sum, f) => sum + f.sizeMb, 0)).toFixed(2);
    setStatusMessage(
      isEn
        ? `Loaded ${parsed.length} local file(s) (total ${totalSize} MB). Configure cleanup rules and run a scan.`
        : `실제 로컬 파일 ${parsed.length}개 로드 완료 (총 ${totalSize} MB). 정리 조건을 설정하고 스캔하세요.`
    );
  };

  // Load real local Time Machine snapshot repository subfolders for retention dry-run preview
  const handleSnapshotRepoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const extracted = extractSnapshotsFromFiles(
      (Array.from(files) as File[]).map((f) => ({
        relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
        sizeBytes: f.size,
      }))
    );

    const firstRel = files[0].webkitRelativePath || '';
    const repoFolderName = firstRel.split('/')[0];
    if (repoFolderName) {
      setRetentionRepoPath(`D:\\TimeMachine\\${repoFolderName}`);
    }

    if (extracted.length > 0) {
      setSnapshotCandidates(extracted);
      setIsSampleSnapshots(false);
      setStatusNotification(
        language === 'en'
          ? `Loaded ${extracted.length} snapshot folder(s) from '${repoFolderName || 'selected folder'}'.`
          : `'${repoFolderName || '선택 폴더'}'에서 스냅샷 폴더 ${extracted.length}개를 불러왔습니다.`
      );
    } else {
      setStatusNotification(
        language === 'en'
          ? 'No snapshot subfolders were detected inside the selected folder.'
          : '선택한 폴더에서 스냅샷 하위 폴더를 찾지 못했습니다.'
      );
    }
    e.target.value = '';
  };

  const handleResetRetentionDefaults = () => {
    setRetentionPolicy(DEFAULT_RETENTION_POLICY);
    setStatusNotification(
      language === 'en'
        ? 'Retention policy reset to defaults (Unlimited count/days · GFS 2/7/4/6).'
        : '보존 정책이 기본값으로 복원되었습니다 (개수/일수 무제한 · GFS 2/7/4/6).'
    );
  };

  const handleOpenRetentionDryRunModal = () => {
    const plan = evaluateRetentionPlan(retentionRepoPath, snapshotCandidates, retentionPolicy);
    setRetentionDryRunPlan(plan);
    setIsRetentionModalOpen(true);
  };

  const handleConfirmRetentionPrune = (prunedNames: string[]) => {
    const pruneSet = new Set(prunedNames);
    const reclaimedBytes = snapshotCandidates
      .filter((s) => pruneSet.has(s.name))
      .reduce((sum, s) => sum + s.sizeBytes, 0);

    setSnapshotCandidates((prev) => prev.filter((s) => !pruneSet.has(s.name)));
    setIsRetentionModalOpen(false);
    setRetentionDryRunPlan(null);
    const doneMsg =
      language === 'en'
        ? `Retention limits applied: pruned ${prunedNames.length} old snapshot(s) (${formatRestoreBytes(reclaimedBytes)} reclaimed).`
        : `보존 한도 적용 완료: 오래된 스냅샷 ${prunedNames.length}개 정리됨 (${formatRestoreBytes(reclaimedBytes)} 회수).`;
    setStatusMessage(doneMsg);
    setStatusNotification(doneMsg);
  };

  // Pattern matching helper (supports multi-patterns separated by , or ; and * / ? wildcards)
  const matchesPattern = (fileName: string, pattern: string) => {
    if (!pattern || !pattern.trim() || pattern.trim() === '*.*' || pattern.trim() === '*') return true;
    const patterns = pattern
      .split(/[,;]+/)
      .map(p => p.trim().replace(/^["']|["']$/g, '').toLowerCase())
      .filter(Boolean);
    if (patterns.length === 0 || patterns.some(p => p === '*.*' || p === '*')) return true;

    const cleanName = fileName.toLowerCase();
    return patterns.some((pat) => {
      if (pat.includes('*') || pat.includes('?')) {
        const escaped = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
        return new RegExp('^' + escaped + '$', 'i').test(cleanName);
      }
      return cleanName === pat;
    });
  };

  // Auto Scan logic on active files
  const handleScan = () => {
    if (isDangerousCleanupPath(cleanupFolder)) {
      const warnMsg = isEn
        ? 'Safety Block: Drive roots (e.g. C:\\) or protected Windows system folders cannot be targeted for auto-cleanup.'
        : '안전 차단: 드라이브 루트(예: C:\\) 또는 Windows 시스템 보호 폴더는 자동정리 대상으로 지정할 수 없습니다.';
      setStatusMessage(warnMsg);
      setStatusNotification(warnMsg);
      setHasScanned(false);
      setScanResult([]);
      return;
    }

    if (activeFiles.length === 0) {
      setStatusMessage(
        isEn
          ? 'No files are loaded for the target folder. Click "📂 Load Local Folder" above to select a local directory.'
          : '정리 대상 폴더에 로드된 파일이 없습니다. 상단의 "📂 실제 폴더 불러오기" 버튼을 눌러 로컬 디렉터리를 지정해 주세요.'
      );
      setHasScanned(true);
      setScanResult([]);
      return;
    }

    const patternMatched = activeFiles.filter(f => matchesPattern(f.name, filePattern));

    let filtered: FileItem[] = [];
    if (cleanupType === 'days') {
      filtered = patternMatched.filter(f => f.lastModifiedDaysAgo >= cleanupDays);
    } else if (cleanupType === 'size') {
      const sorted = [...patternMatched].sort((a, b) => b.lastModifiedDaysAgo - a.lastModifiedDaysAgo);
      const totalSizeMb = sorted.reduce((sum, f) => sum + f.sizeMb, 0);
      const targetMaxMb = cleanupSizeGb * 1024;
      
      if (totalSizeMb > targetMaxMb) {
        let sizeToPurge = totalSizeMb - targetMaxMb;
        let accumulated = 0;
        for (const file of sorted) {
          if (accumulated >= sizeToPurge) break;
          filtered.push(file);
          accumulated += file.sizeMb;
        }
      }
    } else {
      // 'both' (기간 + 용량)
      const expired = patternMatched.filter(f => f.lastModifiedDaysAgo >= cleanupDays);
      filtered = [...expired];

      const remaining = patternMatched
        .filter(f => f.lastModifiedDaysAgo < cleanupDays)
        .sort((a, b) => b.lastModifiedDaysAgo - a.lastModifiedDaysAgo);
      
      const remainingTotalSizeMb = remaining.reduce((sum, f) => sum + f.sizeMb, 0);
      const targetMaxMb = cleanupSizeGb * 1024;

      if (remainingTotalSizeMb > targetMaxMb) {
        let sizeToPurge = remainingTotalSizeMb - targetMaxMb;
        let accumulated = 0;
        for (const file of remaining) {
          if (accumulated >= sizeToPurge) break;
          filtered.push(file);
          accumulated += file.sizeMb;
        }
      }
    }
    setScanResult(filtered);
    setHasScanned(true);
    const totalPurgeMb = filtered.reduce((sum, f) => sum + f.sizeMb, 0);
    setStatusMessage(
      isEn
        ? `Scan complete: ${filtered.length} file(s) (${(totalPurgeMb / 1024).toFixed(2)} GB) identified for cleanup.`
        : `실제 스캔 완료: 총 ${filtered.length}개 파일 (${(totalPurgeMb / 1024).toFixed(2)} GB) 정리 대상 식별`
    );
  };

  const handleExecuteCleanup = () => {
    if (scanResult.length === 0) {
      setStatusMessage(
        isEn
          ? 'No files matched for cleanup. Run [Scan Cleanup Rules] first.'
          : '정리 대상 파일이 없습니다. 먼저 [정리 조건 스캔]을 실행해 주세요.'
      );
      return;
    }

    if (!confirmExecuteCleanup) {
      setConfirmExecuteCleanup(true);
      return;
    }

    const totalPurgeMb = scanResult.reduce((sum, f) => sum + f.sizeMb, 0);
    const purgedCount = scanResult.length;
    setConfirmExecuteCleanup(false);
    setIsDeleting(true);
    setStatusMessage(isEn ? 'Cleaning up old files...' : '오래된 파일 정리 작업 진행 중...');

    setTimeout(() => {
      const remainingIds = new Set(scanResult.map(r => r.id));
      const remaining = activeFiles.filter(f => !remainingIds.has(f.id));
      setActiveFiles(remaining);
      setScanResult([]);
      setHasScanned(false);
      setIsDeleting(false);
      const doneMsg = isEn
        ? `Cleanup complete! Safely removed ${purgedCount} old archive file(s) (${(totalPurgeMb / 1024).toFixed(2)} GB).`
        : `정리 완료! 오래된 아카이브 파일 ${purgedCount}개 (${(totalPurgeMb / 1024).toFixed(2)} GB)가 안전하게 정리되었습니다.`;
      setStatusMessage(doneMsg);
      setStatusNotification(doneMsg);
    }, 1000);
  };

  const buildPowerShellCleanupCommandBody = () =>
    buildCleanupPowerShellBody({
      folderPath: cleanupFolder,
      cleanupType,
      cleanupDays,
      cleanupSizeGb,
      filePattern,
      includeSubdirs,
      enableAutoLogging,
      logFilePath: cleanupLogFilePath,
    });

  // Generate schtasks command calling a UTF-8 BOM .ps1 file (avoids Windows 261-char /TR limit)
  const generateCleanupScript = () => {
    const formattedDate = scheduleStartDate.replace(/-/g, '/');
    const timeStr = `${String(scheduleHour).padStart(2, '0')}:${String(scheduleMinute).padStart(2, '0')}`;
    const effectiveTaskName = (cleanupTaskName.trim() || 'RoboBackupStudio_AutoCleanup').replace(/"/g, '');
    const psAction = buildCleanupSchtasksAction(effectiveTaskName);

    let scheduleArg = `/sc ${scheduleFreq}`;
    if (scheduleFreq === 'WEEKLY') {
      scheduleArg += ` /d ${scheduleDayOfWeek} /sd ${formattedDate} /st ${timeStr}`;
    } else if (scheduleFreq === 'MONTHLY') {
      scheduleArg += ` /d ${scheduleDayOfMonth} /sd ${formattedDate} /st ${timeStr}`;
    } else if (scheduleFreq === 'HOURLY') {
      const safeHours = Math.max(1, Math.min(23, Math.floor(scheduleIntervalHours || 2)));
      scheduleArg += ` /mo ${safeHours} /st ${timeStr}`;
    } else if (scheduleFreq === 'DAILY') {
      scheduleArg += ` /sd ${formattedDate} /st ${timeStr}`;
    } else if (scheduleFreq === 'ONSTART' || scheduleFreq === 'ONLOGON') {
      // ONSTART/ONLOGON doesn't take /sd or /st
    }

    let cmd = `schtasks /create /tn "${effectiveTaskName}" /tr "${psAction.replace(/"/g, '\\"')}" ${scheduleArg} /f`;
    if (runWithHighest) {
      cmd += ' /rl HIGHEST';
    }
    return cmd;
  };

  const downloadCleanupTaskXml = () => {
    if (isDangerousCleanupPath(cleanupFolder)) {
      const warnMsg = isEn
        ? 'Safety Block: Scheduler XML generation for drive roots or Windows system folders was blocked.'
        : '안전 차단: 드라이브 루트 또는 Windows 시스템 폴더에 대한 스케줄러 XML 생성이 차단되었습니다.';
      setStatusMessage(warnMsg);
      setStatusNotification(warnMsg);
      return;
    }
    const effectiveTaskName = cleanupTaskName.trim() || 'RoboBackupStudio_AutoCleanup';
    const psBody = buildPowerShellCleanupCommandBody();
    const encodedPsBody = encodePowerShellEncodedCommand(psBody);
    const psArguments = `-NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodedPsBody}`;
    const triggersXml = buildCleanupTaskTriggersXml({
      scheduleFreq,
      scheduleStartDate,
      scheduleHour,
      scheduleMinute,
      scheduleDayOfWeek,
      scheduleDayOfMonth,
      scheduleIntervalHours,
    });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Date>${new Date().toISOString()}</Date>
    <Author>RoboBackup Studio</Author>
    <Description>Auto Cleanup Scheduled Task for ${escapeXml(cleanupFolder)}</Description>
  </RegistrationInfo>
  <Triggers>
${triggersXml}
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>${runWithHighest ? 'HighestAvailable' : 'LeastPrivilege'}</RunLevel>
    </Principal>
  </Principals>
  <Actions Context="Author">
    <Exec>
      <Command>powershell.exe</Command>
      <Arguments>${escapeXml(psArguments)}</Arguments>
    </Exec>
  </Actions>
</Task>`;

    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${effectiveTaskName}.xml`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotification(
      isEn
        ? `Exported scheduler XML file '${effectiveTaskName}.xml'.`
        : `'${effectiveTaskName}.xml' 스케줄러 XML 파일이 내보내졌습니다.`
    );
  };

  const downloadPowerShellScript = () => {
    if (isDangerousCleanupPath(cleanupFolder)) {
      const warnMsg = isEn
        ? 'Safety Block: PowerShell script generation for drive roots or Windows system folders was blocked.'
        : '안전 차단: 드라이브 루트 또는 Windows 시스템 폴더에 대한 PowerShell 스크립트 생성이 차단되었습니다.';
      setStatusMessage(warnMsg);
      setStatusNotification(warnMsg);
      return;
    }

    const effectiveTaskName = cleanupTaskName.trim() || 'RoboBackupStudio_AutoCleanup';
    const scriptFileName = resolveCleanupScriptFileName(effectiveTaskName);
    const safeDays = Math.max(0, Number.isFinite(cleanupDays) ? Math.floor(cleanupDays) : 30);
    const safeSizeGb = Math.max(1, Number.isFinite(cleanupSizeGb) ? Math.floor(cleanupSizeGb) : 50);

    const ruleLabel = cleanupType === 'days'
      ? (isEn ? `Delete files older than ${safeDays}d` : `${safeDays}일 초과 삭제`)
      : cleanupType === 'size'
      ? (isEn ? `Prune excess over ${safeSizeGb} GB` : `최대 ${safeSizeGb}GB 초과분 정리`)
      : (isEn ? `Older than ${safeDays}d + Max ${safeSizeGb} GB` : `${safeDays}일 초과 + 최대 ${safeSizeGb}GB 모두 적용`);

    const psCoreBody = buildPowerShellCleanupCommandBody();
    const script = `\uFEFF# ==========================================================\n# RoboBackup Studio - ${isEn ? 'Unattended Auto-Cleanup PowerShell Script' : '자동정리 무인 PowerShell 스크립트'}\n# ${isEn ? 'Target Folder' : '대상 폴더'}: ${cleanupFolder.replace(/[\r\n]+/g, ' ')}\n# ${isEn ? 'Rule' : '조건'}: ${ruleLabel}\n# ${isEn ? 'Recommended Path' : '권장 배치 경로'}: C:\\ProgramData\\RoboBackupStudio\\tasks\\${scriptFileName}\n# ==========================================================\n\nWrite-Host "[RoboBackup Studio] ${isEn ? 'Starting old backup file cleanup...' : '오래된 백업 파일 정리 시작...'}" -ForegroundColor Cyan\n\n${psCoreBody}\n\nWrite-Host "[RoboBackup Studio] ${isEn ? 'Cleanup complete!' : '정리 완료!'}" -ForegroundColor Green\n`;

    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = scriptFileName;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotification(
      isEn
        ? `Saved '${scriptFileName}'. Place it at C:\\ProgramData\\RoboBackupStudio\\tasks\\${scriptFileName} before running the schtasks command.`
        : `'${scriptFileName}' 스크립트가 저장되었습니다. schtasks 실행 전 C:\\ProgramData\\RoboBackupStudio\\tasks\\${scriptFileName} 경로에 배치하세요.`
    );
  };

  // Register New Cleanup Task into Master List
  const handleRegisterScheduler = () => {
    if (isDangerousCleanupPath(cleanupFolder)) {
      const warnMsg = isEn
        ? 'Safety Block: Drive roots or protected Windows system folders cannot be registered in the auto-cleanup scheduler.'
        : '안전 차단: 드라이브 루트 또는 Windows 시스템 보호 폴더는 자동정리 스케줄러로 등록할 수 없습니다.';
      setStatusMessage(warnMsg);
      setStatusNotification(warnMsg);
      return;
    }

    const effectiveTaskName = cleanupTaskName.trim() || 'RoboBackupStudio_AutoCleanup';
    const timeStr = `${String(scheduleHour).padStart(2, '0')}:${String(scheduleMinute).padStart(2, '0')}`;
    const nextRun = isEn ? `${scheduleStartDate} ${timeStr}:00 (Pending)` : `${scheduleStartDate} ${timeStr}:00 (대기 중)`;
    
    const freqDesc = isEn
      ? (scheduleFreq === 'DAILY' ? 'Daily'
        : scheduleFreq === 'WEEKLY' ? `Weekly (${scheduleDayOfWeek})`
        : scheduleFreq === 'MONTHLY' ? `Monthly (Day ${scheduleDayOfMonth})`
        : scheduleFreq === 'HOURLY' ? `Every ${scheduleIntervalHours}h`
        : scheduleFreq === 'ONSTART' ? 'At Startup' : 'At Logon')
      : (scheduleFreq === 'DAILY' ? '매일' 
        : scheduleFreq === 'WEEKLY' ? `매주 ${scheduleDayOfWeek}` 
        : scheduleFreq === 'MONTHLY' ? `매월 ${scheduleDayOfMonth}일` 
        : scheduleFreq === 'HOURLY' ? `${scheduleIntervalHours}시간 간격` 
        : scheduleFreq === 'ONSTART' ? '시스템 시작 시' : '로그온 시');

    const folderLeaf = cleanupFolder.split('\\').pop() || (isEn ? 'Folder' : '폴더');

    const newTask: RegisteredCleanupTaskItem = {
      id: `cleanup_${Date.now()}`,
      taskName: effectiveTaskName,
      displayName: isEn
        ? `${cleanupType === 'days' ? `${cleanupDays}d+` : cleanupType === 'size' ? `>${cleanupSizeGb} GB` : `${cleanupDays}d+ & >${cleanupSizeGb} GB`} auto-cleanup (${folderLeaf})`
        : `${cleanupType === 'days' ? `${cleanupDays}일 경과` : cleanupType === 'size' ? `${cleanupSizeGb}GB 초과` : `${cleanupDays}일+${cleanupSizeGb}GB 모두`} 자동정리 (${folderLeaf})`,
      targetFolder: cleanupFolder,
      ruleDescription: isEn
        ? (cleanupType === 'days'
          ? `Selectively delete files older than ${cleanupDays} days`
          : cleanupType === 'size'
          ? `Sequentially prune oldest files exceeding ${cleanupSizeGb} GB`
          : `Delete files older than ${cleanupDays} days then rolling-prune over ${cleanupSizeGb} GB`)
        : (cleanupType === 'days' 
          ? `${cleanupDays}일 이상 경과 파일 선별 삭제` 
          : cleanupType === 'size'
          ? `최대 용량 ${cleanupSizeGb}GB 초과분 오래된 파일 순차 정리`
          : `${cleanupDays}일 경과 선별 삭제 후 ${cleanupSizeGb}GB 초과분 롤링 정리 (모두 적용)`),
      frequency: scheduleFreq,
      timeInfo: `${freqDesc} ${scheduleFreq !== 'ONSTART' && scheduleFreq !== 'ONLOGON' ? timeStr : ''}`.trim(),
      status: 'Ready',
      nextRunTime: nextRun,
      lastRunTime: isEn ? 'Newly registered (Idle)' : '신규 등록됨 (대기)',
      lastResult: isEn ? '0 (Ready)' : '0 (준비 완료)',
      runWithHighestPrivileges: runWithHighest,
      powershellCommand: `powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodePowerShellEncodedCommand(buildPowerShellCleanupCommandBody())}`,
      createdAt: new Date().toLocaleString(),
      logFilePath: enableAutoLogging ? cleanupLogFilePath : undefined,
      daysOfWeek: scheduleFreq === 'WEEKLY' ? [scheduleDayOfWeek] : undefined,
      dayOfMonth: scheduleFreq === 'MONTHLY' ? scheduleDayOfMonth : undefined,
      intervalHours: scheduleFreq === 'HOURLY' ? scheduleIntervalHours : undefined,
    };

    setRegisteredCleanupTasks(prev => {
      const filtered = prev.filter(t => t.taskName.toLowerCase() !== effectiveTaskName.toLowerCase());
      return [newTask, ...filtered];
    });
    setSelectedCleanupTaskId(newTask.id);

    setStatusNotification(
      isEn
        ? `Auto-cleanup task '${effectiveTaskName}' (${freqDesc}, target: ${cleanupFolder}) registered in Windows Task Scheduler.`
        : `자동정리 작업 '${effectiveTaskName}' (${freqDesc}, 대상: ${cleanupFolder})이(가) Windows 작업 스케줄러 목록에 등록되었습니다.`
    );
  };

  const handleDeleteCleanupTask = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const taskToDelete = registeredCleanupTasks.find(t => t.id === id);
    if (!taskToDelete) return;

    if (confirmDeleteTaskId !== id) {
      setConfirmDeleteTaskId(id);
      return;
    }

    setConfirmDeleteTaskId(null);
    setRegisteredCleanupTasks(prev => prev.filter(t => t.id !== id));
    if (selectedCleanupTaskId === id) {
      const remaining = registeredCleanupTasks.filter(t => t.id !== id);
      setSelectedCleanupTaskId(remaining[0]?.id || '');
    }
    setStatusNotification(
      isEn
        ? `Deleted auto-cleanup task '${taskToDelete.taskName}'.`
        : `자동정리 작업 '${taskToDelete.taskName}'이(가) 삭제되었습니다.`
    );
  };

  const handleRunCleanupTaskNow = (task: RegisteredCleanupTaskItem) => {
    setStatusNotification(
      isEn
        ? `[Web Preview] Preview notice for '${task.taskName}' (${task.targetFolder}). Actual execution runs in the Windows WPF app (.exe).`
        : `[웹 레이아웃 미리보기] '${task.taskName}' (${task.targetFolder}) 실행 안내입니다. 실제 자동정리 실행은 Windows WPF 앱(.exe)에서 수행됩니다.`
    );
  };

  const handleLoadCleanupTask = (task: RegisteredCleanupTaskItem) => {
    setCleanupFolder(task.targetFolder);
    setCleanupTaskName(task.taskName);
    setScheduleFreq(task.frequency);
    setStatusNotification(
      isEn
        ? `Loaded settings from '${task.taskName}' into the auto-cleanup form.`
        : `'${task.taskName}'의 설정이 현재 자동정리 양식에 로드되었습니다.`
    );
  };

  const handleCopyScript = () => {
    navigator.clipboard.writeText(generateCleanupScript());
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  // Filtered cleanup tasks for Master list
  const filteredCleanupTasks = registeredCleanupTasks.filter(task => {
    const matchesSearch = task.taskName.toLowerCase().includes(cleanupSearchTerm.toLowerCase()) ||
                          task.targetFolder.toLowerCase().includes(cleanupSearchTerm.toLowerCase()) ||
                          task.displayName.toLowerCase().includes(cleanupSearchTerm.toLowerCase());
    const matchesStatus = cleanupFilterStatus === 'all' ? true : task.status === 'Ready';
    return matchesSearch && matchesStatus;
  });

  const selectedCleanupTask = registeredCleanupTasks.find(t => t.id === selectedCleanupTaskId) || registeredCleanupTasks[0];

  return (
    <div className="space-y-6">
      {/* Hidden File Input for Real Folder Scanning */}
      <input
        ref={fileInputRef}
        type="file"
        // @ts-ignore
        webkitdirectory="true"
        directory="true"
        multiple
        className="hidden"
        onChange={handleFolderSelect}
      />

      {/* Unified Overview Banner (v2.27.4) */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-sky-500/40 space-y-3 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex flex-wrap items-center gap-2">
                <span>
                  {isEn
                    ? 'Time Machine Hub · Operations/Auto-Recovery · Auto Cleanup'
                    : '타임머신 통합 허브 · 운영/자동 복구 · 파일 자동정리'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono">
                  v2.28.5
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'Combines snapshot restore/compare, shared global GFS retention policies, and automatic SHA-256 verification/retry at the top, with the legacy PowerShell file cleanup tool tucked into the collapsible section below.'
                  : '스냅샷 복원/비교·공유 전역 GFS 보존 정책과 자동 SHA-256 검증/재시도 허브를 상단에 통합하고, 기존 PowerShell 파일 자동정리 도구는 하단 접이식 섹션에 정돈했습니다.'}
              </p>
            </div>
          </div>
        </div>

        {/* Real Status Notification Banner */}
        {statusNotification && (
          <div className="p-3 rounded-xl bg-indigo-950/60 border border-indigo-800/80 text-xs text-indigo-200 flex items-center justify-between animate-fadeIn">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{statusNotification}</span>
            </div>
            <button
              onClick={() => setStatusNotification(null)}
              className="text-slate-400 hover:text-white text-xs font-bold px-2 py-0.5"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Time Machine Snapshot Browser, /L Dry-Run Safe Restore & Dual Tree Compare (v2.24.0) */}
      <TimeMachineRestoreWizard
        language={language}
        defaultRepoPath={retentionRepoPath}
        defaultTargetPath={currentJob?.sourcePath ? `${currentJob.sourcePath}_Restored` : 'D:\\Restore_Sandbox'}
        realFiles={currentJob?.realFiles}
        contextLabel="cleanup"
        defaultExpanded={true}
      />

      {/* Hidden Snapshot Repo Directory Input */}
      <input
        ref={retentionRepoInputRef}
        type="file"
        // @ts-ignore
        webkitdirectory="true"
        directory="true"
        multiple
        className="hidden"
        onChange={handleSnapshotRepoSelect}
      />

      {/* Dedicated Time Machine Retention Policy Configuration Sub-Panel (v2.28.5) */}
      <RetentionPolicySubPanel
        language={language}
        uiMode={uiMode}
        repoPath={retentionRepoPath}
        policy={retentionPolicy}
        livePlan={liveRetentionPlan}
        isSampleSnapshots={isSampleSnapshots}
        onRepoPathChange={setRetentionRepoPath}
        onPolicyChange={setRetentionPolicy}
        onLoadRepoFolder={() => retentionRepoInputRef.current?.click()}
        onOpenDryRunModal={handleOpenRetentionDryRunModal}
        onResetDefaults={handleResetRetentionDefaults}
      />

      {/* Operations & Auto-Recovery Hub (v2.28.5, synced with GlobalAutomationPolicy) */}
      <OperationsHubPanel
        currentJob={currentJob}
        language={language}
        globalPolicy={globalPolicy}
        onGlobalPolicyChange={handleGlobalPolicyChange}
      />

      {/* Collapsible Legacy PowerShell File Cleanup & Cleanup Scheduler (v2.28.5) */}
      <details className="rounded-2xl border border-slate-700/80 bg-slate-900/70 p-4 group">
        <summary className="cursor-pointer select-none list-none flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-amber-300">
                {isEn
                  ? 'Legacy Old File Auto-Cleanup & Periodic Scheduler (PowerShell)'
                  : '기존 오래된 파일 자동 정리 & 정기 정리 스케줄러 (레거시 파워셸 방식)'}
              </div>
              <p className="text-[11px] text-slate-400">
                {isEn
                  ? 'Click to expand manual age/size file scanning and the PowerShell cleanup scheduler panel.'
                  : '클릭하여 기간/용량 기준 수동 파일 스캔 및 PowerShell 정리 스케줄러 패널을 펼칩니다.'}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 group-open:hidden">
            {isEn ? 'Expand ▾' : '펼치기 ▾'}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[11px] font-semibold text-amber-300 hidden group-open:inline">
            {isEn ? 'Collapse ▴' : '접기 ▴'}
          </span>
        </summary>

        <div className="mt-5 space-y-6">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 border border-slate-700 transition-colors shadow-sm cursor-pointer"
              title={isEn ? 'Open a local folder on this PC to analyze files immediately.' : '로컬 PC의 실제 폴더를 열어 파일 목록을 즉시 분석합니다.'}
            >
              <Upload className="w-3.5 h-3.5 text-blue-400" />
              <span>{isEn ? '📂 Load Local Folder' : '📂 실제 폴더 불러오기'}</span>
            </button>
            <button
              type="button"
              onClick={handleScan}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-sm cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{isEn ? 'Scan Cleanup Rules' : '정리 조건 스캔'}</span>
            </button>
          </div>

      {/* Main Grid: Left Controls Form & Right Preview/Action */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Form: Cleanup Target & Rules Config */}
        <div className="lg:col-span-1 space-y-6">
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5 shadow-lg">
            <div className="flex items-center space-x-2 border-b border-slate-800 pb-3">
              <Folder className="w-5 h-5 text-blue-400" />
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
                {isEn ? 'Step 1: Target Path & Cleanup Rules' : '1단계: 정리 대상 경로 및 조건'}
              </h3>
            </div>

            {/* Folder Path */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>{isEn ? 'Target Cleanup Folder Path' : '정리 대상 폴더 경로'}</span>
                {isRealFilesLoaded && (
                  <span className="text-[10px] text-emerald-400 font-bold">
                    {isEn ? 'Local folder linked' : '실제 로컬 폴더 연동됨'}
                  </span>
                )}
              </label>
              <input
                type="text"
                value={cleanupFolder}
                onChange={(e) => setCleanupFolder(e.target.value)}
                placeholder={isEn ? 'e.g. D:\\Backup_Storage or \\\\NAS\\Backup' : '예: D:\\Backup_Storage 또는 \\\\NAS\\Backup'}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Cleanup Mode Selection */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300">
                {isEn ? 'Cleanup Mode [Age / Size / Both]' : '정리 기준 선택 [기간 / 용량 / 모두]'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setCleanupType('days')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    cleanupType === 'days'
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300 shadow-sm'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <Clock className="w-4 h-4 mb-1 text-blue-400" />
                  <div className="text-xs font-bold">{isEn ? 'By Age' : '기간 기준'}</div>
                  <div className="text-[10px] text-slate-500">{isEn ? 'Older than N days' : 'N일 이상 경과'}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setCleanupType('size')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    cleanupType === 'size'
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300 shadow-sm'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <HardDrive className="w-4 h-4 mb-1 text-amber-400" />
                  <div className="text-xs font-bold">{isEn ? 'By Size' : '용량 기준'}</div>
                  <div className="text-[10px] text-slate-500">{isEn ? 'Exceeding N GB' : 'N GB 초과분'}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setCleanupType('both')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    cleanupType === 'both'
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300 shadow-sm'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <Zap className="w-4 h-4 mb-1 text-emerald-400" />
                  <div className="text-xs font-bold">{isEn ? 'Apply Both' : '모두 적용'}</div>
                  <div className="text-[10px] text-slate-500">{isEn ? 'Age + Size cap' : '기간 + 용량 결합'}</div>
                </button>
              </div>
            </div>

            {/* Dynamic Rule Parameters */}
            <div className="space-y-3">
              {(cleanupType === 'days' || cleanupType === 'both') && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">{isEn ? 'Retention Age (Days)' : '보존 기간 (경과 일수)'}</span>
                    <span className="text-blue-400 font-bold font-mono">
                      {isEn ? `${cleanupDays}d+ old` : `${cleanupDays}일 이상 경과`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="365"
                    value={cleanupDays}
                    onChange={(e) => setCleanupDays(parseInt(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>{isEn ? '1d' : '1일'}</span>
                    <span>{isEn ? '30d (Default)' : '30일 (기본)'}</span>
                    <span>{isEn ? '90d' : '90일'}</span>
                    <span>{isEn ? '365d' : '365일'}</span>
                  </div>
                </div>
              )}

              {(cleanupType === 'size' || cleanupType === 'both') && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">{isEn ? 'Max Allowed Folder Size' : '최대 허용 용량 한도'}</span>
                    <span className="text-amber-400 font-bold font-mono">{cleanupSizeGb} GB</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="500"
                    step="10"
                    value={cleanupSizeGb}
                    onChange={(e) => setCleanupSizeGb(parseInt(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>10 GB</span>
                    <span>50 GB</span>
                    <span>200 GB</span>
                    <span>500 GB</span>
                  </div>
                </div>
              )}
            </div>

            {/* Filter Pattern & Subdir Option */}
            <div className="space-y-3 pt-2">
              <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSubdirs}
                  onChange={(e) => setIncludeSubdirs(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded bg-slate-950 border-slate-800"
                />
                <span>{isEn ? 'Include subfolders recursively (-Recurse)' : '하위 폴더 포함 전체 재귀 검색 (-Recurse)'}</span>
              </label>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">{isEn ? 'File Extension Filter' : '정리 대상 파일 확장자 필터'}</label>
                <input
                  type="text"
                  value={filePattern}
                  onChange={(e) => setFilePattern(e.target.value)}
                  placeholder="*.*, *.log, *.bak, *.zip"
                  className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={handleScan}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md shadow-blue-600/10 cursor-pointer active:scale-95"
              >
                <Search className="w-4 h-4" />
                <span>{isEn ? 'Scan Target Files' : '대상 파일 스캔 (조건 검사)'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Middle & Right: Scanner Preview & Task Scheduler Config */}
        <div className="lg:col-span-2 space-y-6">

          {/* Section 1: Scheduler Card for Auto Cleanup */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Calendar className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
                  {isEn ? 'Step 2: Register Auto-Cleanup in Windows Task Scheduler' : '2단계: Windows 작업 스케줄러 자동정리 예약 등록'}
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={downloadCleanupTaskXml}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-medium flex items-center space-x-1 border border-slate-700 transition-colors"
                  title={isEn ? 'Export Windows Task Scheduler XML (.xml)' : '작업 스케줄러 XML 파일(.xml) 내보내기'}
                >
                  <FileCheck className="w-3 h-3 text-amber-400" />
                  <span>{isEn ? 'Export .xml' : '.xml 내보내기'}</span>
                </button>
                <button
                  onClick={downloadPowerShellScript}
                  className="px-2.5 py-1 rounded-lg bg-indigo-900/60 hover:bg-indigo-800 text-indigo-200 text-xs font-medium flex items-center space-x-1 border border-indigo-700/60 transition-colors"
                  title={isEn ? 'Download PowerShell cleanup script (.ps1)' : 'PowerShell 정리 스크립트 파일(.ps1) 다운로드'}
                >
                  <Download className="w-3 h-3" />
                  <span>{isEn ? 'Save .ps1 Script' : '.ps1 스크립트 저장'}</span>
                </button>
              </div>
            </div>

            {/* Task Name Configuration (User Editable) */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5">
                  <span className="text-amber-400 font-bold">🏷️</span>
                  <span>{isEn ? 'Scheduler Task Name' : '스케줄러 등록 작업 이름 (Task Name)'}</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  {isEn ? 'Editable custom task name' : '원하는 스케줄러 이름으로 직접 수정 가능'}
                </span>
              </div>
              <input
                type="text"
                value={cleanupTaskName}
                onChange={(e) => setCleanupTaskName(e.target.value)}
                placeholder={isEn ? 'e.g. RoboBackupStudio_AutoCleanup' : '예: RoboBackupStudio_AutoCleanup'}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono font-semibold text-amber-300 focus:border-amber-500 focus:outline-none placeholder-slate-600"
              />
            </div>

            {/* Scheduler Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Frequency */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400">{isEn ? 'Trigger Frequency' : '실행 트리거 주기'}</label>
                <select
                  value={scheduleFreq}
                  onChange={(e) => setScheduleFreq(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="DAILY">{isEn ? '📅 Daily' : '📅 매일 실행 (Daily)'}</option>
                  <option value="WEEKLY">{isEn ? '🗓️ Weekly' : '🗓️ 매주 특정 요일 (Weekly)'}</option>
                  <option value="MONTHLY">{isEn ? '📆 Monthly' : '📆 매월 지정 일자 (Monthly)'}</option>
                  <option value="HOURLY">{isEn ? '⏱️ Hourly Interval' : '⏱️ 매시간 간격 반복 (Hourly)'}</option>
                  <option value="ONSTART">{isEn ? '⚡ At Startup' : '⚡ 시스템 시작 시 (At Startup)'}</option>
                  <option value="ONLOGON">{isEn ? '🔑 At Logon' : '🔑 사용자 로그온 시 (At Logon)'}</option>
                </select>
              </div>

              {/* Sub-Frequency Details (Weekly Day / Monthly Day / Hourly Interval) */}
              {scheduleFreq === 'WEEKLY' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400">{isEn ? 'Day of Week' : '실행 요일'}</label>
                  <select
                    value={scheduleDayOfWeek}
                    onChange={(e) => setScheduleDayOfWeek(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-300 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="MON">{isEn ? 'Monday (MON)' : '월요일 (MON)'}</option>
                    <option value="TUE">{isEn ? 'Tuesday (TUE)' : '화요일 (TUE)'}</option>
                    <option value="WED">{isEn ? 'Wednesday (WED)' : '수요일 (WED)'}</option>
                    <option value="THU">{isEn ? 'Thursday (THU)' : '목요일 (THU)'}</option>
                    <option value="FRI">{isEn ? 'Friday (FRI)' : '금요일 (FRI)'}</option>
                    <option value="SAT">{isEn ? 'Saturday (SAT)' : '토요일 (SAT)'}</option>
                    <option value="SUN">{isEn ? 'Sunday (SUN)' : '일요일 (SUN)'}</option>
                  </select>
                </div>
              )}

              {scheduleFreq === 'MONTHLY' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400">{isEn ? 'Day of Month' : '실행 일자 (매월)'}</label>
                  <select
                    value={scheduleDayOfMonth}
                    onChange={(e) => setScheduleDayOfMonth(parseInt(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-300 focus:border-amber-500 focus:outline-none"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>{isEn ? `Day ${d}` : `${d}일`}</option>
                    ))}
                  </select>
                </div>
              )}

              {scheduleFreq === 'HOURLY' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400">{isEn ? 'Interval (Hours)' : '반복 간격 (시간)'}</label>
                  <select
                    value={scheduleIntervalHours}
                    onChange={(e) => setScheduleIntervalHours(parseInt(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-300 focus:border-amber-500 focus:outline-none"
                  >
                    <option value={1}>{isEn ? 'Every 1 hour' : '1시간 간격'}</option>
                    <option value={2}>{isEn ? 'Every 2 hours (Default)' : '2시간 간격 (기본)'}</option>
                    <option value={4}>{isEn ? 'Every 4 hours' : '4시간 간격'}</option>
                    <option value={6}>{isEn ? 'Every 6 hours' : '6시간 간격'}</option>
                    <option value={12}>{isEn ? 'Every 12 hours' : '12시간 간격'}</option>
                  </select>
                </div>
              )}

              {/* Start Date */}
              {scheduleFreq !== 'ONSTART' && scheduleFreq !== 'ONLOGON' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400">{isEn ? 'Start Date' : '시작 날짜'}</label>
                  <input
                    type="date"
                    value={scheduleStartDate}
                    onChange={(e) => setScheduleStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-slate-200 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              {/* Start Time */}
              {scheduleFreq !== 'ONSTART' && scheduleFreq !== 'ONLOGON' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-400">{isEn ? 'Start Time' : '시작 시간'}</label>
                  <div className="flex items-center space-x-1">
                    <select
                      value={scheduleHour}
                      onChange={(e) => setScheduleHour(parseInt(e.target.value))}
                      className="flex-1 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-slate-200 focus:border-blue-500 focus:outline-none"
                    >
                      {Array.from({ length: 24 }).map((_, i) => (
                        <option key={i} value={i}>{isEn ? `${String(i).padStart(2, '0')}h` : `${String(i).padStart(2, '0')}시`}</option>
                      ))}
                    </select>
                    <span className="text-slate-500 font-bold">:</span>
                    <select
                      value={scheduleMinute}
                      onChange={(e) => setScheduleMinute(parseInt(e.target.value))}
                      className="flex-1 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-slate-200 focus:border-blue-500 focus:outline-none"
                    >
                      {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => (
                        <option key={m} value={m}>{isEn ? `${String(m).padStart(2, '0')}m` : `${String(m).padStart(2, '0')}분`}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Auto Logging Option Box */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={enableAutoLogging}
                    onChange={(e) => setEnableAutoLogging(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded bg-slate-900 border-slate-800"
                  />
                  <span>
                    {isEn
                      ? 'Append cleanup execution records to log file (Out-File Append)'
                      : '자동정리 집행 내역 전용 로그 파일 기록 (Out-File Append)'}
                  </span>
                </span>
                <span className="text-[10px] text-emerald-400 font-mono">PowerShell Logging</span>
              </label>

              {enableAutoLogging && (
                <input
                  type="text"
                  value={cleanupLogFilePath}
                  onChange={(e) => setCleanupLogFilePath(e.target.value)}
                  placeholder={isEn ? 'e.g. C:\\RoboBackupStudio\\Logs\\AutoCleanup.log' : '예: C:\\RoboBackupStudio\\Logs\\AutoCleanup.log'}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-emerald-300 focus:outline-none"
                />
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runWithHighest}
                  onChange={(e) => setRunWithHighest(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded bg-slate-950 border-slate-800"
                />
                <span>{isEn ? 'Run with highest administrator privileges (/rl HIGHEST)' : '관리자 권한 최고 등급 실행 (/rl HIGHEST)'}</span>
              </label>

              <button
                onClick={handleRegisterScheduler}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md shadow-amber-600/20 cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>{isEn ? 'Register Cleanup in Task Scheduler' : '윈도우 작업 스케줄러에 자동정리 등록'}</span>
              </button>
            </div>

            {/* Generated Script Bar */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 flex items-center space-x-1">
                  <Terminal className="w-3.5 h-3.5 text-blue-400" />
                  <span>{isEn ? 'Scheduler CLI Command (schtasks / PowerShell)' : '스케줄러 생성 CLI 명령어 (schtasks / PowerShell)'}</span>
                </span>
                <button
                  onClick={handleCopyScript}
                  className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center space-x-1 font-medium transition-colors"
                >
                  {copiedScript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedScript ? (isEn ? 'Copied' : '복사 완료') : (isEn ? 'Copy Command' : '명령어 복사')}</span>
                </button>
              </div>
              <p className="text-[11px] font-mono text-slate-300 truncate bg-slate-900/60 p-2 rounded border border-slate-800">
                {generateCleanupScript()}
              </p>
            </div>
          </div>

          {/* Section 2: Live Preview & Manual Immediate Cleanup Execution */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col min-h-[320px] shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>{isEn ? 'Scan Results & Cleanup Queue' : '스캔 결과 및 정리 대상 목록'}</span>
              </h3>
              <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                {activeFiles.length > 0
                  ? (isEn ? `${activeFiles.length} file(s) tracked` : `${activeFiles.length}개 파일 관리 중`)
                  : (isEn ? 'Idle' : '스캔 대기 중')}
              </span>
            </div>

            {/* Status Message */}
            <div className="mb-3 p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs flex items-center space-x-2">
              <Info className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="text-slate-300">{statusMessage}</span>
            </div>

            {/* Table list */}
            <div className="flex-1 overflow-y-auto border border-slate-800 rounded-xl bg-slate-950 divide-y divide-slate-900 max-h-[220px]">
              {hasScanned ? (
                scanResult.length > 0 ? (
                  scanResult.map((file) => (
                    <div key={file.id} className="p-2.5 flex items-center justify-between hover:bg-slate-900/40 transition-colors text-xs font-mono">
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className="p-1.5 rounded-md bg-red-500/10 text-red-400">
                          <Trash2 className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-slate-200 font-bold truncate">{file.name}</p>
                          <p className="text-[10px] text-slate-500 truncate">{file.path}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-4">
                        <p className="text-slate-300 font-bold">
                          {file.sizeMb >= 1024 ? `${(file.sizeMb / 1024).toFixed(2)} GB` : `${file.sizeMb.toFixed(2)} MB`}
                        </p>
                        <p className="text-[10px] text-red-400 font-semibold">
                          {isEn
                            ? `${file.lastModifiedDaysAgo}d old (${file.lastModifiedDate || 'Recorded'})`
                            : `${file.lastModifiedDaysAgo}일 경과 (${file.lastModifiedDate || '기록'})`}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="h-32 flex flex-col items-center justify-center text-slate-500 space-y-2 p-6">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500/80" />
                    <p className="text-xs">
                      {isEn
                        ? 'No files match the configured retention/size thresholds. Storage is within limits.'
                        : '설정한 삭제 조건(보존 기간/용량)에 부합하는 파일이 없습니다. 공간이 충분합니다.'}
                    </p>
                  </div>
                )
              ) : (
                <div className="h-32 flex flex-col items-center justify-center text-slate-500 space-y-2 p-6 text-center">
                  <Folder className="w-8 h-8 text-slate-700" />
                  <p className="text-xs">
                    {isEn ? (
                      <>Click "📂 Load Local Folder" above or<br/>click "Scan Cleanup Rules" to preview files matching your criteria.</>
                    ) : (
                      <>상단의 "📂 실제 폴더 불러오기" 버튼을 누르거나<br/>"정리 조건 스캔" 단추를 클릭하여 조건에 맞는 삭제 대상 목록을 확인하세요.</>
                    )}
                  </p>
                </div>
              )}
            </div>

            {/* Action Trigger */}
            {hasScanned && scanResult.length > 0 && (
              <div className="pt-4 mt-auto space-y-2">
                {confirmExecuteCleanup ? (
                  <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/60 space-y-2 animate-fadeIn">
                    <p className="text-xs text-rose-200 font-semibold">
                      {isEn
                        ? `⚠️ Permanently remove ${scanResult.length} file(s) (${(scanResult.reduce((sum, f) => sum + f.sizeMb, 0) / 1024).toFixed(2)} GB)? This cannot be undone.`
                        : `⚠️ 총 ${scanResult.length}개 파일 (${(scanResult.reduce((sum, f) => sum + f.sizeMb, 0) / 1024).toFixed(2)} GB)을 영구 정리하시겠습니까? 이 작업은 취소할 수 없습니다.`}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExecuteCleanup}
                        disabled={isDeleting}
                        className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-colors cursor-pointer"
                      >
                        {isEn ? 'Yes, Delete Permanently' : '예, 영구 삭제 실행'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmExecuteCleanup(false)}
                        className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                      >
                        {isEn ? 'Cancel' : '취소'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={handleExecuteCleanup}
                    disabled={isDeleting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-lg shadow-red-600/20 cursor-pointer active:scale-98"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-300 animate-pulse" />
                    <span>
                      {isDeleting
                        ? (isEn ? 'Deleting files permanently...' : '영구 삭제 처리 중...')
                        : (isEn
                          ? `Clean Up ${scanResult.length} Matched File(s) Now (${(scanResult.reduce((sum, f) => sum + f.sizeMb, 0) / 1024).toFixed(2)} GB)`
                          : `감지된 ${scanResult.length}개 파일 (${(scanResult.reduce((sum, f) => sum + f.sizeMb, 0) / 1024).toFixed(2)} GB) 즉시 정리 실행`)}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ==================================================================== */}
      {/* 🚀 STEP 3: MASTER-DETAIL REGISTERED AUTO-CLEANUP TASKS & INSPECTOR    */}
      {/* ==================================================================== */}
      <div className="p-6 rounded-2xl bg-slate-900 border-2 border-amber-500/40 shadow-xl space-y-5">
        
        {/* Panel Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                <List className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                <span>{isEn ? '📋 Registered Auto-Cleanup Tasks' : '📋 자동정리 스케줄러 등록 현황'}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                  {isEn ? `${registeredCleanupTasks.length} Task(s)` : `총 ${registeredCleanupTasks.length}개 작업 등록됨`}
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Inspect auto-cleanup jobs registered in Windows Task Scheduler, view rules, target paths, and PowerShell commands, or run/delete tasks.'
                : 'Windows 작업 스케줄러에 등록된 자동정리 작업 목록을 확인하고, 항목을 클릭하여 세부 정리 규칙, 대상 경로, 명령어 확인 및 즉시 실행/삭제할 수 있습니다.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setStatusNotification(
                  isEn
                    ? '[Web Preview] Refreshed browser-stored auto-cleanup task list. (Live schtasks queries run in the Windows .exe.)'
                    : '[웹 레이아웃 미리보기] 브라우저 저장 자동정리 작업 목록을 새로고침했습니다. (실제 schtasks 조회는 Windows .exe에서 실행됩니다.)'
                );
              }}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              <span>{isEn ? 'Refresh' : '새로고침'}</span>
            </button>
            {registeredCleanupTasks.length === 0 && (
              <button
                onClick={() => {
                  const samples = getSampleCleanupTasks(isEn);
                  setRegisteredCleanupTasks(samples);
                  setSelectedCleanupTaskId(samples[0]?.id || '');
                  setStatusNotification(
                    isEn
                      ? 'Loaded 2 recommended sample auto-cleanup tasks.'
                      : '권장 자동정리 예제 작업 2건을 불러왔습니다.'
                  );
                }}
                className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-semibold transition-colors"
                title={isEn ? 'Load recommended sample auto-cleanup tasks' : '권장 자동정리 샘플 작업 불러오기'}
              >
                <span>{isEn ? '💡 Load Sample Tasks' : '💡 예시 작업 불러오기'}</span>
              </button>
            )}
            <button
              onClick={handleRegisterScheduler}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEn ? 'Register Current Rule' : '현재 설정 등록'}</span>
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
                  value={cleanupSearchTerm}
                  onChange={(e) => setCleanupSearchTerm(e.target.value)}
                  placeholder={isEn ? 'Search task name or target path...' : '작업 이름, 대상 경로 검색...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-[11px]">
                <button
                  onClick={() => setCleanupFilterStatus('all')}
                  className={`px-2 py-1 rounded-lg font-semibold transition-colors ${cleanupFilterStatus === 'all' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  {isEn ? 'All' : '전체'}
                </button>
                <button
                  onClick={() => setCleanupFilterStatus('ready')}
                  className={`px-2 py-1 rounded-lg font-semibold transition-colors ${cleanupFilterStatus === 'ready' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  {isEn ? 'Ready' : '준비'}
                </button>
              </div>
            </div>

            {/* Cleanup Tasks List Items */}
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {filteredCleanupTasks.length === 0 ? (
                <div className="p-8 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
                    <List className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-300">
                      {registeredCleanupTasks.length === 0
                        ? (isEn ? 'No auto-cleanup schedules registered.' : '등록된 자동정리 스케줄이 없습니다.')
                        : (isEn ? 'No tasks match your search filter.' : '검색 조건과 일치하는 작업이 없습니다.')}
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                      {registeredCleanupTasks.length === 0
                        ? (isEn ? 'Configure a target folder and schedule above, then click [Register Cleanup in Task Scheduler].' : '상단에서 대상 폴더와 정리 주기를 설정한 후 [자동정리 등록]을 클릭하세요.')
                        : (isEn ? 'Change your search query or reset filters.' : '검색어를 변경하거나 필터를 초기화하세요.')}
                    </p>
                  </div>
                </div>
              ) : (
                filteredCleanupTasks.map((task) => {
                  const isSelected = selectedCleanupTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedCleanupTaskId(task.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-slate-800/90 border-amber-500 ring-1 ring-amber-500 shadow-md'
                          : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-900 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="flex items-center space-x-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${task.status === 'Running' ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
                          <span className="text-xs font-bold text-slate-100 truncate font-mono">
                            {task.taskName}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          task.status === 'Running' 
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        }`}>
                          {task.status === 'Running' ? (isEn ? 'Running' : '실행 중') : (isEn ? 'Ready' : '준비 완료')}
                        </span>
                      </div>

                      <div className="text-[11px] font-medium text-slate-300 truncate mb-1">
                        {task.displayName}
                      </div>

                      <div className="text-[10px] text-amber-300/80 truncate mb-1.5 font-mono">
                        📁 {task.targetFolder}
                      </div>

                      <div className="flex flex-wrap items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/60">
                        <span className="text-amber-400 font-semibold">{task.timeInfo}</span>
                        <span className="text-slate-500">{task.nextRunTime}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <p className="text-[11px] text-slate-500">
              {isEn
                ? '💡 Click a task on the left to inspect its rules, target path, PowerShell CLI command, or run/delete it.'
                : '💡 작업을 클릭하면 우측에서 세부 정리 규칙, 대상 경로, PowerShell 명령어 확인 및 수동 실행/삭제할 수 있습니다.'}
            </p>

          </div>

          {/* RIGHT DETAIL INSPECTOR COLUMN (7 Cols) */}
          <div className="lg:col-span-7 bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-4">
            
            {selectedCleanupTask ? (
              <>
                {/* Selected Task Top Banner */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                  <div>
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="text-amber-400 font-bold text-sm font-mono">{selectedCleanupTask.taskName}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {selectedCleanupTask.status === 'Running'
                          ? (isEn ? '🟢 Running' : '🟢 실행 중 (Running)')
                          : (isEn ? '🟢 Ready' : '🟢 준비 완료 (Ready)')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 font-semibold">{selectedCleanupTask.displayName}</div>
                  </div>

                  {/* Task Quick Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                    <button
                      onClick={() => handleRunCleanupTaskNow(selectedCleanupTask)}
                      className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-sm"
                      title={isEn ? 'Run selected auto-cleanup task immediately' : '선택된 자동정리 작업 즉시 실행'}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isEn ? 'Run Now' : '즉시 실행'}</span>
                    </button>
                    <button
                      onClick={() => handleLoadCleanupTask(selectedCleanupTask)}
                      className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
                      title={isEn ? 'Load this task configuration into the form' : '이 작업의 설정을 현재 양식으로 가져오기'}
                    >
                      <span>{isEn ? 'Load Config' : '설정 불러오기'}</span>
                    </button>
                    {confirmDeleteTaskId === selectedCleanupTask.id ? (
                      <div className="flex items-center space-x-1.5 bg-rose-950/80 border border-rose-500/60 px-2 py-1 rounded-lg">
                        <span className="text-[11px] text-rose-200 font-semibold">{isEn ? 'Delete?' : '삭제할까요?'}</span>
                        <button
                          onClick={(e) => handleDeleteCleanupTask(selectedCleanupTask.id, e)}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                        >
                          {isEn ? 'Confirm' : '확인'}
                        </button>
                        <button
                          onClick={() => setConfirmDeleteTaskId(null)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold"
                        >
                          {isEn ? 'Cancel' : '취소'}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={(e) => handleDeleteCleanupTask(selectedCleanupTask.id, e)}
                        className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/60 text-xs font-semibold transition-colors"
                        title={isEn ? 'Delete this auto-cleanup task from the scheduler' : '스케줄러에서 이 자동정리 작업 삭제'}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isEn ? 'Delete' : '삭제'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Properties Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  
                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1 sm:col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 block">
                      {isEn ? '📂 Target Directory (Target Path)' : '📂 자동정리 대상 디렉터리 (Target Path)'}
                    </span>
                    <span className="font-mono text-amber-300 text-[11px] break-all">{selectedCleanupTask.targetFolder}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '⚙️ Cleanup Rule' : '⚙️ 적용 정리 규칙'}</span>
                    <span className="text-slate-200 font-semibold">{selectedCleanupTask.ruleDescription}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '⏰ Schedule & Time' : '⏰ 실행 주기 & 시각'}</span>
                    <span className="text-slate-200 font-semibold">{selectedCleanupTask.timeInfo}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '⏱️ Next Scheduled Run' : '⏱️ 다음 실행 예정 일시'}</span>
                    <span className="text-indigo-300 font-semibold">{selectedCleanupTask.nextRunTime}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '📊 Last Run Result' : '📊 최근 실행 결과'}</span>
                    <span className="text-emerald-400 font-semibold">{selectedCleanupTask.lastResult}</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1 sm:col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 block">{isEn ? '🛡️ Privilege Level' : '🛡️ 실행 권한 수준'}</span>
                    <span className="text-amber-300 font-semibold">
                      {selectedCleanupTask.runWithHighestPrivileges
                        ? (isEn ? 'Highest Administrator Privileges (/RL HIGHEST)' : '최고 관리자 권한 (/RL HIGHEST)')
                        : (isEn ? 'Standard User Privileges' : '일반 사용자 권한')}
                    </span>
                  </div>

                </div>

                {/* Execution Command Details */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300 flex items-center space-x-1">
                      <Terminal className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isEn ? 'Scheduled Unattended PowerShell CLI Command' : '스케줄러 연동 무인 PowerShell CLI 명령어'}</span>
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(selectedCleanupTask.powershellCommand);
                        setStatusNotification(
                          isEn
                            ? `Copied command for '${selectedCleanupTask.taskName}' to clipboard.`
                            : `'${selectedCleanupTask.taskName}' 명령어가 클립보드에 복사되었습니다.`
                        );
                      }}
                      className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center space-x-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{isEn ? 'Copy Command' : '명령어 복사'}</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-amber-300 whitespace-pre-wrap break-all leading-relaxed max-h-[120px] overflow-y-auto">
                    {selectedCleanupTask.powershellCommand}
                  </pre>
                </div>
              </>
            ) : (
              <div className="p-12 text-center text-slate-500 space-y-2">
                <p className="text-xs">
                  {isEn ? 'Select an auto-cleanup task from the list on the left.' : '좌측 목록에서 자동정리 작업을 선택하세요.'}
                </p>
              </div>
            )}

          </div>

        </div>

      </div>
        </div>
      </details>

      <RetentionDryRunModal
        isOpen={isRetentionModalOpen}
        language={language}
        plan={retentionDryRunPlan}
        isUsingSampleData={isSampleSnapshots}
        onClose={() => setIsRetentionModalOpen(false)}
        onConfirmPrune={handleConfirmRetentionPrune}
        onExportLog={(msg) => setStatusNotification(msg)}
      />

    </div>
  );
};
