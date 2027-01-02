using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class HeadlessCliOptions
    {
        public bool IsCliMode { get; set; }
        public bool ShowHelp { get; set; }
        public bool RunQueue { get; set; }
        public string ProfileName { get; set; } = string.Empty;
        public bool CreateSnapshot { get; set; }
        public bool VerifyHash { get; set; }
        public bool AutoPrune { get; set; }
        public bool DryRun { get; set; }
    }

    /// <summary>
    /// [v2.27.4] Program.cs CLI 헤드리스 무인 백업 실행기.
    /// 크로스 프로세스 실행 락, 전체 옵션 JSON 복원, /MIR 대량 삭제 가드(/L 사전 검증),
    /// 불변 NTFS 하드링크 증분 스냅샷, 변경 파일 우선 SHA-256 검증, GFS 정리, DPAPI 웹훅 알림을 일괄 수행합니다.
    /// </summary>
    public static class RoboHeadlessCliRunner
    {
        public static HeadlessCliOptions ParseArgs(string[]? args)
        {
            var opts = new HeadlessCliOptions();
            if (args == null || args.Length == 0) return opts;

            for (int i = 0; i < args.Length; i++)
            {
                string arg = (args[i] ?? string.Empty).Trim();
                switch (arg.ToLowerInvariant())
                {
                    case "--help":
                    case "-h":
                    case "/?":
                        opts.IsCliMode = true;
                        opts.ShowHelp = true;
                        break;
                    case "--run-queue":
                        opts.IsCliMode = true;
                        opts.RunQueue = true;
                        break;
                    case "--run-profile":
                        opts.IsCliMode = true;
                        if (i + 1 < args.Length)
                        {
                            opts.ProfileName = (args[++i] ?? string.Empty).Trim();
                        }
                        break;
                    case "--snapshot":
                        opts.CreateSnapshot = true;
                        break;
                    case "--verify-hash":
                        opts.VerifyHash = true;
                        break;
                    case "--prune":
                        opts.AutoPrune = true;
                        break;
                    case "--dry-run":
                        opts.DryRun = true;
                        break;
                }
            }

            return opts;
        }

        /// <summary>
        /// [v2.26.0] 작업 스케줄러(/tr) 실행 명령 결정기: 기본은 헤드리스 CLI 무인 모드이며,
        /// 비활성화되어 있거나 실행 파일이 없으면 안전하게 .bat 배치 스크립트로 폴백합니다.
        /// </summary>
        public static string BuildScheduledTaskAction(
            string? exePath,
            string? profileName,
            string fallbackBatPath,
            GlobalAutomationPolicy? policy,
            out bool usedFallback,
            bool requireFileExists = true)
        {
            var p = (policy ?? new GlobalAutomationPolicy()).Normalized();
            string cleanExe = (exePath ?? string.Empty).Trim().Trim('"');
            bool exeValid = !string.IsNullOrWhiteSpace(cleanExe) &&
                            (!requireFileExists || File.Exists(cleanExe));

            if (p.UseHeadlessCliDefault && exeValid)
            {
                usedFallback = false;
                return RoboTimeMachineSnapshotCreator.BuildHeadlessCliCommand(
                    cleanExe,
                    profileName: profileName,
                    runQueue: p.CliRunQueue,
                    createSnapshot: p.CliCreateSnapshot,
                    verifyHash: p.CliVerifyHash,
                    autoPrune: p.CliAutoPrune,
                    dryRun: p.CliDryRun);
            }

            usedFallback = true;
            string cleanBat = (fallbackBatPath ?? string.Empty).Trim().Trim('"');
            return $"\"{cleanBat}\"";
        }

        public static int Run(HeadlessCliOptions opts)
        {
            if (opts.ShowHelp)
            {
                App.LogAppEvent("[CLI] Usage: RoboBackupStudio.exe (--run-profile \"Name\" | --run-queue) [--snapshot] [--verify-hash] [--prune] [--dry-run]");
                return 0;
            }

            string profilesPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "profiles_v1.json");

            if (!File.Exists(profilesPath))
            {
                App.LogAppEvent($"[CLI] 프로필 저장소를 찾을 수 없습니다: {profilesPath}");
                return 16;
            }

            List<BackupProfileItem> profiles;
            try
            {
                string json = File.ReadAllText(profilesPath, Encoding.UTF8);
                if (!RoboProfileQueueService.TryImportFromJson(json, null, false, out profiles, out var importErr))
                {
                    App.LogAppEvent($"[CLI] 프로필 파싱 실패: {importErr}");
                    return 16;
                }
            }
            catch (Exception ex)
            {
                App.LogAppEvent($"[CLI] 프로필 파싱 실패: {ex.Message}");
                return 16;
            }

            List<BackupProfileItem> targets = opts.RunQueue
                ? profiles.Where(p => p.QueueEnabled).OrderBy(p => p.Order).ToList()
                : profiles.Where(p => string.Equals(p.Name, opts.ProfileName, StringComparison.OrdinalIgnoreCase)).ToList();

            if (targets.Count == 0)
            {
                App.LogAppEvent($"[CLI] 실행할 대상 프로필을 찾지 못했습니다. (RunQueue={opts.RunQueue}, Profile={opts.ProfileName})");
                return 16;
            }

            int worstExit = 0;
            int succeeded = 0;
            int failed = 0;
            var swAll = Stopwatch.StartNew();

            foreach (var profile in targets)
            {
                int code = ExecuteSingleProfile(profile, opts);
                if (code > worstExit) worstExit = code;
                if (code >= 0 && code <= 7) succeeded++; else failed++;
            }

            swAll.Stop();
            var webhook = DpapiSecretStore.LoadWebhookConfig(out _);
            if (webhook != null && webhook.Enabled)
            {
                var ev = new BackupNotificationEvent
                {
                    Title = opts.DryRun ? "CLI 드라이런 완료" : (failed == 0 ? "CLI 무인 백업 완료" : "CLI 무인 백업 오류"),
                    Success = failed == 0,
                    JobName = opts.RunQueue ? $"Queue ({targets.Count})" : opts.ProfileName,
                    SummaryText = $"성공 {succeeded}건 / 실패 {failed}건 (최고 ExitCode: {worstExit})",
                    TotalJobs = targets.Count,
                    SucceededJobs = succeeded,
                    FailedJobs = failed,
                    DurationText = $"{swAll.Elapsed.TotalSeconds:F1}s"
                };
                try
                {
                    WebhookNotificationService.SendAsync(webhook, ev).GetAwaiter().GetResult();
                }
                catch (Exception ex)
                {
                    App.LogAppEvent($"[CLI] 웹훅 알림 발송 오류: {ex.Message}");
                }
            }

            return worstExit;
        }

        private static int ExecuteSingleProfile(BackupProfileItem profile, HeadlessCliOptions opts)
        {
            var sw = Stopwatch.StartNew();
            string sourcePath = profile.SourcePath ?? string.Empty;
            string targetPath = profile.TargetPath ?? string.Empty;
            string effectiveTarget = targetPath;
            string snapshotPath = string.Empty;

            // Load shared global policy once per profile execution (v2.27.4)
            var globalPolicy = GlobalAutomationPolicyService.Load();

            // 0. Cross-process exclusive run lock (prevents overlapping GUI/CLI/Scheduler runs)
            var lockRes = BackupRunLock.TryAcquire(targetPath, profile.Name, triggerSource: "cli", profileId: profile.Id);
            if (!lockRes.Acquired)
            {
                string lockMsg = $"동시 실행 충돌 차단: {lockRes.ExistingHolderSummary}";
                App.LogAppEvent($"[CLI:{profile.Name}] {lockMsg}");
                BackupHistoryService.AppendEntry(new BackupHistoryEntry
                {
                    TriggerSource = "cli",
                    ProfileName = profile.Name,
                    SourcePath = sourcePath,
                    TargetPath = targetPath,
                    IsDryRun = opts.DryRun,
                    ExitCode = 17,
                    Success = false,
                    DurationSeconds = sw.Elapsed.TotalSeconds,
                    SummaryMessage = lockMsg
                }, out _);
                return 17;
            }
            using var runLock = lockRes.Lock;

            // 0a. [v2.27.10] Pre-flight path safety guard (same path, recursion loops, drive root / system folder /MIR & CustomFlags /MIR|/PURGE)
            var deserializedForSafety = RobocopyCommandBuilder.DeserializeOptions(profile.RobocopyOptionsJson);
            bool customHasMirrorOrPurge = RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag(profile.CustomFlags);
            bool effectiveIsMirror = (deserializedForSafety?.IsMir ?? profile.IsMirror) || customHasMirrorOrPurge;
            var pathValidation = BackupSafetyValidator.ValidatePaths(sourcePath, targetPath, effectiveIsMirror);
            if (!pathValidation.IsValid)
            {
                string safetyMsg = $"백업 안전 검증 차단: {pathValidation.GetSummaryMessage()}";
                App.LogAppEvent($"[CLI:{profile.Name}] {safetyMsg}");
                BackupHistoryService.AppendEntry(new BackupHistoryEntry
                {
                    TriggerSource = "cli",
                    ProfileName = profile.Name,
                    SourcePath = sourcePath,
                    TargetPath = targetPath,
                    IsDryRun = opts.DryRun,
                    ExitCode = 16,
                    Success = false,
                    DurationSeconds = sw.Elapsed.TotalSeconds,
                    SummaryMessage = safetyMsg
                }, out _);
                return 16;
            }

            // 0b. [v2.27.4] UNC/NAS share pre-flight check (no plaintext passwords stored; guides cmdkey setup)
            if (!opts.DryRun &&
                profile.NasAuth != null &&
                (!string.IsNullOrWhiteSpace(profile.NasAuth.Server) || !string.IsNullOrWhiteSpace(profile.NasAuth.Username)))
            {
                string? uncTarget = (targetPath ?? string.Empty).StartsWith(@"\\", StringComparison.Ordinal)
                    ? targetPath
                    : ((sourcePath ?? string.Empty).StartsWith(@"\\", StringComparison.Ordinal) ? sourcePath : null);
                if (!string.IsNullOrWhiteSpace(uncTarget))
                {
                    string shareRoot = string.Empty;
                    try { shareRoot = Path.GetPathRoot(uncTarget) ?? string.Empty; } catch { }
                    if (!string.IsNullOrWhiteSpace(shareRoot) && !Directory.Exists(shareRoot))
                    {
                        string serverHint = !string.IsNullOrWhiteSpace(profile.NasAuth.Server) ? profile.NasAuth.Server.Trim() : shareRoot;
                        string nasMsg = $"NAS 공유({shareRoot})에 접근할 수 없습니다. 무인 CLI 모드에서는 평문 비밀번호를 저장하지 않으므로 Windows 자격 증명 관리자(cmdkey /add:{serverHint}) 사전 등록 또는 .bat 폴백을 사용하세요.";
                        App.LogAppEvent($"[CLI:{profile.Name}] {nasMsg}");
                        BackupHistoryService.AppendEntry(new BackupHistoryEntry
                        {
                            TriggerSource = "cli",
                            ProfileName = profile.Name,
                            SourcePath = sourcePath ?? string.Empty,
                            TargetPath = targetPath ?? string.Empty,
                            IsDryRun = false,
                            ExitCode = 16,
                            Success = false,
                            DurationSeconds = sw.Elapsed.TotalSeconds,
                            SummaryMessage = nasMsg
                        }, out _);
                        return 16;
                    }
                }
            }

            // 1. Pre-flight disk space check
            var disk = DiskSpaceAndLogService.CheckDestinationFreeSpace(targetPath, 0, 512);
            if (!disk.CanProceed && !opts.DryRun)
            {
                App.LogAppEvent($"[CLI:{profile.Name}] {disk.Message}");
                BackupHistoryService.AppendEntry(new BackupHistoryEntry
                {
                    TriggerSource = "cli",
                    ProfileName = profile.Name,
                    SourcePath = sourcePath ?? string.Empty,
                    TargetPath = targetPath ?? string.Empty,
                    IsDryRun = opts.DryRun,
                    ExitCode = 16,
                    Success = false,
                    DurationSeconds = sw.Elapsed.TotalSeconds,
                    SummaryMessage = disk.Message
                }, out _);
                return 16;
            }

            // 1b. Deserialize full 43-flag RobocopyCommandOptions (fallback to legacy 9 scalar fields)
            var deserialized = RobocopyCommandBuilder.DeserializeOptions(profile.RobocopyOptionsJson);
            var baseOptions = deserialized ?? new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = sourcePath ?? string.Empty,
                DestinationPath = effectiveTarget ?? string.Empty,
                IsMir = profile.IsMirror,
                IsE = !profile.IsMirror && profile.IsSubdirsWithEmpty,
                Threads = Math.Clamp(profile.Threads, 1, 128),
                IsMt16 = profile.Threads > 1,
                IsZb = profile.IsRestartableBackup,
                IsFft = profile.IsFft,
                RetryCount = Math.Clamp(profile.RetryCount, 0, 100),
                WaitTime = Math.Clamp(profile.WaitTime, 0, 300),
                ExcludedFiles = profile.ExcludeFiles ?? string.Empty,
                ExcludedDirs = profile.ExcludeDirs ?? string.Empty,
                CustomFlags = profile.CustomFlags ?? string.Empty
            };

            string effectiveExcludedFiles = !string.IsNullOrWhiteSpace(baseOptions.ExcludedFiles)
                ? baseOptions.ExcludedFiles
                : (profile.ExcludeFiles ?? string.Empty);
            string effectiveExcludedDirs = !string.IsNullOrWhiteSpace(baseOptions.ExcludedDirs)
                ? baseOptions.ExcludedDirs
                : (profile.ExcludeDirs ?? string.Empty);

            // 1c. [v2.27.10] /MIR or CustomFlags /MIR|/PURGE Mass-Delete / Ransomware pre-flight guard (fail-closed + 10m timeout)
            if ((baseOptions.IsMir || customHasMirrorOrPurge) && !opts.DryRun && !opts.CreateSnapshot && globalPolicy.EnableMassDeleteGuard)
            {
                var preDry = BackupSafetyValidator.RunDryRunAsync(
                    CloneOptionsWithPathsAndListOnly(baseOptions, sourcePath ?? string.Empty, targetPath ?? string.Empty, isListOnly: true, forceMirror: customHasMirrorOrPurge),
                    timeoutMs: 10 * 60 * 1000).GetAwaiter().GetResult();
                if (!preDry.Succeeded)
                {
                    string reason = string.IsNullOrWhiteSpace(preDry.ErrorMessage)
                        ? $"/MIR 사전 검증(/L) 실패 (ExitCode={preDry.ExitCode}) — 안전을 위해 본 복사를 중단합니다."
                        : $"/MIR 사전 검증(/L) 실패: {preDry.ErrorMessage}";
                    App.LogAppEvent($"[CLI:{profile.Name}] {reason}");
                    BackupHistoryService.AppendEntry(new BackupHistoryEntry
                    {
                        TriggerSource = "cli",
                        ProfileName = profile.Name,
                        SourcePath = sourcePath ?? string.Empty,
                        TargetPath = targetPath ?? string.Empty,
                        IsDryRun = false,
                        ExitCode = 16,
                        Success = false,
                        DurationSeconds = sw.Elapsed.TotalSeconds,
                        SummaryMessage = reason
                    }, out _);
                    return 16;
                }

                int totalSourceEstimate = preDry.FilesToCopy + preDry.SkippedFiles;
                var guard = BackupSafetyValidator.EvaluateMassDeleteGuard(
                    isMirror: true,
                    extraFilesToDelete: preDry.ExtraFilesToDelete,
                    extraDirsToDelete: preDry.ExtraDirsToDelete,
                    totalSourceFiles: totalSourceEstimate,
                    policy: globalPolicy);

                if (guard.Blocked)
                {
                    App.LogAppEvent($"[CLI:{profile.Name}] {guard.Reason}");
                    BackupHistoryService.AppendEntry(new BackupHistoryEntry
                    {
                        TriggerSource = "cli",
                        ProfileName = profile.Name,
                        SourcePath = sourcePath ?? string.Empty,
                        TargetPath = targetPath ?? string.Empty,
                        IsDryRun = false,
                        ExitCode = 18,
                        Success = false,
                        DurationSeconds = sw.Elapsed.TotalSeconds,
                        SummaryMessage = guard.Reason
                    }, out _);
                    return 18;
                }
            }

            // 2. Optional Time Machine snapshot folder creation (with immutable NTFS hardlink incremental seeding)
            if (opts.CreateSnapshot && !opts.DryRun)
            {
                var snap = RoboTimeMachineSnapshotCreator.CreateSnapshotFolder(
                    targetPath,
                    enableHardlinkIncremental: true,
                    sourcePathForUnchangedCheck: sourcePath,
                    excludedFiles: effectiveExcludedFiles,
                    excludedDirs: effectiveExcludedDirs);
                if (!snap.Success)
                {
                    App.LogAppEvent($"[CLI:{profile.Name}] {snap.Message}");
                    BackupHistoryService.AppendEntry(new BackupHistoryEntry
                    {
                        TriggerSource = "cli",
                        ProfileName = profile.Name,
                        SourcePath = sourcePath ?? string.Empty,
                        TargetPath = targetPath ?? string.Empty,
                        IsDryRun = false,
                        ExitCode = 16,
                        Success = false,
                        DurationSeconds = sw.Elapsed.TotalSeconds,
                        SummaryMessage = snap.Message
                    }, out _);
                    return 16;
                }
                effectiveTarget = snap.SnapshotFullPath;
                snapshotPath = snap.SnapshotFullPath;
            }

            // 3. Build and execute robocopy.exe
            string logDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "Logs");
            Directory.CreateDirectory(logDir);
            string safeProfileToken = new string((profile.Id ?? "job").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
            if (string.IsNullOrEmpty(safeProfileToken)) safeProfileToken = "job";
            string logFile = Path.Combine(logDir, $"RoboBackup_Log_{DateTime.Now:yyyyMMdd_HHmmss}_{safeProfileToken}.txt");

            var options = CloneOptionsWithPathsAndListOnly(baseOptions, sourcePath ?? string.Empty, effectiveTarget ?? string.Empty, isListOnly: opts.DryRun);

            string args = $"{RobocopyCommandBuilder.BuildArguments(options)} /LOG+:{RobocopyCommandBuilder.FormatRobocopyPath(logFile)}";

            var oemEncoding = RobocopyCommandBuilder.GetSafeOemEncoding();
            int exitCode = 16;
            const int cliTimeoutMs = 4 * 60 * 60 * 1000; // 4 hours guard against hung NAS shares
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "robocopy.exe",
                    Arguments = args,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = oemEncoding,
                    StandardErrorEncoding = oemEncoding
                };
                using var proc = Process.Start(psi);
                if (proc != null)
                {
                    var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                    var errTask = Task.Run(() => proc.StandardError.ReadToEnd());
                    if (!proc.WaitForExit(cliTimeoutMs))
                    {
                        try { proc.Kill(entireProcessTree: true); } catch { }
                        App.LogAppEvent($"[CLI:{profile.Name}] Robocopy 실행 시간 초과(4시간)로 강제 종료되었습니다.");
                        exitCode = 16;
                    }
                    else
                    {
                        _ = outTask.GetAwaiter().GetResult();
                        _ = errTask.GetAwaiter().GetResult();
                        exitCode = proc.ExitCode;
                    }
                }
            }
            catch (Exception ex)
            {
                App.LogAppEvent($"[CLI:{profile.Name}] Robocopy 실행 실패: {ex.Message}");
                exitCode = 16;
            }

            int initialRobocopyExit = exitCode;

            // 4. Read OEM-encoded Robocopy log & analyze failures + copied files + summary counts
            string verifySummary = "";
            string retrySummary = "";
            bool shouldVerify = !opts.DryRun && (opts.VerifyHash || globalPolicy.AutoVerifyHashAfterBackup);
            var failedCandidates = new List<string>();
            var copiedPriorityFiles = new List<string>();
            FailedLogAnalysis logAnalysis = new FailedLogAnalysis();
            int parsedFilesCopied = 0;
            int parsedFilesFailed = 0;
            long parsedBytesCopied = 0;

            if (File.Exists(logFile))
            {
                try
                {
                    var lines = File.ReadLines(logFile, oemEncoding).ToList();
                    if (!opts.DryRun)
                    {
                        logAnalysis = BackupIntegrityService.AnalyzeFailedLogs(lines);
                        failedCandidates.AddRange(logAnalysis.FilePaths);
                        copiedPriorityFiles = BackupIntegrityService.ExtractCopiedFilesFromLogs(lines);
                    }
                    (parsedFilesCopied, parsedFilesFailed, parsedBytesCopied) = ParseCliSummaryStats(lines);
                }
                catch { }
            }

            bool verifyTriggeredFailure = false;
            if (shouldVerify && exitCode >= 0 && exitCode <= 7)
            {
                var verify = BackupIntegrityService.VerifyBackupIntegrity(
                    sourcePath ?? string.Empty,
                    effectiveTarget ?? string.Empty,
                    maxSampleFiles: globalPolicy.VerifySampleCount,
                    excludedFiles: effectiveExcludedFiles,
                    excludedDirs: effectiveExcludedDirs,
                    priorityFiles: copiedPriorityFiles);
                verifySummary = " | " + verify.SummaryMessage;
                if (!verify.Passed)
                {
                    verifyTriggeredFailure = true;
                    failedCandidates.AddRange(verify.Mismatches.Select(m => m.RelativePath));
                    if (exitCode < 8) exitCode = 8;
                }
            }

            // 4b. Bounded automatic retry for failed or hash-mismatched files (respects /XF·/XD)
            if (!opts.DryRun && globalPolicy.AutoRetryFailedFilesAfterBackup && globalPolicy.MaxAutoRetryRounds > 0 && failedCandidates.Count > 0)
            {
                var retryRes = FailedFileRetryService.ExecuteBoundedRetry(
                    sourcePath ?? string.Empty,
                    effectiveTarget ?? string.Empty,
                    failedCandidates,
                    maxRounds: globalPolicy.MaxAutoRetryRounds,
                    excludedFiles: effectiveExcludedFiles,
                    excludedDirs: effectiveExcludedDirs);
                retrySummary = " | " + retryRes.SummaryMessage;

                bool canSafelyDowngrade =
                    retryRes.AttemptedFiles > 0 &&
                    retryRes.StillFailedFiles.Count == 0 &&
                    exitCode >= 8 && exitCode < 16 &&
                    (verifyTriggeredFailure && initialRobocopyExit < 8
                        ? true
                        : logAnalysis.AllErrorsRetryable);

                if (canSafelyDowngrade)
                {
                    parsedFilesFailed = 0;
                    exitCode = 1; // Every detected failure was targeted, recovered & SHA-256 verified
                }
                else if (retryRes.StillFailedFiles.Count > 0)
                {
                    parsedFilesFailed = Math.Max(retryRes.StillFailedFiles.Count, (logAnalysis.HasDirectoryError || logAnalysis.HasUnparsedError) ? parsedFilesFailed : 0);
                }
                else if (logAnalysis.HasDirectoryError || logAnalysis.HasUnparsedError || exitCode >= 8)
                {
                    parsedFilesFailed = Math.Max(1, Math.Max(parsedFilesFailed, logAnalysis.ErrorLineCount));
                }
            }

            // 5. Optional automatic GFS snapshot pruning using the shared global retention policy
            string pruneSummary = "";
            if (opts.AutoPrune && !opts.DryRun)
            {
                if (!opts.CreateSnapshot)
                {
                    App.LogAppEvent($"[CLI:{profile.Name}] --prune 옵션은 안전을 위해 --snapshot 과 함께 실행될 때만 자동 수행됩니다.");
                    pruneSummary = " | 자동정리 건너뜀(--snapshot 미지정)";
                }
                else if (exitCode >= 0 && exitCode <= 7)
                {
                    var policy = globalPolicy.ToRetentionPolicyConfig();
                    var plan = RoboSnapshotRetentionService.PreviewRepositoryRetentionAsync(targetPath ?? string.Empty, policy).GetAwaiter().GetResult();
                    if (!plan.IsRepoValid && !string.IsNullOrWhiteSpace(plan.ValidationError))
                    {
                        App.LogAppEvent($"[CLI:{profile.Name}] [Prune Validation Error] {plan.ValidationError}");
                        pruneSummary = $" | 자동정리 실패({plan.ValidationError})";
                        if (exitCode < 8) exitCode = 8;
                    }
                    else
                    {
                        var pruneRes = RoboSnapshotRetentionService.ExecutePruneAsync(plan, userConfirmed: true).GetAwaiter().GetResult();
                        if (pruneRes.Errors != null && pruneRes.Errors.Count > 0)
                        {
                            foreach (var err in pruneRes.Errors)
                                App.LogAppEvent($"[CLI:{profile.Name}] [Prune Error] {err}");
                        }
                        if (pruneRes.FailedCount > 0)
                        {
                            pruneSummary = $" | 자동정리 {pruneRes.DeletedCount}개 삭제, 실패 {pruneRes.FailedCount}개";
                            if (exitCode < 8) exitCode = 8;
                        }
                        else
                        {
                            pruneSummary = $" | 자동정리 {pruneRes.DeletedCount}개 삭제";
                        }
                    }
                }
            }

            // 6. Log rotation & history persistence
            DiskSpaceAndLogService.RotateLogFiles(logDir, maxFiles: 30, maxTotalSizeMb: 100, activeLogFilePath: logFile);

            sw.Stop();
            bool ok = exitCode >= 0 && exitCode <= 7;
            BackupHistoryService.AppendEntry(new BackupHistoryEntry
            {
                TriggerSource = "cli",
                ProfileName = profile.Name,
                SourcePath = sourcePath ?? string.Empty,
                TargetPath = effectiveTarget ?? string.Empty,
                SnapshotPath = snapshotPath,
                IsDryRun = opts.DryRun,
                ExitCode = exitCode,
                Success = ok,
                FilesCopied = parsedFilesCopied,
                FilesFailed = parsedFilesFailed,
                BytesCopied = parsedBytesCopied,
                DurationSeconds = sw.Elapsed.TotalSeconds,
                SummaryMessage = $"ExitCode={exitCode}{verifySummary}{retrySummary}{pruneSummary}",
                LogFilePath = logFile
            }, out _);

            return exitCode;
        }

        public static (int FilesCopied, int FilesFailed, long BytesCopied) ParseCliSummaryStats(IReadOnlyList<string> lines)
        {
            int filesCopied = 0;
            int filesFailed = 0;
            long bytesCopied = 0;
            if (lines == null) return (0, 0, 0);

            for (int i = lines.Count - 1; i >= Math.Max(0, lines.Count - 40); i--)
            {
                string line = (lines[i] ?? string.Empty).Trim();
                int colon = line.IndexOf(':');
                if (colon < 0) continue;

                string label = line[..colon].Trim();
                string rest = line[(colon + 1)..].Trim();
                var tokens = rest.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
                if (tokens.Length < 5) continue;

                if (string.Equals(label, "Files", StringComparison.OrdinalIgnoreCase) || label == "파일")
                {
                    if (int.TryParse(tokens[1].Replace(",", ""), out int fc)) filesCopied = fc;
                    if (int.TryParse(tokens[4].Replace(",", ""), out int ff)) filesFailed = ff;
                }
                else if (string.Equals(label, "Bytes", StringComparison.OrdinalIgnoreCase) || label == "바이트")
                {
                    int idx = 1; // skip Total value (tokens[0])
                    if (idx < tokens.Length && IsUnitToken(tokens[idx])) idx++;
                    if (idx < tokens.Length)
                    {
                        string copiedNum = tokens[idx];
                        string copiedUnit = (idx + 1 < tokens.Length && IsUnitToken(tokens[idx + 1])) ? tokens[idx + 1] : string.Empty;
                        bytesCopied = ParseHumanBytes(copiedNum, copiedUnit);
                    }
                }
            }

            return (filesCopied, filesFailed, bytesCopied);
        }

        private static bool IsUnitToken(string token)
        {
            string u = token.Trim().ToLowerInvariant();
            return u is "b" or "k" or "kb" or "m" or "mb" or "g" or "gb" or "t" or "tb";
        }

        private static long ParseHumanBytes(string numToken, string maybeUnit)
        {
            string cleaned = (numToken ?? string.Empty).Replace(",", "").Trim();
            var m = System.Text.RegularExpressions.Regex.Match(cleaned, @"^(\d+(?:\.\d+)?)\s*([kmgtbKMGTB]{0,2})$");
            if (!m.Success)
                return 0;

            if (!double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out double val))
                return 0;

            string u = !string.IsNullOrWhiteSpace(m.Groups[2].Value)
                ? m.Groups[2].Value.Trim().ToLowerInvariant()
                : (maybeUnit ?? string.Empty).Trim().ToLowerInvariant();
            double mult = u switch
            {
                "k" or "kb" => 1024.0,
                "m" or "mb" => 1024.0 * 1024.0,
                "g" or "gb" => 1024.0 * 1024.0 * 1024.0,
                "t" or "tb" => 1024.0 * 1024.0 * 1024.0 * 1024.0,
                _ => 1.0
            };
            return (long)Math.Max(0, Math.Round(val * mult));
        }

        private static RobocopyCommandBuilder.RobocopyCommandOptions CloneOptionsWithPathsAndListOnly(
            RobocopyCommandBuilder.RobocopyCommandOptions src,
            string sourcePath,
            string destinationPath,
            bool isListOnly,
            bool forceMirror = false)
        {
            return new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = sourcePath,
                DestinationPath = destinationPath,
                IsMir = src.IsMir || forceMirror,
                IsE = src.IsE,
                IsS = src.IsS,
                Threads = Math.Clamp(src.Threads <= 0 ? 16 : src.Threads, 1, 128),
                IsMt16 = src.Threads > 1 || src.IsMt16,
                IsZb = src.IsZb,
                IsFft = src.IsFft,
                IsXo = src.IsXo,
                IsNp = src.IsNp,
                IsCopyAll = src.IsCopyAll,
                IsCopySec = src.IsCopySec,
                IsSecFix = src.IsSecFix,
                IsTimFix = src.IsTimFix,
                IsNoOffload = src.IsNoOffload,
                Ipg = src.Ipg,
                IsExcludeJunctions = src.IsExcludeJunctions,
                IsCopySymlink = src.IsCopySymlink,
                IsCopyJunction = src.IsCopyJunction,
                IsExcludeNewer = src.IsExcludeNewer,
                IsExcludeChanged = src.IsExcludeChanged,
                IsExcludeSame = src.IsExcludeSame,
                IsExcludeExtra = src.IsExcludeExtra,
                IsExcludeLonely = src.IsExcludeLonely,
                MinFileSizeMb = src.MinFileSizeMb,
                MaxFileSizeMb = src.MaxFileSizeMb,
                MinFileAgeDays = src.MinFileAgeDays,
                MaxFileAgeDays = src.MaxFileAgeDays,
                MonitorCount = src.MonitorCount,
                MonitorMinutes = src.MonitorMinutes,
                RunHoursWindow = src.RunHoursWindow,
                IsPerFileTimeCheck = src.IsPerFileTimeCheck,
                IsFatNames = src.IsFatNames,
                IsIncludeTimestamps = src.IsIncludeTimestamps,
                IsFullPathNames = src.IsFullPathNames,
                IsBytesLogging = src.IsBytesLogging,
                RetryCount = Math.Clamp(src.RetryCount, 0, 100),
                WaitTime = Math.Clamp(src.WaitTime, 0, 300),
                ExcludedFiles = src.ExcludedFiles,
                ExcludedDirs = src.ExcludedDirs,
                CustomFlags = src.CustomFlags,
                IsListOnly = isListOnly,
                IsTee = src.IsTee
            };
        }
    }
}
