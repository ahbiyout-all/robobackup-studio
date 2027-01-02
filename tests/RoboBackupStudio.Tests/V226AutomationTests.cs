using System;
using System.IO;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class V226AutomationTests
    {
        [Fact]
        public void GlobalAutomationPolicy_SaveLoad_Clamp_AndCorruptBackup_Work()
        {
            string tempFile = Path.Combine(Path.GetTempPath(), $"rbs_v226_policy_{Guid.NewGuid():N}.json");
            try
            {
                var policy = new GlobalAutomationPolicy
                {
                    UseHeadlessCliDefault = true,
                    CliVerifyHash = true,
                    AutoVerifyHashAfterBackup = true,
                    VerifySampleCount = 75,
                    AutoRetryFailedFilesAfterBackup = true,
                    MaxAutoRetryRounds = 99,
                    RetentionMinKeepLatest = 0,
                    RetentionKeepDaily = -5,
                    RetentionMaxSnapshots = 99999
                };

                Assert.True(GlobalAutomationPolicyService.Save(policy, out string err, tempFile));
                Assert.True(string.IsNullOrEmpty(err));

                var loaded = GlobalAutomationPolicyService.Load(tempFile);
                Assert.True(loaded.UseHeadlessCliDefault);
                Assert.True(loaded.AutoVerifyHashAfterBackup);
                Assert.Equal(75, loaded.VerifySampleCount);
                Assert.Equal(2, loaded.MaxAutoRetryRounds);
                Assert.Equal(1, loaded.RetentionMinKeepLatest);
                Assert.Equal(0, loaded.RetentionKeepDaily);
                Assert.Equal(1000, loaded.RetentionMaxSnapshots);

                var retention = loaded.ToRetentionPolicyConfig();
                Assert.Equal(1, retention.MinKeepLatest);
                Assert.Equal(1000, retention.MaxSnapshots);

                // Corrupt JSON should safely recover to defaults and create a .corrupt_* backup
                File.WriteAllText(tempFile, "{ invalid json");
                var recovered = GlobalAutomationPolicyService.Load(tempFile);
                Assert.True(recovered.UseHeadlessCliDefault);
                Assert.Equal(1, recovered.MaxAutoRetryRounds);
                string dir = Path.GetDirectoryName(tempFile)!;
                string prefix = Path.GetFileName(tempFile) + ".corrupt_";
                Assert.NotEmpty(Directory.GetFiles(dir, prefix + "*"));
            }
            finally
            {
                try
                {
                    string dir = Path.GetDirectoryName(tempFile)!;
                    string name = Path.GetFileName(tempFile);
                    foreach (var f in Directory.GetFiles(dir, name + "*"))
                    {
                        File.Delete(f);
                    }
                }
                catch { }
            }
        }

        [Fact]
        public void BuildScheduledTaskAction_DefaultsToCli_AndFallsBackToBat()
        {
            string exe = @"C:\Apps\RoboBackupStudio.exe";
            string bat = @"C:\Tasks\Daily.bat";

            var policyCli = new GlobalAutomationPolicy
            {
                UseHeadlessCliDefault = true,
                CliVerifyHash = true
            };

            string cliCmd = RoboHeadlessCliRunner.BuildScheduledTaskAction(
                exe,
                "Daily Backup",
                bat,
                policyCli,
                out bool usedFallbackCli,
                requireFileExists: false);
            Assert.False(usedFallbackCli);
            Assert.Contains("--run-profile \"Daily Backup\"", cliCmd);
            Assert.Contains("--verify-hash", cliCmd);

            string missingExeCmd = RoboHeadlessCliRunner.BuildScheduledTaskAction(
                Path.Combine(Path.GetTempPath(), $"missing_{Guid.NewGuid():N}.exe"),
                "Daily Backup",
                bat,
                policyCli,
                out bool usedFallbackMissing,
                requireFileExists: true);
            Assert.True(usedFallbackMissing);
            Assert.Equal($"\"{bat}\"", missingExeCmd);

            var policyBat = new GlobalAutomationPolicy { UseHeadlessCliDefault = false };
            string disabledCmd = RoboHeadlessCliRunner.BuildScheduledTaskAction(
                exe,
                "Daily Backup",
                bat,
                policyBat,
                out bool usedFallbackDisabled,
                requireFileExists: false);
            Assert.True(usedFallbackDisabled);
            Assert.Equal($"\"{bat}\"", disabledCmd);
        }

        [Fact]
        public void BuildTargetedRetryCommands_FiltersUnsafePaths_AndDeduplicates()
        {
            string srcRoot = Path.Combine(Path.GetTempPath(), $"rbs_v226_src_{Guid.NewGuid():N}");
            string dstRoot = Path.Combine(Path.GetTempPath(), $"rbs_v226_dst_{Guid.NewGuid():N}");

            var inputs = new[]
            {
                Path.Combine(srcRoot, "docs", "report.pdf"),
                Path.Combine(srcRoot, "docs", "report.pdf").ToUpperInvariant(),
                @"sub\data.bin",
                @"..\escape.txt",
                "bad\nname.txt",
                Path.Combine(Path.GetTempPath(), "other_root", "secret.txt")
            };

            var cmds = FailedFileRetryService.BuildTargetedRetryCommands(
                srcRoot,
                dstRoot,
                inputs,
                retryCount: 1,
                waitSeconds: 2,
                useFft: true);

            Assert.Equal(2, cmds.Count);
            Assert.Contains("\"report.pdf\" /R:1 /W:2 /NP /FFT", cmds[0].Arguments);
            Assert.Contains("\"data.bin\" /R:1 /W:2 /NP /FFT", cmds[1].Arguments);
        }

        [Fact]
        public void ExecuteBoundedRetry_ZeroRounds_ReturnsDisabledSummary()
        {
            var res = FailedFileRetryService.ExecuteBoundedRetry(
                @"C:\NonExistentSrc",
                @"C:\NonExistentDst",
                new[] { "a.txt" },
                maxRounds: 0);
            Assert.Equal(0, res.RoundsExecuted);
            Assert.Equal(0, res.AttemptedFiles);
            Assert.Contains("비활성화", res.SummaryMessage);
        }

        [Fact]
        public void SplitFilterPatterns_And_VerifyBackupIntegrity_RespectExclusions()
        {
            var spaceTokens = RobocopyCommandBuilder.SplitFilterPatterns("$RECYCLE.BIN \"System Volume Information\"");
            Assert.Equal(new[] { "$RECYCLE.BIN", "System Volume Information" }, spaceTokens);

            var commaTokens = RobocopyCommandBuilder.SplitFilterPatterns("*.tmp, My Folder; thumbs.db");
            Assert.Equal(new[] { "*.tmp", "My Folder", "thumbs.db" }, commaTokens);

            string src = Path.Combine(Path.GetTempPath(), $"rbs_v2261_src_{Guid.NewGuid():N}");
            string dst = Path.Combine(Path.GetTempPath(), $"rbs_v2261_dst_{Guid.NewGuid():N}");
            try
            {
                Directory.CreateDirectory(Path.Combine(src, "keep"));
                Directory.CreateDirectory(Path.Combine(src, "node_modules"));
                Directory.CreateDirectory(Path.Combine(dst, "keep"));

                File.WriteAllText(Path.Combine(src, "keep", "ok.txt"), "hello-v2261");
                File.WriteAllText(Path.Combine(dst, "keep", "ok.txt"), "hello-v2261");
                File.WriteAllText(Path.Combine(src, "temp.tmp"), "ignored");
                File.WriteAllText(Path.Combine(src, "node_modules", "pkg.js"), "ignored-dir");

                var verify = BackupIntegrityService.VerifyBackupIntegrity(
                    src,
                    dst,
                    maxSampleFiles: 0,
                    excludedFiles: "*.tmp *.bak",
                    excludedDirs: "node_modules");
                Assert.True(verify.Passed);
                Assert.Equal(1, verify.CheckedFiles);
                Assert.Equal(1, verify.MatchedFiles);
                Assert.Equal(1, verify.SkippedExcludedFiles);
                Assert.Equal(1, verify.SkippedExcludedDirs);
            }
            finally
            {
                try { if (Directory.Exists(src)) Directory.Delete(src, true); } catch { }
                try { if (Directory.Exists(dst)) Directory.Delete(dst, true); } catch { }
            }
        }

        [Fact]
        public void AnalyzeFailedLogs_DetectsDirectoryAndKoreanErrors_PreventsFalseRecovery()
        {
            var lines = new[]
            {
                @"2026/12/31 03:00:01 오류 32 (0x00000020) 파일 복사 D:\Src\한글.docx",
                @"2026/12/31 03:00:02 ERROR 5 (0x00000005) Scanning Directory D:\Src\SystemLocked"
            };
            var analysis = BackupIntegrityService.AnalyzeFailedLogs(lines);
            Assert.Equal(2, analysis.ErrorLineCount);
            Assert.Single(analysis.FilePaths);
            Assert.True(analysis.HasDirectoryError);
            Assert.False(analysis.AllErrorsRetryable);
        }

        [Fact]
        public void BackupHistorySummary_ExcludesDryRunFromSuccessRate()
        {
            var summary = BackupHistoryService.ComputeSummary(new[]
            {
                new BackupHistoryEntry { IsDryRun = false, Success = true, TimestampUtc = "2026-12-31T01:00:00Z" },
                new BackupHistoryEntry { IsDryRun = false, Success = false, TimestampUtc = "2026-12-31T02:00:00Z" },
                new BackupHistoryEntry { IsDryRun = true, Success = true, TimestampUtc = "2026-12-31T03:00:00Z" }
            });
            Assert.Equal(3, summary.TotalRuns);
            Assert.Equal(1, summary.SuccessRuns);
            Assert.Equal(1, summary.FailedRuns);
            Assert.Equal(50.0, summary.SuccessRatePercent);
        }
    }
}
