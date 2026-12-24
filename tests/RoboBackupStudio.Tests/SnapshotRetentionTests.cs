using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class SnapshotRetentionTests
    {
        private const long Mb = 1024L * 1024L;

        [Fact]
        public void TS45_GfsRetentionBuckets_ProtectLatestAndUnrecognized()
        {
            var candidates = new List<SnapshotRetentionCandidate>
            {
                new SnapshotRetentionCandidate { Name = "2026-12-24_180000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-24_120000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-24_060000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-23_120000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-16_120000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-11-20_120000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-10-10_120000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "manual_archive_keep", SizeBytes = 5 * Mb, FileCount = 3 }
            };

            var normalized = RoboSnapshotRetentionService.NormalizePolicy(new RetentionPolicyConfig { MinKeepLatest = 0 });
            Assert.Equal(1, normalized.MinKeepLatest);

            var plan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\Backups\Snapshots", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 2,
                KeepWeekly = 2,
                KeepMonthly = 2,
                MaxTotalSizeMb = 0
            });

            Assert.True(plan.IsRepoValid);
            Assert.Equal(8, plan.TotalSnapshots);

            var byName = plan.Decisions.ToDictionary(d => d.Name);
            Assert.False(byName["2026-12-24_180000"].IsPrune);
            Assert.True(byName["2026-12-24_180000"].IsProtected);
            Assert.False(byName["2026-12-24_120000"].IsPrune);
            Assert.True(byName["2026-12-24_120000"].IsProtected);
            Assert.True(byName["2026-12-24_060000"].IsPrune);
            Assert.Contains("expired_gfs", byName["2026-12-24_060000"].Reasons);
            Assert.False(byName["2026-12-23_120000"].IsPrune);
            Assert.False(byName["2026-12-16_120000"].IsPrune);
            Assert.False(byName["2026-11-20_120000"].IsPrune);
            Assert.True(byName["2026-10-10_120000"].IsPrune);
            Assert.False(byName["manual_archive_keep"].IsPrune);
            Assert.True(byName["manual_archive_keep"].IsProtected);
            Assert.Contains("unrecognized_name", byName["manual_archive_keep"].Reasons);

            Assert.Equal(6, plan.KeepCount);
            Assert.Equal(2, plan.PruneCount);
            Assert.Equal(20 * Mb, plan.ReclaimableBytes);
        }

        [Fact]
        public void TS46_SizeBudgetAndRepoPathValidation_EnforceSafetyBoundaries()
        {
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(string.Empty, out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"D:\", out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"D:\Backups\..\Windows", out _));
            Assert.True(RoboSnapshotRetentionService.ValidateRepoPath(@"D:\Backups\Repo\", out _));

            var candidates = new List<SnapshotRetentionCandidate>
            {
                new SnapshotRetentionCandidate { Name = "2026-12-24_120000", SizeBytes = 40 * Mb, FileCount = 1 },
                new SnapshotRetentionCandidate { Name = "2026-12-23_120000", SizeBytes = 40 * Mb, FileCount = 1 },
                new SnapshotRetentionCandidate { Name = "2026-12-22_120000", SizeBytes = 30 * Mb, FileCount = 1 },
                new SnapshotRetentionCandidate { Name = "2026-12-21_120000", SizeBytes = 30 * Mb, FileCount = 1 }
            };

            var plan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\Backups\Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 10,
                KeepWeekly = 4,
                KeepMonthly = 6,
                MaxTotalSizeMb = 50
            });

            var byName = plan.Decisions.ToDictionary(d => d.Name);
            Assert.False(byName["2026-12-24_120000"].IsPrune);
            Assert.False(byName["2026-12-23_120000"].IsPrune);
            Assert.True(byName["2026-12-22_120000"].IsPrune);
            Assert.Contains("size_budget_exceeded", byName["2026-12-22_120000"].Reasons);
            Assert.True(byName["2026-12-21_120000"].IsPrune);
            Assert.Equal(60 * Mb, plan.ReclaimableBytes);
        }

        [Fact]
        public async Task TS47_ExecutePrune_RequiresConfirmationAndExportsFormulaSafeReports()
        {
            string tempRepo = Path.Combine(Path.GetTempPath(), "rbs_retention_test_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempRepo);
            try
            {
                string s1 = Path.Combine(tempRepo, "2026-12-24_180000");
                string s2 = Path.Combine(tempRepo, "2026-12-24_120000");
                string sOld = Path.Combine(tempRepo, "2026-12-24_060000");
                string sCustom = Path.Combine(tempRepo, "=formula_folder");
                foreach (var dir in new[] { s1, s2, sOld, sCustom })
                {
                    Directory.CreateDirectory(dir);
                    File.WriteAllText(Path.Combine(dir, "sample.txt"), "hello");
                }

                var plan = await RoboSnapshotRetentionService.PreviewRepositoryRetentionAsync(tempRepo, new RetentionPolicyConfig
                {
                    MinKeepLatest = 2,
                    KeepDaily = 1,
                    KeepWeekly = 1,
                    KeepMonthly = 1
                });

                Assert.Equal(1, plan.PruneCount);

                // Unconfirmed execution MUST be blocked
                var blocked = await RoboSnapshotRetentionService.ExecutePruneAsync(plan, userConfirmed: false);
                Assert.Equal(0, blocked.DeletedCount);
                Assert.True(blocked.FailedCount > 0);
                Assert.True(Directory.Exists(sOld));

                // Reports neutralize CSV formula injection and match JSON schema/version
                string csv = RoboSnapshotRetentionService.ExportReportToCsv(plan);
                Assert.Contains("'=formula_folder", csv);
                Assert.Equal("'=SUM(A1)", RoboSnapshotRetentionService.SanitizeCsvCell("=SUM(A1)"));

                string json = RoboSnapshotRetentionService.ExportReportToJson(plan);
                using var doc = JsonDocument.Parse(json);
                Assert.Equal("robobackup-retention-report", doc.RootElement.GetProperty("schema").GetString());
                Assert.Equal("v2.23.4", doc.RootElement.GetProperty("version").GetString());

                // Confirmed execution deletes ONLY expired unprotected snapshot
                var executed = await RoboSnapshotRetentionService.ExecutePruneAsync(plan, userConfirmed: true);
                Assert.Equal(1, executed.DeletedCount);
                Assert.Equal(0, executed.FailedCount);
                Assert.False(Directory.Exists(sOld));
                Assert.True(Directory.Exists(s1));
                Assert.True(Directory.Exists(s2));
                Assert.True(Directory.Exists(sCustom));
            }
            finally
            {
                if (Directory.Exists(tempRepo))
                    Directory.Delete(tempRepo, recursive: true);
            }
        }

        [Fact]
        public void TS48_LocalizationKeys_RetentionLabelsPresentInKoAndEn()
        {
            string[] keys =
            {
                "retention.title",
                "retention.preview_btn",
                "retention.execute_btn",
                "retention.confirm_label",
                "retention.export_csv",
                "retention.export_json"
            };

            foreach (var key in keys)
            {
                string ko = LocalizationService.Translate("ko", key);
                string en = LocalizationService.Translate("en", key);
                Assert.False(string.IsNullOrWhiteSpace(ko));
                Assert.False(string.IsNullOrWhiteSpace(en));
                Assert.NotEqual(key, ko);
                Assert.NotEqual(key, en);
            }
        }

        [Fact]
        public void TS49_AuditHardening_BlocksUncAndSystemRoots_SortsTimestampsFirst_AndNotifiesRestoreItemToggle()
        {
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"\\", out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"\\nas-server", out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"C:\Windows", out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"C:\Windows\System32\drivers", out _));
            Assert.False(RoboSnapshotRetentionService.ValidateRepoPath(@"C:\Program Files", out _));
            Assert.True(RoboSnapshotRetentionService.ValidateRepoPath(@"\\nas-server\Backups\Snapshots", out _));

            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2026-02-31_120000"));
            Assert.Null(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2025-02-29_090000"));
            Assert.NotNull(RoboTimeMachineRestoreService.ParseSnapshotTimestamp("2024-02-29_090000"));

            string tempRepo = Path.Combine(Path.GetTempPath(), "rbs_order_test_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempRepo);
            try
            {
                Directory.CreateDirectory(Path.Combine(tempRepo, "zzz_manual_keep"));
                Directory.CreateDirectory(Path.Combine(tempRepo, "2026-12-20_010000"));
                Directory.CreateDirectory(Path.Combine(tempRepo, "2026-12-24_010000"));

                var ordered = RoboTimeMachineRestoreService.ListSnapshotsDescending(tempRepo);
                Assert.Equal(new[] { "2026-12-24_010000", "2026-12-20_010000", "zzz_manual_keep" }, ordered);
            }
            finally
            {
                if (Directory.Exists(tempRepo))
                    Directory.Delete(tempRepo, recursive: true);
            }

            var planItem = new RestorePlanItem { RelativePath = "docs/readme.txt", IsSelected = true };
            string? changedProperty = null;
            planItem.PropertyChanged += (_, args) => changedProperty = args.PropertyName;
            planItem.IsSelected = false;
            Assert.Equal(nameof(RestorePlanItem.IsSelected), changedProperty);
        }

        [Fact]
        public void TS50_LocalizationKeys_RetentionFieldLabelsPresentInKoAndEn()
        {
            string[] auditKeys =
            {
                "retention.subtitle",
                "retention.min_latest",
                "retention.keep_daily",
                "retention.keep_weekly",
                "retention.keep_monthly",
                "retention.max_size_mb"
            };

            foreach (var key in auditKeys)
            {
                string ko = LocalizationService.Translate("ko", key);
                string en = LocalizationService.Translate("en", key);
                Assert.False(string.IsNullOrWhiteSpace(ko));
                Assert.False(string.IsNullOrWhiteSpace(en));
                Assert.NotEqual(key, ko);
                Assert.NotEqual(key, en);
            }
        }

        [Fact]
        public void TS51_FilterDecisions_FiltersPruneKeepProtectedAndSearchQuery()
        {
            var candidates = new List<SnapshotRetentionCandidate>
            {
                new SnapshotRetentionCandidate { Name = "2026-12-24_180000", SizeBytes = 10 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-24_060000", SizeBytes = 10 * Mb, FileCount = 9 },
                new SnapshotRetentionCandidate { Name = "2026-10-10_030000", SizeBytes = 10 * Mb, FileCount = 8 },
                new SnapshotRetentionCandidate { Name = "manual_archive_golden", SizeBytes = 5 * Mb, FileCount = 3 }
            };

            var plan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\TimeMachine_Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 1,
                KeepDaily = 1,
                KeepWeekly = 1,
                KeepMonthly = 1
            });

            Assert.Equal(plan.TotalSnapshots, RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "all").Count);
            Assert.Equal(plan.PruneCount, RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "prune").Count);
            Assert.Equal(plan.KeepCount, RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "keep").Count);
            Assert.All(RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "prune"), d => Assert.True(d.IsPrune));
            Assert.All(RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "protected"), d => Assert.True(d.IsProtected));

            var searchHits = RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "protected", "manual_archive");
            Assert.Single(searchHits);
            Assert.Equal("manual_archive_golden", searchHits[0].Name);
        }

        [Fact]
        public void TS52_LocalizationKeys_RetentionModalKeysPresentInKoAndEn()
        {
            string[] modalKeys =
            {
                "retention.modal_badge",
                "retention.modal_title",
                "retention.modal_subtitle",
                "retention.modal_filter_all",
                "retention.modal_filter_prune",
                "retention.modal_filter_keep",
                "retention.modal_filter_protected",
                "retention.modal_search_placeholder",
                "retention.modal_cancel_btn",
                "retention.modal_apply_btn",
                "retention.modal_empty_prune",
                "retention.modal_empty_filter",
                "retention.modal_open_btn",
                "retention.modal_load_repo",
                "retention.modal_sample_notice"
            };

            foreach (var key in modalKeys)
            {
                string ko = LocalizationService.Translate("ko", key);
                string en = LocalizationService.Translate("en", key);
                Assert.False(string.IsNullOrWhiteSpace(ko));
                Assert.False(string.IsNullOrWhiteSpace(en));
                Assert.NotEqual(key, ko);
                Assert.NotEqual(key, en);
            }
        }

        [Fact]
        public void TS53_MaxAgeDaysAndMaxSnapshots_EnforceLimitsWhileProtectingLatestAndManual()
        {
            var refTime = new DateTime(2026, 12, 24, 12, 0, 0);
            var candidates = new List<SnapshotRetentionCandidate>
            {
                new SnapshotRetentionCandidate { Name = "2026-12-24_100000", SizeBytes = 10 * Mb, FileCount = 5 },
                new SnapshotRetentionCandidate { Name = "2026-12-23_100000", SizeBytes = 10 * Mb, FileCount = 5 },
                new SnapshotRetentionCandidate { Name = "2026-12-20_100000", SizeBytes = 10 * Mb, FileCount = 5 },
                new SnapshotRetentionCandidate { Name = "2026-12-10_100000", SizeBytes = 10 * Mb, FileCount = 5 },
                new SnapshotRetentionCandidate { Name = "2026-10-01_100000", SizeBytes = 10 * Mb, FileCount = 5 },
                new SnapshotRetentionCandidate { Name = "manual_golden_backup", SizeBytes = 5 * Mb, FileCount = 2 }
            };

            var clamped = RoboSnapshotRetentionService.NormalizePolicy(new RetentionPolicyConfig { MaxSnapshots = 9999, MaxAgeDays = -5 });
            Assert.Equal(1000, clamped.MaxSnapshots);
            Assert.Equal(0, clamped.MaxAgeDays);

            var agePlan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\TimeMachine_Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 10,
                KeepWeekly = 10,
                KeepMonthly = 10,
                MaxAgeDays = 30
            }, refTime);
            var ageByName = agePlan.Decisions.ToDictionary(d => d.Name);
            Assert.True(ageByName["2026-10-01_100000"].IsPrune);
            Assert.Contains("max_age_exceeded", ageByName["2026-10-01_100000"].Reasons);
            Assert.Equal(84, ageByName["2026-10-01_100000"].AgeDays);
            Assert.False(ageByName["2026-12-10_100000"].IsPrune);
            Assert.False(ageByName["manual_golden_backup"].IsPrune);

            var countPlan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\TimeMachine_Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 10,
                KeepWeekly = 10,
                KeepMonthly = 10,
                MaxSnapshots = 4
            }, refTime);
            var countByName = countPlan.Decisions.ToDictionary(d => d.Name);
            Assert.Equal(4, countPlan.KeepCount);
            Assert.Equal(2, countPlan.PruneCount);
            Assert.False(countByName["2026-12-20_100000"].IsPrune);
            Assert.True(countByName["2026-12-10_100000"].IsPrune);
            Assert.Contains("max_count_exceeded", countByName["2026-12-10_100000"].Reasons);
            Assert.True(countByName["2026-10-01_100000"].IsPrune);
            Assert.False(countByName["manual_golden_backup"].IsPrune);

            var strictCountPlan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\TimeMachine_Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 10,
                KeepWeekly = 10,
                KeepMonthly = 10,
                MaxSnapshots = 1
            }, refTime);
            Assert.Equal(3, strictCountPlan.KeepCount);
            Assert.Equal(3, strictCountPlan.PruneCount);
        }

        [Fact]
        public void TS54_LocalizationKeys_RetentionSubPanelKeysPresentInKoAndEn()
        {
            string[] subPanelKeys =
            {
                "retention.max_snapshots",
                "retention.max_age_days",
                "retention.subpanel_badge",
                "retention.subpanel_title",
                "retention.subpanel_subtitle",
                "retention.subpanel_toggle_advanced",
                "retention.subpanel_reset_btn",
                "retention.subpanel_save_notice",
                "retention.subpanel_limit_unlimited",
                "retention.subpanel_count_summary",
                "retention.subpanel_protected_note"
            };

            foreach (var key in subPanelKeys)
            {
                string ko = LocalizationService.Translate("ko", key);
                string en = LocalizationService.Translate("en", key);
                Assert.False(string.IsNullOrWhiteSpace(ko));
                Assert.False(string.IsNullOrWhiteSpace(en));
                Assert.NotEqual(key, ko);
                Assert.NotEqual(key, en);
            }
        }

        [Fact]
        public void TS55_CombinedLimitsPrecedence_AndDisplayLabels_VerifyAgeCountBudgetAndEmptyFilters()
        {
            var refTime = new DateTime(2026, 12, 24, 12, 0, 0);
            var candidates = new List<SnapshotRetentionCandidate>
            {
                new SnapshotRetentionCandidate { Name = "2026-12-24_180000", SizeBytes = 40 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-24_060000", SizeBytes = 40 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-22_120000", SizeBytes = 30 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-12-18_120000", SizeBytes = 30 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "2026-11-01_120000", SizeBytes = 30 * Mb, FileCount = 10 },
                new SnapshotRetentionCandidate { Name = "manual_golden_archive", SizeBytes = 25 * Mb, FileCount = 5 }
            };

            var plan = RoboSnapshotRetentionService.EvaluatePlan(@"D:\TimeMachine_Repo", candidates, new RetentionPolicyConfig
            {
                MinKeepLatest = 2,
                KeepDaily = 10,
                KeepWeekly = 10,
                KeepMonthly = 10,
                MaxSnapshots = 4,
                MaxAgeDays = 30,
                MaxTotalSizeMb = 110
            }, refTime);

            var byName = plan.Decisions.ToDictionary(d => d.Name);
            Assert.Contains("max_age_exceeded", byName["2026-11-01_120000"].Reasons);
            Assert.Equal(53, byName["2026-11-01_120000"].AgeDays);
            Assert.Equal("53일 전", byName["2026-11-01_120000"].AgeDaysLabel);
            Assert.Equal("보존 일수 초과", byName["2026-11-01_120000"].ReasonsDisplay);
            Assert.Contains("max_count_exceeded", byName["2026-12-18_120000"].Reasons);
            Assert.Equal("최대 개수 초과", byName["2026-12-18_120000"].ReasonsDisplay);
            Assert.Contains("size_budget_exceeded", byName["2026-12-22_120000"].Reasons);
            Assert.False(byName["2026-12-24_180000"].IsPrune);
            Assert.False(byName["2026-12-24_060000"].IsPrune);
            Assert.False(byName["manual_golden_archive"].IsPrune);
            Assert.Equal(3, plan.KeepCount);
            Assert.Equal(3, plan.PruneCount);

            Assert.Empty(RoboSnapshotRetentionService.FilterDecisions(plan.Decisions, "prune", "no-such-snapshot"));

            using var doc = JsonDocument.Parse(RoboSnapshotRetentionService.ExportReportToJson(plan));
            Assert.Equal("v2.23.4", doc.RootElement.GetProperty("version").GetString());
        }
    }
}
