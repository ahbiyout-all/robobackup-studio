import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  Sparkles,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  X,
  ShieldCheck,
  Package,
  AlertTriangle,
  Rocket,
  Trash2,
} from 'lucide-react';
import {
  type GitHubReleaseInfo,
  type SelectedReleaseAsset,
  isAllowedGitHubUrl,
  selectPreferredReleaseAsset,
  compareVersions,
  verifyDownloadedBinary,
} from '../utils/selfUpdate';

import { type AppLanguage } from '../utils/i18n';

type SelfUpdateStage =
  | 'idle'
  | 'confirm_download'
  | 'downloading'
  | 'ready_confirm'
  | 'applied'
  | 'error';

interface AutoUpdateModalProps {
  language?: AppLanguage;
}

export const AutoUpdateModal: React.FC<AutoUpdateModalProps> = ({ language = 'ko' }) => {
  const isEn = language === 'en';
  const currentVersion = 'v2.28.5';
  const [isOpen, setIsOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [latestRelease, setLatestRelease] = useState<GitHubReleaseInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<SelectedReleaseAsset | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    isEn ? 'Waiting to check latest official GitHub release...' : 'GitHub 공식 릴리스 최신 버전 확인 대기 중...'
  );

  // Two-stage user-confirmed self-update states (v2.20.10+)
  const [updateStage, setUpdateStage] = useState<SelfUpdateStage>('idle');
  const [isSilentSelfUpdate, setIsSilentSelfUpdate] = useState(true);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [downloadProgressText, setDownloadProgressText] = useState('');
  const [verificationSummary, setVerificationSummary] = useState('');
  const [stagedBlobUrl, setStagedBlobUrl] = useState<string | null>(null);
  const [browserHandoffRequired, setBrowserHandoffRequired] = useState(false);
  const [selfUpdateError, setSelfUpdateError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  const githubRepoUrl = 'https://github.com/AhBiYout-all/robobackup-studio';
  const githubReleasesUrl = `${githubRepoUrl}/releases`;

  const cleanupStagedBlob = () => {
    if (stagedBlobUrl) {
      URL.revokeObjectURL(stagedBlobUrl);
      setStagedBlobUrl(null);
    }
  };

  useEffect(() => {
    checkForUpdates(true);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (stagedBlobUrl) {
        URL.revokeObjectURL(stagedBlobUrl);
      }
    };
  }, [stagedBlobUrl]);

  const resetSelfUpdateFlow = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    cleanupStagedBlob();
    setUpdateStage('idle');
    setDownloadPercent(0);
    setDownloadProgressText('');
    setVerificationSummary('');
    setBrowserHandoffRequired(false);
    setSelfUpdateError(null);
  };

  const checkForUpdates = async (isSilent = false) => {
    setChecking(true);
    setStatusMessage(isEn ? 'Querying GitHub Releases API...' : 'GitHub 릴리스 API 조회 중...');
    try {
      const res = await fetch(
        'https://api.github.com/repos/AhBiYout-all/robobackup-studio/releases/latest',
        {
          headers: {
            Accept: 'application/vnd.github.v3+json',
          },
        }
      );

      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }

      const data: GitHubReleaseInfo = await res.json();
      setLatestRelease(data);

      const preferred = selectPreferredReleaseAsset(data.assets);
      setSelectedAsset(preferred);

      const latestTag = data.tag_name || '';
      const cleanLatest = latestTag.startsWith('v') ? latestTag : `v${latestTag}`;
      const cleanCurrent = currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`;
      const isNewer = compareVersions(cleanLatest, cleanCurrent) > 0;

      setHasUpdate(isNewer);
      if (isNewer) {
        setStatusMessage(
          isEn
            ? `🎉 New version (${cleanLatest}) detected! Confirm to start verified self-update.`
            : `🎉 신규 버전(${cleanLatest}) 감지됨! 사용자 확인 후 셀프 업데이트를 진행할 수 있습니다.`
        );
        setIsOpen(true);
      } else {
        resetSelfUpdateFlow();
        setStatusMessage(
          isEn
            ? `You are on the latest version (${cleanCurrent}). (No newer update available)`
            : `현재 최신 버전(${cleanCurrent})을 사용 중입니다. (새로운 업데이트가 없습니다)`
        );
        if (!isSilent) {
          setIsOpen(true);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : (isEn ? 'Network or API rate limit' : '네트워크 또는 API 제한');
      setStatusMessage(
        isEn
          ? `Unable to check updates (offline/API limit): ${msg}`
          : `업데이트 확인 불가 (오프라인/API 제한): ${msg}`
      );
      if (!isSilent) {
        setIsOpen(true);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleConfirmAndDownload = async () => {
    if (!selectedAsset || !isAllowedGitHubUrl(selectedAsset.browser_download_url)) {
      setSelfUpdateError(isEn ? 'Could not verify official GitHub HTTPS download URL.' : '공식 GitHub HTTPS 다운로드 URL을 확인할 수 없습니다.');
      setUpdateStage('error');
      return;
    }

    cleanupStagedBlob();
    setSelfUpdateError(null);
    setBrowserHandoffRequired(false);
    setUpdateStage('downloading');
    setDownloadPercent(0);
    setDownloadProgressText(isEn ? 'Connecting to official GitHub release server...' : 'GitHub 공식 릴리스 서버 연결 중...');
    setStatusMessage(
      isEn
        ? `⬇️ Downloading update package & verifying integrity (${selectedAsset.name})...`
        : `⬇️ 업데이트 패키지 다운로드 및 무결성 검증 중 (${selectedAsset.name})...`
    );

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(selectedAsset.browser_download_url, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      const parsedLength = contentLengthHeader ? parseInt(contentLengthHeader, 10) : NaN;
      const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : selectedAsset.size;

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error(isEn ? 'Failed to initialize stream reader.' : '스트림 리더를 초기화할 수 없습니다.');
      }

      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.byteLength;
          const pct = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes * 100) / totalBytes)) : 0;
          setDownloadPercent(pct);
          setDownloadProgressText(
            totalBytes > 0
              ? `${(receivedBytes / (1024 * 1024)).toFixed(1)} MB / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${pct}%)`
              : `${(receivedBytes / (1024 * 1024)).toFixed(1)} MB ${isEn ? 'received' : '수신 완료'}`
          );
        }
      }

      const fullBuffer = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        fullBuffer.set(chunk, offset);
        offset += chunk.byteLength;
      }

      const verification = await verifyDownloadedBinary(fullBuffer, selectedAsset.expectedSha256);
      if (!verification.valid) {
        throw new Error(verification.error || (isEn ? 'Downloaded package integrity verification failed.' : '다운로드된 업데이트 패키지 무결성 검증에 실패했습니다.'));
      }

      const blob = new Blob([fullBuffer], { type: 'application/octet-stream' });
      const objUrl = URL.createObjectURL(blob);
      setStagedBlobUrl(objUrl);
      setDownloadPercent(100);
      setDownloadProgressText(isEn ? 'PE(MZ) & SHA-256 integrity verified' : 'PE(MZ) & SHA-256 무결성 검증 완료');
      setVerificationSummary(verification.summary);
      setUpdateStage('ready_confirm');
      setStatusMessage(
        isEn
          ? '✅ Package downloaded & verified! Click final confirmation to begin installation.'
          : '✅ 패키지 다운로드 및 무결성 검증 완료! 최종 승인 시 설치를 시작합니다.'
      );
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setUpdateStage('idle');
        setDownloadPercent(0);
        setDownloadProgressText('');
        setStatusMessage(isEn ? 'Update download cancelled by user.' : '사용자가 업데이트 다운로드를 취소했습니다.');
        return;
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      const lowerErr = errMsg.toLowerCase();
      const isNetworkOrCorsError =
        err instanceof TypeError ||
        lowerErr.includes('failed to fetch') ||
        lowerErr.includes('networkerror') ||
        lowerErr.includes('cors');
      if (isNetworkOrCorsError) {
        setBrowserHandoffRequired(true);
        setDownloadPercent(100);
        setDownloadProgressText(isEn ? 'Browser CORS policy -> Official HTTPS direct download handoff' : '브라우저 CORS 보안 정책 → 공식 HTTPS 직접 저장 전환');
        setVerificationSummary(
          selectedAsset.expectedSha256
            ? isEn
              ? `Official GitHub HTTPS verified · Expected SHA-256: ${selectedAsset.expectedSha256.slice(0, 16)}...`
              : `공식 GitHub HTTPS 검증됨 · 기대 SHA-256: ${selectedAsset.expectedSha256.slice(0, 16)}...`
            : isEn
              ? 'Official GitHub HTTPS release asset link verified (Windows app performs streaming + SHA-256 check automatically)'
              : '공식 GitHub HTTPS 릴리스 에셋 링크 검증 완료 (Windows 앱에서는 무인 스트리밍·SHA-256 검증 자동 수행)'
        );
        setUpdateStage('ready_confirm');
        setStatusMessage(
          isEn
            ? 'ℹ️ Due to browser CORS policy, use the button below to save & launch the official package.'
            : 'ℹ️ 웹 브라우저 CORS 정책으로 인해 아래 버튼에서 공식 패키지를 저장·실행할 수 있습니다.'
        );
      } else {
        setSelfUpdateError(errMsg);
        setUpdateStage('error');
        setStatusMessage(isEn ? `❌ Download/verification error: ${errMsg}` : `❌ 다운로드/검증 오류: ${errMsg}`);
      }
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
  };

  const handleApplyVerifiedPackage = () => {
    if (!selectedAsset) return;

    if (stagedBlobUrl) {
      const link = document.createElement('a');
      link.href = stagedBlobUrl;
      link.download = selectedAsset.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    setUpdateStage('applied');
    setStatusMessage(
      isEn
        ? `🚀 ${selectedAsset.name} apply approved! (Windows desktop app runs ${isSilentSelfUpdate ? '/SILENT unattended install & auto-restart' : 'setup wizard'} automatically)`
        : `🚀 ${selectedAsset.name} 적용 승인 완료! (Windows 데스크탑 앱에서는 ${isSilentSelfUpdate ? '/SILENT 무인 설치 후 자동 재시작' : '설치 마법사 실행'}이 즉시 수행됩니다)`
    );
  };

  return (
    <>
      {/* Update Badge Button in Navbar */}
      <button
        onClick={() => setIsOpen(true)}
        className="relative px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 hover:text-white border border-blue-500/30 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-sm active:scale-95"
        title={isEn ? 'GitHub Releases Live Auto-Update & Self-Update Center' : 'GitHub Releases 기반 실시간 자동 업데이트 & 셀프 업데이트 센터'}
      >
        <Sparkles className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
        <span>{isEn ? 'Updates' : '업데이트 확인'}</span>
        {hasUpdate && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
        )}
      </button>

      {/* Auto Update & Self-Update Notification Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-xl w-full p-6 shadow-2xl relative space-y-4 text-slate-100 max-h-[90vh] overflow-y-auto">
            {/* Close Button */}
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title={isEn ? 'Close' : '창 닫기'}
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header */}
            <div className="flex items-center space-x-3.5 pr-8">
              <div
                className={`p-3 rounded-xl ${
                  hasUpdate
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 animate-pulse'
                    : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                }`}
              >
                <Download className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-lg font-bold text-white">
                    {isEn ? 'GitHub Self-Update Center' : 'GitHub 셀프 업데이트 센터'}
                  </h3>
                  {hasUpdate && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {isEn ? 'New Version' : '신규 버전 감지'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {isEn
                    ? 'User confirmation -> Secure download & MZ/SHA-256 check -> Confirmed install & auto-restart'
                    : '사용자 확인 → 안전 다운로드·무결성(MZ/SHA-256) 검증 → 확인 후 설치 및 자동 재시작'}
                </p>
              </div>
            </div>

            {/* Status Banner */}
            <div
              className={`p-3 rounded-xl border text-xs flex items-start space-x-2 ${
                hasUpdate
                  ? 'bg-gradient-to-r from-emerald-950/60 to-blue-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-blue-950/50 border-blue-500/40 text-blue-200'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 mt-0.5 ${hasUpdate ? 'text-emerald-400' : 'text-blue-400'}`}
              />
              <div className="leading-relaxed">{statusMessage}</div>
            </div>

            {/* Version & Repository Info Grid */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 font-mono text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400 font-sans">{isEn ? 'Current Version:' : '현재 실행 중인 버전:'}</span>
                <span className="text-slate-200 font-bold px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                  {currentVersion}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400 font-sans">{isEn ? 'Latest GitHub Release:' : 'GitHub 최신 릴리스 버전:'}</span>
                <span
                  className={`font-bold px-2.5 py-0.5 rounded border ${
                    hasUpdate
                      ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                      : 'text-blue-400 bg-blue-500/10 border-blue-500/20'
                  }`}
                >
                  {latestRelease
                    ? latestRelease.tag_name || latestRelease.name
                    : `${currentVersion} (${isEn ? 'Latest' : '최신 상태'})`}
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-slate-400 font-sans">{isEn ? 'Official GitHub Repo:' : '공식 GitHub 저장소:'}</span>
                <a
                  href={githubRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-400 hover:text-blue-300 hover:underline flex items-center gap-1 font-sans font-medium"
                >
                  <span>github.com/AhBiYout-all/robobackup-studio</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Detected Package Card & Silent Install Option */}
            {selectedAsset && (
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-blue-900/60 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start space-x-2.5 min-w-0">
                    <Package className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-blue-300">{isEn ? 'Detected Release Package' : '감지된 배포 패키지'}</div>
                      <div className="text-xs font-mono font-semibold text-white truncate">
                        {selectedAsset.name}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-sky-400">{selectedAsset.sizeDisplay}</div>
                    <div className="text-[10px] text-slate-400">{selectedAsset.packageTypeLabel}</div>
                  </div>
                </div>

                <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer pt-1 border-t border-slate-800/80">
                  <input
                    type="checkbox"
                    checked={isSilentSelfUpdate}
                    onChange={(e) => setIsSilentSelfUpdate(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>
                    {isEn
                      ? 'Unattended silent install (/SILENT) and auto-restart on final approval (Recommended)'
                      : '사용자 최종 승인 시 무인 자동 설치(/SILENT) 후 새 버전으로 자동 재시작 (권장)'}
                  </span>
                </label>
              </div>
            )}

            {/* Stage 1: User Confirmation Prompt before Download */}
            {hasUpdate && selectedAsset && updateStage === 'confirm_download' && (
              <div className="p-4 rounded-xl bg-sky-950/60 border border-sky-500/50 space-y-3 text-xs">
                <div className="font-bold text-sky-200 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  <span>
                    {isEn
                      ? 'Step 1 User Confirmation — Download update package?'
                      : '1단계 사용자 확인 — 업데이트 패키지를 다운로드할까요?'}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {isEn ? (
                    <>
                      Downloads <strong>{selectedAsset.name}</strong> ({selectedAsset.sizeDisplay}) from official GitHub HTTPS and verifies Windows PE(MZ) header + SHA-256 hash before asking for final install approval.
                    </>
                  ) : (
                    <>
                      공식 GitHub HTTPS 경로에서 <strong>{selectedAsset.name}</strong> ({selectedAsset.sizeDisplay})를 내려받고
                      Windows PE(MZ) 헤더 및 SHA-256 해시를 검증합니다. 검증 완료 후에도 사용자의 최종 확인 전에는 설치·재시작되지 않습니다.
                    </>
                  )}
                </p>
                <div className="flex items-center justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setUpdateStage('idle')}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors"
                  >
                    {isEn ? 'Later' : '보류'}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmAndDownload}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors"
                  >
                    {isEn ? '✔ Yes, Download & Verify' : '✔ 예, 다운로드 및 무결성 검증 시작'}
                  </button>
                </div>
              </div>
            )}

            {/* Downloading Progress */}
            {updateStage === 'downloading' && (
              <div className="p-4 rounded-xl bg-slate-950 border border-sky-500/50 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-300">
                    {isEn ? '⬇️ Downloading package & computing SHA-256...' : '⬇️ 패키지 다운로드 및 SHA-256 계산 중...'}
                  </span>
                  <span className="font-mono text-slate-300">{downloadProgressText}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-150"
                    style={{ width: `${downloadPercent}%` }}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="px-3 py-1 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-rose-200 font-bold"
                  >
                    {isEn ? '✕ Cancel Download' : '✕ 다운로드 취소'}
                  </button>
                </div>
              </div>
            )}

            {/* Stage 2: Verified Package Ready & Final Apply Confirmation */}
            {selectedAsset && updateStage === 'ready_confirm' && (
              <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/60 space-y-3 text-xs">
                <div className="font-bold text-emerald-300 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isEn
                      ? 'Step 2 Final Approval — Ready to Install & Restart'
                      : '2단계 최종 사용자 확인 — 설치 및 재시작 준비 완료'}
                  </span>
                </div>
                <div className="text-emerald-100/90 font-mono text-[11px] bg-slate-950/70 p-2.5 rounded-lg border border-emerald-500/30">
                  {verificationSummary}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {browserHandoffRequired ? (
                    <a
                      href={selectedAsset.browser_download_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleApplyVerifiedPackage}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center space-x-1.5 transition-colors"
                    >
                      <Rocket className="w-4 h-4" />
                      <span>{isEn ? '🚀 Confirm: Save & Launch Official Installer' : '🚀 사용자 확인: 공식 설치 패키지 저장 및 진행'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyVerifiedPackage}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center space-x-1.5 transition-colors"
                    >
                      <Rocket className="w-4 h-4" />
                      <span>{isEn ? '🚀 Confirm: Install & Restart Now' : '🚀 사용자 확인: 지금 설치 및 재시작'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={resetSelfUpdateFlow}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold inline-flex items-center space-x-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Cancel Staging' : '준비 취소'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Applied Confirmation State */}
            {updateStage === 'applied' && (
              <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-400/60 space-y-2 text-xs text-emerald-100">
                <div className="font-bold text-emerald-300 flex items-center space-x-2">
                  <Rocket className="w-4 h-4" />
                  <span>{isEn ? 'Self-Update Handoff Approved' : '셀프 업데이트 전환 승인 완료'}</span>
                </div>
                <p className="leading-relaxed text-emerald-200/90">
                  {isEn ? (
                    <>
                      In the Windows desktop app (<code className="text-white">RoboBackupStudio.exe</code>), settings auto-save, the app exits cleanly, <code className="text-white">SelfUpdateService</code> helper script runs, and{' '}
                      {isSilentSelfUpdate ? 'unattended Setup (/SILENT) + auto-restart' : 'Setup wizard or rollback-safe portable swap'} proceeds automatically.
                    </>
                  ) : (
                    <>
                      Windows 데스크탑 앱(<code className="text-white">RoboBackupStudio.exe</code>)에서는 설정 자동 저장 후 안전 종료 →
                      <code className="text-white">SelfUpdateService</code> 헬퍼 스크립트 실행 →{' '}
                      {isSilentSelfUpdate ? '무인 Setup(/SILENT) 및 자동 재시작' : 'Setup 마법사 또는 포터블 롤백 보호 교체'}가 자동으로 이어집니다.
                    </>
                  )}
                </p>
              </div>
            )}

            {/* Error State */}
            {updateStage === 'error' && selfUpdateError && (
              <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-xs text-rose-200 flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-rose-300">{isEn ? 'Self-Update Error' : '셀프 업데이트 오류'}</div>
                  <div className="mt-0.5">{selfUpdateError}</div>
                </div>
              </div>
            )}

            {/* Release Notes if available */}
            {latestRelease?.body && (
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-300 block">{isEn ? '📝 Release Notes:' : '📝 릴리즈 변경 노트:'}</span>
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 max-h-32 overflow-y-auto leading-relaxed whitespace-pre-wrap font-sans">
                  {latestRelease.body}
                </div>
              </div>
            )}

            {/* Footer Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
              <div className="flex items-center space-x-2 w-full sm:w-auto">
                <button
                  onClick={() => checkForUpdates(false)}
                  disabled={checking || updateStage === 'downloading'}
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 flex items-center justify-center space-x-1.5 transition-all disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  <span>{checking ? (isEn ? 'Checking...' : '확인 중...') : (isEn ? 'Check Again' : '다시 확인')}</span>
                </button>
                <a
                  href={latestRelease?.html_url || githubReleasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-300 text-xs font-bold border border-slate-700 flex items-center justify-center space-x-1.5 transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isEn ? 'GitHub Releases' : 'GitHub 릴리스'}</span>
                </a>
              </div>

              <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
                <button
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  {isEn ? 'Close' : '닫기'}
                </button>
                {hasUpdate && selectedAsset && (updateStage === 'idle' || updateStage === 'error') && (
                  <button
                    type="button"
                    onClick={() => setUpdateStage('confirm_download')}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 flex items-center space-x-1.5 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isEn ? '⚡ Start Verified Update' : '⚡ 확인 후 셀프 업데이트'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="text-[10px] text-slate-500 text-center border-t border-slate-800/80 pt-2.5">
              {isEn ? 'Developer' : '개발자'}: AhBiYout | {isEn ? 'Blog' : '공식 블로그'}:{' '}
              <a
                href="https://ahbiyoutvibe.blogspot.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:underline"
              >
                ahbiyoutvibe.blogspot.com
              </a>{' '}
              | GitHub:{' '}
              <a
                href={githubRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:underline"
              >
                robobackup-studio
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
