using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class RestoreAndWebhookTests
    {
        [Fact]
        public void TS32_ParseSnapshotTimestamp_ValidatesAndRejectsInvalidNames()
        {
            var dt = RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-12-24_031545");
            Assert.NotNull(dt);
            Assert.Equal(new DateTime(2026, 12, 24, 3, 15, 45), dt.Value);

            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("invalid-folder"));
            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-13-01_000000"));
            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-12-24_250000"));
        }

        [Fact]
        public void TS33_PathSafety_BlocksTraversalRootAndSelfOverwrite()
        {
            Assert.True(RoboTimeMachineRestoreService.IsSafeRelativePath(@"Docs\report.pdf"));
            Assert.False(RoboTimeMachineRestoreService.IsSafeRelativePath(@"..\escape.txt"));
            Assert.False(RoboTimeMachineRestoreService.IsSafeRelativePath(@"Docs/../../secret.txt"));
            Assert.False(RoboTimeMachineRestoreService.IsSafeRelativePath(@"C:\Windows\System32\cmd.exe"));
            Assert.False(RoboTimeMachineRestoreService.IsSafeRelativePath("bad\0path.txt"));

            Assert.True(RoboTimeMachineRestoreService.ValidateRestoreTarget(@"D:\Repo\2026-12-24_030000", @"D:\Restore_Out", out _));
            Assert.False(RoboTimeMachineRestoreService.ValidateRestoreTarget(@"D:\Repo\2026-12-24_030000", @"D:\", out _));
            Assert.False(RoboTimeMachineRestoreService.ValidateRestoreTarget(@"D:\Repo\2026-12-24_030000", @"D:\Repo\2026-12-24_030000", out _));
            Assert.False(RoboTimeMachineRestoreService.ValidateRestoreTarget(@"D:\Repo\2026-12-24_030000", @"D:\Repo\2026-12-24_030000\sub", out _));
            Assert.False(RoboTimeMachineRestoreService.ValidateRestoreTarget(@"D:\Repo\2026-12-24_030000", @"D:\Repo", out _));
        }

        [Fact]
        public async Task TS34_SelectiveRestore_CreatesBakBackupAndBlocksTraversal()
        {
            string tempRoot = Path.Combine(Path.GetTempPath(), $"rbs_restore_test_{Guid.NewGuid():N}");
            string snapDir = Path.Combine(tempRoot, "snapshot");
            string targetDir = Path.Combine(tempRoot, "target");
            try
            {
                Directory.CreateDirectory(Path.Combine(snapDir, "Docs"));
                Directory.CreateDirectory(Path.Combine(targetDir, "Docs"));

                File.WriteAllText(Path.Combine(snapDir, "Docs", "report.txt"), "SNAPSHOT_CONTENT_V2");
                File.WriteAllText(Path.Combine(snapDir, "Docs", "newfile.txt"), "NEW_FILE");
                File.WriteAllText(Path.Combine(targetDir, "Docs", "report.txt"), "OLD_TARGET_V1");

                var plan = await RoboTimeMachineRestoreService.AnalyzeRestorePlanAsync(snapDir, targetDir);
                Assert.Equal(2, plan.Total);
                Assert.Equal(1, plan.NewCount);
                Assert.Equal(1, plan.OverwriteCount);

                var res = await RoboTimeMachineRestoreService.RestoreSelectedFilesAsync(
                    snapDir,
                    targetDir,
                    new[] { @"Docs\report.txt", @"Docs\newfile.txt", @"..\outside.txt" },
                    backupExistingBeforeOverwrite: true);

                Assert.Equal(2, res.RestoredCount);
                Assert.Equal(1, res.BackedUpCount);
                Assert.Equal(1, res.FailedCount);
                Assert.Equal("SNAPSHOT_CONTENT_V2", File.ReadAllText(Path.Combine(targetDir, "Docs", "report.txt")));
                Assert.Equal("NEW_FILE", File.ReadAllText(Path.Combine(targetDir, "Docs", "newfile.txt")));
                Assert.Contains(Directory.GetFiles(Path.Combine(targetDir, "Docs"), "report.txt.bak_*"), p => File.ReadAllText(p) == "OLD_TARGET_V1");
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                    Directory.Delete(tempRoot, recursive: true);
            }
        }

        [Fact]
        public void TS35_WebhookValidationAndMasking_EnforcesHttps()
        {
            Assert.True(WebhookNotificationService.IsValidHttpsWebhookUrl("https://discord.com/api/webhooks/123/abc"));
            Assert.False(WebhookNotificationService.IsValidHttpsWebhookUrl("http://discord.com/api/webhooks/123/abc"));
            Assert.False(WebhookNotificationService.IsValidHttpsWebhookUrl("https://localhost/hook"));
            Assert.False(WebhookNotificationService.IsValidHttpsWebhookUrl("https://127.0.0.1/hook"));
            Assert.False(WebhookNotificationService.IsValidHttpsWebhookUrl("https://user:pass@example.com/hook"));

            Assert.Equal("••••••••", WebhookNotificationService.MaskSecret("shortkey"));
            Assert.Equal("https:••••••XXXX", WebhookNotificationService.MaskSecret("https://hooks.slack.com/services/T000/B000/XXXX"));
        }

        [Fact]
        public void TS36_WebhookPayloadsAndTriggerPolicy_WorkAcrossChannels()
        {
            var cfg = new WebhookNotificationConfig
            {
                Enabled = true,
                Provider = "discord",
                TriggerMode = "both",
                WebhookUrl = "https://discord.com/api/webhooks/1/tok",
                TelegramBotToken = "98765:TOKEN_VALUE",
                TelegramChatId = "-100777"
            };
            var okEv = new BackupNotificationEvent { Title = "Done", Success = true, JobName = "Docs", SummaryText = "OK" };
            var failEv = new BackupNotificationEvent { Title = "Fail", Success = false, JobName = "Docs", SummaryText = "Exit 16" };
            var testEv = new BackupNotificationEvent { Title = "Ping", Success = true, JobName = "Test", SummaryText = "Ping", IsTest = true };

            Assert.True(WebhookNotificationService.ShouldSend(cfg, okEv));
            cfg.TriggerMode = "failure_only";
            Assert.False(WebhookNotificationService.ShouldSend(cfg, okEv));
            Assert.True(WebhookNotificationService.ShouldSend(cfg, failEv));
            cfg.Enabled = false;
            Assert.True(WebhookNotificationService.ShouldSend(cfg, testEv));

            cfg.Provider = "telegram";
            Assert.Equal("https://api.telegram.org/bot98765:TOKEN_VALUE/sendMessage", WebhookNotificationService.ResolveEndpoint(cfg));
            cfg.TelegramBotToken = "bad/token?x=1";
            Assert.Equal(string.Empty, WebhookNotificationService.ResolveEndpoint(cfg));

            cfg.Provider = "generic";
            var json = WebhookNotificationService.BuildPayloadJson(cfg, failEv);
            using var doc = JsonDocument.Parse(json);
            Assert.Equal("v2.28.5", doc.RootElement.GetProperty("version").GetString());
            Assert.Equal("FAILED", doc.RootElement.GetProperty("status").GetString());
        }

        [Fact]
        public void TS37_GetFailedProfileIdsAndI18nKeys_WorkProperly()
        {
            var failed = WebhookNotificationService.GetFailedProfileIds(new[]
            {
                new QueueItemResult { ProfileId = "job-1", Status = QueueJobStatus.Success },
                new QueueItemResult { ProfileId = "job-2", Status = QueueJobStatus.Failed },
                new QueueItemResult { ProfileId = "job-3", Status = QueueJobStatus.Skipped },
                new QueueItemResult { ProfileId = "job-2", Status = QueueJobStatus.Failed }
            });
            Assert.Equal(new[] { "job-2", "job-3" }, failed.ToArray());

            Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("ko", "restore.title")));
            Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("en", "restore.title")));
            Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("ko", "webhook.test_btn")));
            Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("en", "queue.retry_failed")));
        }

        [Fact]
        public void TS39_ExitCodeBitmask_AllowsSafeCodesAndBlocksFailures()
        {
            foreach (var safeCode in new[] { 0, 1, 2, 3, 4 })
            {
                var safe = RobocopyExitCodeAnalyzer.Analyze(safeCode);
                Assert.True(safe.IsSuccess);
                Assert.False(safe.HasFailures);
                Assert.False(safe.IsFatal);
                Assert.False(safe.IsCancelled);
            }

            var code11 = RobocopyExitCodeAnalyzer.Analyze(11);
            Assert.False(code11.IsSuccess);
            Assert.True(code11.HasFailures);
            Assert.False(code11.IsFatal);
            Assert.True(code11.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.FilesCopied));
            Assert.True(code11.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.ExtraFilesDetected));
            Assert.True(code11.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.CopyFailures));

            var code8 = RobocopyExitCodeAnalyzer.Analyze(8);
            Assert.False(code8.IsSuccess);
            Assert.True(code8.HasFailures);

            var code16 = RobocopyExitCodeAnalyzer.Analyze(16);
            Assert.False(code16.IsSuccess);
            Assert.True(code16.IsFatal);

            var cancelled = RobocopyExitCodeAnalyzer.Analyze(-1);
            Assert.False(cancelled.IsSuccess);
            Assert.True(cancelled.IsCancelled);
        }

        [Fact]
        public void TS40_BuildRestoreDryRunCommand_EnforcesListFlagAndFiltersTraversal()
        {
            string cmd = RoboTimeMachineRestoreService.BuildRestoreDryRunCommand(
                @"D:\Time Machine\2026-12-24_030000\",
                @"E:\",
                new[] { @"Docs\My Report.pdf", @"..\escape.txt", @"clean.txt" });

            Assert.StartsWith("robocopy.exe ", cmd);
            Assert.Contains("\"D:\\Time Machine\\2026-12-24_030000\\Docs\" \"E:\\Docs\" \"My Report.pdf\"", cmd);
            Assert.Contains("\"D:\\Time Machine\\2026-12-24_030000\" \"E:\\\\\" clean.txt", cmd);
            Assert.Contains(" /L ", cmd);
            Assert.DoesNotContain("escape.txt", cmd);
        }

        [Fact]
        public async Task TS41_VerifyRestoreDryRunAsync_GatesCommitOnRealTempDirs()
        {
            Assert.False(RoboTimeMachineRestoreService.CanCommitRestore(null));

            string tempRoot = Path.Combine(Path.GetTempPath(), $"rbs_dryrun_test_{Guid.NewGuid():N}");
            string snapDir = Path.Combine(tempRoot, "snapshot");
            string targetDir = Path.Combine(tempRoot, "target");
            try
            {
                Directory.CreateDirectory(Path.Combine(snapDir, "Docs"));
                Directory.CreateDirectory(Path.Combine(targetDir, "Docs"));

                File.WriteAllText(Path.Combine(snapDir, "Docs", "a.txt"), "NEW_V2_UPDATED");
                File.WriteAllText(Path.Combine(snapDir, "Docs", "b.txt"), "ONLY_IN_SNAP");
                File.WriteAllText(Path.Combine(targetDir, "Docs", "a.txt"), "OLD_V1");

                var ok = await RoboTimeMachineRestoreService.VerifyRestoreDryRunAsync(
                    snapDir, targetDir, new[] { @"Docs\a.txt", @"Docs\b.txt" });
                Assert.True(RoboTimeMachineRestoreService.CanCommitRestore(ok));
                Assert.Equal(3, ok.SimulatedExitCode);
                Assert.Equal(1, ok.OverwriteCount);
                Assert.Equal(1, ok.NewCount);
                Assert.Equal(0, ok.BlockedPathCount);
                Assert.Contains(" /L ", ok.CommandLine);

                var missing = await RoboTimeMachineRestoreService.VerifyRestoreDryRunAsync(
                    snapDir, targetDir, new[] { @"Docs\missing.txt" });
                Assert.False(RoboTimeMachineRestoreService.CanCommitRestore(missing));
                Assert.Equal(8, missing.SimulatedExitCode);

                var traversal = await RoboTimeMachineRestoreService.VerifyRestoreDryRunAsync(
                    snapDir, targetDir, new[] { @"Docs\a.txt", @"..\outside.txt" });
                Assert.False(RoboTimeMachineRestoreService.CanCommitRestore(traversal));
                Assert.Equal(1, traversal.BlockedPathCount);
                Assert.True((traversal.SimulatedExitCode & 16) != 0);
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                    Directory.Delete(tempRoot, recursive: true);
            }
        }

        [Fact]
        public void TS42_RestorePlanItem_DiffBadgesAndSizeDeltas_MatchSpec()
        {
            var newItem = new RestorePlanItem
            {
                RelativePath = @"Docs\added.txt",
                ChangeType = RestoreChangeType.New,
                TargetSizeBytes = 0,
                SnapshotSizeBytes = 2048
            };
            Assert.Equal("+", newItem.StatusGlyph);
            Assert.Equal("+2.0 KB", newItem.SizeDeltaLabel);
            Assert.Equal("#10b981", newItem.BadgeBorderHex);

            var incItem = new RestorePlanItem
            {
                RelativePath = @"Docs\grow.txt",
                ChangeType = RestoreChangeType.Overwrite,
                TargetSizeBytes = 1024,
                SnapshotSizeBytes = 3072
            };
            Assert.Equal("Δ", incItem.StatusGlyph);
            Assert.Equal("+2.0 KB", incItem.SizeDeltaLabel);
            Assert.Equal("#f59e0b", incItem.BadgeBorderHex);

            var decItem = new RestorePlanItem
            {
                RelativePath = @"Docs\shrink.txt",
                ChangeType = RestoreChangeType.Overwrite,
                TargetSizeBytes = 3072,
                SnapshotSizeBytes = 1024
            };
            Assert.Equal("−2.0 KB", decItem.SizeDeltaLabel);

            var sameItem = new RestorePlanItem
            {
                RelativePath = @"Docs\same.txt",
                ChangeType = RestoreChangeType.Identical,
                TargetSizeBytes = 1024,
                SnapshotSizeBytes = 1024
            };
            Assert.Equal("=", sameItem.StatusGlyph);
            Assert.Equal("Δ0 B", sameItem.SizeDeltaLabel);
        }

        [Fact]
        public void TS43_BuildSnapshotTreeDiff_ComputesHierarchyRollupAndBlocksTraversal()
        {
            var baseTime = new DateTime(2026, 12, 24, 3, 0, 0, DateTimeKind.Utc);
            var diff = RoboTimeMachineRestoreService.BuildSnapshotTreeDiff(
                "2026-12-23_030000",
                new[]
                {
                    new SnapshotFileEntryInfo { RelativePath = @"Docs\report.pdf", SizeBytes = 1024, LastWriteTimeUtc = baseTime },
                    new SnapshotFileEntryInfo { RelativePath = @"Old\legacy.txt", SizeBytes = 512, LastWriteTimeUtc = baseTime },
                    new SnapshotFileEntryInfo { RelativePath = @"Same\keep.json", SizeBytes = 256, LastWriteTimeUtc = baseTime }
                },
                "2026-12-24_030000",
                new[]
                {
                    new SnapshotFileEntryInfo { RelativePath = @"Docs\report.pdf", SizeBytes = 3072, LastWriteTimeUtc = baseTime.AddHours(1) },
                    new SnapshotFileEntryInfo { RelativePath = @"NewDir\added.md", SizeBytes = 1024, LastWriteTimeUtc = baseTime.AddHours(1) },
                    new SnapshotFileEntryInfo { RelativePath = @"Same\keep.json", SizeBytes = 256, LastWriteTimeUtc = baseTime.AddSeconds(1) },
                    new SnapshotFileEntryInfo { RelativePath = @"..\escape.txt", SizeBytes = 999, LastWriteTimeUtc = baseTime }
                });

            Assert.Equal(1, diff.AddedFiles);
            Assert.Equal(1, diff.RemovedFiles);
            Assert.Equal(1, diff.ModifiedFiles);
            Assert.Equal(1, diff.UnchangedFiles);
            Assert.Equal(2560, diff.TotalBytesDelta);
            Assert.DoesNotContain(diff.Rows, r => r.RelativePath.Contains("escape.txt"));

            var docsDir = diff.Rows.First(r => r.Key == "dir:docs");
            Assert.Equal(SnapshotTreeDiffStatus.Modified, docsDir.Status);
            Assert.Equal("+2.0 KB", docsDir.DeltaLabel);
            Assert.Equal(1, docsDir.ChildChangedCount);

            var oldDir = diff.Rows.First(r => r.Key == "dir:old");
            Assert.Equal(SnapshotTreeDiffStatus.Removed, oldDir.Status);
            Assert.Equal("—", oldDir.RightDisplay);
        }

        [Fact]
        public async Task TS44_CompareSnapshotFoldersAsync_ComparesRealTempDirectories()
        {
            string tempRoot = Path.Combine(Path.GetTempPath(), $"rbs_treediff_{Guid.NewGuid():N}");
            string leftDir = Path.Combine(tempRoot, "2026-12-23_030000");
            string rightDir = Path.Combine(tempRoot, "2026-12-24_030000");
            try
            {
                Directory.CreateDirectory(Path.Combine(leftDir, "Sub"));
                Directory.CreateDirectory(Path.Combine(rightDir, "Sub"));
                File.WriteAllText(Path.Combine(leftDir, "Sub", "data.txt"), "V1");
                File.WriteAllText(Path.Combine(rightDir, "Sub", "data.txt"), "V2_LONGER");
                File.WriteAllText(Path.Combine(rightDir, "Sub", "extra.txt"), "NEW");

                var res = await RoboTimeMachineRestoreService.CompareSnapshotFoldersAsync(leftDir, rightDir);
                Assert.Equal(1, res.AddedFiles);
                Assert.Equal(1, res.ModifiedFiles);
                Assert.Equal(0, res.RemovedFiles);
                Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("ko", "restore.compare_title")));
                Assert.False(string.IsNullOrWhiteSpace(LocalizationService.Translate("en", "restore.compare_swap")));
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                    Directory.Delete(tempRoot, recursive: true);
            }
        }
    }
}
