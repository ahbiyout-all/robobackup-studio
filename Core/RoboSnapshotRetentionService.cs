using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class RetentionPolicyConfig
    {
        public int MinKeepLatest { get; set; } = 2;
        public int KeepDaily { get; set; } = 7;
        public int KeepWeekly { get; set; } = 4;
        public int KeepMonthly { get; set; } = 6;
        public int MaxSnapshots { get; set; }
        public int MaxAgeDays { get; set; }
        public int MaxTotalSizeMb { get; set; }
    }

    public sealed class SnapshotRetentionCandidate
    {
        public string Name { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public int FileCount { get; set; }
    }

    public sealed class SnapshotRetentionDecision
    {
        public string Name { get; set; } = string.Empty;
        public DateTime? Timestamp { get; set; }
        public long SizeBytes { get; set; }
        public int FileCount { get; set; }
        public string Action { get; set; } = "keep";
        public List<string> Reasons { get; set; } = new List<string>();
        public string? BucketDay { get; set; }
        public string? BucketWeek { get; set; }
        public string? BucketMonth { get; set; }
        public int? AgeDays { get; set; }
        public bool IsProtected { get; set; }

        public bool IsPrune => string.Equals(Action, "prune", StringComparison.OrdinalIgnoreCase);
        public string SizeFormatted => RoboTimeMachineRestoreService.FormatBytes(SizeBytes);
        public string ReasonsSummary => string.Join(", ", Reasons);
        public string ReasonsDisplay => string.Join(" · ", Reasons.Select(FormatReasonLabel));
        public string AgeDaysLabel => AgeDays.HasValue ? $"{AgeDays.Value}일 전" : string.Empty;
        public string ActionLabel => IsPrune ? "삭제 예정" : "보존";
        public string BadgeBackgroundHex => IsPrune ? "#3b1420" : "#123426";
        public string BadgeForegroundHex => IsPrune ? "#fda4af" : "#6ee7b7";
        public string BadgeBorderHex => IsPrune ? "#f43f5e" : "#10b981";

        private static string FormatReasonLabel(string reason) => reason switch
        {
            "min_keep_latest" => "최소 최신 보호",
            "daily_bucket" => "일간 보존",
            "weekly_bucket" => "주간 보존",
            "monthly_bucket" => "월간 보존",
            "unrecognized_name" => "미인식 폴더 보호",
            "expired_gfs" => "GFS 만료",
            "max_age_exceeded" => "보존 일수 초과",
            "max_count_exceeded" => "최대 개수 초과",
            "size_budget_exceeded" => "용량 한도 초과",
            _ => reason
        };
    }

    public sealed class RetentionPlanSummary
    {
        public string RepoPath { get; set; } = string.Empty;
        public RetentionPolicyConfig Policy { get; set; } = new RetentionPolicyConfig();
        public bool IsRepoValid { get; set; }
        public string ValidationError { get; set; } = string.Empty;
        public int TotalSnapshots { get; set; }
        public int KeepCount { get; set; }
        public int PruneCount { get; set; }
        public long TotalBytes { get; set; }
        public long KeptBytes { get; set; }
        public long ReclaimableBytes { get; set; }
        public DateTime EvaluatedAtUtc { get; set; } = DateTime.UtcNow;
        public List<SnapshotRetentionDecision> Decisions { get; set; } = new List<SnapshotRetentionDecision>();
    }

    public sealed class RetentionPruneExecutionResult
    {
        public int DeletedCount { get; set; }
        public int FailedCount { get; set; }
        public long ReclaimedBytes { get; set; }
        public List<string> Errors { get; set; } = new List<string>();
    }

    /// <summary>
    /// [v2.26.0] 타임머신 스냅샷 보존 정책(GFS) & 안전 자동 정리 엔진
    /// 최소 보존 수(minKeepLatest >= 1), 미인식 폴더 보호, 드라이런 검증 후 명시적 확인 기반 삭제 및 CSV/JSON 리포트 내보내기를 지원합니다.
    /// </summary>
    public static class RoboSnapshotRetentionService
    {
        public static RetentionPolicyConfig NormalizePolicy(RetentionPolicyConfig? raw)
        {
            return new RetentionPolicyConfig
            {
                MinKeepLatest = Math.Clamp(raw?.MinKeepLatest ?? 2, 1, 50),
                KeepDaily = Math.Clamp(raw?.KeepDaily ?? 7, 0, 365),
                KeepWeekly = Math.Clamp(raw?.KeepWeekly ?? 4, 0, 104),
                KeepMonthly = Math.Clamp(raw?.KeepMonthly ?? 6, 0, 120),
                MaxSnapshots = Math.Clamp(raw?.MaxSnapshots ?? 0, 0, 1000),
                MaxAgeDays = Math.Clamp(raw?.MaxAgeDays ?? 0, 0, 3650),
                MaxTotalSizeMb = Math.Clamp(raw?.MaxTotalSizeMb ?? 0, 0, 10_000_000)
            };
        }

        public static bool ValidateRepoPath(string? repoPath, out string error)
        {
            error = string.Empty;
            if (string.IsNullOrWhiteSpace(repoPath) || repoPath.IndexOf('\0') >= 0)
            {
                error = "스냅샷 보관소 경로가 비어 있거나 올바르지 않습니다.";
                return false;
            }
            var norm = repoPath.Trim().Replace("\r", "").Replace("\n", "").Replace('/', '\\').TrimEnd('\\');
            if (string.IsNullOrEmpty(norm))
            {
                error = "스냅샷 보관소 경로가 비어 있거나 올바르지 않습니다.";
                return false;
            }
            if (Regex.IsMatch(norm, @"^[a-zA-Z]:$"))
            {
                error = "드라이브 루트 전체를 대상으로 한 정리(Prune)는 안전을 위해 차단됩니다.";
                return false;
            }
            if (norm == @"\\" || Regex.IsMatch(norm, @"^\\\\[^\\]+$"))
            {
                error = "공유 폴더가 지정되지 않은 UNC 서버 루트 경로는 안전을 위해 차단됩니다.";
                return false;
            }
            if (IsProtectedRetentionSystemDirectory(norm))
            {
                error = "Windows 시스템 또는 보호 디렉터리는 정리 대상으로 허용되지 않습니다.";
                return false;
            }
            if (norm.Split('\\').Any(seg => seg == ".."))
            {
                error = "상위 경로 이탈(..)이 포함된 보관소 경로는 허용되지 않습니다.";
                return false;
            }
            return true;
        }

        private static bool IsProtectedRetentionSystemDirectory(string normalizedPath)
        {
            string lower = normalizedPath.TrimEnd('\\', '/').ToLowerInvariant();
            var systemDirs = new[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                Environment.GetFolderPath(Environment.SpecialFolder.System),
                @"C:\Windows",
                @"C:\Program Files",
                @"C:\Program Files (x86)",
                @"C:\ProgramData",
                @"C:\Users",
                @"C:\System Volume Information",
                @"C:\$RECYCLE.BIN"
            };

            foreach (var dir in systemDirs)
            {
                if (string.IsNullOrWhiteSpace(dir)) continue;
                if (string.Equals(lower, dir.TrimEnd('\\', '/').ToLowerInvariant(), StringComparison.Ordinal))
                    return true;
            }

            return lower.StartsWith(@"c:\windows\system32", StringComparison.Ordinal)
                || lower.StartsWith(@"c:\windows\syswow64", StringComparison.Ordinal);
        }

        private static string GetIsoWeekKey(DateTime dt)
        {
            int week = ISOWeek.GetWeekOfYear(dt);
            int year = ISOWeek.GetYear(dt);
            return $"{year}-W{week:00}";
        }

        public static RetentionPlanSummary EvaluatePlan(
            string repoPath,
            IEnumerable<SnapshotRetentionCandidate> snapshots,
            RetentionPolicyConfig? rawPolicy = null,
            DateTime? referenceTime = null)
        {
            var policy = NormalizePolicy(rawPolicy);
            bool valid = ValidateRepoPath(repoPath, out var valError);
            DateTime refNow = referenceTime ?? DateTime.Now;

            var parsed = (snapshots ?? Array.Empty<SnapshotRetentionCandidate>())
                .Where(s => s != null && !string.IsNullOrWhiteSpace(s.Name))
                .Select(s =>
                {
                    string name = s.Name.Trim();
                    return new
                    {
                        Name = name,
                        Timestamp = RoboTimeMachineRestoreService.ParseSnapshotTimestamp(name),
                        SizeBytes = Math.Max(0, s.SizeBytes),
                        FileCount = Math.Max(0, s.FileCount)
                    };
                })
                .OrderByDescending(x => x.Timestamp.HasValue)
                .ThenByDescending(x => x.Timestamp ?? DateTime.MinValue)
                .ThenBy(x => x.Name, StringComparer.OrdinalIgnoreCase)
                .ToList();

            var dailyKept = new HashSet<string>(StringComparer.Ordinal);
            var weeklyKept = new HashSet<string>(StringComparer.Ordinal);
            var monthlyKept = new HashSet<string>(StringComparer.Ordinal);
            var decisions = new List<SnapshotRetentionDecision>();
            int validRank = 0;

            foreach (var item in parsed)
            {
                if (!item.Timestamp.HasValue)
                {
                    decisions.Add(new SnapshotRetentionDecision
                    {
                        Name = item.Name,
                        Timestamp = null,
                        SizeBytes = item.SizeBytes,
                        FileCount = item.FileCount,
                        Action = "keep",
                        Reasons = new List<string> { "unrecognized_name" },
                        AgeDays = null,
                        IsProtected = true
                    });
                    continue;
                }

                var dt = item.Timestamp.Value;
                string dayKey = dt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                string weekKey = GetIsoWeekKey(dt);
                string monthKey = dt.ToString("yyyy-MM", CultureInfo.InvariantCulture);
                var reasons = new List<string>();
                bool isProtected = false;

                if (validRank < policy.MinKeepLatest)
                {
                    reasons.Add("min_keep_latest");
                    isProtected = true;
                }
                validRank++;

                if (policy.KeepDaily > 0 && !dailyKept.Contains(dayKey) && dailyKept.Count < policy.KeepDaily)
                {
                    dailyKept.Add(dayKey);
                    reasons.Add("daily_bucket");
                }
                if (policy.KeepWeekly > 0 && !weeklyKept.Contains(weekKey) && weeklyKept.Count < policy.KeepWeekly)
                {
                    weeklyKept.Add(weekKey);
                    reasons.Add("weekly_bucket");
                }
                if (policy.KeepMonthly > 0 && !monthlyKept.Contains(monthKey) && monthlyKept.Count < policy.KeepMonthly)
                {
                    monthlyKept.Add(monthKey);
                    reasons.Add("monthly_bucket");
                }

                string action = reasons.Count > 0 ? "keep" : "prune";
                if (action == "prune")
                    reasons.Add("expired_gfs");

                TimeSpan ageSpan = refNow - dt;
                int ageDays = ageSpan <= TimeSpan.Zero ? 0 : (int)Math.Floor(ageSpan.TotalDays);

                decisions.Add(new SnapshotRetentionDecision
                {
                    Name = item.Name,
                    Timestamp = dt,
                    SizeBytes = item.SizeBytes,
                    FileCount = item.FileCount,
                    Action = action,
                    Reasons = reasons,
                    BucketDay = dayKey,
                    BucketWeek = weekKey,
                    BucketMonth = monthKey,
                    AgeDays = ageDays,
                    IsProtected = isProtected
                });
            }

            if (policy.MaxAgeDays > 0)
            {
                TimeSpan maxAge = TimeSpan.FromDays(policy.MaxAgeDays);
                foreach (var d in decisions)
                {
                    if (d.IsPrune || d.IsProtected || !d.Timestamp.HasValue) continue;
                    if (refNow - d.Timestamp.Value > maxAge)
                    {
                        d.Action = "prune";
                        d.Reasons = new List<string> { "max_age_exceeded" };
                    }
                }
            }

            if (policy.MaxSnapshots > 0)
            {
                int keptCount = decisions.Count(d => !d.IsPrune);
                for (int i = decisions.Count - 1; i >= 0 && keptCount > policy.MaxSnapshots; i--)
                {
                    var d = decisions[i];
                    if (d.IsPrune || d.IsProtected) continue;
                    d.Action = "prune";
                    d.Reasons = new List<string> { "max_count_exceeded" };
                    keptCount--;
                }
            }

            if (policy.MaxTotalSizeMb > 0)
            {
                long budgetBytes = (long)policy.MaxTotalSizeMb * 1024L * 1024L;
                long keptSum = decisions.Where(d => !d.IsPrune).Sum(d => d.SizeBytes);
                for (int i = decisions.Count - 1; i >= 0 && keptSum > budgetBytes; i--)
                {
                    var d = decisions[i];
                    if (d.IsPrune || d.IsProtected) continue;
                    d.Action = "prune";
                    d.Reasons = new List<string> { "size_budget_exceeded" };
                    keptSum -= d.SizeBytes;
                }
            }

            var summary = new RetentionPlanSummary
            {
                RepoPath = (repoPath ?? string.Empty).Trim(),
                Policy = policy,
                IsRepoValid = valid,
                ValidationError = valError,
                TotalSnapshots = decisions.Count,
                KeepCount = decisions.Count(d => !d.IsPrune),
                PruneCount = decisions.Count(d => d.IsPrune),
                TotalBytes = decisions.Sum(d => d.SizeBytes),
                KeptBytes = decisions.Where(d => !d.IsPrune).Sum(d => d.SizeBytes),
                ReclaimableBytes = decisions.Where(d => d.IsPrune).Sum(d => d.SizeBytes),
                Decisions = decisions
            };
            return summary;
        }

        public static Task<RetentionPlanSummary> PreviewRepositoryRetentionAsync(
            string repoPath,
            RetentionPolicyConfig? rawPolicy = null,
            CancellationToken cancellationToken = default)
        {
            return Task.Run(() =>
            {
                if (!ValidateRepoPath(repoPath, out _) || !Directory.Exists(repoPath))
                    return EvaluatePlan(repoPath, Array.Empty<SnapshotRetentionCandidate>(), rawPolicy);

                var candidates = new List<SnapshotRetentionCandidate>();
                foreach (var dir in Directory.GetDirectories(repoPath))
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    string name = Path.GetFileName(dir);
                    long bytes = 0;
                    int count = 0;
                    var dirInfo = new DirectoryInfo(dir);
                    if ((dirInfo.Attributes & FileAttributes.ReparsePoint) == 0)
                    {
                        var enumOpts = new EnumerationOptions
                        {
                            RecurseSubdirectories = true,
                            IgnoreInaccessible = true,
                            AttributesToSkip = FileAttributes.ReparsePoint
                        };
                        foreach (var file in Directory.EnumerateFiles(dir, "*", enumOpts))
                        {
                            cancellationToken.ThrowIfCancellationRequested();
                            try
                            {
                                bytes += new FileInfo(file).Length;
                                count++;
                            }
                            catch
                            {
                                // ignore unreadable file during dry-run sizing
                            }
                        }
                    }
                    candidates.Add(new SnapshotRetentionCandidate
                    {
                        Name = name,
                        SizeBytes = bytes,
                        FileCount = count
                    });
                }

                return EvaluatePlan(repoPath, candidates, rawPolicy);
            }, cancellationToken);
        }

        public static Task<RetentionPruneExecutionResult> ExecutePruneAsync(
            RetentionPlanSummary? verifiedPlan,
            bool userConfirmed,
            CancellationToken cancellationToken = default)
        {
            return Task.Run(() =>
            {
                var result = new RetentionPruneExecutionResult();
                if (!userConfirmed || verifiedPlan == null || !verifiedPlan.IsRepoValid)
                {
                    result.FailedCount++;
                    result.Errors.Add("드라이런 검증 및 사용자 삭제 확인이 필요합니다.");
                    return result;
                }

                if (!ValidateRepoPath(verifiedPlan.RepoPath, out var valErr) || !Directory.Exists(verifiedPlan.RepoPath))
                {
                    result.FailedCount++;
                    result.Errors.Add(string.IsNullOrEmpty(valErr) ? "보관소 폴더가 존재하지 않습니다." : valErr);
                    return result;
                }

                string fullRepo = Path.GetFullPath(verifiedPlan.RepoPath).TrimEnd('\\', '/');
                foreach (var d in verifiedPlan.Decisions.Where(x => x.IsPrune && !x.IsProtected))
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    if (!RoboTimeMachineRestoreService.IsSafeRelativePath(d.Name) || d.Name.Contains('\\') || d.Name.Contains('/'))
                    {
                        result.FailedCount++;
                        result.Errors.Add($"안전하지 않은 스냅샷 이름 차단: {d.Name}");
                        continue;
                    }

                    string targetDir = Path.GetFullPath(Path.Combine(fullRepo, d.Name));
                    if (!targetDir.StartsWith(fullRepo + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    {
                        result.FailedCount++;
                        result.Errors.Add($"보관소 경계 이탈 차단: {d.Name}");
                        continue;
                    }

                    try
                    {
                        if (Directory.Exists(targetDir))
                        {
                            var dirInfo = new DirectoryInfo(targetDir);
                            if ((dirInfo.Attributes & FileAttributes.ReparsePoint) != 0)
                            {
                                result.FailedCount++;
                                result.Errors.Add($"심볼릭 링크/정션(ReparsePoint) 삭제 차단: {d.Name}");
                                continue;
                            }
                            ClearReadOnlyAttributesSafe(targetDir);
                            Directory.Delete(targetDir, recursive: true);
                            result.DeletedCount++;
                            result.ReclaimedBytes += d.SizeBytes;
                        }
                    }
                    catch (Exception ex)
                    {
                        result.FailedCount++;
                        result.Errors.Add($"{d.Name}: {ex.Message}");
                    }
                }

                return result;
            }, cancellationToken);
        }

        private static void ClearReadOnlyAttributesSafe(string rootDir)
        {
            var stack = new Stack<string>();
            stack.Push(rootDir);
            while (stack.Count > 0)
            {
                string dir = stack.Pop();
                try
                {
                    var dirInfo = new DirectoryInfo(dir);
                    if ((dirInfo.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    if ((dirInfo.Attributes & FileAttributes.ReadOnly) != 0)
                        dirInfo.Attributes &= ~FileAttributes.ReadOnly;

                    foreach (var file in Directory.GetFiles(dir))
                    {
                        try
                        {
                            var attrs = File.GetAttributes(file);
                            if ((attrs & FileAttributes.ReparsePoint) == 0 && (attrs & FileAttributes.ReadOnly) != 0)
                                File.SetAttributes(file, attrs & ~FileAttributes.ReadOnly);
                        }
                        catch { }
                    }

                    foreach (var sub in Directory.GetDirectories(dir))
                    {
                        stack.Push(sub);
                    }
                }
                catch { }
            }
        }

        public static string SanitizeCsvCell(string? raw)
        {
            string s = raw ?? string.Empty;
            if (s.Length > 0 && (s[0] == '=' || s[0] == '+' || s[0] == '-' || s[0] == '@' || s[0] == '\t' || s[0] == '\r'))
                s = "'" + s;
            if (s.IndexOfAny(new[] { ',', '"', '\r', '\n' }) >= 0)
                return "\"" + s.Replace("\"", "\"\"") + "\"";
            return s;
        }

        public static string ExportReportToCsv(RetentionPlanSummary plan)
        {
            var sb = new StringBuilder();
            sb.Append("SnapshotName,Action,Reasons,Protected,FileCount,SizeBytes,SizeFormatted,DayBucket,WeekBucket,MonthBucket\r\n");
            foreach (var d in plan.Decisions)
            {
                sb.Append(string.Join(",", new[]
                {
                    SanitizeCsvCell(d.Name),
                    SanitizeCsvCell(d.Action.ToUpperInvariant()),
                    SanitizeCsvCell(string.Join(";", d.Reasons)),
                    SanitizeCsvCell(d.IsProtected ? "YES" : "NO"),
                    SanitizeCsvCell(d.FileCount.ToString(CultureInfo.InvariantCulture)),
                    SanitizeCsvCell(d.SizeBytes.ToString(CultureInfo.InvariantCulture)),
                    SanitizeCsvCell(d.SizeFormatted),
                    SanitizeCsvCell(d.BucketDay ?? string.Empty),
                    SanitizeCsvCell(d.BucketWeek ?? string.Empty),
                    SanitizeCsvCell(d.BucketMonth ?? string.Empty)
                }));
                sb.Append("\r\n");
            }
            return sb.ToString();
        }

        public static string ExportReportToJson(RetentionPlanSummary plan, string appVersion = "v2.28.5")
        {
            var payload = new
            {
                schema = "robobackup-retention-report",
                version = appVersion,
                generatedAt = plan.EvaluatedAtUtc.ToString("O"),
                repoPath = plan.RepoPath,
                policy = plan.Policy,
                summary = new
                {
                    totalSnapshots = plan.TotalSnapshots,
                    keepCount = plan.KeepCount,
                    pruneCount = plan.PruneCount,
                    totalBytes = plan.TotalBytes,
                    keptBytes = plan.KeptBytes,
                    reclaimableBytes = plan.ReclaimableBytes
                },
                decisions = plan.Decisions.Select(d => new
                {
                    name = d.Name,
                    action = d.Action,
                    reasons = d.Reasons,
                    isProtected = d.IsProtected,
                    fileCount = d.FileCount,
                    sizeBytes = d.SizeBytes,
                    bucketDay = d.BucketDay,
                    bucketWeek = d.BucketWeek,
                    bucketMonth = d.BucketMonth
                })
            };
            return JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true });
        }

        public static List<SnapshotRetentionDecision> FilterDecisions(
            IEnumerable<SnapshotRetentionDecision>? decisions,
            string? filterMode,
            string? searchQuery = null)
        {
            if (decisions == null) return new List<SnapshotRetentionDecision>();
            string mode = (filterMode ?? "all").Trim().ToLowerInvariant();
            string q = (searchQuery ?? string.Empty).Trim();

            return decisions.Where(d =>
            {
                if (mode == "prune" && !d.IsPrune) return false;
                if (mode == "keep" && d.IsPrune) return false;
                if (mode == "protected" && !d.IsProtected) return false;
                if (!string.IsNullOrEmpty(q))
                {
                    bool hit = d.Name.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0
                        || d.Reasons.Any(r => r.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0)
                        || (d.BucketDay != null && d.BucketDay.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0)
                        || (d.BucketWeek != null && d.BucketWeek.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0)
                        || (d.BucketMonth != null && d.BucketMonth.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0);
                    if (!hit) return false;
                }
                return true;
            }).ToList();
        }
    }
}
