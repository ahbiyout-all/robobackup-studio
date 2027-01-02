using System;
using System.IO;
using System.Linq;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public sealed class V227HardeningTests : IDisposable
    {
        private readonly string _tempRoot;

        public V227HardeningTests()
        {
            _tempRoot = Path.Combine(Path.GetTempPath(), $"RoboBackup_V227_{Guid.NewGuid():N}");
            Directory.CreateDirectory(_tempRoot);
        }

        public void Dispose()
        {
            try { if (Directory.Exists(_tempRoot)) Directory.Delete(_tempRoot, true); } catch { }
        }

        [Fact]
        public void RobocopyCommandOptions_SerializesAndRestoresAllFlags()
        {
            var original = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Data",
                DestinationPath = @"D:\Backup",
                IsMir = true,
                Threads = 32,
                IsCopyAll = true,
                IsSecFix = true,
                IsTimFix = true,
                IsNoOffload = true,
                Ipg = 25,
                IsExcludeJunctions = true,
                IsCopySymlink = true,
                IsExcludeNewer = true,
                MinFileSizeMb = 2,
                MaxFileSizeMb = 500,
                MinFileAgeDays = 1,
                MaxFileAgeDays = 30,
                RunHoursWindow = "0100-0500",
                IsPerFileTimeCheck = true,
                IsFatNames = true,
                ExcludedFiles = "*.tmp *.bak",
                ExcludedDirs = "$RECYCLE.BIN \"System Volume Information\""
            };

            string json = RobocopyCommandBuilder.SerializeOptions(original);
            var restored = RobocopyCommandBuilder.DeserializeOptions(json);

            Assert.NotNull(restored);
            Assert.Equal(32, restored!.Threads);
            Assert.True(restored.IsCopyAll);
            Assert.True(restored.IsSecFix);
            Assert.True(restored.IsNoOffload);
            Assert.Equal(25, restored.Ipg);
            Assert.True(restored.IsCopySymlink);
            Assert.True(restored.IsExcludeNewer);
            Assert.Equal(2, restored.MinFileSizeMb);
            Assert.Equal(500, restored.MaxFileSizeMb);
            Assert.Equal("0100-0500", restored.RunHoursWindow);
            Assert.True(restored.IsPerFileTimeCheck);
            Assert.True(restored.IsFatNames);
            Assert.Equal(original.ExcludedDirs, restored.ExcludedDirs);
        }

        [Fact]
        public void BackupRunLock_BlocksOverlappingAcquisitionAndReleasesOnDispose()
        {
            string lockDir = Path.Combine(_tempRoot, "locks");
            string target = @"D:\SharedBackupTarget";

            var first = BackupRunLock.TryAcquire(target, "Job A", "gui", "a", lockDir);
            Assert.True(first.Acquired);
            Assert.NotNull(first.Lock);

            var second = BackupRunLock.TryAcquire(target, "Job B", "cli", "b", lockDir);
            Assert.False(second.Acquired);
            Assert.Contains("Job A", second.ExistingHolderSummary);

            first.Lock!.Dispose();

            var third = BackupRunLock.TryAcquire(target, "Job C", "cli", "c", lockDir);
            Assert.True(third.Acquired);
            third.Lock!.Dispose();
        }

        [Fact]
        public void EvaluateMassDeleteGuard_BlocksExcessiveDeletesOnMirrorOnly()
        {
            var policy = new GlobalAutomationPolicy
            {
                EnableMassDeleteGuard = true,
                MaxMirrorDeletePercent = 20,
                MaxMirrorDeleteCount = 500
            };

            var blockedByCount = BackupSafetyValidator.EvaluateMassDeleteGuard(true, 600, 0, 10000, policy);
            Assert.True(blockedByCount.Blocked);

            var blockedByPercent = BackupSafetyValidator.EvaluateMassDeleteGuard(true, 4, 0, 6, policy);
            Assert.True(blockedByPercent.Blocked);

            var safeNonMirror = BackupSafetyValidator.EvaluateMassDeleteGuard(false, 1000, 5, 10, policy);
            Assert.False(safeNonMirror.Blocked);

            var safeMirror = BackupSafetyValidator.EvaluateMassDeleteGuard(true, 2, 0, 50, policy);
            Assert.False(safeMirror.Blocked);
        }

        [Fact]
        public void ExtractCopiedFilesFromLogs_And_ChangedFirstVerification()
        {
            var copied = BackupIntegrityService.ExtractCopiedFilesFromLogs(new[]
            {
                "  New File  \t 1024 \t D:\\Src\\z_recent.txt",
                "  새 파일   \t  512 \t D:\\Src\\m_korean.pdf",
                "  New Dir   \t    3 \t D:\\Src\\sub\\"
            });
            Assert.Equal(2, copied.Count);

            string src = Path.Combine(_tempRoot, "src");
            string dst = Path.Combine(_tempRoot, "dst");
            Directory.CreateDirectory(src);
            Directory.CreateDirectory(dst);

            File.WriteAllText(Path.Combine(src, "a_old.txt"), "same");
            File.WriteAllText(Path.Combine(dst, "a_old.txt"), "same");
            File.SetLastWriteTimeUtc(Path.Combine(src, "a_old.txt"), DateTime.UtcNow.AddDays(-10));

            File.WriteAllText(Path.Combine(src, "z_changed.txt"), "good");
            File.WriteAllText(Path.Combine(dst, "z_changed.txt"), "BAD!"); // tampered!

            var res = BackupIntegrityService.VerifyBackupIntegrity(
                src,
                dst,
                maxSampleFiles: 1,
                priorityFiles: new[] { "z_changed.txt" });

            Assert.False(res.Passed);
            Assert.Equal(1, res.PrioritizedCount);
            Assert.Single(res.Mismatches);
            Assert.Equal("z_changed.txt", res.Mismatches[0].RelativePath);
        }

        [Fact]
        public void PlanHardlinkSeed_OnlyLinksUnchangedFiles()
        {
            string src = Path.Combine(_tempRoot, "src_hl");
            string prev = Path.Combine(_tempRoot, "prev_hl");
            Directory.CreateDirectory(src);
            Directory.CreateDirectory(prev);

            var baseUtc = new DateTime(2026, 12, 31, 10, 0, 0, DateTimeKind.Utc);

            string uSrc = Path.Combine(src, "unchanged.txt");
            string uPrev = Path.Combine(prev, "unchanged.txt");
            File.WriteAllText(uSrc, "hello");
            File.WriteAllText(uPrev, "hello");
            File.SetLastWriteTimeUtc(uSrc, baseUtc);
            File.SetLastWriteTimeUtc(uPrev, baseUtc.AddSeconds(1)); // within 2s FAT tolerance

            string mSrc = Path.Combine(src, "modified.txt");
            string mPrev = Path.Combine(prev, "modified.txt");
            File.WriteAllText(mSrc, "new-content");
            File.WriteAllText(mPrev, "old");
            File.SetLastWriteTimeUtc(mSrc, baseUtc);
            File.SetLastWriteTimeUtc(mPrev, baseUtc);

            File.WriteAllText(Path.Combine(src, "brand_new.txt"), "x");

            var plan = RoboTimeMachineSnapshotCreator.PlanHardlinkSeed(src, prev);
            Assert.Single(plan.UnchangedToLink);
            Assert.Equal("unchanged.txt", plan.UnchangedToLink.First().RelativePath);
            Assert.Equal(2, plan.SkippedChangedOrNew);
        }

        [Fact]
        public void ExtractCopiedFilesFromLogs_HandlesGuiPrefixAndCommaSizes()
        {
            var copied = BackupIntegrityService.ExtractCopiedFilesFromLogs(new[]
            {
                "[#12] New File  \t 12,345 \t D:\\Src\\sub\\report.pdf",
                "[#13] 새 파일   \t  1,024,000 \t 2026/12/31 12:30:00 D:\\Src\\archive.zip",
                "[#14] Newer     \t 512 \t D:\\Src\\notes.txt",
                "[#15] New Dir   \t 4 \t D:\\Src\\empty\\"
            });

            Assert.Equal(3, copied.Count);
            Assert.Contains("D:\\Src\\sub\\report.pdf", copied);
            Assert.Contains("D:\\Src\\archive.zip", copied);
            Assert.Contains("D:\\Src\\notes.txt", copied);
        }

        [Fact]
        public void VerifyBackupIntegrity_PathPriorityDoesNotCollideByBasename()
        {
            string src = Path.Combine(_tempRoot, "src_prio");
            string dst = Path.Combine(_tempRoot, "dst_prio");
            Directory.CreateDirectory(Path.Combine(src, "a"));
            Directory.CreateDirectory(Path.Combine(src, "b"));
            Directory.CreateDirectory(Path.Combine(dst, "a"));
            Directory.CreateDirectory(Path.Combine(dst, "b"));

            File.WriteAllText(Path.Combine(src, "a", "index.html"), "A-ok");
            File.WriteAllText(Path.Combine(dst, "a", "index.html"), "A-ok");
            File.WriteAllText(Path.Combine(src, "b", "index.html"), "B-ok");
            File.WriteAllText(Path.Combine(dst, "b", "index.html"), "B-ok");

            var res = BackupIntegrityService.VerifyBackupIntegrity(
                src,
                dst,
                maxSampleFiles: 5,
                priorityFiles: new[] { @"a\index.html" });

            Assert.True(res.Passed);
            Assert.Equal(1, res.PrioritizedCount);
        }

        [Fact]
        public void ParseSnapshotTimestamp_AcceptsCompactLegacyAndCollisionSuffix()
        {
            var legacy = RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-12-31_080509");
            var compact = RoboTimeMachineRestoreService.ParseSnapshotTimestamp("20261231_080509");
            var suffixed = RoboTimeMachineRestoreService.ParseSnapshotTimestamp("20261231_080509_01");

            Assert.NotNull(legacy);
            Assert.Equal(legacy, compact);
            Assert.Equal(compact, suffixed);
            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-1231_080509"));
            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("20260230_080509"));
        }

        [Fact]
        public void PlanHardlinkSeed_SkipsExcludedDirectories()
        {
            string src = Path.Combine(_tempRoot, "src_xd");
            string prev = Path.Combine(_tempRoot, "prev_xd");
            Directory.CreateDirectory(Path.Combine(src, "node_modules", "pkg"));
            Directory.CreateDirectory(Path.Combine(prev, "node_modules", "pkg"));
            Directory.CreateDirectory(Path.Combine(src, "docs"));
            Directory.CreateDirectory(Path.Combine(prev, "docs"));

            var baseUtc = new DateTime(2026, 12, 31, 10, 0, 0, DateTimeKind.Utc);
            foreach (var rel in new[] { Path.Combine("node_modules", "pkg", "index.js"), Path.Combine("docs", "keep.txt") })
            {
                string sf = Path.Combine(src, rel);
                string pf = Path.Combine(prev, rel);
                File.WriteAllText(sf, "same");
                File.WriteAllText(pf, "same");
                File.SetLastWriteTimeUtc(sf, baseUtc);
                File.SetLastWriteTimeUtc(pf, baseUtc);
            }

            var plan = RoboTimeMachineSnapshotCreator.PlanHardlinkSeed(src, prev, excludedDirs: "node_modules");
            Assert.Single(plan.UnchangedToLink);
            Assert.Equal(Path.Combine("docs", "keep.txt"), plan.UnchangedToLink[0].RelativePath);
        }

        [Fact]
        public void ComputeSummary_ExcludesDryRunBytes()
        {
            var summary = BackupHistoryService.ComputeSummary(new[]
            {
                new BackupHistoryEntry
                {
                    Id = "real-1",
                    TimestampUtc = "2026-12-31T01:00:00Z",
                    IsDryRun = false,
                    Success = true,
                    BytesCopied = 2048
                },
                new BackupHistoryEntry
                {
                    Id = "dry-1",
                    TimestampUtc = "2026-12-31T02:00:00Z",
                    IsDryRun = true,
                    Success = true,
                    BytesCopied = 999999
                }
            });

            Assert.Equal(2, summary.TotalRuns);
            Assert.Equal(1, summary.SuccessRuns);
            Assert.Equal(2048L, summary.TotalBytesCopied);
        }

        [Fact]
        public async System.Threading.Tasks.Task RoboDiffEngine_RespectsExclusionsAndUsesUtc()
        {
            string src = Path.Combine(_tempRoot, "diff_src");
            string dst = Path.Combine(_tempRoot, "diff_dst");
            Directory.CreateDirectory(Path.Combine(src, "node_modules"));
            Directory.CreateDirectory(Path.Combine(dst, "node_modules"));

            var baseUtc = new DateTime(2026, 12, 31, 10, 0, 0, DateTimeKind.Utc);

            string keepSrc = Path.Combine(src, "keep.txt");
            string keepDst = Path.Combine(dst, "keep.txt");
            File.WriteAllText(keepSrc, "same");
            File.WriteAllText(keepDst, "same");
            File.SetLastWriteTimeUtc(keepSrc, baseUtc);
            File.SetLastWriteTimeUtc(keepDst, baseUtc);

            File.WriteAllText(Path.Combine(src, "skip.tmp"), "ignore-me");
            File.WriteAllText(Path.Combine(src, "node_modules", "dep.js"), "ignore-dir");

            var engine = new RoboDiffEngine();
            var report = await engine.AnalyzeDiffAsync(
                src,
                dst,
                excludedFiles: "*.tmp",
                excludedDirs: "node_modules");

            Assert.Equal(1, report.TotalSourceFiles);
            Assert.Equal(1, report.IdenticalFilesCount);
            Assert.Equal(0, report.NewFilesCount);
            Assert.Equal(baseUtc, report.Items.Single().SourceTime);
            Assert.Equal(DateTimeKind.Utc, report.Items.Single().SourceTime?.Kind);
        }

        [Fact]
        public void ParseDryRunLines_IgnoresSubstringsInNamesAndParsesCommaCounts()
        {
            var res = new BackupSafetyValidator.DryRunResult();
            res.RawLogLines.AddRange(new[]
            {
                "  Same             100    D:\\Src\\MyFolder\\Older_Modified.txt",
                "  *EXTRA File      250    D:\\Dst\\Newer_Extra.txt",
                "  New File         512    D:\\Src\\MyFolder\\real.txt",
                "  Files :    12,401     12,345         56         0         0         12",
                "  Bytes :  1,234.5 m    512.0m      0         0         0     2.5 k"
            });

            BackupSafetyValidator.ParseDryRunLines(res);

            Assert.Equal(12345, res.FilesToCopy);
            Assert.Equal(56, res.SkippedFiles);
            Assert.Equal(12, res.ExtraFilesToDelete);
            Assert.Equal(512L * 1024L * 1024L, res.EstimatedCopyBytes);
            Assert.Single(res.SampleCopyPaths);
            Assert.Equal("D:\\Src\\MyFolder\\real.txt", res.SampleCopyPaths[0]);
        }

        [Fact]
        public void ParseCliSummaryStats_ParsesAttachedUnitsAndCommas()
        {
            var stats = RoboHeadlessCliRunner.ParseCliSummaryStats(new[]
            {
                "   Files :     1,234     1,000       200         0        34         0",
                "   Bytes :    1.50g     512.0m     0         0         0         0"
            });

            Assert.Equal(1000, stats.FilesCopied);
            Assert.Equal(34, stats.FilesFailed);
            Assert.Equal(512L * 1024L * 1024L, stats.BytesCopied);
        }

        [Fact]
        public async System.Threading.Tasks.Task ExecutePruneAsync_DeletesSnapshotContainingReadOnlyFiles()
        {
            string repo = Path.Combine(_tempRoot, "ro_repo");
            string snapName = "20260101_010000";
            string snapDir = Path.Combine(repo, snapName);
            Directory.CreateDirectory(snapDir);
            string roFile = Path.Combine(snapDir, "locked.txt");
            File.WriteAllText(roFile, "readonly");
            File.SetAttributes(roFile, File.GetAttributes(roFile) | FileAttributes.ReadOnly);

            var plan = new RetentionPlanSummary
            {
                RepoPath = repo,
                IsRepoValid = true,
                Decisions =
                {
                    new SnapshotRetentionDecision
                    {
                        Name = snapName,
                        Action = "prune",
                        IsProtected = false,
                        SizeBytes = 8
                    }
                }
            };

            var pruneRes = await RoboSnapshotRetentionService.ExecutePruneAsync(plan, userConfirmed: true);
            Assert.Equal(1, pruneRes.DeletedCount);
            Assert.Equal(0, pruneRes.FailedCount);
            Assert.False(Directory.Exists(snapDir));
        }

        [Fact]
        public void ExecuteBoundedRetry_DoesNotRepeatMissingFiles()
        {
            string src = Path.Combine(_tempRoot, "retry_src");
            string dst = Path.Combine(_tempRoot, "retry_dst");
            Directory.CreateDirectory(src);
            Directory.CreateDirectory(dst);

            var retryRes = FailedFileRetryService.ExecuteBoundedRetry(
                src,
                dst,
                new[] { "missing.txt" },
                maxRounds: 2);

            Assert.Equal(1, retryRes.RoundsExecuted);
            Assert.Single(retryRes.StillFailedFiles);
            Assert.Equal("missing.txt", retryRes.StillFailedFiles[0]);
        }

        [Fact]
        public void RoboDirectoryCrawler_PreservesDriveRootAndRootedExclusions()
        {
            Assert.Equal(@"C:\", RoboDirectoryCrawler.NormalizeDirectoryPath(@"C:\"));
            Assert.Equal(@"C:\Data", RoboDirectoryCrawler.NormalizeDirectoryPath(@"C:\Data\"));

            var rootedDirPatterns = new System.Collections.Generic.List<string> { @"C:\Foo\Temp" };
            Assert.True(RoboDirectoryCrawler.IsExcludedDirectory(@"C:\Foo\Temp", "Temp", @"Foo\Temp", rootedDirPatterns));
            Assert.False(RoboDirectoryCrawler.IsExcludedDirectory(@"C:\Bar\Temp", "Temp", @"Bar\Temp", rootedDirPatterns));

            var rootedFilePatterns = new System.Collections.Generic.List<string> { @"C:\Foo\secret.txt" };
            Assert.True(RoboDirectoryCrawler.IsExcludedFile(@"C:\Foo\secret.txt", "secret.txt", @"Foo\secret.txt", rootedFilePatterns));
            Assert.False(RoboDirectoryCrawler.IsExcludedFile(@"C:\Bar\secret.txt", "secret.txt", @"Bar\secret.txt", rootedFilePatterns));
        }

        [Fact]
        public void ParseSummaryReport_FallbackIgnoresKeywordsEmbeddedInFilenames()
        {
            var report = RoboBackupStudio.ViewModels.MainViewModel.ParseSummaryReport(
                new[]
                {
                    "  Same         \t 100 \t D:\\Src\\New File_Older_100%_ERROR.txt",
                    "  New File     \t 512 \t D:\\Src\\clean.txt"
                },
                exitCode: 1);

            Assert.Equal("1", report.FilesCopied);
            Assert.Equal("1", report.FilesSkipped);
            Assert.Equal("0", report.FilesFailed);
        }

        [Fact]
        public void SummaryReport_ApplyPostBackupOutcome_SyncsRecoveredAndFailedCounts()
        {
            var report = new RoboBackupStudio.ViewModels.RobocopySummaryReport
            {
                FilesCopied = "4",
                FilesFailed = "2"
            };
            report.ApplyExitCodeAnalysis(8);
            Assert.True(report.HasFailures);

            report.ApplyPostBackupOutcome(adjustedExitCode: 1, remainingFailed: 0, recoveredFiles: 2);
            Assert.Equal("6", report.FilesCopied);
            Assert.Equal("0", report.FilesFailed);
            Assert.Equal(1, report.ExitCode);
            Assert.True(report.IsSuccess);
            Assert.False(report.HasFailures);
        }

        [Fact]
        public void SchedulerMinuteMapping_MatchesMinutesListOneToOneAndClampsBounds()
        {
            var vm = new RoboBackupStudio.ViewModels.MainViewModel();
            Assert.Equal(60, vm.MinutesList.Count);
            Assert.Equal("00분", vm.MinutesList[0]);
            Assert.Equal("30분", vm.MinutesList[30]);
            Assert.Equal("59분", vm.MinutesList[59]);

            vm.ScheduleHour = 42;
            vm.ScheduleMinute = 99;
            vm.CleanupScheduleHour = -5;
            vm.CleanupScheduleMinute = 30;

            Assert.Equal(23, vm.ScheduleHour);
            Assert.Equal(59, vm.ScheduleMinute);
            Assert.Equal(0, vm.CleanupScheduleHour);
            Assert.Equal(30, vm.CleanupScheduleMinute);
            Assert.Equal("30분", vm.MinutesList[vm.CleanupScheduleMinute]);
        }

        [Fact]
        public void SchedulerRegistrationVerification_RejectsNonZeroExitEvenWithExistingQueryDetails()
        {
            Assert.False(RoboBackupStudio.ViewModels.MainViewModel.IsSchtasksRegistrationConfirmed(-1, "TaskName: \\RoboBackupStudio_AutoSync"));
            Assert.False(RoboBackupStudio.ViewModels.MainViewModel.IsSchtasksRegistrationConfirmed(1, "TaskName: \\RoboBackupStudio_AutoSync"));
            Assert.False(RoboBackupStudio.ViewModels.MainViewModel.IsSchtasksRegistrationConfirmed(0, ""));
            Assert.False(RoboBackupStudio.ViewModels.MainViewModel.IsSchtasksRegistrationConfirmed(0, null));
            Assert.True(RoboBackupStudio.ViewModels.MainViewModel.IsSchtasksRegistrationConfirmed(0, "TaskName: \\RoboBackupStudio_AutoSync"));
        }

        [Fact]
        public void CleanupScheduler_UsesShortPs1FileActionAndRealLogging()
        {
            string action = RoboBackupStudio.ViewModels.MainViewModel.BuildCleanupSchtasksAction(@"C:\ProgramData\RoboBackupStudio\tasks\RoboBackupStudio_AutoCleanup.ps1");
            Assert.True(action.Length <= 261, $"schtasks /TR action must stay within 261 chars (actual: {action.Length})");
            Assert.Contains("-File \"C:\\ProgramData\\RoboBackupStudio\\tasks\\RoboBackupStudio_AutoCleanup.ps1\"", action);

            string script = RoboBackupStudio.ViewModels.MainViewModel.BuildCleanupPowerShellScript(
                folderPath: @"D:\Backup_Storage\Public_Documents",
                cleanupType: "both",
                cleanupDays: 30,
                cleanupMaxGb: 50,
                filePattern: "*.log, *.bak",
                includeSubdirs: true,
                enableAutoLogging: true,
                logFilePath: @"C:\RoboBackupStudio\Logs\AutoCleanup.log");

            Assert.Contains("New-Item -ItemType Directory -Force", script);
            Assert.Contains("Add-Content -LiteralPath $logPath", script);
            Assert.DoesNotContain("Remove-Item -Force | Out-File", script);
            Assert.Contains("[DELETED]", script);
        }

        [Fact]
        public void EscapeBatchCommandLine_EscapesDelayedExpansionOnlyWhenRequested()
        {
            string raw = @"robocopy ""D:\!Important\100%"" ""E:\Backup""";
            Assert.Equal(@"robocopy ""D:\!Important\100%%"" ""E:\Backup""", RobocopyCommandBuilder.EscapeBatchCommandLine(raw));
            Assert.Equal(@"robocopy ""D:\^!Important\100%%"" ""E:\Backup""", RobocopyCommandBuilder.EscapeBatchCommandLine(raw, escapeDelayedExpansion: true));
        }

        [Fact]
        public void EnumerateFilesSafely_CollectsFilesRecursivelyAndHandlesMissingRoot()
        {
            string sub = Path.Combine(_tempRoot, "cleanup_enum", "nested");
            Directory.CreateDirectory(sub);
            File.WriteAllText(Path.Combine(_tempRoot, "cleanup_enum", "a.log"), "a");
            File.WriteAllText(Path.Combine(sub, "b.log"), "b");

            var found = RoboBackupStudio.ViewModels.MainViewModel.EnumerateFilesSafely(Path.Combine(_tempRoot, "cleanup_enum"), includeSubdirs: true, out int skipped);
            Assert.Equal(2, found.Count);
            Assert.Equal(0, skipped);

            var topOnly = RoboBackupStudio.ViewModels.MainViewModel.EnumerateFilesSafely(Path.Combine(_tempRoot, "cleanup_enum"), includeSubdirs: false, out _);
            Assert.Single(topOnly);

            var missing = RoboBackupStudio.ViewModels.MainViewModel.EnumerateFilesSafely(Path.Combine(_tempRoot, "does_not_exist"), includeSubdirs: true, out int missingSkipped);
            Assert.Empty(missing);
            Assert.Equal(0, missingSkipped);
        }

        [Fact]
        public void FailedFileRetryService_PreservesDriveRootRelativePaths()
        {
            var commands = FailedFileRetryService.BuildTargetedRetryCommands(
                @"C:\",
                @"D:\Backup",
                new[] { @"C:\locked.txt", @"C:\sub\report.pdf" });

            Assert.Equal(2, commands.Count);
            Assert.Equal("locked.txt", commands[0].RelativePath);
            Assert.Contains("\"locked.txt\"", commands[0].Arguments);
            Assert.Contains(@"C:", commands[0].Arguments);
            Assert.Contains(@"D:\Backup", commands[0].Arguments);
            Assert.Equal(@"sub\report.pdf", commands[1].RelativePath);
        }

        [Fact]
        public void AnalyzeFailedLogs_DetectsKoreanDirectoryErrorsAsNonRetryable()
        {
            var analysis = BackupIntegrityService.AnalyzeFailedLogs(new[]
            {
                @"2027/01/01 01:00:00 오류 5 (0x00000005) 디렉터리에 액세스하는 중 C:\Protected\",
                @"2027/01/01 01:00:01 오류 3 (0x00000003) 디렉터리 만들기 D:\Dst\LockedDir\",
                @"2027/01/01 01:00:02 오류 32 (0x00000020) 파일 복사 C:\Src\busy.db"
            });

            Assert.True(analysis.HasDirectoryError);
            Assert.False(analysis.AllErrorsRetryable);
            Assert.Single(analysis.FilePaths);
            Assert.Equal(@"C:\Src\busy.db", analysis.FilePaths[0]);
        }

        [Fact]
        public void BackupRunLock_WritesSidecarMetaAndRemovesItOnDispose()
        {
            string lockDir = Path.Combine(_tempRoot, "locks_meta");
            var first = BackupRunLock.TryAcquire(@"E:\MetaTarget", "MetaJob", "cli", "m1", lockDir);
            Assert.True(first.Acquired);

            string[] metaFiles = Directory.GetFiles(lockDir, "*.lock.meta");
            Assert.Single(metaFiles);

            var second = BackupRunLock.TryAcquire(@"E:\MetaTarget", "MetaJob2", "gui", "m2", lockDir);
            Assert.False(second.Acquired);
            Assert.Contains("MetaJob", second.ExistingHolderSummary);

            first.Lock!.Dispose();
            Assert.Empty(Directory.GetFiles(lockDir, "*.lock.meta"));
        }

        [Fact]
        public void CleanupPowerShellScript_IncrementsAccOnlyWhenDeletionSucceeds()
        {
            foreach (string mode in new[] { "size", "both" })
            {
                string script = RoboBackupStudio.ViewModels.MainViewModel.BuildCleanupPowerShellScript(
                    folderPath: @"D:\Backup_Storage\Public_Documents",
                    cleanupType: mode,
                    cleanupDays: 30,
                    cleanupMaxGb: 50,
                    filePattern: "*.log",
                    includeSubdirs: true,
                    enableAutoLogging: true,
                    logFilePath: @"C:\RoboBackupStudio\Logs\AutoCleanup.log");

                Assert.Contains("if ($?) { Write-CleanupLog \"[DELETED] $target\"; $acc += $f.Length }", script);
            }
        }

        [Fact]
        public void V2279VersionMetadataAndProviderDispose_StayConsistent()
        {
            var env = new ProfileExportEnvelope();
            Assert.Equal("v2.28.5", env.AppVersion);

            using var vss = new RoboVssProvider();
            vss.Dispose(); // Safe idempotent dispose with no active snapshot
        }

        [Fact]
        public void RobocopyCommandBuilder_NeverEmitsInvalidXuAndQuotesDriveRootFilterToken()
        {
            var opts = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Src",
                DestinationPath = @"D:\Dst",
                IsE = true,
                IsExcludeSame = true,
                ExcludedDirs = @"C:\"
            };

            string args = RobocopyCommandBuilder.BuildArguments(opts);
            Assert.DoesNotContain("/XU", args);
            Assert.Contains("/XD \"C:\\\\\"", args);
        }

        [Fact]
        public void ContainsMirrorOrPurgeFlag_DetectsUnquotedSwitchesOnly()
        {
            Assert.True(RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag("/MIR /NP"));
            Assert.True(RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag("/E /purge"));
            Assert.True(RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag("-mir"));
            Assert.False(RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag("/E /XF \"backup/mir.txt\" /XD \"C:\\purge\""));
            Assert.False(RobocopyCommandBuilder.ContainsMirrorOrPurgeFlag("/E /NP /R:2 /W:5"));
        }

        [Fact]
        public async System.Threading.Tasks.Task RestoreSelectedFilesAsync_OverwritesReadOnlyDestinationAndBackup()
        {
            string snap = Path.Combine(_tempRoot, "snap_ro");
            string dst = Path.Combine(_tempRoot, "dst_ro");
            Directory.CreateDirectory(snap);
            Directory.CreateDirectory(dst);

            File.WriteAllText(Path.Combine(snap, "file.txt"), "restored");
            string dstFile = Path.Combine(dst, "file.txt");
            File.WriteAllText(dstFile, "original");
            File.SetAttributes(dstFile, FileAttributes.ReadOnly);

            var res = await RoboTimeMachineRestoreService.RestoreSelectedFilesAsync(
                snap,
                dst,
                new[] { "file.txt" },
                backupExistingBeforeOverwrite: true);

            Assert.Equal(1, res.RestoredCount);
            Assert.Equal(1, res.BackedUpCount);
            Assert.Equal(0, res.FailedCount);
            Assert.Equal("restored", File.ReadAllText(dstFile));
        }

        [Fact]
        public void BackupIntegrityService_RespectsRootedExclusionsAndSeparatesDirSkipCount()
        {
            string src = Path.Combine(_tempRoot, "int_src");
            string dst = Path.Combine(_tempRoot, "int_dst");
            Directory.CreateDirectory(Path.Combine(src, "temp"));
            Directory.CreateDirectory(Path.Combine(dst, "temp"));

            File.WriteAllText(Path.Combine(src, "keep.txt"), "ok");
            File.WriteAllText(Path.Combine(dst, "keep.txt"), "ok");
            File.WriteAllText(Path.Combine(src, "secret.txt"), "skip");
            File.WriteAllText(Path.Combine(src, "temp", "ignored.bin"), "skip-dir");

            Assert.True(BackupIntegrityService.IsExcludedByPatterns(
                @"temp\ignored.bin",
                excludedFiles: null,
                excludedDirs: Path.Combine(src, "temp"),
                fullPath: Path.Combine(src, "temp", "ignored.bin")));

            Assert.True(BackupIntegrityService.IsExcludedByPatterns(
                "secret.txt",
                excludedFiles: Path.Combine(src, "secret.txt"),
                excludedDirs: null,
                fullPath: Path.Combine(src, "secret.txt")));

            var result = BackupIntegrityService.VerifyBackupIntegrity(
                src,
                dst,
                maxSampleFiles: 10,
                excludedFiles: Path.Combine(src, "secret.txt"),
                excludedDirs: Path.Combine(src, "temp"));

            Assert.True(result.Passed);
            Assert.Equal(1, result.CheckedFiles);
            Assert.Equal(1, result.SkippedExcludedFiles);
            Assert.Equal(1, result.SkippedExcludedDirs);
            Assert.Contains("제외 파일 1개", result.SummaryMessage);
            Assert.Contains("제외 폴더 1개", result.SummaryMessage);
        }

        [Fact]
        public async System.Threading.Tasks.Task RoboDirectoryCrawler_SetsIsCancelledWhenTokenAlreadyCanceled()
        {
            string root = Path.Combine(_tempRoot, "crawl_cancel");
            Directory.CreateDirectory(root);
            File.WriteAllText(Path.Combine(root, "a.txt"), "data");

            using var cts = new System.Threading.CancellationTokenSource();
            cts.Cancel();

            var crawler = new RoboDirectoryCrawler();
            var crawl = await crawler.CrawlAsync(
                root,
                new RoboDirectoryCrawler.CrawlOptions { IncludeSubdirectories = true },
                cancellationToken: cts.Token);

            Assert.True(crawl.IsCancelled);
        }

        [Fact]
        public void SystemTrayNotifier_DisposeIsIdempotent()
        {
            using var notifier = new SystemTrayNotifier(() => { }, () => { }, () => { });
            notifier.Dispose();
            notifier.Dispose();
        }

        [Fact]
        public void SelfUpdate_CompareVersions_HandlesBuildMetadataAndNumericPrerelease()
        {
            Assert.Equal(0, SelfUpdateService.CompareVersions("1.2.3+build.45", "1.2.3"));
            Assert.Equal(1, SelfUpdateService.CompareVersions("1.2.3+build.1", "1.2.2"));
            Assert.Equal(1, SelfUpdateService.CompareVersions("2.0.0-alpha.10", "2.0.0-alpha.2"));
            Assert.Equal(-1, SelfUpdateService.CompareVersions("2.0.0-alpha.2", "2.0.0-alpha.10"));
            Assert.Equal(1, SelfUpdateService.CompareVersions("2.0.0-beta.1", "2.0.0-alpha.10"));
        }

        [Fact]
        public async System.Threading.Tasks.Task RoboDiffAndHardlinkSeed_RespectRootedExclusions()
        {
            string src = Path.Combine(_tempRoot, "rd_src");
            string prev = Path.Combine(_tempRoot, "rd_prev");
            Directory.CreateDirectory(Path.Combine(src, "temp"));
            Directory.CreateDirectory(Path.Combine(prev, "temp"));

            var baseUtc = new DateTime(2026, 12, 31, 10, 0, 0, DateTimeKind.Utc);
            foreach (var rel in new[] { "keep.txt", "secret.txt", Path.Combine("temp", "ignored.bin") })
            {
                string sf = Path.Combine(src, rel);
                string pf = Path.Combine(prev, rel);
                File.WriteAllText(sf, "same");
                File.WriteAllText(pf, "same");
                File.SetLastWriteTimeUtc(sf, baseUtc);
                File.SetLastWriteTimeUtc(pf, baseUtc);
            }

            string exclFile = Path.Combine(src, "secret.txt");
            string exclDir = Path.Combine(src, "temp");

            var diff = await new RoboDiffEngine().AnalyzeDiffAsync(src, prev, excludedFiles: exclFile, excludedDirs: exclDir);
            Assert.Equal(1, diff.TotalSourceFiles);
            Assert.Equal("keep.txt", diff.Items.Single().RelativePath);

            var plan = RoboTimeMachineSnapshotCreator.PlanHardlinkSeed(src, prev, excludedFiles: exclFile, excludedDirs: exclDir);
            Assert.Single(plan.UnchangedToLink);
            Assert.Equal("keep.txt", plan.UnchangedToLink[0].RelativePath);
        }

        [Fact]
        public void RobocopyCommandBuilder_EmitsSanitizedCustomFlagsAndCmdkeyEscapesPercent()
        {
            string args = RobocopyCommandBuilder.BuildArguments(new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Src",
                DestinationPath = @"D:\Dst",
                IsE = true,
                CustomFlags = "/XD old_archive\r\n",
                IsListOnly = true
            });
            Assert.Contains("/XD old_archive /L", args);

            var preview = NasAuthHelper.BuildCmdkeyAddWrapper("nas%01", "user%name", format: "batch");
            Assert.Contains("cmdkey /add:\"nas%%01\" /user:\"user%%name\" /pass:\"%NAS_PASS%\"", preview.PreviewText);
        }

        [Fact]
        public void RotateLogFiles_HandlesInvalidActiveLogPathSafely()
        {
            string logDir = Path.Combine(_tempRoot, "logs_safe");
            Directory.CreateDirectory(logDir);
            File.WriteAllText(Path.Combine(logDir, "RoboBackup_Log_20270101_000000.txt"), "ok");

            var res = DiskSpaceAndLogService.RotateLogFiles(logDir, maxFiles: 10, maxTotalSizeMb: 10, activeLogFilePath: "bad\0path");
            Assert.Equal(1, res.KeptFiles);
        }

        [Fact]
        public void BuildPostBackupSummary_CoversAllStatesAndCapsMismatches()
        {
            var skipped = BackupIntegrityService.BuildPostBackupSummary(enabled: false, isDryRun: false, exitCode: 1, verifyResult: null);
            Assert.Equal("skipped", skipped.Status);
            Assert.False(skipped.NeedsAttention);

            var drySkipped = BackupIntegrityService.BuildPostBackupSummary(enabled: true, isDryRun: true, exitCode: 0, verifyResult: null);
            Assert.Equal("skipped", drySkipped.Status);

            var passedRes = new IntegrityVerificationResult { CheckedFiles = 12, MatchedFiles = 12, PrioritizedCount = 4, WasSampled = true };
            var passed = BackupIntegrityService.BuildPostBackupSummary(true, false, 1, passedRes, recoveredFiles: 0, remainingFailedFiles: 0, isEnglish: true);
            Assert.Equal("passed", passed.Status);
            Assert.False(passed.NeedsAttention);
            Assert.Contains("12/12", passed.Headline);

            var recovered = BackupIntegrityService.BuildPostBackupSummary(true, false, 1, passedRes, recoveredFiles: 2, remainingFailedFiles: 0);
            Assert.Equal("recovered", recovered.Status);
            Assert.False(recovered.NeedsAttention);

            var warnRes = new IntegrityVerificationResult { CheckedFiles = 10, MatchedFiles = 3 };
            for (int i = 0; i < 7; i++)
                warnRes.Mismatches.Add(new FileIntegrityMismatch { RelativePath = $"file_{i}.txt", Reason = "hash_mismatch", Detail = "mismatch" });
            var warn = BackupIntegrityService.BuildPostBackupSummary(true, false, 8, warnRes, recoveredFiles: 0, remainingFailedFiles: 7);
            Assert.Equal("warning", warn.Status);
            Assert.True(warn.NeedsAttention);
            Assert.True(warn.CanRetryFailed);
            Assert.Equal(5, warn.TopMismatches.Count);

            var fatal = BackupIntegrityService.BuildPostBackupSummary(true, false, 16, null, recoveredFiles: 0, remainingFailedFiles: 0);
            Assert.Equal("failed", fatal.Status);
            Assert.True(fatal.NeedsAttention);
        }

        [Fact]
        public void GlobalAutomationPolicy_PreferExpertMode_DefaultsFalseAndRoundTrips()
        {
            var def = new GlobalAutomationPolicy();
            Assert.False(def.PreferExpertMode);

            string file = Path.Combine(_tempRoot, "policy_v228.json");
            def.PreferExpertMode = true;
            Assert.True(GlobalAutomationPolicyService.Save(def, out var err, file), err);
            var loaded = GlobalAutomationPolicyService.Load(file);
            Assert.True(loaded.PreferExpertMode);
        }
    }
}

