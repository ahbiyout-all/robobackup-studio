using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class ProfileQueueAndLocalizationTests
    {
        [Fact]
        public void TS24_MoveProfile_ReordersAndGuardsBounds()
        {
            var list = new List<string> { "A", "B", "C" };
            Assert.False(RoboProfileQueueService.MoveProfile(list, 0, -1));
            Assert.False(RoboProfileQueueService.MoveProfile(list, 2, 1));
            Assert.True(RoboProfileQueueService.MoveProfile(list, 0, 1));
            Assert.Equal(new[] { "B", "A", "C" }, list);
        }

        [Fact]
        public void TS25_ExportToJson_StripsPlaintextPasswords()
        {
            var item = new BackupProfileItem
            {
                Id = "nas-1",
                Name = "NAS Nightly",
                TargetPath = @"\\192.168.1.50\Backup",
                NasAuth = new BackupProfileNasAuth
                {
                    IsNasDetected = true,
                    Server = "192.168.1.50",
                    SharePath = @"\\192.168.1.50\Backup",
                    Username = "backup_svc",
                    Password = "PLAIN_SECRET_VALUE!",
                    AuthMode = "cmdkey"
                }
            };

            string json = RoboProfileQueueService.ExportToJson(new[] { item }, "v2.28.5");
            Assert.DoesNotContain("PLAIN_SECRET_VALUE!", json);

            using var doc = JsonDocument.Parse(json);
            Assert.Equal("v2.28.5", doc.RootElement.GetProperty("appVersion").GetString());
            var exportedPw = doc.RootElement.GetProperty("profiles")[0]
                .GetProperty("nasAuth").GetProperty("password").GetString();
            Assert.Equal(string.Empty, exportedPw);
        }

        [Fact]
        public void TS26_TS27_TryImportFromJson_ValidatesAndResolvesCollisions()
        {
            Assert.False(RoboProfileQueueService.TryImportFromJson("", null, true, out _, out _));
            Assert.False(RoboProfileQueueService.TryImportFromJson("{invalid", null, true, out _, out _));
            Assert.False(RoboProfileQueueService.TryImportFromJson("{\"profiles\":[{\"name\":\"a\0b\"}]}", null, true, out _, out _));

            string raw = """
            {
              "schemaVersion": 1,
              "profiles": [
                {
                  "id": "job-1",
                  "name": "Merged NAS",
                  "sourcePath": "C:\\Work",
                  "targetPath": "\\\\nas\\share",
                  "nasAuth": {
                    "server": "nas",
                    "username": "svc",
                    "password": "MUST_BE_STRIPPED",
                    "authMode": "net_use"
                  }
                }
              ]
            }
            """;

            bool ok = RoboProfileQueueService.TryImportFromJson(raw, new[] { "job-1" }, mergeMode: true, out var imported, out var err);
            Assert.True(ok, err);
            Assert.Single(imported);
            Assert.NotEqual("job-1", imported[0].Id);
            Assert.Equal(string.Empty, imported[0].NasAuth.Password);
            Assert.Equal("net_use", imported[0].NasAuth.AuthMode);
        }

        [Fact]
        public async Task TS28_ExecuteSequentialQueueAsync_ContinueOnErrorAndSummary()
        {
            var profiles = new[]
            {
                new BackupProfileItem { Id = "p1", Name = "Job 1" },
                new BackupProfileItem { Id = "p2", Name = "Job 2 (Fail)" },
                new BackupProfileItem { Id = "p3", Name = "Job 3 (Throw)" },
                new BackupProfileItem { Id = "p4", Name = "Job 4 (OK)" }
            };

            var summary = await RoboProfileQueueService.ExecuteSequentialQueueAsync(
                profiles,
                (p, _) =>
                {
                    if (p.Id == "p2")
                        return Task.FromResult(new QueueItemResult { Status = QueueJobStatus.Failed, ExitCode = 16, ErrorMessage = "Access denied" });
                    if (p.Id == "p3")
                        throw new InvalidOperationException("Network lost");
                    return Task.FromResult(new QueueItemResult { Status = QueueJobStatus.Success, ExitCode = 1, CopiedFiles = 5 });
                },
                continueOnError: true);

            Assert.Equal(4, summary.Total);
            Assert.Equal(2, summary.Succeeded);
            Assert.Equal(2, summary.Failed);
            Assert.Equal(0, summary.Skipped);
            Assert.Equal("Access denied", summary.Results[1].ErrorMessage);
            Assert.Equal("Network lost", summary.Results[2].ErrorMessage);
            Assert.Equal(QueueJobStatus.Success, summary.Results[3].Status);
        }

        [Fact]
        public async Task TS29_ExecuteSequentialQueueAsync_StopsWhenContinueOnErrorFalse()
        {
            var profiles = new[]
            {
                new BackupProfileItem { Id = "p1", Name = "Job 1" },
                new BackupProfileItem { Id = "p2", Name = "Job 2 (Fail)" },
                new BackupProfileItem { Id = "p3", Name = "Job 3 (Skipped)" }
            };

            var summary = await RoboProfileQueueService.ExecuteSequentialQueueAsync(
                profiles,
                (p, _) => Task.FromResult(new QueueItemResult
                {
                    Status = p.Id == "p2" ? QueueJobStatus.Failed : QueueJobStatus.Success,
                    ExitCode = p.Id == "p2" ? 16 : 1
                }),
                continueOnError: false);

            Assert.Equal(1, summary.Succeeded);
            Assert.Equal(1, summary.Failed);
            Assert.Equal(1, summary.Skipped);
            Assert.Equal(QueueJobStatus.Skipped, summary.Results[2].Status);
        }

        [Fact]
        public void TS30_LocalizationService_SupportsKoreanAndEnglish()
        {
            Assert.Equal("en", LocalizationService.NormalizeLanguage("en-US"));
            Assert.Equal("ko", LocalizationService.NormalizeLanguage("ko-KR"));
            Assert.Equal("ko", LocalizationService.NormalizeLanguage(null));

            Assert.NotEqual(
                LocalizationService.Translate("ko", "profile.panel_title"),
                LocalizationService.Translate("en", "profile.panel_title"));
            Assert.Contains("Queue", LocalizationService.Translate("en", "profile.run_queue"));
            Assert.Contains("Stop", LocalizationService.Translate("en", "queue.stop"));
            Assert.Contains("Live Sync", LocalizationService.Translate("en", "tab.runner"));
            Assert.Contains("Snapshots & Cleanup", LocalizationService.Translate("en", "tab.cleanup"));
        }

        [Fact]
        public void TS31_RoboProfileQueueService_NormalizesInvalidClockTimeAndFrequency()
        {
            Assert.Equal("03:00", RoboProfileQueueService.NormalizeDailyTime("99:99"));
            Assert.Equal("03:00", RoboProfileQueueService.NormalizeDailyTime("24:00"));
            Assert.Equal("23:59", RoboProfileQueueService.NormalizeDailyTime("23:59"));
            Assert.Equal("daily", RoboProfileQueueService.NormalizeScheduleFrequency("every_century"));
            Assert.Equal("weekly", RoboProfileQueueService.NormalizeScheduleFrequency("WEEKLY"));
        }
    }
}
