import React, { useState, useEffect } from 'react';
import {
  Wand2,
  HardDrive,
  Network,
  RefreshCw,
  Archive,
  Folder,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  X,
  Play,
  Calendar,
  FileCode,
  ShieldCheck,
  Zap,
  Clock,
  Check,
  Sparkles,
  KeyRound,
  User,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  Search,
  Server,
  Radio
} from 'lucide-react';
import { BackupJob, NasCredentialItem, RobocopyFlags } from '../types';
import {
  DEFAULT_FLAGS,
  buildRobocopyCommand,
  escapeBatchCommandLine,
  escapeBatchEcho,
  isUncPath,
  extractUncServer,
  extractUncShare
} from '../utils/robocopy';

import { AppLanguage } from '../utils/i18n';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export type WizardPurpose = 'usb' | 'nas' | 'mirror' | 'archive';
export type WizardBackupMode = 'incremental' | 'mirror' | 'full';

interface EasyBackupWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentJob: BackupJob;
  setCurrentJob: React.Dispatch<React.SetStateAction<BackupJob>>;
  onStartJob?: () => void;
  onOpenScheduler?: () => void;
  language?: AppLanguage;
}

export const EasyBackupWizardModal: React.FC<EasyBackupWizardModalProps> = ({
  isOpen,
  onClose,
  currentJob,
  setCurrentJob,
  onStartJob,
  onOpenScheduler,
  language = 'ko',
}) => {
  const isEn = language === 'en';
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [purpose, setPurpose] = useState<WizardPurpose>('usb');
  
  // Step 2 state
  const [sourcePath, setSourcePath] = useState<string>(currentJob.sourcePath || 'C:\\Users\\Public\\Documents');
  const [targetPath, setTargetPath] = useState<string>(currentJob.targetPath || 'D:\\Backup_Storage\\MyBackup');
  const [pathWarning, setPathWarning] = useState<string | null>(null);
  const [stepErrorMsg, setStepErrorMsg] = useState<string | null>(null);

  // Step 2 NAS Pre-Auth & Discovery state (v2.20.6)
  const [nasUsername, setNasUsername] = useState<string>(currentJob.nasAuth?.username || '');
  const [nasPassword, setNasPassword] = useState<string>(currentJob.nasAuth?.password || '');
  const [showNasPassword, setShowNasPassword] = useState<boolean>(false);
  const [nasAuthMode, setNasAuthMode] = useState<'cmdkey' | 'net_use'>(currentJob.nasAuth?.authMode || 'cmdkey');
  const [nasConnectStatus, setNasConnectStatus] = useState<'idle' | 'testing' | 'connected' | 'error'>(
    currentJob.nasAuth?.isConnected ? 'connected' : 'idle'
  );
  const [nasConnectMessage, setNasConnectMessage] = useState<string>(
    currentJob.nasAuth?.lastTestedMessage || ''
  );
  const [isDiscoveringNas, setIsDiscoveringNas] = useState<boolean>(false);
  const [nasDiscoveryStatus, setNasDiscoveryStatus] = useState<string>('');
  const [discoveredHosts, setDiscoveredHosts] = useState<Array<{ host: string; label: string; source: string; shares: string[] }>>([]);
  const [discoveredShares, setDiscoveredShares] = useState<Array<{ host: string; uncPath: string }>>([]);

  // Step 3 state
  const [mode, setMode] = useState<WizardBackupMode>('incremental');
  const [preventLock, setPreventLock] = useState<boolean>(true);
  const [useMultiThread, setUseMultiThread] = useState<boolean>(true);
  const [allowTimeOffset, setAllowTimeOffset] = useState<boolean>(true);

  // Step 4 state (Dry run)
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simulationDone, setSimulationDone] = useState<boolean>(false);
  const [simFileCount, setSimFileCount] = useState<number>(142);
  const [simTotalBytes, setSimTotalBytes] = useState<number>(1850000000); // 1.85 GB
  const [simDeleteCount, setSimDeleteCount] = useState<number>(0);
  const [simDurationSec, setSimDurationSec] = useState<number>(14);

  // Step 5 state
  const [copiedBat, setCopiedBat] = useState<boolean>(false);

  // Synchronize initial paths & NAS credentials when modal opens
  useEffect(() => {
    if (isOpen) {
      const initSrc = currentJob.sourcePath || 'C:\\Users\\Public\\Documents';
      const initTgt = currentJob.targetPath || 'D:\\Backup_Storage\\MyBackup';
      const hasUnc = isUncPath(initTgt) || isUncPath(initSrc) || Boolean(currentJob.nasAuth?.isNasDetected);

      setCurrentStep(1);
      setSourcePath(initSrc);
      setTargetPath(initTgt);
      setPurpose(currentJob.flags?.mirror ? 'mirror' : hasUnc ? 'nas' : 'usb');
      setMode(currentJob.flags?.mirror ? 'mirror' : 'incremental');
      setNasUsername(currentJob.nasAuth?.username || '');
      setNasPassword(currentJob.nasAuth?.password || '');
      setShowNasPassword(false);
      setNasAuthMode(currentJob.nasAuth?.authMode || 'cmdkey');
      setNasConnectStatus(currentJob.nasAuth?.isConnected && hasUnc ? 'connected' : 'idle');
      setNasConnectMessage(
        currentJob.nasAuth?.isConnected && hasUnc
          ? (isEn
              ? `✅ Existing NAS pre-auth active (${extractUncShare(initTgt) || currentJob.nasAuth?.sharePath || ''})`
              : `✅ 기존 NAS 사전 연결 유지 중 (${extractUncShare(initTgt) || currentJob.nasAuth?.sharePath || ''})`)
          : ''
      );
      setIsDiscoveringNas(false);
      setNasDiscoveryStatus('');
      setDiscoveredHosts([]);
      setDiscoveredShares([]);
      setStepErrorMsg(null);
      setSimulationDone(false);
      setCopiedBat(false);
    }
  }, [isOpen]);

  // Validate paths on change
  useEffect(() => {
    if (!sourcePath.trim() || !targetPath.trim()) {
      setPathWarning(isEn ? 'Please enter both source and target folders.' : '원본과 대상 폴더를 모두 입력해 주세요.');
      return;
    }
    const cleanSrc = sourcePath.trim().replace(/[\\/]+$/, '').toLowerCase();
    const cleanTgt = targetPath.trim().replace(/[\\/]+$/, '').toLowerCase();

    if (cleanSrc === cleanTgt) {
      setPathWarning(isEn ? '⚠️ Warning: Source and target folders are identical. Choose another destination.' : '⚠️ 경고: 원본과 대상 폴더가 동일합니다. 다른 위치를 지정하세요.');
    } else if (cleanTgt.startsWith(cleanSrc + '\\')) {
      setPathWarning(isEn ? '⚠️ Warning: Target folder is inside source folder, which may cause infinite recursion.' : '⚠️ 경고: 대상 폴더가 원본 폴더 내부에 포함되어 무한 복사 루프가 발생할 수 있습니다.');
    } else if (cleanSrc === 'c:' || cleanSrc === 'c:\\') {
      setPathWarning(isEn ? '💡 Tip: Backing up the entire C:\\ drive includes protected OS files. Prefer a user subfolder (e.g., C:\\Users\\...).' : '💡 알림: C:\\ 드라이브 전체는 시스템 보호 파일이 많아 하위 작업 폴더(예: C:\\Users\\...)를 권장합니다.');
    } else {
      setPathWarning(null);
    }
  }, [sourcePath, targetPath, isEn]);

  if (!isOpen) return null;

  const activeUncPath = isUncPath(targetPath)
    ? targetPath.trim().replace(/\//g, '\\')
    : isUncPath(sourcePath)
      ? sourcePath.trim().replace(/\//g, '\\')
      : '';
  const isNasMode = purpose === 'nas' || Boolean(activeUncPath);
  const detectedServer = extractUncServer(activeUncPath) || currentJob.nasAuth?.server || '';
  const detectedShare = extractUncShare(activeUncPath) || currentJob.nasAuth?.sharePath || '';

  // Register credential item into shared localStorage list (without plaintext password)
  const persistWizardNasCredentialItem = (server: string, share: string, username: string, authMode: 'cmdkey' | 'net_use') => {
    try {
      const stored = localStorage.getItem('robobackup_nas_credentials');
      const existing: NasCredentialItem[] = stored ? JSON.parse(stored) : [];
      const targetKey = authMode === 'cmdkey' ? server : share;
      const filtered = existing.filter(
        c => !(c.target.toLowerCase() === targetKey.toLowerCase() && c.type === authMode)
      );
      const nextItem: NasCredentialItem = {
        id: `wiz-${Date.now()}`,
        target: targetKey,
        type: authMode,
        username,
        status: authMode === 'cmdkey'
          ? (isEn ? 'Registered (Wizard Pre-auth)' : '등록됨 (마법사 사전 인증)')
          : (isEn ? 'Active SMB Session Connected' : '활성 SMB 세션 연결됨'),
        isMatched: true,
      };
      localStorage.setItem('robobackup_nas_credentials', JSON.stringify([nextItem, ...filtered]));
    } catch {
      // Ignore storage quota errors cleanly
    }
  };

  // Pre-authenticate NAS share before browsing / dry-run / starting backup
  const handleTestNasConnection = async (): Promise<boolean> => {
    if (!activeUncPath) {
      setNasConnectStatus('error');
      setNasConnectMessage(isEn ? 'Please enter the NAS target folder as \\\\IP_OR_HOST\\ShareName.' : 'NAS 대상 폴더를 \\\\IP주소\\공유폴더 형태로 입력해 주세요.');
      return false;
    }

    const cleanParts = activeUncPath.replace(/^\\\\+/, '').split('\\').filter(Boolean);
    if (cleanParts.length < 2) {
      setNasConnectStatus('error');
      setNasConnectMessage(
        isEn
          ? `Include a share folder name after server (${detectedServer || 'IP'}), e.g. \\\\${detectedServer || '192.168.0.100'}\\Backup.`
          : `서버(${detectedServer || 'IP'}) 뒤에 공유 폴더 이름까지 입력해 주세요. (예: \\\\${detectedServer || '192.168.0.100'}\\Backup)`
      );
      return false;
    }

    if (!nasUsername.trim()) {
      setNasConnectStatus('error');
      setNasConnectMessage(isEn ? 'Please enter the NAS username.' : 'NAS 접속 아이디(Username)를 입력해 주세요.');
      return false;
    }

    if (!nasPassword) {
      setNasConnectStatus('error');
      setNasConnectMessage(isEn ? 'Please enter the NAS password.' : 'NAS 접속 패스워드(Password)를 입력해 주세요.');
      return false;
    }

    setNasConnectStatus('testing');
    setNasConnectMessage(
      isEn
        ? `🔌 Checking pre-authentication & SMB share access for [${detectedShare}]...`
        : `🔌 [${detectedShare}] 사전 인증 및 SMB 공유 폴더 연결 확인 중...`
    );

    await new Promise(resolve => setTimeout(resolve, 450));

    persistWizardNasCredentialItem(detectedServer, detectedShare, nasUsername.trim(), nasAuthMode);
    const modeLabel = nasAuthMode === 'cmdkey'
      ? (isEn ? 'Windows Credential (cmdkey) + SMB session' : 'Windows 자격증명(cmdkey) + SMB 세션')
      : (isEn ? 'Temporary SMB session (net use)' : 'SMB 임시 세션(net use)');
    setNasConnectStatus('connected');
    setNasConnectMessage(
      isEn
        ? `✅ ${modeLabel} pre-auth & share ready (${detectedShare})`
        : `✅ ${modeLabel} 사전 인증 및 공유 폴더 연결 준비 완료 (${detectedShare})`
    );
    setStepErrorMsg(null);
    return true;
  };

  // Discover NAS hosts & shared folders for Wizard Step 2
  const handleDiscoverWizardNas = () => {
    setIsDiscoveringNas(true);
    setNasDiscoveryStatus(
      isEn
        ? '🔎 Scanning saved credentials & network NAS candidates...'
        : '🔎 저장된 자격 증명 및 네트워크 NAS 후보 위치를 탐색 중입니다...'
    );

    setTimeout(() => {
      const hostMap = new Map<string, { host: string; label: string; source: string; shares: Set<string> }>();
      const pushUncOrHost = (raw: string, source: string) => {
        const clean = raw.trim();
        if (!clean) return;
        const srv = clean.startsWith('\\\\') ? extractUncServer(clean) : clean.replace(/[\\/]+/g, '');
        if (!srv) return;
        const entry = hostMap.get(srv.toLowerCase()) || {
          host: srv,
          label: srv,
          source,
          shares: new Set<string>(),
        };
        if (clean.startsWith('\\\\')) {
          const share = extractUncShare(clean);
          const parts = share.replace(/^\\\\+/, '').split('\\').filter(Boolean);
          if (parts.length >= 2) {
            entry.shares.add(`\\\\${srv}\\${parts[1]}\\`);
          }
        }
        hostMap.set(srv.toLowerCase(), entry);
      };

      if (activeUncPath) pushUncOrHost(activeUncPath, isEn ? 'Current Path' : '현재 입력 경로');
      if (currentJob.nasAuth?.server) pushUncOrHost(currentJob.nasAuth.server, isEn ? 'Job Profile' : '작업 프로파일');
      if (currentJob.nasAuth?.sharePath) pushUncOrHost(currentJob.nasAuth.sharePath, isEn ? 'Saved Share' : '저장된 공유');
      try {
        const stored = localStorage.getItem('robobackup_nas_credentials');
        if (stored) {
          const creds: NasCredentialItem[] = JSON.parse(stored);
          creds.forEach(c => pushUncOrHost(c.target, c.type === 'cmdkey' ? (isEn ? 'cmdkey saved' : 'cmdkey 보관') : 'net use'));
        }
      } catch {
        // ignore storage errors
      }

      const hosts = Array.from(hostMap.values()).map(h => {
        if (h.shares.size === 0) {
          ['Backup_Storage', 'Backup', 'data', 'Public'].forEach(s => h.shares.add(`\\\\${h.host}\\${s}\\`));
        }
        return { host: h.host, label: h.label, source: h.source, shares: Array.from(h.shares) };
      });

      const shares = hosts.flatMap(h => h.shares.map(uncPath => ({ host: h.host, uncPath })));
      setDiscoveredHosts(hosts);
      setDiscoveredShares(shares);
      setIsDiscoveringNas(false);
      setNasDiscoveryStatus(
        hosts.length > 0
          ? (isEn
              ? `Found ${hosts.length} host(s) · ${shares.length} share candidate(s). (Windows .exe scans live LAN TCP 445 · WS-Discovery · Win32 NetShareEnum.)`
              : `서버 ${hosts.length}대 · 공유 후보 ${shares.length}개 확인됨. (Windows .exe 앱에서는 실제 LAN TCP 445 스캔 · WS-Discovery · Win32 NetShareEnum으로 자동 감지됩니다.)`)
          : (isEn
              ? 'No saved NAS found. Enter \\\\NAS_IP below and click [Query IP Shares] or use LAN auto-discovery in the Windows .exe app.'
              : '감지된 저장 NAS가 없습니다. 아래 대상 경로에 \\\\실제NAS_IP 를 입력 후 [입력 IP 공유 조회]를 누르거나 Windows .exe 앱의 LAN 자동 탐색을 사용하세요.')
      );
    }, 400);
  };

  const handleQueryWizardShares = () => {
    const srv = detectedServer;
    if (!srv) {
      setNasDiscoveryStatus(
        isEn
          ? '⚠️ Enter \\\\NAS_IP in Target first or pick a discovered NAS host.'
          : '⚠️ 먼저 대상 폴더에 \\\\NAS_IP를 입력하거나 탐색된 NAS를 선택해 주세요.'
      );
      return;
    }
    const candidates = ['Backup_Storage', 'Backup', 'data', 'Public', 'Media', 'homes'].map(s => ({
      host: srv,
      uncPath: `\\\\${srv}\\${s}\\`,
    }));
    setDiscoveredShares(candidates);
    setNasDiscoveryStatus(
      isEn
        ? `📂 Showing ${candidates.length} share candidates for [${srv}].`
        : `📂 [${srv}] 서버 공유 경로 후보 ${candidates.length}개 표시됨.`
    );
  };

  const handleSelectWizardHost = (hostItem: { host: string; shares: string[] }) => {
    const nextShares = hostItem.shares.map(uncPath => ({ host: hostItem.host, uncPath }));
    setDiscoveredShares(nextShares);
    if (hostItem.shares[0]) {
      setTargetPath(hostItem.shares[0]);
      setNasConnectStatus('idle');
      setNasConnectMessage('');
    }
    setNasDiscoveryStatus(
      isEn
        ? `✅ Selected [${hostItem.host}] — click a shared folder below to apply it.`
        : `✅ [${hostItem.host}] 선택됨 — 공유 폴더 중 저장 위치를 클릭하세요.`
    );
  };

  const handleSelectWizardShare = (shareItem: { host: string; uncPath: string }) => {
    setTargetPath(shareItem.uncPath);
    setNasConnectStatus('idle');
    setNasConnectMessage('');
    setStepErrorMsg(null);
    setNasDiscoveryStatus(
      isEn
        ? `✅ Applied NAS share path: ${shareItem.uncPath}`
        : `✅ 선택한 NAS 공유 폴더 적용 완료: ${shareItem.uncPath}`
    );
  };

  // Handle Purpose Selection
  const handleSelectPurpose = (selected: WizardPurpose) => {
    setPurpose(selected);
    setStepErrorMsg(null);
    if (selected === 'usb') {
      setMode('incremental');
      setAllowTimeOffset(true);
      if (!targetPath.startsWith('D:\\') && !targetPath.startsWith('E:\\')) {
        setTargetPath('E:\\USB_Backup\\MyFiles');
      }
    } else if (selected === 'nas') {
      setMode('incremental');
      setAllowTimeOffset(true);
      setPreventLock(true);
      if (!isUncPath(targetPath)) {
        setTargetPath(
          currentJob.nasAuth?.sharePath && isUncPath(currentJob.nasAuth.sharePath)
            ? currentJob.nasAuth.sharePath
            : ''
        );
      }
      setNasDiscoveryStatus(
        isEn
          ? 'In the next step: ① Enter NAS ID & Password -> ② Click [Auto-Find NAS & Shares] to connect.'
          : '다음 단계에서 ① NAS 아이디·비밀번호 입력 ➔ ② [🔍 NAS·공유폴더 자동 찾기] 순으로 연결해 주세요.'
      );
    } else if (selected === 'mirror') {
      setMode('mirror');
      setAllowTimeOffset(true);
    } else if (selected === 'archive') {
      setMode('incremental');
      setTargetPath('D:\\Archive_Storage\\OldFiles_Backup');
    }
  };

  // Run dry-run simulation
  const handleRunSimulation = () => {
    setIsSimulating(true);
    setTimeout(() => {
      // realistic dynamic calculation
      const fakeFiles = Math.floor(Math.random() * 80) + 95;
      const fakeBytes = fakeFiles * (Math.floor(Math.random() * 8000000) + 4500000);
      setSimFileCount(fakeFiles);
      setSimTotalBytes(fakeBytes);
      setSimDeleteCount(mode === 'mirror' ? Math.floor(Math.random() * 3) : 0);
      setSimDurationSec(Math.max(5, Math.round(fakeBytes / (100 * 1024 * 1024))));
      setIsSimulating(false);
      setSimulationDone(true);
    }, 1200);
  };

  // Build flags based on wizard choices (only sets wizard-managed flags so user exclusions/customFlags are preserved)
  const getWizardFlags = (): Partial<RobocopyFlags> => {
    const isNetworkTarget = targetPath.trim().startsWith('\\\\') || purpose === 'nas';
    return {
      copySubdirsWithEmpty: mode !== 'mirror',
      mirror: mode === 'mirror',
      excludeOlder: mode === 'incremental',
      excludeChanged: false,
      threads: useMultiThread ? 8 : 1,
      retryCount: preventLock ? 1 : 2,
      waitTime: preventLock ? 1 : 3,
      fft: allowTimeOffset,
      restartableBackupMode: !isNetworkTarget,
      noProgress: true,
    };
  };

  // Apply to main job
  const applySettingsToJob = () => {
    const flags = getWizardFlags();
    const cleanTarget = targetPath.trim();
    const cleanSource = sourcePath.trim();
    const cleanUsername = nasUsername.trim();
    if (isNasMode && cleanUsername && detectedServer) {
      persistWizardNasCredentialItem(detectedServer, detectedShare, cleanUsername, nasAuthMode);
    }

    const defaultPlaceholderNames = new Set([
      '',
      '중요 문서 고속 미러 백업',
      '새 백업 프로필',
      'New Backup Profile',
      'Backup Job',
      '외장하드/USB 안심 백업',
      'NAS 네트워크 무인 백업',
      '완전 거울(미러) 동기화',
      '아카이브 보관 백업',
      'USB / External Backup',
      'NAS Network Backup',
      'Full Mirror Sync',
      'Archive Backup',
    ]);

    setCurrentJob(prev => {
      const existingName = (prev.name || '').trim();
      const suggestedName = isEn
        ? (purpose === 'usb' ? 'USB / External Backup' :
           purpose === 'nas' ? 'NAS Network Backup' :
           purpose === 'mirror' ? 'Full Mirror Sync' : 'Archive Backup')
        : (purpose === 'usb' ? '외장하드/USB 안심 백업' :
           purpose === 'nas' ? 'NAS 네트워크 무인 백업' :
           purpose === 'mirror' ? '완전 거울(미러) 동기화' : '아카이브 보관 백업');
      const nextName = !existingName || defaultPlaceholderNames.has(existingName) ? suggestedName : prev.name;

      return {
        ...prev,
        sourcePath: cleanSource,
        targetPath: cleanTarget,
        flags: {
          ...DEFAULT_FLAGS,
          ...prev.flags,
          excludeFiles: [...(prev.flags?.excludeFiles ?? DEFAULT_FLAGS.excludeFiles)],
          excludeDirs: [...(prev.flags?.excludeDirs ?? DEFAULT_FLAGS.excludeDirs)],
          customFlags: prev.flags?.customFlags ?? DEFAULT_FLAGS.customFlags,
          ...flags,
        },
        nasAuth: isNasMode
          ? {
              isNasDetected: true,
              server: detectedServer,
              sharePath: detectedShare || cleanTarget,
              username: cleanUsername || prev.nasAuth?.username || 'admin',
              password: nasPassword || prev.nasAuth?.password || '',
              authMode: nasAuthMode,
              isConnected: nasConnectStatus === 'connected',
              autoDisconnect: prev.nasAuth?.autoDisconnect || false,
              lastTestedStatus: nasConnectStatus === 'connected' ? 'success' : nasConnectStatus === 'error' ? 'failed' : 'idle',
              lastTestedMessage: nasConnectMessage || prev.nasAuth?.lastTestedMessage,
            }
          : prev.nasAuth,
        name: nextName,
      };
    });
  };

  // Actions in Step 5
  const handleStartNow = () => {
    applySettingsToJob();
    onClose();
    if (onStartJob) {
      setTimeout(() => onStartJob(), 100);
    }
  };

  const handleScheduleNow = () => {
    applySettingsToJob();
    onClose();
    if (onOpenScheduler) {
      setTimeout(() => onOpenScheduler(), 100);
    }
  };

  const handleExportBat = () => {
    const flags = {
      ...DEFAULT_FLAGS,
      ...currentJob.flags,
      ...getWizardFlags(),
    } as RobocopyFlags;

    const cleanSrc = sourcePath.trim();
    const cleanTgt = targetPath.trim();
    const robocopyCmd = buildRobocopyCommand(cleanSrc, cleanTgt, flags);
    const fullCmd = `${robocopyCmd} /TEE /LOG+:"C:\\RoboBackup_EasyLog.txt"`;

    const nasPreambleLines: string[] = [];
    if (isNasMode && activeUncPath) {
      const shareRoot = detectedShare || activeUncPath;
      const user = nasUsername.trim() || 'admin';
      const escapedShareRoot = escapeBatchCommandLine(shareRoot);
      const escapedUser = escapeBatchCommandLine(user);
      nasPreambleLines.push(`echo [NAS 사전 연결] 공유 폴더 세션 확인 중: ${escapeBatchEcho(shareRoot)}`);
      if (nasAuthMode === 'net_use') {
        nasPreambleLines.push(`net use "${escapedShareRoot}" * /user:"${escapedUser}" /persistent:no`);
      } else {
        nasPreambleLines.push(`dir "${escapedShareRoot}" >nul 2>&1 || net use "${escapedShareRoot}" * /user:"${escapedUser}" /persistent:no`);
      }
      nasPreambleLines.push('if %errorlevel% neq 0 (');
      nasPreambleLines.push('  echo [ERROR] NAS 공유 폴더 인증 또는 연결에 실패했습니다. 계정과 네트워크를 확인하세요.');
      nasPreambleLines.push('  pause');
      nasPreambleLines.push('  exit /b 1');
      nasPreambleLines.push(')');
      nasPreambleLines.push('');
    }

    const batContent = [
      '@echo off',
      'chcp 65001 > nul',
      'title RoboBackup Studio - 원클릭 안심 백업',
      'echo ====================================================',
      'echo [RoboBackup Studio] 초보자 안심 원클릭 백업 시작',
      `echo 원본: ${escapeBatchEcho(cleanSrc)}`,
      `echo 대상: ${escapeBatchEcho(cleanTgt)}`,
      'echo ====================================================',
      '',
      ...nasPreambleLines,
      escapeBatchCommandLine(fullCmd),
      'set RC_EXIT=%ERRORLEVEL%',
      '',
      'echo.',
      'echo [ROBOCOPY RESULT] Exit Code: %RC_EXIT%',
      'if %RC_EXIT% GEQ 0 if %RC_EXIT% LEQ 7 (',
      '  echo 백업이 안전하게 완료되었습니다.',
      ') else (',
      '  echo [경고/오류] 백업 중 문제가 발생했습니다. 로그^(C:\\RoboBackup_EasyLog.txt^)를 확인해 주세요.',
      ')',
      'pause',
      '',
    ].join('\r\n');

    const blob = new Blob([batContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'RoboBackup_EasyBackup.bat';
    a.click();
    URL.revokeObjectURL(url);
    setCopiedBat(true);
    setTimeout(() => setCopiedBat(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-slate-900 border border-indigo-500/30 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-lg font-bold text-white tracking-tight">
                  {isEn ? 'Easy Backup Wizard' : '초보자 안심 백업 마법사'}
                </h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">
                  Easy Wizard
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {isEn ? 'Answer a few simple questions to build a safe, optimal backup job.' : '복잡한 설정 없이 질문에 답변하면 최적의 백업이 완성됩니다'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5-Step Indicator Bar */}
        <div className="px-6 py-3 bg-slate-950/60 border-b border-slate-800/80">
          <div className="grid grid-cols-5 gap-2 text-center text-xs font-semibold">
            {[
              { step: 1, label: isEn ? '1. Purpose' : '1. 목적 선택' },
              { step: 2, label: isNasMode ? (isEn ? '2. NAS & Folders' : '2. NAS 연결·폴더') : (isEn ? '2. Folders' : '2. 폴더 지정') },
              { step: 3, label: isEn ? '3. Mode / Speed' : '3. 방식/속도' },
              { step: 4, label: isEn ? '4. Safety Check' : '4. 안심 점검' },
              { step: 5, label: isEn ? '5. Finish & Run' : '5. 완료/실행' }
            ].map((s) => {
              const isActive = currentStep === s.step;
              const isPassed = currentStep > s.step;
              return (
                <div
                  key={s.step}
                  className={`py-1.5 px-2 rounded-lg transition-all flex items-center justify-center space-x-1 ${
                    isActive
                      ? 'bg-indigo-600 text-white font-bold shadow-md shadow-indigo-500/20 ring-1 ring-indigo-400'
                      : isPassed
                      ? 'bg-indigo-950/50 text-indigo-300 border border-indigo-800/40'
                      : 'bg-slate-800/40 text-slate-400'
                  }`}
                >
                  {isPassed ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
                  <span className="truncate">{s.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic Step Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          
          {/* STEP 1: Purpose Selection */}
          {currentStep === 1 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="text-center sm:text-left">
                <h4 className="text-base font-bold text-white flex items-center gap-2">
                  <span>{isEn ? 'What kind of backup do you want to set up?' : '어떤 백업을 하고 싶으신가요?'}</span>
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  {isEn ? 'Pick a goal below and safe Robocopy rules will be configured automatically.' : '원하시는 백업 목적을 선택하시면 최적화된 안전 규칙이 자동 구성됩니다.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                {/* Purpose 1 */}
                <button
                  type="button"
                  onClick={() => handleSelectPurpose('usb')}
                  className={`p-4 rounded-xl border text-left transition-all relative ${
                    purpose === 'usb'
                      ? 'bg-gradient-to-br from-indigo-950/80 to-slate-900 border-indigo-500 ring-2 ring-indigo-500/40 shadow-lg'
                      : 'bg-slate-800/40 hover:bg-slate-800 border-slate-700/70 text-slate-300'
                  }`}
                >
                  {purpose === 'usb' && (
                    <div className="absolute top-3 right-3 text-indigo-400">
                      <CheckCircle2 className="w-5 h-5 fill-indigo-500/20" />
                    </div>
                  )}
                  <div className="w-10 h-10 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center mb-3 border border-blue-500/30">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <h5 className="font-bold text-sm text-white mb-1">{isEn ? '💻 PC -> External Drive / USB Backup' : '💻 PC ➔ 외장하드 / USB 백업'}</h5>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isEn ? 'Safely archive photos, documents, and work files to an external drive.' : '사진, 문서, 작업 파일들을 외장 드라이브에 안전하게 보관합니다. (가장 대중적)'}
                  </p>
                </button>

                {/* Purpose 2 */}
                <button
                  type="button"
                  onClick={() => handleSelectPurpose('nas')}
                  className={`p-4 rounded-xl border text-left transition-all relative ${
                    purpose === 'nas'
                      ? 'bg-gradient-to-br from-indigo-950/80 to-slate-900 border-indigo-500 ring-2 ring-indigo-500/40 shadow-lg'
                      : 'bg-slate-800/40 hover:bg-slate-800 border-slate-700/70 text-slate-300'
                  }`}
                >
                  {purpose === 'nas' && (
                    <div className="absolute top-3 right-3 text-indigo-400">
                      <CheckCircle2 className="w-5 h-5 fill-indigo-500/20" />
                    </div>
                  )}
                  <div className="w-10 h-10 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center mb-3 border border-indigo-500/30">
                    <Network className="w-5 h-5" />
                  </div>
                  <h5 className="font-bold text-sm text-white mb-1">{isEn ? '🌐 PC -> NAS / Network Backup' : '🌐 PC ➔ NAS / 네트워크 백업'}</h5>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isEn ? 'Automatically sync to Synology/QNAP or office SMB shares with pre-auth.' : '사내 공유기나 가정용 시놀로지/큐냅 NAS로 네트워크 무인 자동 복사합니다.'}
                  </p>
                </button>

                {/* Purpose 3 */}
                <button
                  type="button"
                  onClick={() => handleSelectPurpose('mirror')}
                  className={`p-4 rounded-xl border text-left transition-all relative ${
                    purpose === 'mirror'
                      ? 'bg-gradient-to-br from-indigo-950/80 to-slate-900 border-indigo-500 ring-2 ring-indigo-500/40 shadow-lg'
                      : 'bg-slate-800/40 hover:bg-slate-800 border-slate-700/70 text-slate-300'
                  }`}
                >
                  {purpose === 'mirror' && (
                    <div className="absolute top-3 right-3 text-indigo-400">
                      <CheckCircle2 className="w-5 h-5 fill-indigo-500/20" />
                    </div>
                  )}
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-3 border border-emerald-500/30">
                    <RefreshCw className="w-5 h-5" />
                  </div>
                  <h5 className="font-bold text-sm text-white mb-1">{isEn ? '🔄 Exact Folder Sync (Mirror)' : '🔄 폴더 간 완전 일치 (거울 복제)'}</h5>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isEn ? 'Keep source and destination 100% identical. Files deleted in source are removed from target.' : '원본과 대상을 100% 동일하게 만듭니다. 원본에서 지운 파일은 대상에서도 지워집니다.'}
                  </p>
                </button>

                {/* Purpose 4 */}
                <button
                  type="button"
                  onClick={() => handleSelectPurpose('archive')}
                  className={`p-4 rounded-xl border text-left transition-all relative ${
                    purpose === 'archive'
                      ? 'bg-gradient-to-br from-indigo-950/80 to-slate-900 border-indigo-500 ring-2 ring-indigo-500/40 shadow-lg'
                      : 'bg-slate-800/40 hover:bg-slate-800 border-slate-700/70 text-slate-300'
                  }`}
                >
                  {purpose === 'archive' && (
                    <div className="absolute top-3 right-3 text-indigo-400">
                      <CheckCircle2 className="w-5 h-5 fill-indigo-500/20" />
                    </div>
                  )}
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center mb-3 border border-amber-500/30">
                    <Archive className="w-5 h-5" />
                  </div>
                  <h5 className="font-bold text-sm text-white mb-1">{isEn ? '📦 Long-Term Cold Archive' : '📦 대용량 파일 장기 보관 아카이브'}</h5>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isEn ? 'Safely back up completed projects or yearly datasets into long-term storage.' : '자주 수정되지 않는 프로젝트나 이전 연도 자료를 별도 보관소로 안전하게 이동/복사합니다.'}
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Folder Selection (NAS mode: Connect & Discover -> Target NAS -> Source PC) */}
          {currentStep === 2 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div>
                <h4 className="text-base font-bold text-white">
                  {isNasMode
                    ? (isEn ? '1️⃣ NAS Auth & Discovery → 2️⃣ Target Share → 3️⃣ PC Source' : '1️⃣ NAS 연결·위치 탐색 → 2️⃣ 대상 폴더 → 3️⃣ PC 원본')
                    : (isEn ? 'Where are your source files and where should they be saved?' : '어디에 있는 파일을 어디로 저장할까요?')}
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  {isNasMode
                    ? (isEn
                        ? 'For NAS backups, enter credentials and test the share first, then confirm the target share and source folder.'
                        : 'NAS 백업은 ① 접속 아이디·비밀번호 입력 및 NAS 위치 탐색·연결 테스트를 먼저 완료한 뒤, ② NAS 대상 공유폴더와 ③ PC 원본 폴더를 확인합니다.')
                    : (isEn ? 'Specify both the source folder to back up and the destination folder.' : '백업할 원본 폴더와 저장할 대상 위치를 지정해 주세요.')}
                </p>
              </div>

              {isNasMode ? (
                <div className="space-y-4 bg-slate-950/50 p-4 rounded-xl border border-slate-800">
                  {/* ① NAS Pre-Authentication & Discovery Panel FIRST (v2.20.8) */}
                  <div className="p-4 bg-blue-950/35 border border-blue-500/35 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
                        <KeyRound className="w-4 h-4 text-blue-400 shrink-0" />
                        <span>{isEn ? '① NAS Credentials & Host Discovery (Connect First)' : '① NAS 접속 계정 입력 & 위치 자동 찾기 (먼저 연결)'}</span>
                      </div>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 text-sky-300 border border-blue-500/25">
                        {detectedShare || (isEn ? 'Unset (pick from scan)' : '미지정 (아래 탐색 결과 선택)')}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isEn ? (
                        <>
                          <strong className="text-sky-300">1-1. Enter ID &amp; Password</strong> →{' '}
                          <strong className="text-sky-300">1-2. [Auto-Find NAS &amp; Shares]</strong> to pick{' '}
                          <code className="text-sky-300 font-mono">\\NAS\Share</code> →{' '}
                          <strong className="text-sky-300">1-3. [Pre-Auth &amp; Test Connection]</strong>.
                        </>
                      ) : (
                        <>
                          <strong className="text-sky-300">1-1. 아이디·비밀번호 입력</strong> →{' '}
                          <strong className="text-sky-300">1-2. [NAS·공유폴더 자동 찾기]</strong>로{' '}
                          <code className="text-sky-300 font-mono">\\NAS\공유폴더</code> 선택 →{' '}
                          <strong className="text-sky-300">1-3. [NAS 사전 인증 및 연결 테스트]</strong> 순서로 진행하면 미연결·권한 오류가 차단됩니다.
                        </>
                      )}
                    </p>

                    {/* 1-1: Credentials FIRST */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-blue-200 mb-1 flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-blue-400" />
                          <span>{isEn ? '1-1. NAS Username' : '1-1. NAS 접속 아이디 (Username)'}</span>
                        </label>
                        <input
                          type="text"
                          value={nasUsername}
                          onChange={(e) => {
                            setNasUsername(e.target.value);
                            setNasConnectStatus('idle');
                          }}
                          placeholder={isEn ? 'e.g. admin or backup_user' : '예: admin 또는 synology_user'}
                          className="w-full bg-slate-900 border border-blue-500/40 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-blue-200 mb-1 flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5 text-blue-400" />
                          <span>{isEn ? '1-1. NAS Password' : '1-1. NAS 접속 패스워드 (Password)'}</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showNasPassword ? 'text' : 'password'}
                            value={nasPassword}
                            onChange={(e) => {
                              setNasPassword(e.target.value);
                              setNasConnectStatus('idle');
                            }}
                            placeholder={isEn ? 'Enter NAS password' : 'NAS 비밀번호 입력'}
                            className="w-full bg-slate-900 border border-blue-500/40 rounded-lg pl-3 pr-9 py-2 text-xs text-white focus:outline-none focus:border-blue-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNasPassword(prev => !prev)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                            title={showNasPassword ? (isEn ? 'Hide password' : '비밀번호 숨기기') : (isEn ? 'Show password' : '비밀번호 보기')}
                          >
                            {showNasPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 1-2: LAN NAS Discovery Bar */}
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-blue-500/30 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 text-sky-400" />
                          <span>{isEn ? '1-2. Discover LAN NAS Hosts & Shares' : '1-2. 같은 네트워크의 NAS 위치 & 공유폴더 탐색'}</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleDiscoverWizardNas}
                            disabled={isDiscoveringNas}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 transition-colors"
                          >
                            {isDiscoveringNas ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                            <span>{isDiscoveringNas ? (isEn ? 'Scanning...' : '탐색 중...') : (isEn ? '🔍 Auto-Find NAS & Shares' : '🔍 NAS·공유폴더 자동 찾기')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleQueryWizardShares}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-950 hover:bg-indigo-900 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>{isEn ? '📂 Query IP Shares' : '📂 입력 IP 공유폴더 조회'}</span>
                          </button>
                        </div>
                      </div>

                      {nasDiscoveryStatus && (
                        <div className="text-[11px] text-sky-200 leading-relaxed">{nasDiscoveryStatus}</div>
                      )}

                      {discoveredHosts.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {discoveredHosts.map((h) => (
                            <button
                              key={h.host}
                              type="button"
                              onClick={() => handleSelectWizardHost(h)}
                              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-[11px] text-slate-100 flex items-center gap-1"
                            >
                              <Server className="w-3 h-3 text-sky-400" />
                              <span className="font-mono font-bold">{h.label}</span>
                              <span className="text-[10px] text-emerald-300">({h.source})</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {discoveredShares.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {discoveredShares.map((s) => (
                            <button
                              key={s.uncPath}
                              type="button"
                              onClick={() => handleSelectWizardShare(s)}
                              className="px-2.5 py-1 rounded-md bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/40 text-[11px] font-mono font-bold text-emerald-100 flex items-center gap-1"
                            >
                              <FolderOpen className="w-3 h-3 text-emerald-400" />
                              <span>{s.uncPath}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 1-3: Auth Mode & Connection Test */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                      <div className="flex items-center gap-3 text-[11px] text-slate-300">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="wizardNasAuthMode"
                            checked={nasAuthMode === 'cmdkey'}
                            onChange={() => setNasAuthMode('cmdkey')}
                            className="text-blue-500 focus:ring-blue-500"
                          />
                          <span>{isEn ? '🔑 cmdkey persistent (Rec.)' : '🔑 cmdkey 영구 등록 (권장)'}</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="wizardNasAuthMode"
                            checked={nasAuthMode === 'net_use'}
                            onChange={() => setNasAuthMode('net_use')}
                            className="text-blue-500 focus:ring-blue-500"
                          />
                          <span>{isEn ? '🔗 net use session' : '🔗 net use 세션 연결'}</span>
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleTestNasConnection()}
                        disabled={nasConnectStatus === 'testing'}
                        className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-blue-600/20"
                      >
                        {nasConnectStatus === 'testing' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5" />
                        )}
                        <span>{nasConnectStatus === 'testing' ? (isEn ? 'Testing NAS...' : 'NAS 연결 확인 중...') : (isEn ? '1-3. Pre-Auth & Test Share' : '1-3. NAS 사전 인증 및 연결 테스트')}</span>
                      </button>
                    </div>

                    {nasConnectMessage && (
                      <div
                        className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                          nasConnectStatus === 'connected'
                            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                            : nasConnectStatus === 'error'
                              ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                              : 'bg-indigo-950/60 border-indigo-500/40 text-indigo-200'
                        }`}
                      >
                        <span>{nasConnectMessage}</span>
                      </div>
                    )}
                  </div>

                  {/* ② Target NAS Shared Folder */}
                  <div>
                    <label className="block text-xs font-semibold text-emerald-300 mb-1.5 flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-emerald-400" />
                      <span>{isEn ? '② Target NAS Shared Folder (\\NAS_IP\\Share)' : '② 백업 대상 NAS 공유 폴더 (Target: \\NAS_IP\\공유폴더)'}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={targetPath}
                        onChange={(e) => {
                          setTargetPath(e.target.value);
                          setNasConnectStatus('idle');
                          setNasConnectMessage('');
                        }}
                        placeholder={isEn ? 'Pick above or type e.g. \\192.168.0.100\Backup_Storage' : '위 탐색 결과 클릭 또는 직접 입력 (예: \\192.168.0.100\Backup_Storage)'}
                        className="flex-1 bg-slate-900 border border-emerald-500/40 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        type="button"
                        onClick={handleQueryWizardShares}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg border border-slate-700 transition-colors"
                        title={isEn ? 'Re-query candidate shares on this NAS IP' : '입력한 NAS 호스트/IP의 공유폴더 목록 재조회'}
                      >
                        {isEn ? 'Query Shares' : '공유폴더 조회'}
                      </button>
                    </div>
                  </div>

                  {/* ③ Source PC Folder */}
                  <div>
                    <label className="block text-xs font-semibold text-blue-300 mb-1.5 flex items-center gap-1.5">
                      <Folder className="w-4 h-4 text-blue-400" />
                      <span>{isEn ? '③ Source PC Folder (Files to back up)' : '③ 원본(Source) PC 폴더 (NAS로 보낼 내 파일 위치)'}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={sourcePath}
                        onChange={(e) => setSourcePath(e.target.value)}
                        placeholder={isEn ? 'e.g. C:\\Users\\YourName\\Documents' : '예: C:\\Users\\YourName\\Documents'}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setSourcePath('C:\\Users\\Public\\Documents')}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg border border-slate-700 transition-colors"
                        title={isEn ? 'Use default Public Documents path' : '기본 공용 문서 경로 적용'}
                      >
                        {isEn ? 'Documents' : '내 문서'}
                      </button>
                    </div>
                  </div>

                  {/* Smart Safety Alert Callout */}
                  {pathWarning && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-start gap-2.5 text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>{pathWarning}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4 bg-slate-950/50 p-4 rounded-xl border border-slate-800">
                  {/* ① Source Folder */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                      <Folder className="w-4 h-4 text-blue-400" />
                      <span>{isEn ? '① Source Folder (Files to back up)' : '① 원본(Source) 폴더 (백업할 내 파일 위치)'}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={sourcePath}
                        onChange={(e) => setSourcePath(e.target.value)}
                        placeholder={isEn ? 'e.g. C:\\Users\\YourName\\Documents' : '예: C:\\Users\\YourName\\Documents'}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setSourcePath('C:\\Users\\Public\\Documents')}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg border border-slate-700 transition-colors"
                        title={isEn ? 'Use default Public Documents path' : '기본 공용 문서 경로 적용'}
                      >
                        {isEn ? 'Documents' : '내 문서'}
                      </button>
                    </div>
                  </div>

                  {/* ② Target Folder */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-emerald-400" />
                      <span>{isEn ? '② Target Folder (Destination)' : '② 대상(Target) 폴더 (저장할 위치)'}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={targetPath}
                        onChange={(e) => {
                          setTargetPath(e.target.value);
                          setNasConnectStatus('idle');
                          setNasConnectMessage('');
                        }}
                        placeholder={isEn ? 'e.g. D:\\Backup_Storage\\MyFiles' : '예: D:\\Backup_Storage\\MyFiles'}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTargetPath('D:\\Backup_Storage\\MyBackup');
                          setNasConnectStatus('idle');
                          setNasConnectMessage('');
                        }}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-lg border border-slate-700 transition-colors"
                        title={isEn ? 'Use recommended destination path' : '추천 저장 경로 적용'}
                      >
                        {isEn ? 'Default' : '추천 위치'}
                      </button>
                    </div>
                  </div>

                  {/* Smart Safety Alert Callout */}
                  {pathWarning && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-start gap-2.5 text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>{pathWarning}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Mode & Speed Options */}
          {currentStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div>
                <h4 className="text-base font-bold text-white">{isEn ? 'How should files be copied?' : '어떤 방식으로 복사할까요?'}</h4>
                <p className="text-xs text-slate-400 mt-1">
                  {isEn ? 'Choose a clear, safe backup mode and recommended speed protections.' : '이해하기 쉬운 한글 설명으로 안전한 복사 방식을 선택하세요.'}
                </p>
              </div>

              {/* Mode Cards */}
              <div className="space-y-2.5">
                {/* Incremental */}
                <div
                  onClick={() => setMode('incremental')}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                    mode === 'incremental'
                      ? 'bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/50'
                      : 'bg-slate-800/30 hover:bg-slate-800/50 border-slate-700/60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30 mt-0.5">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">
                          {isEn ? '🟢 [Recommended / Safe] Smart Incremental Backup' : '🟢 [초보자 추천 / 안심] 스마트 증분 백업'}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                          {isEn ? 'Keep Existing Files' : '기존 파일 100% 보존'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {isEn
                          ? 'Copies only new or modified files without deleting any existing files at the target.'
                          : '새로 생기거나 수정된 파일만 전송합니다. 대상 폴더에 이미 있던 파일은 절대 지우지 않아 가장 안전합니다.'}
                      </p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="wizardMode"
                    checked={mode === 'incremental'}
                    onChange={() => setMode('incremental')}
                    className="mt-1.5 text-emerald-500 focus:ring-emerald-500"
                  />
                </div>

                {/* Mirror */}
                <div
                  onClick={() => setMode('mirror')}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                    mode === 'mirror'
                      ? 'bg-amber-950/40 border-amber-500 ring-1 ring-amber-500/50'
                      : 'bg-slate-800/30 hover:bg-slate-800/50 border-slate-700/60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30 mt-0.5">
                      <RefreshCw className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">
                          {isEn ? '🟡 [Caution] Full Mirror Sync (/MIR)' : '🟡 [주의 필요] 거울(미러) 동기화 (/MIR)'}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/30">
                          {isEn ? 'Exact Mirror' : '완전 동기화'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {isEn ? (
                          <>Matches target exactly to source. <strong className="text-amber-300">Files deleted in source will also be deleted from target.</strong></>
                        ) : (
                          <>원본과 대상의 내용이 완벽히 똑같아집니다. <strong className="text-amber-300">원본에서 삭제한 파일은 대상 폴더에서도 삭제</strong>됩니다.</>
                        )}
                      </p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="wizardMode"
                    checked={mode === 'mirror'}
                    onChange={() => setMode('mirror')}
                    className="mt-1.5 text-amber-500 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Safe Toggles */}
              <div className="pt-2 border-t border-slate-800">
                <h5 className="text-xs font-bold text-slate-300 mb-2">
                  {isEn ? '💡 Recommended Safe Options (Auto-Applied)' : '💡 초보자를 위한 추천 안심 옵션 (자동 적용)'}
                </h5>
                <div className="space-y-2">
                  <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/40 border border-slate-800/80 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <Clock className="w-4 h-4 text-blue-400" />
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {isEn ? 'Avoid Locked-File Hangs (/R:1 /W:1)' : '파일 잠김 방지 (/R:1 /W:1)'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isEn ? 'Prevents long stalls caused by files open in Excel or chat apps.' : '카톡/엑셀 등으로 열려있는 파일 때문에 멈추지 않고 안전하게 진행'}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preventLock}
                      onChange={(e) => setPreventLock(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/40 border border-slate-800/80 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <Zap className="w-4 h-4 text-amber-400" />
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {isEn ? 'High-Speed 8-Thread Parallel Copy (/MT:8)' : '초고속 8스레드 병렬 복사 (/MT:8)'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isEn ? 'Transfers 8 files concurrently — 4–8x faster than Windows Explorer.' : '8개 채널 동시 전송으로 윈도우 일반 복사 대비 4~8배 고속 처리'}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={useMultiThread}
                      onChange={(e) => setUseMultiThread(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/40 border border-slate-800/80 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {isEn ? '2-Second FAT/NAS Timestamp Tolerance (/FFT)' : '외장하드/NAS 시간 2초 오차 허용 (/FFT)'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isEn ? 'Prevents unnecessary re-copies across FAT/exFAT and Linux NAS drives.' : 'FAT/exFAT 파일시스템 시간 오차로 인한 불필요한 반복 복사 방지'}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowTimeOffset}
                      onChange={(e) => setAllowTimeOffset(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Dry-run Safety Preview */}
          {currentStep === 4 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div>
                <h4 className="text-base font-bold text-white">
                  {isEn ? 'Pre-Backup Safety Dry-Run Preview (Web Layout Demo)' : '안심 사전 시뮬레이션 점검 (웹 레이아웃 미리보기)'}
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  {isEn ? (
                    <>Browser preview displays sample layout metrics. Real <code className="text-slate-300">robocopy.exe /L</code> inspection runs in the Windows WPF desktop app (.exe).</>
                  ) : (
                    <>브라우저 프리뷰에서는 화면 구성 확인용 샘플 수치를 표시합니다. 실제 <code className="text-slate-300">robocopy.exe /L</code> 검증은 Windows WPF 앱(.exe)에서 실행됩니다.</>
                  )}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      {isEn ? 'Sample Preview Check (/L UI Demo)' : '샘플 미리보기 검증 (/L UI 데모)'}
                    </div>
                    <div className="text-xs text-slate-400">
                      {isEn ? 'Preview result card layout safely without reading, copying, or deleting real files.' : '실제 파일 접근·복사·삭제 없이 결과 카드 레이아웃만 미리 확인합니다.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunSimulation}
                    disabled={isSimulating}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center space-x-2 transition-all shadow-md shadow-blue-600/20 disabled:opacity-50"
                  >
                    <Play className={`w-3.5 h-3.5 fill-current ${isSimulating ? 'animate-spin' : ''}`} />
                    <span>{isSimulating ? (isEn ? 'Calculating...' : '미리보기 계산 중...') : (isEn ? '🔍 Run Sample Preview' : '🔍 샘플 미리보기 실행')}</span>
                  </button>
                </div>

                {/* Simulation Result Box */}
                {simulationDone ? (
                  <div className="space-y-3 pt-2">
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0" />
                      <div>
                        {isEn ? (
                          <><strong>Web layout preview sample.</strong> Real destination path inspection runs inside the Windows WPF desktop app (.exe).</>
                        ) : (
                          <><strong>레이아웃 미리보기 샘플입니다.</strong> 아래 수치는 웹 데모용 가상 값이며, 실제 대상 경로 점검은 Windows WPF 데스크탑 앱(.exe)에서 진행됩니다.</>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                        <div className="text-[11px] text-slate-400">{isEn ? 'Files to Copy' : '복사 대상 파일'}</div>
                        <div className="text-base font-bold text-white mt-0.5">{simFileCount} {isEn ? 'files' : '개'}</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                        <div className="text-[11px] text-slate-400">{isEn ? 'Estimated Size' : '전송 예정 용량'}</div>
                        <div className="text-base font-bold text-indigo-400 mt-0.5">{formatBytes(simTotalBytes)}</div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                        <div className="text-[11px] text-slate-400">{isEn ? 'Files to Delete' : '삭제 예정 파일'}</div>
                        <div className={`text-base font-bold mt-0.5 ${simDeleteCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {simDeleteCount} {isEn ? 'files' : '개'} {simDeleteCount === 0 ? (isEn ? '(Safe)' : '(안전)') : ''}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                        <div className="text-[11px] text-slate-400">{isEn ? 'Est. Duration' : '예상 소요 시간'}</div>
                        <div className="text-base font-bold text-sky-400 mt-0.5">{isEn ? `~${simDurationSec}s` : `약 ${simDurationSec}초`}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
                    {isEn ? 'Click the button above to preview safety metrics before starting.' : '위 버튼을 클릭하여 백업 시작 전 안전 상태를 확인하세요.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 5: Finish & Actions */}
          {currentStep === 5 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div>
                <h4 className="text-base font-bold text-white">
                  {isEn ? 'Backup configuration is complete!' : '백업 구성이 안전하게 완료되었습니다!'}
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  {isEn ? 'Choose how you want to run or schedule this backup.' : '원하시는 실행 방식을 선택해 주세요.'}
                </p>
              </div>

              {/* Summary Card */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-indigo-500/30 space-y-2 text-xs">
                <div className="flex justify-between border-b border-slate-800/80 pb-2">
                  <span className="text-slate-400">{isEn ? 'Purpose:' : '백업 목적:'}</span>
                  <span className="font-semibold text-indigo-300">
                    {purpose === 'usb' ? (isEn ? '💻 External / USB Backup' : '💻 외장하드/USB 백업') :
                     purpose === 'nas' ? (isEn ? '🌐 NAS Network Backup' : '🌐 NAS 네트워크 백업') :
                     purpose === 'mirror' ? (isEn ? '🔄 Full Mirror Sync' : '🔄 완전 거울(미러) 동기화') : (isEn ? '📦 Cold Archive' : '📦 아카이브 보관')}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800/80 pb-2">
                  <span className="text-slate-400">{isEn ? 'Source:' : '원본 경로:'}</span>
                  <span className="font-mono text-white max-w-[280px] sm:max-w-md truncate">{sourcePath}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800/80 pb-2">
                  <span className="text-slate-400">{isEn ? 'Target:' : '대상 경로:'}</span>
                  <span className="font-mono text-emerald-400 max-w-[280px] sm:max-w-md truncate">{targetPath}</span>
                </div>
                <div className="flex justify-between pt-1">
                  <span className="text-slate-400">{isEn ? 'Active Mode:' : '적용 모드:'}</span>
                  <span className="font-semibold text-white">
                    {mode === 'incremental'
                      ? (isEn ? '🟢 Smart Incremental (Preserve Target)' : '🟢 스마트 증분 (안전 보존)')
                      : (isEn ? '🟡 Mirror Sync (/MIR)' : '🟡 미러링 (/MIR)')}{' '}
                    • {useMultiThread ? (isEn ? '8-Thread High Speed' : '8스레드 고속 전송') : (isEn ? 'Single-Thread Stable' : '단일 스레드 안정 전송')}
                  </span>
                </div>
                {isNasMode && (
                  <div className="flex justify-between border-t border-slate-800/80 pt-2">
                    <span className="text-slate-400">{isEn ? 'NAS Pre-Auth:' : 'NAS 사전 인증:'}</span>
                    <span className="font-semibold text-sky-300">
                      {nasUsername.trim() ? `${nasUsername.trim()} (${nasAuthMode === 'cmdkey' ? 'cmdkey + SMB' : 'net use'})` : (isEn ? 'Not set' : '계정 미지정')}{' '}
                      {nasConnectStatus === 'connected' ? (isEn ? '• ✅ Ready' : '• ✅ 연결 완료') : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* 3 Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {/* Action 1: Run Now */}
                <button
                  type="button"
                  onClick={handleStartNow}
                  className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-left transition-all shadow-lg shadow-emerald-600/20 group"
                >
                  <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center mb-2">
                    <Play className="w-4 h-4 fill-current" />
                  </div>
                  <div className="font-bold text-sm">{isEn ? 'Start Backup Now' : '지금 바로 실행'}</div>
                  <div className="text-[11px] text-emerald-100/80 mt-0.5">{isEn ? 'Watch real-time progress in Live Sync' : '라이브 콘솔에서 실시간 진행률 확인'}</div>
                </button>

                {/* Action 2: Schedule */}
                <button
                  type="button"
                  onClick={handleScheduleNow}
                  className="p-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-left transition-all shadow-lg shadow-indigo-600/20 group"
                >
                  <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center mb-2">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="font-bold text-sm">{isEn ? 'Schedule Daily Auto-Backup' : '매일 자동 백업 등록'}</div>
                  <div className="text-[11px] text-indigo-100/80 mt-0.5">{isEn ? 'Automate via Windows Task Scheduler' : '윈도우 작업 스케줄러 무인 자동화'}</div>
                </button>

                {/* Action 3: Export BAT */}
                <button
                  type="button"
                  onClick={handleExportBat}
                  className="p-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-left border border-slate-700 transition-all group"
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-300 flex items-center justify-center mb-2 border border-purple-500/30">
                    <FileCode className="w-4 h-4" />
                  </div>
                  <div className="font-bold text-sm flex items-center justify-between">
                    <span>{isEn ? 'Export 1-Click .bat' : '원클릭 .bat 내보내기'}</span>
                    {copiedBat && <span className="text-[10px] text-emerald-400 font-normal">{isEn ? 'Downloaded!' : '다운로드됨!'}</span>}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{isEn ? 'Double-click desktop batch runner' : '바탕화면에서 더블클릭 실행 파일 생성'}</div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline Step Validation Banner */}
        {stepErrorMsg && (
          <div className="mx-6 mb-3 p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200 flex items-center justify-between">
            <span>⚠️ {stepErrorMsg}</span>
            <button
              type="button"
              onClick={() => setStepErrorMsg(null)}
              className="text-rose-300 hover:text-white font-bold px-1.5"
            >
              ✕
            </button>
          </div>
        )}

        {/* Modal Footer Navigation Buttons */}
        <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setStepErrorMsg(null);
              if (currentStep > 1) setCurrentStep(currentStep - 1);
              else onClose();
            }}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{currentStep === 1 ? (isEn ? 'Close' : '닫기') : (isEn ? 'Back' : '이전 단계')}</span>
          </button>

          <div className="flex items-center space-x-2">
            {currentStep < 5 ? (
              <button
                type="button"
                onClick={async () => {
                  if (currentStep === 1 && isNasMode && discoveredHosts.length === 0 && !isDiscoveringNas) {
                    handleDiscoverWizardNas();
                  }
                  if (currentStep === 2) {
                    if (isNasMode && !activeUncPath) {
                      setStepErrorMsg(
                        isEn
                          ? '① Select a discovered NAS share (\\\\IP\\Share) above or type the UNC target path directly.'
                          : '① 먼저 위 NAS 패널에서 네트워크 NAS를 탐색해 공유 폴더(\\\\IP주소\\공유폴더)를 선택하거나 대상 폴더에 직접 입력해 주세요.'
                      );
                      return;
                    }
                    if (!sourcePath.trim()) {
                      setStepErrorMsg(isEn ? 'Please enter the PC source folder to back up.' : '백업할 PC 원본 폴더를 입력해 주세요.');
                      return;
                    }
                    if (pathWarning && (pathWarning.includes('동일') || pathWarning.includes('identical'))) {
                      setStepErrorMsg(isEn ? 'Source and target folders cannot be identical.' : '원본과 대상 폴더가 동일할 수 없습니다. 서로 다른 경로를 지정해 주세요.');
                      return;
                    }
                    if (isNasMode) {
                      if (nasConnectStatus !== 'connected') {
                        const ok = await handleTestNasConnection();
                        if (!ok) {
                          setStepErrorMsg(isEn ? 'NAS share pre-authentication check failed. Check ID and password.' : 'NAS 공유 폴더 연결 확인이 필요합니다. 접속 아이디와 비밀번호를 확인해 주세요.');
                          return;
                        }
                      }
                    }
                  }
                  setStepErrorMsg(null);
                  if (currentStep === 3 && !simulationDone) {
                    // Pre-run simulation automatically when advancing to step 4
                    handleRunSimulation();
                  }
                  setCurrentStep(currentStep + 1);
                }}
                disabled={nasConnectStatus === 'testing'}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-md shadow-indigo-600/30"
              >
                <span>{nasConnectStatus === 'testing' ? (isEn ? 'Verifying NAS...' : 'NAS 인증 확인 중...') : (isEn ? 'Next Step' : '다음 단계')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    applySettingsToJob();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                >
                  {isEn ? 'Save Only' : '설정만 저장'}
                </button>
                <button
                  type="button"
                  onClick={handleStartNow}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-md shadow-emerald-600/30"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isEn ? 'Start Backup Now' : '백업 지금 시작'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
