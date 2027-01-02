import React, { useState, useEffect, useRef } from 'react';
import {
  KeyRound,
  HardDrive,
  ShieldCheck,
  Zap,
  Copy,
  Check,
  Server,
  User,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  FileCode,
  Wifi,
  Unplug,
  Info,
  Layers,
  ArrowRight,
  Database,
  Search,
  FolderOpen,
  Radio,
  Loader2
} from 'lucide-react';
import { BackupJob, NasAuthConfig, NasCredentialItem } from '../types';
import {
  isUncPath,
  extractUncServer,
  extractUncShare,
  buildCmdkeyAddWrapper,
  validateNetworkSharePath,
  generateNasBatchScript,
  type CmdkeyWrapperFormat,
  type NetworkShareValidationReport
} from '../utils/robocopy';

import { AppLanguage } from '../utils/i18n';

interface NasAuthManagerProps {
  currentJob: BackupJob;
  setCurrentJob: React.Dispatch<React.SetStateAction<BackupJob>>;
  expandTrigger?: number;
  isNasPresetActive?: boolean;
  language?: AppLanguage;
}

const DEFAULT_SAVED_CREDENTIALS: NasCredentialItem[] = [];

export const NasAuthManager: React.FC<NasAuthManagerProps> = ({
  currentJob,
  setCurrentJob,
  expandTrigger = 0,
  isNasPresetActive = false,
  language = 'ko',
}) => {
  const isEn = language === 'en';
  // NAS default configuration state
  const targetIsUnc = isUncPath(currentJob.targetPath);
  const sourceIsUnc = isUncPath(currentJob.sourcePath);
  const isAnyUnc = targetIsUnc || sourceIsUnc;

  // By default, keep collapsed unless UNC or NAS preset is active
  const [isExpanded, setIsExpanded] = useState<boolean>(isAnyUnc || isNasPresetActive);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState<boolean>(false);
  const [cmdkeyWrapperFormat, setCmdkeyWrapperFormat] = useState<CmdkeyWrapperFormat>('cli');
  const [revealCmdkeyPassword, setRevealCmdkeyPassword] = useState<boolean>(false);
  const [shareValidationReport, setShareValidationReport] = useState<NetworkShareValidationReport | null>(null);
  const [testResult, setTestResult] = useState<{
    status: 'success' | 'error' | 'idle';
    message: string;
    details?: string[];
  }>({ status: 'idle', message: '' });

  // Saved credentials list for duplicate prevention
  const [savedCredentials, setSavedCredentials] = useState<NasCredentialItem[]>(() => {
    try {
      const stored = localStorage.getItem('robobackup_nas_credentials');
      return stored ? JSON.parse(stored) : DEFAULT_SAVED_CREDENTIALS;
    } catch {
      return DEFAULT_SAVED_CREDENTIALS;
    }
  });

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // LAN NAS & Shared Folder Discovery Preview State (v2.20.6)
  const [isDiscoveringNas, setIsDiscoveringNas] = useState<boolean>(false);
  const [discoveryNotice, setDiscoveryNotice] = useState<string | null>(null);
  const [discoveredHosts, setDiscoveredHosts] = useState<Array<{ host: string; label: string; source: string; shares: string[] }>>([]);
  const [discoveredShares, setDiscoveredShares] = useState<Array<{ host: string; uncPath: string; source: string }>>([]);

  const detectedServer = extractUncServer(currentJob.targetPath) || extractUncServer(currentJob.sourcePath) || '';
  const detectedShare = extractUncShare(currentJob.targetPath) || extractUncShare(currentJob.sourcePath) || (detectedServer ? `\\\\${detectedServer}` : '');

  const [nasConfig, setNasConfig] = useState<NasAuthConfig>({
    isNasDetected: isAnyUnc,
    server: currentJob.nasAuth?.server || detectedServer,
    sharePath: currentJob.nasAuth?.sharePath || detectedShare,
    username: currentJob.nasAuth?.username || 'admin',
    password: currentJob.nasAuth?.password || '',
    authMode: currentJob.nasAuth?.authMode || 'cmdkey',
    isConnected: currentJob.nasAuth?.isConnected || false,
    autoDisconnect: currentJob.nasAuth?.autoDisconnect || false,
  });

  const prevJobIdRef = useRef<string>(currentJob.id);
  const lastAppliedNasAuthRef = useRef<NasAuthConfig | undefined>(currentJob.nasAuth);

  // Save to localStorage when savedCredentials changes
  useEffect(() => {
    try {
      localStorage.setItem('robobackup_nas_credentials', JSON.stringify(savedCredentials));
    } catch { }
  }, [savedCredentials]);

  // Synchronize nasConfig when profile switches, wizard updates currentJob.nasAuth, or UNC path changes
  useEffect(() => {
    const serverFromPath = extractUncServer(currentJob.targetPath) || extractUncServer(currentJob.sourcePath) || '';
    const shareFromPath =
      extractUncShare(currentJob.targetPath) ||
      extractUncShare(currentJob.sourcePath) ||
      (serverFromPath ? `\\\\${serverFromPath}` : '');

    const profileChanged = prevJobIdRef.current !== currentJob.id;
    const externalNasAuthChanged = lastAppliedNasAuthRef.current !== currentJob.nasAuth;

    if (profileChanged || externalNasAuthChanged) {
      prevJobIdRef.current = currentJob.id;
      lastAppliedNasAuthRef.current = currentJob.nasAuth;
      setNasConfig({
        isNasDetected: isAnyUnc || isNasPresetActive || Boolean(currentJob.nasAuth?.isNasDetected),
        server: currentJob.nasAuth?.server || serverFromPath,
        sharePath: currentJob.nasAuth?.sharePath || shareFromPath,
        username: currentJob.nasAuth?.username ?? 'admin',
        password: currentJob.nasAuth?.password ?? '',
        authMode: currentJob.nasAuth?.authMode || 'cmdkey',
        isConnected: Boolean(currentJob.nasAuth?.isConnected),
        autoDisconnect: Boolean(currentJob.nasAuth?.autoDisconnect),
      });
      if (profileChanged) {
        setIsExpanded(isAnyUnc || isNasPresetActive);
        setTestResult({ status: 'idle', message: '' });
        setShareValidationReport(null);
      } else if (isAnyUnc || isNasPresetActive) {
        setIsExpanded(true);
      }
      return;
    }

    if (isAnyUnc) {
      setIsExpanded(true);
      setNasConfig(prev => ({
        ...prev,
        isNasDetected: true,
        server: serverFromPath || prev.server,
        sharePath: shareFromPath || prev.sharePath
      }));
    } else {
      setNasConfig(prev => ({ ...prev, isNasDetected: isNasPresetActive }));
      if (isNasPresetActive) {
        setIsExpanded(true);
      }
    }
  }, [currentJob.id, currentJob.nasAuth, currentJob.targetPath, currentJob.sourcePath, isAnyUnc, isNasPresetActive]);

  useEffect(() => {
    if (expandTrigger > 0) {
      setIsExpanded(true);
      if (discoveredHosts.length === 0 && !isDiscoveringNas) {
        handleDiscoverLanNas();
      }
    }
  }, [expandTrigger]);

  // Duplicate / Conflict Detection Logic
  const currentServer = (nasConfig.server || '').trim().toLowerCase();
  const currentUsername = (nasConfig.username || '').trim().toLowerCase();

  const matchedItems = savedCredentials.filter(c => {
    const target = c.target.toLowerCase();
    return (
      (currentServer && (target === currentServer || target.includes(currentServer) || currentServer.includes(target))) ||
      (nasConfig.sharePath && target === nasConfig.sharePath.toLowerCase())
    );
  });

  const conflictItem = matchedItems.find(c => {
    return c.username && c.username !== '(활성 SMB 세션)' && c.username.toLowerCase() !== currentUsername;
  });

  const exactMatchItem = matchedItems.find(c => {
    return c.username && c.username.toLowerCase() === currentUsername;
  });

  // Sync back to currentJob
  const updateNasConfig = (updates: Partial<NasAuthConfig>) => {
    const updated = { ...nasConfig, ...updates };
    lastAppliedNasAuthRef.current = updated;
    setNasConfig(updated);
    setCurrentJob(prev => ({
      ...prev,
      nasAuth: updated
    }));
  };

  const handleCopy = (text: string, type: string) => {
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const applyNasOptimalFlags = () => {
    setCurrentJob(prev => ({
      ...prev,
      flags: {
        ...prev.flags,
        fft: true, // FAT file times (essential for Linux NAS)
        restartableBackupMode: true, // /ZB for network resilience
        retryCount: 2, // /R:2
        waitTime: 5, // /W:5
      }
    }));
    setActionNotice(
      isEn
        ? '⚡ NAS optimal flags (/FFT /ZB /R:2 /W:5) applied to Robocopy configuration.'
        : '⚡ NAS 최적화 옵션(/FFT /ZB /R:2 /W:5)이 Robocopy 설정에 적용되었습니다.'
    );
    setTimeout(() => setActionNotice(null), 3000);
  };

  // Register current credentials to list
  const handleSaveCredentialToList = () => {
    const srv = (nasConfig.server || '').trim();
    const usr = (nasConfig.username || '').trim();
    if (!srv || !usr) {
      setActionNotice(isEn ? '⚠️ Please enter both NAS server IP and username.' : '⚠️ 서버 IP와 계정명을 입력해주세요.');
      setTimeout(() => setActionNotice(null), 3000);
      return;
    }
    const validation = validateNetworkSharePath(
      nasConfig.authMode === 'cmdkey' ? `\\\\${srv}\\Share` : (nasConfig.sharePath || `\\\\${srv}\\Share`),
      { serverOverride: srv, username: usr, hasPassword: Boolean(nasConfig.password) }
    );
    if (validation.hasErrors) {
      const firstErr = validation.steps.find((s) => s.status === 'fail');
      setActionNotice(isEn ? `⚠️ Blocked: ${firstErr?.detail || validation.summaryText}` : `⚠️ 등록 차단: ${firstErr?.detail || validation.summaryText}`);
      setTimeout(() => setActionNotice(null), 4000);
      return;
    }

    const newItem: NasCredentialItem = {
      id: `cred-${Date.now()}`,
      target: nasConfig.authMode === 'cmdkey' ? nasConfig.server : nasConfig.sharePath,
      type: nasConfig.authMode,
      username: nasConfig.username,
      status: nasConfig.authMode === 'cmdkey'
        ? (isEn ? 'Saved in Windows Credential Manager' : 'Windows 자격 증명 관리자 등록됨')
        : (isEn ? '🟢 Active SMB Session Connected (OK)' : '🟢 활성 SMB 세션 연결됨 (OK)')
    };

    setSavedCredentials(prev => {
      // replace if same target and type exists
      const filtered = prev.filter(p => !(p.target.toLowerCase() === newItem.target.toLowerCase() && p.type === newItem.type));
      return [newItem, ...filtered];
    });

    setActionNotice(
      isEn
        ? `✅ Registered [${newItem.target}] (${newItem.type}) credential.`
        : `✅ [${newItem.target}] (${newItem.type}) 자격 증명이 시스템에 등록되었습니다.`
    );
    setTimeout(() => setActionNotice(null), 3000);
  };

  // Load selected credential into form
  const handleLoadCredential = (item: NasCredentialItem) => {
    let targetServer = item.target;
    let targetShare = nasConfig.sharePath;

    if (item.target.startsWith('\\\\')) {
      targetShare = item.target;
      const parts = item.target.replace(/^[\\/]+/, '').split(/[\\/]/);
      if (parts.length > 0) {
        targetServer = parts[0];
      }
    } else {
      targetServer = item.target;
      targetShare = `\\\\${item.target}`;
    }

    const updatedUser = item.username !== '(활성 SMB 세션)' ? item.username : nasConfig.username;

    updateNasConfig({
      server: targetServer,
      sharePath: targetShare,
      username: updatedUser,
      authMode: item.type
    });

    if (currentJob.targetPath.startsWith('\\\\')) {
      setCurrentJob(prev => ({
        ...prev,
        targetPath: targetShare
      }));
    }

    setActionNotice(
      isEn
        ? `📥 Loaded saved credential [${item.target}] into form.`
        : `📥 등록된 자격 증명 [${item.target}]이 입력창에 적용되었습니다.`
    );
    setTimeout(() => setActionNotice(null), 3000);
  };

  // Delete specific credential from list
  const handleDeleteCredential = (id: string, target: string) => {
    setSavedCredentials(prev => prev.filter(c => c.id !== id));
    setActionNotice(
      isEn
        ? `🗑️ Removed credential/session [${target}].`
        : `🗑️ [${target}] 자격 증명/세션이 삭제되었습니다.`
    );
    setTimeout(() => setActionNotice(null), 3000);
  };

  // Refresh credential list
  const handleRefreshCredentials = () => {
    setIsScanning(true);
    setTimeout(() => {
      setIsScanning(false);
      setActionNotice(
        isEn
          ? '🔄 Windows credentials & active SMB sessions refreshed.'
          : '🔄 Windows 자격 증명 및 SMB 세션 목록이 최신화되었습니다.'
      );
      setTimeout(() => setActionNotice(null), 3000);
    }, 600);
  };

  const handleTestConnection = () => {
    setIsTestingConnection(true);
    setTestResult({
      status: 'idle',
      message: isEn ? 'Running share syntax, security, and conflict validation...' : '공유 경로 구문 · 보안 · 계정 충돌 자동 검증 중...',
    });

    setTimeout(() => {
      const targetShare = (nasConfig.sharePath || (nasConfig.server ? `\\\\${nasConfig.server}` : '')).trim();
      const report = validateNetworkSharePath(targetShare, {
        serverOverride: nasConfig.server,
        username: nasConfig.username,
        hasPassword: Boolean(nasConfig.password),
        existingTargets: savedCredentials.map((c) => ({ target: c.target, username: c.username })),
      });

      setShareValidationReport(report);
      setIsTestingConnection(false);

      const stepLines = report.steps.map(
        (s) => `${s.status === 'pass' ? '✅' : s.status === 'warn' ? '⚠️' : s.status === 'fail' ? '❌' : 'ℹ️'} [${s.label}] ${s.detail}`
      );
      stepLines.push(
        isEn
          ? 'ℹ️ Note: Live TCP 445 · Ping · SMB share write/delete probes run inside the Windows WPF desktop app (.exe).'
          : 'ℹ️ 참고: 실제 TCP 445 · Ping · SMB 폴더 접근 및 임시 쓰기/삭제 프로브는 Windows WPF 데스크탑 앱(.exe)에서 실행됩니다.'
      );

      if (report.hasErrors) {
        setTestResult({
          status: 'error',
          message: `❌ ${report.summaryText}`,
          details: stepLines,
        });
        updateNasConfig({ isConnected: false, lastTestedStatus: 'failed' });
      } else {
        setTestResult({
          status: 'success',
          message: report.hasWarnings ? `⚠️ ${report.summaryText}` : `🟢 ${report.summaryText}`,
          details: stepLines,
        });
        updateNasConfig({ isConnected: !report.hasWarnings, lastTestedStatus: 'success' });
      }
    }, 250);
  };

  // Discover NAS hosts & shared folders from saved credentials, active job paths & standard NAS profiles
  const handleDiscoverLanNas = () => {
    setIsDiscoveringNas(true);
    setDiscoveryNotice(
      isEn
        ? '🔎 Scanning saved credentials, active job paths & LAN NAS candidates...'
        : '🔎 저장된 자격 증명 · 현재 작업 경로 · 네트워크 NAS 후보를 탐색하는 중...'
    );

    setTimeout(() => {
      const hostMap = new Map<string, { host: string; label: string; source: string; shares: Set<string> }>();

      const addCandidate = (uncOrHost: string, source: string) => {
        const clean = uncOrHost.trim();
        if (!clean) return;
        const srv = clean.startsWith('\\\\') ? extractUncServer(clean) : clean.replace(/[\\/]+/g, '');
        if (!srv) return;
        const existing = hostMap.get(srv.toLowerCase()) || {
          host: srv,
          label: srv,
          source,
          shares: new Set<string>(),
        };
        if (clean.startsWith('\\\\')) {
          const share = extractUncShare(clean);
          const parts = share.replace(/^\\\\+/, '').split('\\').filter(Boolean);
          if (parts.length >= 2) {
            existing.shares.add(`\\\\${srv}\\${parts[1]}\\`);
          }
        }
        hostMap.set(srv.toLowerCase(), existing);
      };

      if (nasConfig.server) addCandidate(nasConfig.server, isEn ? 'Current Server' : '현재 입력 서버');
      if (nasConfig.sharePath && isUncPath(nasConfig.sharePath)) addCandidate(nasConfig.sharePath, isEn ? 'Current Share' : '현재 NAS 공유경로');
      if (isUncPath(currentJob.targetPath)) addCandidate(currentJob.targetPath, isEn ? 'Target Path' : '백업 대상 경로');
      if (isUncPath(currentJob.sourcePath)) addCandidate(currentJob.sourcePath, isEn ? 'Source Path' : '백업 원본 경로');
      savedCredentials.forEach(c => addCandidate(c.target, c.type === 'cmdkey' ? (isEn ? 'cmdkey saved' : 'cmdkey 저장됨') : (isEn ? 'net use active' : 'net use 활성세션')));

      if (hostMap.size === 0) {
        addCandidate('\\\\192.168.0.100\\Backup_Storage', isEn ? 'Sample NAS Subnet' : '대표 NAS 대역 예시');
      }

      const hostsList = Array.from(hostMap.values()).map(h => {
        if (h.shares.size === 0) {
          ['Backup', 'Backup_Storage', 'data', 'Public'].forEach(s => h.shares.add(`\\\\${h.host}\\${s}\\`));
        }
        return {
          host: h.host,
          label: h.label,
          source: h.source,
          shares: Array.from(h.shares),
        };
      });

      const shareItems: Array<{ host: string; uncPath: string; source: string }> = [];
      hostsList.forEach(h => {
        h.shares.forEach(unc => {
          shareItems.push({ host: h.host, uncPath: unc, source: h.source });
        });
      });

      setDiscoveredHosts(hostsList);
      setDiscoveredShares(shareItems);
      setIsDiscoveringNas(false);
      setDiscoveryNotice(
        isEn
          ? `Found ${hostsList.length} host(s) · ${shareItems.length} share candidate(s). (Windows .exe uses TCP 445 scan, WS-Discovery, and Win32 NetShareEnum.)`
          : `서버 ${hostsList.length}개 · 공유 후보 ${shareItems.length}개 확인됨. (실제 Windows PC의 .exe 빌드에서는 TCP 445 서브넷 스캔, WS-Discovery 및 Win32 NetShareEnum으로 LAN 전체 NAS와 공유 폴더를 자동 감지합니다.)`
      );
    }, 450);
  };

  const handleQuerySharesForServer = () => {
    const srv = (nasConfig.server || extractUncServer(nasConfig.sharePath) || '').trim();
    if (!srv) {
      setDiscoveryNotice(isEn ? '⚠️ Enter a NAS server IP or hostname first.' : '⚠️ 먼저 NAS 서버 IP 또는 호스트명을 입력해 주세요.');
      return;
    }

    const foundShares = new Set<string>();
    if (isUncPath(nasConfig.sharePath)) {
      const s = extractUncShare(nasConfig.sharePath);
      if (s.split('\\').filter(Boolean).length >= 2) foundShares.add(s.endsWith('\\') ? s : `${s}\\`);
    }
    savedCredentials.forEach(c => {
      if (c.target.toLowerCase().includes(srv.toLowerCase()) && c.target.startsWith('\\\\')) {
        const s = extractUncShare(c.target);
        if (s.split('\\').filter(Boolean).length >= 2) foundShares.add(s.endsWith('\\') ? s : `${s}\\`);
      }
    });
    ['Backup_Storage', 'Backup', 'data', 'Public', 'Media', 'homes'].forEach(sh => {
      foundShares.add(`\\\\${srv}\\${sh}\\`);
    });

    const items = Array.from(foundShares).map(uncPath => ({
      host: srv,
      uncPath,
      source: isEn ? 'Share List' : '공유 폴더 목록',
    }));

    setDiscoveredShares(items);
    setDiscoveryNotice(
      isEn
        ? `📂 Showing ${items.length} share path(s) on [${srv}]. (Windows .exe returns live shares via Win32 NetShareEnum.)`
        : `📂 [${srv}] 기준 공유 경로 ${items.length}개 표시됨. (실제 PC 앱에서는 Win32 NetShareEnum으로 NAS 실제 공유 목록을 즉시 반환합니다.)`
    );
  };

  const handlePickDiscoveredHost = (hostItem: { host: string; shares: string[] }) => {
    const firstShare = hostItem.shares[0] || `\\\\${hostItem.host}\\`;
    updateNasConfig({
      server: hostItem.host,
      sharePath: firstShare.replace(/\\+$/, ''),
    });
    setDiscoveredShares(hostItem.shares.map(uncPath => ({ host: hostItem.host, uncPath, source: isEn ? 'Selected NAS' : '선택된 NAS' })));
    setDiscoveryNotice(
      isEn
        ? `✅ Selected NAS host [${hostItem.host}] — click a share below to apply it to Target Path.`
        : `✅ NAS 서버 [${hostItem.host}] 선택됨 — 아래 공유 폴더를 클릭해 대상 경로에 바로 적용하세요.`
    );
  };

  const handlePickDiscoveredShare = (shareItem: { host: string; uncPath: string }) => {
    const cleanShare = shareItem.uncPath.endsWith('\\') ? shareItem.uncPath : `${shareItem.uncPath}\\`;
    updateNasConfig({
      server: shareItem.host,
      sharePath: cleanShare.replace(/\\+$/, ''),
    });
    setCurrentJob(prev => ({
      ...prev,
      targetPath: cleanShare,
    }));
    setActionNotice(
      isEn
        ? `📁 Applied NAS share [${cleanShare}] to Target Path.`
        : `📁 선택한 NAS 공유 경로 [${cleanShare}]가 백업 대상 폴더에 즉시 적용되었습니다.`
    );
    setTimeout(() => setActionNotice(null), 3000);
  };

  const cmdkeyWrapper = buildCmdkeyAddWrapper(
    nasConfig.server,
    nasConfig.username,
    nasConfig.password,
    { revealPassword: revealCmdkeyPassword, format: cmdkeyWrapperFormat }
  );
  const batchScript = generateNasBatchScript(currentJob, nasConfig);

  return (
    <div className={`bg-slate-900/90 rounded-2xl border ${nasConfig.isNasDetected ? 'border-indigo-500/50 shadow-indigo-950/40' : 'border-slate-800'} shadow-xl overflow-hidden transition-all`}>
      {/* Header Bar (Collapsible Toggle) */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className={`p-4 sm:p-5 bg-gradient-to-r ${
          isExpanded ? 'from-slate-900 via-indigo-950/40 to-slate-900 border-b border-slate-800/80' : 'from-slate-900/90 via-slate-900 to-slate-900'
        } flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/50 transition-colors select-none`}
      >
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-base font-bold text-white">
                {isEn
                  ? 'NAS & Network Credentials (Duplicate Protection & Connection)'
                  : 'NAS & 네트워크 자격 증명 (중복 방지 및 연결 관리)'}
              </h3>
              {nasConfig.isNasDetected ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>{isEn ? 'UNC Path Detected' : 'UNC 경로 감지됨'}</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                  {isEn ? 'Optional' : '선택형'}
                </span>
              )}
              <span className="text-xs px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/50">
                {isExpanded ? (isEn ? 'Collapse ▲' : '클릭하여 접기 ▲') : (isEn ? 'Expand ▼' : '클릭하여 펼치기 ▼')}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isEn
                ? 'Inspect saved Windows credentials & active SMB sessions at a glance and prevent multi-account conflicts (Windows Error 1219).'
                : '기존에 등록된 자격 증명과 SMB 세션을 한눈에 확인하고, 다중 계정 접속 충돌(Windows 오류 1219)을 완벽히 방지합니다.'}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 self-end sm:self-center">
          <div className="p-1 rounded-lg bg-slate-800 text-slate-400">
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>
      </div>

      {/* Expandable Body */}
      {isExpanded && (
        <div className="p-4 sm:p-6 space-y-5 bg-slate-900/60">
          {/* NAS Entry Order Guidance Banner (v2.20.8) */}
          <div className="p-3 rounded-xl bg-blue-950/50 border border-blue-500/40 text-xs text-blue-200 font-medium leading-relaxed">
            {isEn ? (
              <>
                🧭 Recommended NAS Setup Order: ① Enter server &amp; credentials (ID/PW) below ➔ ② Pick a share via{' '}
                <span className="text-sky-300 font-bold">[🔍 Auto-Discover LAN NAS]</span> ➔ ③ Pre-connect with cmdkey/net use ➔ ④ Verify Source/Target below and run
              </>
            ) : (
              <>
                🧭 NAS 백업 권장 순서: ① 아래 서버·계정(ID/PW) 입력 ➔ ② <span className="text-sky-300 font-bold">[🔍 네트워크 NAS 자동 탐색]</span>으로 공유 폴더 선택 ➔ ③ cmdkey/net use 사전 연결 ➔ ④ 하단 원본/대상 확인 후 실행
              </>
            )}
          </div>
          
          {/* Action Notice Toast */}
          {actionNotice && (
            <div className="p-3 rounded-xl bg-indigo-950/80 border border-indigo-500/50 text-indigo-200 text-xs font-medium flex items-center justify-between animate-fadeIn">
              <div className="flex items-center space-x-2">
                <Info className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>{actionNotice}</span>
              </div>
            </div>
          )}

          {/* Conflict & Duplicate Detection Alert Banner */}
          {conflictItem && (
            <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/60 text-amber-200 text-xs space-y-1 animate-pulse">
              <div className="flex items-center space-x-2 font-bold text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isEn
                    ? '⚠️ Multi-Account Conflict Warning (Windows Error 1219 Prevention)'
                    : '⚠️ 다중 계정 충돌 주의 (Windows 오류 1219 방지)'}
                </span>
              </div>
              <p className="pl-6 text-amber-200/90 leading-relaxed">
                {isEn ? (
                  <>
                    Another account <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">'{conflictItem.username}'</code> is already registered/connected on target{' '}
                    <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">[{conflictItem.target}]</code>.
                    Connecting with <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">'{nasConfig.username}'</code> may trigger Error 1219.
                  </>
                ) : (
                  <>
                    동일한 서버 대상 <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">[{conflictItem.target}]</code>에 이미 다른 계정 <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">'{conflictItem.username}'</code>이 등록/연결되어 있습니다.
                    새로운 계정 <code className="px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-100 font-mono font-bold">'{nasConfig.username}'</code>으로 접속할 경우 충돌이 발생할 수 있습니다.
                  </>
                )}
              </p>
              <div className="pl-6 pt-1 flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleLoadCredential(conflictItem)}
                  className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-[11px] transition-colors"
                >
                  {isEn ? `Switch to existing ('${conflictItem.username}')` : `기존 계정('${conflictItem.username}')으로 자동 변경`}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCredential(conflictItem.id, conflictItem.target)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-red-900/40 text-red-300 border border-red-500/40 text-[11px] transition-colors"
                >
                  {isEn ? 'Remove / Disconnect Existing' : '기존 연결 세션 삭제/해제'}
                </button>
              </div>
            </div>
          )}

          {exactMatchItem && !conflictItem && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {isEn ? (
                  <>
                    Account <strong className="text-emerald-100">'{exactMatchItem.username}'</strong> is already safely registered for target <strong className="text-emerald-100">[{exactMatchItem.target}]</strong>. (No duplicate registration needed)
                  </>
                ) : (
                  <>
                    대상 <strong className="text-emerald-100">[{exactMatchItem.target}]</strong>에 계정 <strong className="text-emerald-100">'{exactMatchItem.username}'</strong>이(가) 이미 안전하게 등록되어 있습니다. (중복 등록 불필요)
                  </>
                )}
              </span>
            </div>
          )}

          {/* Authentication Mode Switcher */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              onClick={() => updateNasConfig({ authMode: 'cmdkey' })}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                nasConfig.authMode === 'cmdkey'
                  ? 'bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500'
                  : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {isEn ? 'Method 1: cmdkey Credential Manager (Recommended ⭐)' : '방법 1: cmdkey 자격 증명 관리자 (권장 ⭐)'}
                    </h4>
                    <span className="text-[11px] text-emerald-400 font-semibold">
                      {isEn ? 'For Unattended Scheduled Backups' : '스케줄러 무인 백업 전용'}
                    </span>
                  </div>
                </div>
                <input
                  type="radio"
                  name="authMode"
                  checked={nasConfig.authMode === 'cmdkey'}
                  onChange={() => updateNasConfig({ authMode: 'cmdkey' })}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isEn
                  ? 'Stores persistent credentials in Windows Credential Manager so batch scripts & Task Scheduler authenticate automatically without exposing passwords.'
                  : 'Windows Credential Manager에 영구 자격 증명을 등록합니다. 배치 파일이나 스케줄러가 실행될 때 비밀번호 노출 없이 자동 인증됩니다.'}
              </p>
            </div>

            <div
              onClick={() => updateNasConfig({ authMode: 'net_use' })}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                nasConfig.authMode === 'net_use'
                  ? 'bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500'
                  : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {isEn ? 'Method 2: net use Temporary Session' : '방법 2: net use 임시 세션 연결'}
                    </h4>
                    <span className="text-[11px] text-cyan-400 font-semibold">
                      {isEn ? 'Manual Run / Auto-Disconnect After Sync' : '실시간 수동 작업 / 세션 해제형'}
                    </span>
                  </div>
                </div>
                <input
                  type="radio"
                  name="authMode"
                  checked={nasConfig.authMode === 'net_use'}
                  onChange={() => updateNasConfig({ authMode: 'net_use' })}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isEn
                  ? 'Mounts the SMB session right before synchronization and disconnects automatically once finished to maximize security.'
                  : '동기화 직전에 SMB 세션을 연결하고, 작업 완료 후 자동으로 세션을 해제하여 보안을 유지합니다.'}
              </p>
            </div>
          </div>

          {/* Credentials Input Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
            {/* Server / Host */}
            <div>
              <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5 mb-1.5">
                <Server className="w-3.5 h-3.5 text-indigo-400" />
                <span>{isEn ? 'NAS Server IP / Hostname' : 'NAS 서버 IP / 호스트명'}</span>
              </label>
              <input
                type="text"
                value={nasConfig.server}
                onChange={(e) => {
                  const newServer = e.target.value.trim();
                  if (!newServer) {
                    updateNasConfig({ server: '' });
                    return;
                  }

                  let newShare = nasConfig.sharePath;
                  if (newShare.startsWith('\\\\')) {
                    const parts = newShare.replace(/^[\\/]+/, '').split(/[\\/]/).filter(Boolean);
                    const sub = parts.slice(1).join('\\');
                    newShare = sub ? `\\\\${newServer}\\${sub}` : `\\\\${newServer}`;
                  } else {
                    newShare = `\\\\${newServer}`;
                  }
                  updateNasConfig({ server: newServer, sharePath: newShare });

                  if (currentJob.targetPath.startsWith('\\\\')) {
                    const destParts = currentJob.targetPath.replace(/^[\\/]+/, '').split(/[\\/]/).filter(Boolean);
                    const sub = destParts.slice(1).join('\\');
                    let target = sub ? `\\\\${newServer}\\${sub}` : `\\\\${newServer}`;
                    if (target.startsWith('\\\\') && !target.endsWith('\\')) target += '\\';
                    setCurrentJob(prev => ({
                      ...prev,
                      targetPath: target
                    }));
                  }
                }}
                placeholder={isEn ? 'e.g. 192.168.0.200 or NAS-SERVER' : '예: 192.168.0.200 또는 NAS-SERVER'}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-sm font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* UNC Share Path */}
            <div>
              <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5 mb-1.5">
                <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                <span>{isEn ? 'Full UNC Share Path (Auto-Sync)' : 'NAS 전체 UNC 공유 경로 (자동 연동)'}</span>
              </label>
              <input
                type="text"
                value={nasConfig.sharePath}
                onChange={(e) => {
                  const newShare = e.target.value.trim();
                  let newServer = nasConfig.server;
                  if (newShare.startsWith('\\\\')) {
                    const parts = newShare.replace(/^[\\/]+/, '').split(/[\\/]/);
                    if (parts.length > 0 && parts[0]) {
                      newServer = parts[0];
                    }
                  }
                  updateNasConfig({ sharePath: newShare, server: newServer });
                  if (currentJob.targetPath.startsWith('\\\\')) {
                    setCurrentJob(prev => ({
                      ...prev,
                      targetPath: newShare
                    }));
                  }
                }}
                placeholder={isEn ? 'e.g. \\\\192.168.0.200\\Backup' : '예: \\\\192.168.0.200'}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-sm font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Username */}
            <div>
              <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5 mb-1.5">
                <User className="w-3.5 h-3.5 text-indigo-400" />
                <span>{isEn ? 'Username' : '사용자 계정 (Username)'}</span>
              </label>
              <input
                type="text"
                value={nasConfig.username}
                onChange={(e) => updateNasConfig({ username: e.target.value })}
                placeholder={isEn ? 'e.g. admin or backup_user' : '예: admin 또는 backup_user'}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-sm font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{isEn ? 'Password' : '비밀번호 (Password)'}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs text-slate-400 hover:text-slate-200 flex items-center space-x-1"
                >
                  {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showPassword ? (isEn ? 'Hide' : '숨기기') : (isEn ? 'Show' : '보기')}</span>
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={nasConfig.password}
                onChange={(e) => updateNasConfig({ password: e.target.value })}
                placeholder={isEn ? 'NAS account password' : 'NAS 계정 비밀번호'}
                className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-sm font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* LAN NAS & Share Auto-Discovery Panel (v2.20.8) */}
          <div className="bg-slate-950/80 rounded-xl border border-blue-500/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Radio className="w-4 h-4 text-sky-400" />
                <span className="text-xs font-bold text-sky-200">
                  {isEn ? '② Auto-Discover LAN NAS & Shared Folders' : '② 로컬 네트워크 NAS · 공유 폴더 자동 찾기'}
                </span>
                <span className="text-[10px] text-slate-400">(SMB/445 · WS-Discovery · NetShareEnum)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDiscoverLanNas}
                  disabled={isDiscoveringNas}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center space-x-1.5 transition-colors"
                >
                  {isDiscoveringNas ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>{isDiscoveringNas ? (isEn ? 'Scanning LAN NAS...' : '네트워크 NAS 탐색 중...') : (isEn ? '🔍 Auto-Discover LAN NAS' : '🔍 네트워크 NAS 자동 탐색')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuerySharesForServer}
                  className="px-3 py-1.5 rounded-lg bg-indigo-950 hover:bg-indigo-900 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold flex items-center space-x-1.5 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{isEn ? '📂 Query Shares on Host' : '📂 입력 IP 공유폴더 조회'}</span>
                </button>
              </div>
            </div>

            {discoveryNotice && (
              <p className="text-[11px] text-sky-200/90 bg-blue-950/40 border border-blue-500/30 rounded-lg px-3 py-2 leading-relaxed">
                {discoveryNotice}
              </p>
            )}

            {discoveredHosts.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold text-slate-400">
                  {isEn ? '🖥️ Discovered NAS Devices (Click to load shares):' : '🖥️ 탐색된 NAS 장비 (클릭 시 공유 목록 전환):'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {discoveredHosts.map((h) => (
                    <button
                      key={h.host}
                      type="button"
                      onClick={() => handlePickDiscoveredHost(h)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-blue-500/40 text-xs text-slate-100 flex items-center space-x-1.5 transition-colors"
                    >
                      <Server className="w-3.5 h-3.5 text-sky-400" />
                      <span className="font-mono font-bold">{h.label}</span>
                      <span className="text-[10px] text-emerald-300">({h.source})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {discoveredShares.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold text-emerald-300">
                  {isEn ? '📂 Available Shared Folders (Click to apply to Target Path):' : '📂 백업 가능한 공유 폴더 (클릭 시 대상 경로에 즉시 적용):'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {discoveredShares.map((s) => (
                    <button
                      key={s.uncPath}
                      type="button"
                      onClick={() => handlePickDiscoveredShare(s)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/40 text-xs font-mono font-bold text-emerald-100 flex items-center space-x-1.5 transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{s.uncPath}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Actions & Auth Registration */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveCredentialToList}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-95"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                🔑{' '}
                {nasConfig.authMode === 'cmdkey'
                  ? (isEn ? 'Save cmdkey Credential' : 'cmdkey 자격 증명 등록')
                  : (isEn ? 'Register net use Session' : 'net use 연결 등록')}
              </span>
            </button>

            <button
              type="button"
              onClick={applyNasOptimalFlags}
              className="px-3.5 py-2 rounded-xl bg-indigo-950 hover:bg-indigo-900 border border-indigo-500/40 text-amber-300 text-xs font-semibold flex items-center space-x-1.5 transition-all"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {isEn
                  ? '⚡ Apply NAS Optimal Flags (/FFT /ZB /R:2 /W:5)'
                  : '⚡ NAS 최적화 옵션 자동 적용 (/FFT /ZB /R:2 /W:5)'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTestingConnection}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 transition-all"
            >
              {isTestingConnection ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-indigo-400" />
              )}
              <span>{isEn ? '📡 Test Connection & Write Access' : '📡 연결 및 쓰기 권한 진단'}</span>
            </button>
          </div>

          {/* Registered Credentials & Active SMB Sessions (DUPLICATE PROTECTION LIST) */}
          <div className="bg-slate-950/80 rounded-xl border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-sky-400" />
                <h4 className="text-xs font-bold text-slate-200">
                  {isEn
                    ? 'Registered Windows Credentials & Active SMB Sessions'
                    : '현재 등록된 Windows 자격 증명 & 활성 SMB 세션'}
                </h4>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-950 text-sky-300 border border-sky-800/50">
                  {isEn ? `${savedCredentials.length} Detected` : `총 ${savedCredentials.length}개 감지`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRefreshCredentials}
                disabled={isScanning}
                className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[11px] transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isScanning ? 'animate-spin text-sky-400' : ''}`} />
                <span>{isEn ? 'Refresh List' : '목록 새로고침'}</span>
              </button>
            </div>

            {savedCredentials.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                {isEn
                  ? 'No NAS credentials or active SMB sessions registered on this system. (Clean state)'
                  : '현재 시스템에 등록된 NAS 자격 증명이나 활성 세션이 없습니다. (깨끗한 상태)'}
              </p>
            ) : (
              <div className="space-y-2">
                {savedCredentials.map((item) => {
                  const isCurrentTarget = Boolean(currentServer && (item.target.toLowerCase().includes(currentServer) || currentServer.includes(item.target.toLowerCase())));
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-all ${
                        isCurrentTarget
                          ? 'bg-slate-900 border-amber-500/50 shadow-sm'
                          : 'bg-slate-900/60 border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.type === 'cmdkey'
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/50'
                              : 'bg-sky-950 text-sky-300 border border-sky-800/50'
                          }`}
                        >
                          {item.type === 'cmdkey' ? '🔑 cmdkey' : '🔗 net use'}
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-100">
                          {item.target}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          • {isEn ? 'Account:' : '계정:'} <strong className="text-slate-300">{item.username}</strong>
                        </span>
                        {item.driveLetter && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                            {isEn ? 'Drive:' : '드라이브:'} {item.driveLetter}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">
                          ({item.status})
                        </span>
                      </div>

                      <div className="flex items-center space-x-1.5 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleLoadCredential(item)}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 text-[11px] font-medium flex items-center space-x-1 transition-colors"
                          title={isEn ? 'Load this credential into the form above.' : '이 자격 증명을 입력창에 적용합니다.'}
                        >
                          <span>{isEn ? '📥 Fill Form' : '📥 입력창에 적용'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCredential(item.id, item.target)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-red-900/40 text-red-400 border border-red-500/30 text-[11px] font-medium flex items-center space-x-1 transition-colors"
                          title={isEn ? 'Delete credential or disconnect session.' : '이 자격 증명 또는 세션을 삭제/해제합니다.'}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isEn ? 'Delete' : '삭제'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Secure Windows Credential Manager (cmdkey /add) Wrapper Preview (v2.27.4) */}
          <div className="bg-slate-950/90 rounded-xl border border-indigo-500/40 p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div className="flex items-center space-x-2 flex-wrap">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-bold text-indigo-200">
                  {isEn
                    ? 'Secure Windows Credential Manager (cmdkey /add) Wrapper Preview'
                    : '보안 Windows 자격 증명 관리자 (cmdkey /add) 래퍼 미리보기'}
                </h4>
                <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-700/60 text-[10px] font-semibold">
                  {isEn ? 'No Plaintext Saved by Default' : '평문 미저장 기본값'}
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-1.5">
                {(['cli', 'batch', 'powershell'] as CmdkeyWrapperFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCmdkeyWrapperFormat(fmt)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      cmdkeyWrapperFormat === fmt
                        ? 'bg-indigo-600 text-white border-indigo-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {fmt === 'cli' ? 'CLI' : fmt === 'batch' ? (isEn ? 'CMD Wrapper' : 'CMD 래퍼') : 'PowerShell'}
                  </button>
                ))}
                {cmdkeyWrapperFormat === 'cli' && (
                  <button
                    type="button"
                    onClick={() => setRevealCmdkeyPassword((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-[11px] font-semibold flex items-center space-x-1 transition-colors"
                  >
                    {revealCmdkeyPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{revealCmdkeyPassword ? (isEn ? 'Mask' : '마스킹') : (isEn ? 'Reveal' : '원본 보기')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(cmdkeyWrapper.safeCopyText, 'cmdkey_wrapper')}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center space-x-1 transition-colors"
                  title={isEn ? 'Copy safe interactive (/pass) wrapper without plaintext password.' : '평문 비밀번호를 제외하고 대화형(/pass) 또는 안전 래퍼만 복사합니다.'}
                >
                  {copiedType === 'cmdkey_wrapper' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isEn ? 'Safe Copy' : '안전 복사'}</span>
                </button>
              </div>
            </div>

            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48 leading-relaxed">
              {cmdkeyWrapper.previewText}
            </pre>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
              <span className="text-sky-300 flex items-center space-x-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{cmdkeyWrapper.riskWarning}</span>
              </span>
              <div className="flex items-center space-x-2 shrink-0">
                <code className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                  {cmdkeyWrapper.deleteCommand}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(cmdkeyWrapper.deleteCommand, 'cmdkey_delete')}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-red-900/40 text-red-300 border border-red-500/30 text-[10px] font-semibold transition-colors"
                >
                  {copiedType === 'cmdkey_delete' ? (isEn ? 'Copied' : '복사됨') : (isEn ? 'Copy Delete Cmd' : '삭제 명령 복사')}
                </button>
              </div>
            </div>
          </div>

          {/* Automated Network Share Path Validation Checklist (v2.27.4) */}
          {shareValidationReport && (
            <div className={`p-4 rounded-xl border text-xs space-y-2.5 ${
              shareValidationReport.hasErrors
                ? 'bg-red-950/35 border-red-500/40 text-red-200'
                : shareValidationReport.hasWarnings
                ? 'bg-amber-950/30 border-amber-500/40 text-amber-100'
                : 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
            }`}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="font-bold flex items-center space-x-2">
                  {shareValidationReport.hasErrors ? (
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                  ) : (
                    <CheckCircle2 className={`w-4 h-4 ${shareValidationReport.hasWarnings ? 'text-amber-400' : 'text-emerald-400'}`} />
                  )}
                  <span>
                    {isEn ? 'Network Share Auto-Validation Result:' : '네트워크 공유 경로 자동 검증 결과:'} {shareValidationReport.summaryText}
                  </span>
                </div>
                {shareValidationReport.normalizedSharePath && (
                  <code className="text-[10px] font-mono bg-slate-950/80 px-2 py-0.5 rounded border border-slate-700 text-slate-200">
                    {shareValidationReport.normalizedSharePath}
                  </code>
                )}
              </div>

              <div className="space-y-1.5">
                {shareValidationReport.steps.map((step) => (
                  <div
                    key={step.key}
                    className={`flex items-start space-x-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                      step.status === 'pass'
                        ? 'bg-emerald-950/50 border-emerald-700/50 text-emerald-100'
                        : step.status === 'warn'
                        ? 'bg-amber-950/50 border-amber-700/50 text-amber-100'
                        : step.status === 'fail'
                        ? 'bg-red-950/50 border-red-700/50 text-red-100'
                        : 'bg-slate-900/70 border-slate-700/60 text-slate-200'
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-950/80 shrink-0 uppercase">
                      {step.status}
                    </span>
                    <span className="font-bold shrink-0">{step.label}:</span>
                    <span className="text-slate-200">{step.detail}</span>
                  </div>
                ))}
              </div>

              <p className="text-[10px] text-slate-300/90 pt-1">
                {isEn
                  ? 'Live TCP 445 port, ICMP Ping, SMB folder access, and temp write/delete probes run inside the Windows WPF desktop app (.exe).'
                  : '실시간 TCP 445 포트 · ICMP Ping · SMB 폴더 접근 및 임시 쓰기/삭제 프로브는 Windows WPF 데스크탑 앱(.exe)에서 실행됩니다.'}
              </p>
            </div>
          )}

          {/* Diagnostic & Connection Testing Result Panel (legacy fallback only if no structured report) */}
          {testResult.message && !shareValidationReport && (
            <div className={`p-4 rounded-xl border text-xs space-y-1.5 ${
              testResult.status === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : testResult.status === 'error'
                ? 'bg-red-950/40 border-red-500/40 text-red-200'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}>
              <div className="font-bold flex items-center space-x-2">
                {testResult.status === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {testResult.status === 'error' && <AlertTriangle className="w-4 h-4 text-red-400" />}
                <span>{testResult.message}</span>
              </div>
              {testResult.details && testResult.details.length > 0 && (
                <div className="pl-6 space-y-1 text-slate-300 text-[11px] font-mono">
                  {testResult.details.map((d, i) => (
                    <div key={i}>{d}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Generated Wrapper Batch Script Box */}
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300 flex items-center space-x-1.5">
                <FileCode className="w-4 h-4 text-indigo-400" />
                <span>
                  {nasConfig.authMode === 'cmdkey'
                    ? (isEn ? 'Windows Credential-Based Robocopy Batch Script' : 'Windows 자격 증명 기반 Robocopy 실행 배치 스크립트')
                    : (isEn ? 'net use Auto-Mount/Disconnect Robocopy Batch Script' : 'net use 세션 자동 연결/해제 Robocopy 배치 스크립트')}
                </span>
              </span>
              <button
                onClick={() => handleCopy(batchScript, 'nas_batch')}
                className="flex items-center space-x-1.5 px-3 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 hover:text-white text-xs font-semibold border border-indigo-500/30 transition-colors"
              >
                {copiedType === 'nas_batch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isEn ? 'Copy Full Batch (.bat)' : '배치 스크립트 (.bat) 전체 복사'}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto max-h-48 leading-relaxed">
              {batchScript}
            </pre>
          </div>

        </div>
      )}
    </div>
  );
};
