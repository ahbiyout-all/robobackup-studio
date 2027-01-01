using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class V225OperationsTests
    {
        [Fact]
        public void SnapshotFolderName_And_HeadlessCliBuilder_Work()
        {
            var local = new DateTime(2026, 12, 30, 8, 5, 9, DateTimeKind.Local);
            string formatted = RoboTimeMachineSnapshotCreator.FormatSnapshotFolderName(local.ToUniversalTime());
            Assert.Equal("20261230_080509", formatted);

            string cmd = RoboTimeMachineSnapshotCreator.BuildHeadlessCliCommand(
                @"C:\Apps\RoboBackupStudio.exe",
                profileName: "Daily \"Docs\"\nJob",
                createSnapshot: true,
                verifyHash: true,
                autoPrune: true,
                dryRun: true);
            Assert.Contains("--run-profile \"Daily DocsJob\"", cmd);
            Assert.Contains("--snapshot", cmd);
            Assert.Contains("--verify-hash", cmd);
            Assert.Contains("--prune", cmd);
            Assert.Contains("--dry-run", cmd);

            var parsed = RoboHeadlessCliRunner.ParseArgs(new[] { "--run-profile", "Work", "--snapshot", "--verify-hash", "--prune", "--dry-run" });
            Assert.True(parsed.IsCliMode);
            Assert.Equal("Work", parsed.ProfileName);
            Assert.True(parsed.CreateSnapshot);
            Assert.True(parsed.VerifyHash);
            Assert.True(parsed.AutoPrune);
            Assert.True(parsed.DryRun);
        }

        [Fact]
        public void ExtractFailedFiles_ParsesAndDeduplicates()
        {
            var lines = new[]
            {
                @"2026/12/30 03:00:01 ERROR 32 (0x00000020) Copying File D:\Source\locked.db",
                @"2026/12/30 03:00:02 ERROR: RETRY LIMIT EXCEEDED: \\NAS\Share\broken.zip",
                @"2026/12/30 03:00:03 ERROR 32 (0x00000020) Copying File d:\source\locked.db",
                @"2026/12/30 03:00:04 New File 1234 D:\Source\ok.txt"
            };
            var failed = BackupIntegrityService.ExtractFailedFilesFromLogs(lines);
            Assert.Equal(2, failed.Count);
            Assert.Contains(@"D:\Source\locked.db", failed);
            Assert.Contains(@"\\NAS\Share\broken.zip", failed);
        }

        [Fact]
        public void VerifyBackupIntegrity_DetectsMatchAndMismatch()
        {
            string tempRoot = Path.Combine(Path.GetTempPath(), $"rbs_v225_verify_{Guid.NewGuid():N}");
            string src = Path.Combine(tempRoot, "src");
            string dst = Path.Combine(tempRoot, "dst");
            Directory.CreateDirectory(src);
            Directory.CreateDirectory(dst);
            try
            {
                File.WriteAllText(Path.Combine(src, "a.txt"), "hello world");
                File.WriteAllText(Path.Combine(dst, "a.txt"), "hello world");

                var ok = BackupIntegrityService.VerifyBackupIntegrity(src, dst, maxSampleFiles: 10);
                Assert.True(ok.Passed);
                Assert.Equal(1, ok.MatchedFiles);

                File.WriteAllText(Path.Combine(dst, "a.txt"), "hello worlX");
                var bad = BackupIntegrityService.VerifyBackupIntegrity(src, dst, maxSampleFiles: 10);
                Assert.False(bad.Passed);
                Assert.Single(bad.Mismatches);
                Assert.Equal("hash_mismatch", bad.Mismatches[0].Reason);
            }
            finally
            {
                try { Directory.Delete(tempRoot, recursive: true); } catch { }
            }
        }

        [Fact]
        public void HistoryService_Persists_ComputesSummary_AndSanitizesCsv()
        {
            string tempFile = Path.Combine(Path.GetTempPath(), $"rbs_v225_hist_{Guid.NewGuid():N}.json");
            try
            {
                var entry = new BackupHistoryEntry
                {
                    ProfileName = "=CMD(\"calc\")",
                    SummaryMessage = "+ok",
                    ExitCode = 1,
                    Success = true,
                    BytesCopied = 2048
                };
                BackupHistoryService.AppendEntry(entry, out var err, tempFile);
                Assert.True(string.IsNullOrEmpty(err));

                var loaded = BackupHistoryService.LoadEntries(tempFile);
                Assert.Single(loaded);
                var summary = BackupHistoryService.ComputeSummary(loaded);
                Assert.Equal(1, summary.TotalRuns);
                Assert.Equal(1, summary.SuccessRuns);
                Assert.Equal(2048, summary.TotalBytesCopied);

                string csv = BackupHistoryService.ExportToCsv(loaded);
                Assert.StartsWith("\uFEFF", csv);
                Assert.Contains("'=CMD", csv);
                Assert.Contains("'+ok", csv);
            }
            finally
            {
                try { if (File.Exists(tempFile)) File.Delete(tempFile); } catch { }
            }
        }

        [Fact]
        public void LogRotation_ProtectsActiveFile_AndIgnoresOtherTxt()
        {
            string tempDir = Path.Combine(Path.GetTempPath(), $"rbs_v225_logs_{Guid.NewGuid():N}");
            Directory.CreateDirectory(tempDir);
            try
            {
                string keepOther = Path.Combine(tempDir, "notes.txt");
                string newest = Path.Combine(tempDir, "RoboBackup_Log_20261230_010000.txt");
                string older = Path.Combine(tempDir, "RoboBackup_Log_20261229_010000.txt");
                string activeOld = Path.Combine(tempDir, "RoboBackup_Report_20261228_010000.txt");

                File.WriteAllText(keepOther, "keep");
                File.WriteAllText(newest, new string('a', 100));
                File.WriteAllText(older, new string('b', 100));
                File.WriteAllText(activeOld, new string('c', 100));

                File.SetLastWriteTimeUtc(newest, DateTime.UtcNow.AddMinutes(-1));
                File.SetLastWriteTimeUtc(older, DateTime.UtcNow.AddMinutes(-10));
                File.SetLastWriteTimeUtc(activeOld, DateTime.UtcNow.AddMinutes(-20));

                var res = DiskSpaceAndLogService.RotateLogFiles(tempDir, maxFiles: 1, maxTotalSizeMb: 10, activeLogFilePath: activeOld);
                Assert.True(File.Exists(keepOther));
                Assert.True(File.Exists(newest));
                Assert.True(File.Exists(activeOld));
                Assert.False(File.Exists(older));
                Assert.Equal(1, res.DeletedFiles);
            }
            finally
            {
                try { Directory.Delete(tempDir, recursive: true); } catch { }
            }
        }
    }
}
