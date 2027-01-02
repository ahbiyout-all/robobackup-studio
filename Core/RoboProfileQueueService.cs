using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public enum QueueJobStatus
    {
        Pending,
        Running,
        Success,
        Failed,
        Skipped
    }

    public sealed class BackupProfileNasAuth
    {
        public bool IsNasDetected { get; set; }
        public string Server { get; set; } = string.Empty;
        public string SharePath { get; set; } = string.Empty;
        public string Username { get; set; } = string.Empty;
        // Security: never persisted or exported in plaintext
        public string Password { get; set; } = string.Empty;
        public string AuthMode { get; set; } = "cmdkey";
        public bool AutoDisconnect { get; set; }
    }

    public sealed class BackupProfileSchedule
    {
        public bool Enabled { get; set; }
        public string Frequency { get; set; } = "daily";
        public int IntervalMinutes { get; set; } = 60;
        public string DailyTime { get; set; } = "03:00";
        public List<string> WeeklyDays { get; set; } = new List<string> { "Mon", "Wed", "Fri" };
        public bool RunWithHighestPrivileges { get; set; } = true;
    }

    /// <summary>
    /// [v2.27.4] 개별 작업별 NAS 인증·스케줄·큐 포함 여부를 독립 보관하는 백업 프로필 모델
    /// </summary>
    public sealed class BackupProfileItem
    {
        public string Id { get; set; } = $"job-{Guid.NewGuid():N}".Substring(0, 12);
        public string Name { get; set; } = "새 백업 프로필";
        public string Description { get; set; } = string.Empty;
        public string SourcePath { get; set; } = string.Empty;
        public string TargetPath { get; set; } = string.Empty;
        public string RobocopyOptionsJson { get; set; } = string.Empty;
        public bool IsMirror { get; set; } = true;
        public bool IsSubdirsWithEmpty { get; set; } = true;
        public int Threads { get; set; } = 16;
        public bool IsFft { get; set; } = true;
        public bool IsRestartableBackup { get; set; } = true;
        public int RetryCount { get; set; } = 2;
        public int WaitTime { get; set; } = 3;
        public string ExcludeFiles { get; set; } = "*.tmp *.bak thumbs.db desktop.ini";
        public string ExcludeDirs { get; set; } = "$RECYCLE.BIN \"System Volume Information\"";
        public string CustomFlags { get; set; } = string.Empty;
        public bool QueueEnabled { get; set; } = true;
        public int Order { get; set; }
        public BackupProfileNasAuth NasAuth { get; set; } = new BackupProfileNasAuth();
        public BackupProfileSchedule Schedule { get; set; } = new BackupProfileSchedule();
    }

    public sealed class ProfileExportEnvelope
    {
        [JsonPropertyName("schemaVersion")]
        public int SchemaVersion { get; set; } = 1;

        [JsonPropertyName("appVersion")]
        public string AppVersion { get; set; } = "v2.28.5";

        [JsonPropertyName("exportedAt")]
        public string ExportedAt { get; set; } = DateTime.UtcNow.ToString("O");

        [JsonPropertyName("profiles")]
        public List<BackupProfileItem> Profiles { get; set; } = new List<BackupProfileItem>();
    }

    public sealed class QueueItemResult
    {
        public string ProfileId { get; set; } = string.Empty;
        public string ProfileName { get; set; } = string.Empty;
        public string SourcePath { get; set; } = string.Empty;
        public string TargetPath { get; set; } = string.Empty;
        public QueueJobStatus Status { get; set; } = QueueJobStatus.Pending;
        public int ExitCode { get; set; }
        public long DurationMs { get; set; }
        public long CopiedFiles { get; set; }
        public string ErrorMessage { get; set; } = string.Empty;
    }

    public sealed class QueueExecutionSummary
    {
        public int Total { get; set; }
        public int Succeeded { get; set; }
        public int Failed { get; set; }
        public int Skipped { get; set; }
        public long DurationMs { get; set; }
        public bool ContinueOnError { get; set; } = true;
        public List<QueueItemResult> Results { get; set; } = new List<QueueItemResult>();
    }

    /// <summary>
    /// [v2.27.4] 다중 백업 프로필 JSON 직렬화/역직렬화(비밀번호 자동 제거) 및
    /// 오류 건너뛰기(continue-on-error) 기반 순차 실행 큐 엔진
    /// </summary>
    public static class RoboProfileQueueService
    {
        private static readonly JsonSerializerOptions JsonOptions = new JsonSerializerOptions
        {
            WriteIndented = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        public static string StripControlChars(string? input)
        {
            if (string.IsNullOrEmpty(input)) return string.Empty;
            return Regex.Replace(input, @"[\r\n\0]+", " ").Trim();
        }

        public static BackupProfileItem CloneSanitized(BackupProfileItem source, string? overrideId = null)
        {
            if (source == null) throw new ArgumentNullException(nameof(source));
            return new BackupProfileItem
            {
                Id = StripControlChars(overrideId ?? source.Id),
                Name = string.IsNullOrWhiteSpace(source.Name) ? "Backup Job" : StripControlChars(source.Name),
                Description = StripControlChars(source.Description),
                SourcePath = StripControlChars(source.SourcePath),
                TargetPath = StripControlChars(source.TargetPath),
                RobocopyOptionsJson = source.RobocopyOptionsJson ?? string.Empty,
                IsMirror = source.IsMirror,
                IsSubdirsWithEmpty = source.IsSubdirsWithEmpty,
                Threads = Math.Clamp(source.Threads <= 0 ? 16 : source.Threads, 1, 128),
                IsFft = source.IsFft,
                IsRestartableBackup = source.IsRestartableBackup,
                RetryCount = Math.Max(0, source.RetryCount),
                WaitTime = Math.Max(0, source.WaitTime),
                ExcludeFiles = StripControlChars(source.ExcludeFiles),
                ExcludeDirs = StripControlChars(source.ExcludeDirs),
                CustomFlags = StripControlChars(source.CustomFlags),
                QueueEnabled = source.QueueEnabled,
                Order = source.Order,
                NasAuth = new BackupProfileNasAuth
                {
                    IsNasDetected = source.NasAuth?.IsNasDetected ?? false,
                    Server = StripControlChars(source.NasAuth?.Server),
                    SharePath = StripControlChars(source.NasAuth?.SharePath),
                    Username = StripControlChars(source.NasAuth?.Username),
                    Password = string.Empty, // Security: never persist/export plaintext passwords
                    AuthMode = string.Equals(source.NasAuth?.AuthMode, "net_use", StringComparison.OrdinalIgnoreCase)
                        ? "net_use"
                        : "cmdkey",
                    AutoDisconnect = source.NasAuth?.AutoDisconnect ?? false
                },
                Schedule = new BackupProfileSchedule
                {
                    Enabled = source.Schedule?.Enabled ?? false,
                    Frequency = NormalizeScheduleFrequency(source.Schedule?.Frequency),
                    IntervalMinutes = Math.Clamp(source.Schedule?.IntervalMinutes ?? 60, 1, 1440),
                    DailyTime = NormalizeDailyTime(source.Schedule?.DailyTime),
                    WeeklyDays = NormalizeWeeklyDays(source.Schedule?.WeeklyDays),
                    RunWithHighestPrivileges = source.Schedule?.RunWithHighestPrivileges ?? true
                }
            };
        }

        private static readonly HashSet<string> AllowedFrequencies =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "interval", "daily", "weekly", "monthly", "logon", "hourly"
            };

        private static readonly Dictionary<string, string> CanonicalWeekdayMap =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["mon"] = "Mon", ["monday"] = "Mon",
                ["tue"] = "Tue", ["tuesday"] = "Tue",
                ["wed"] = "Wed", ["wednesday"] = "Wed",
                ["thu"] = "Thu", ["thursday"] = "Thu",
                ["fri"] = "Fri", ["friday"] = "Fri",
                ["sat"] = "Sat", ["saturday"] = "Sat",
                ["sun"] = "Sun", ["sunday"] = "Sun"
            };

        public static List<string> NormalizeWeeklyDays(IEnumerable<string>? rawDays)
        {
            var result = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (rawDays != null)
            {
                foreach (var raw in rawDays)
                {
                    var key = StripControlChars(raw);
                    if (CanonicalWeekdayMap.TryGetValue(key, out var canonical) && seen.Add(canonical))
                    {
                        result.Add(canonical);
                    }
                }
            }
            if (result.Count == 0)
            {
                result.AddRange(new[] { "Mon", "Wed", "Fri" });
            }
            return result;
        }

        public static string NormalizeScheduleFrequency(string? raw)
        {
            var cleaned = StripControlChars(raw).ToLowerInvariant();
            return AllowedFrequencies.Contains(cleaned) ? cleaned : "daily";
        }

        public static string NormalizeDailyTime(string? raw)
        {
            var cleaned = StripControlChars(raw);
            return Regex.IsMatch(cleaned, @"^([01]\d|2[0-3]):[0-5]\d$") ? cleaned : "03:00";
        }

        public static string GenerateUniqueId(IEnumerable<string> existingIds, string? preferredId = null)
        {
            var taken = new HashSet<string>(existingIds ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);
            var cleaned = Regex.Replace(StripControlChars(preferredId), @"[^a-zA-Z0-9_-]", string.Empty);
            if (!string.IsNullOrEmpty(cleaned) && !taken.Contains(cleaned))
                return cleaned;

            var baseId = string.IsNullOrEmpty(cleaned) ? "job" : cleaned;
            var counter = 1;
            while (taken.Contains($"{baseId}-{counter}"))
                counter++;
            return $"{baseId}-{counter}";
        }

        public static bool MoveProfile<T>(IList<T> list, int index, int delta)
        {
            if (list == null) return false;
            int target = index + delta;
            if (index < 0 || index >= list.Count || target < 0 || target >= list.Count || index == target)
                return false;

            var item = list[index];
            list.RemoveAt(index);
            list.Insert(target, item);
            return true;
        }

        public static string ExportToJson(IEnumerable<BackupProfileItem> profiles, string appVersion = "v2.28.5")
        {
            var sanitized = (profiles ?? Array.Empty<BackupProfileItem>())
                .Select((p, idx) =>
                {
                    var copy = CloneSanitized(p);
                    copy.Order = idx;
                    return copy;
                })
                .ToList();

            var envelope = new ProfileExportEnvelope
            {
                SchemaVersion = 1,
                AppVersion = string.IsNullOrWhiteSpace(appVersion) ? "v2.28.5" : appVersion.Trim(),
                ExportedAt = DateTime.UtcNow.ToString("O"),
                Profiles = sanitized
            };
            return JsonSerializer.Serialize(envelope, JsonOptions);
        }

        public static bool TryImportFromJson(
            string rawJson,
            IEnumerable<string>? existingIds,
            bool mergeMode,
            out List<BackupProfileItem> importedProfiles,
            out string errorMessage)
        {
            importedProfiles = new List<BackupProfileItem>();
            errorMessage = string.Empty;

            if (string.IsNullOrWhiteSpace(rawJson))
            {
                errorMessage = "JSON 내용이 비어 있습니다.";
                return false;
            }
            if (rawJson.IndexOf('\0') >= 0)
            {
                errorMessage = "허용되지 않는 제어 문자(\\0)가 포함되어 있습니다.";
                return false;
            }

            List<BackupProfileItem>? rawList = null;
            try
            {
                using var doc = JsonDocument.Parse(rawJson);
                if (doc.RootElement.ValueKind == JsonValueKind.Array)
                {
                    rawList = JsonSerializer.Deserialize<List<BackupProfileItem>>(rawJson, JsonOptions);
                }
                else if (doc.RootElement.ValueKind == JsonValueKind.Object)
                {
                    var envelope = JsonSerializer.Deserialize<ProfileExportEnvelope>(rawJson, JsonOptions);
                    rawList = envelope?.Profiles;
                }
            }
            catch (JsonException)
            {
                errorMessage = "유효한 JSON 형식이 아닙니다.";
                return false;
            }

            if (rawList == null || rawList.Count == 0)
            {
                errorMessage = "가져올 백업 프로필 목록(profiles)이 없습니다.";
                return false;
            }

            var taken = new HashSet<string>(
                mergeMode && existingIds != null ? existingIds : Array.Empty<string>(),
                StringComparer.OrdinalIgnoreCase);

            for (int i = 0; i < rawList.Count; i++)
            {
                var item = rawList[i];
                if (item == null || string.IsNullOrWhiteSpace(item.Name))
                {
                    errorMessage = $"프로필 항목 #{i + 1}에 이름(Name)이 없습니다.";
                    importedProfiles.Clear();
                    return false;
                }
                var uniqueId = GenerateUniqueId(taken, string.IsNullOrWhiteSpace(item.Id) ? $"job-{i + 1}" : item.Id);
                taken.Add(uniqueId);
                var clean = CloneSanitized(item, uniqueId);
                clean.Order = i;
                importedProfiles.Add(clean);
            }

            return true;
        }

        public static QueueExecutionSummary BuildSummary(
            IEnumerable<QueueItemResult> results,
            long totalDurationMs,
            bool continueOnError)
        {
            var list = (results ?? Array.Empty<QueueItemResult>()).ToList();
            return new QueueExecutionSummary
            {
                Total = list.Count,
                Succeeded = list.Count(r => r.Status == QueueJobStatus.Success),
                Failed = list.Count(r => r.Status == QueueJobStatus.Failed),
                Skipped = list.Count(r => r.Status == QueueJobStatus.Skipped),
                DurationMs = Math.Max(0, totalDurationMs),
                ContinueOnError = continueOnError,
                Results = list
            };
        }

        public static async Task<QueueExecutionSummary> ExecuteSequentialQueueAsync(
            IReadOnlyList<BackupProfileItem> profiles,
            Func<BackupProfileItem, CancellationToken, Task<QueueItemResult>> executor,
            bool continueOnError = true,
            CancellationToken cancellationToken = default,
            Action<IReadOnlyList<QueueItemResult>>? onProgress = null)
        {
            if (profiles == null) throw new ArgumentNullException(nameof(profiles));
            if (executor == null) throw new ArgumentNullException(nameof(executor));

            var totalSw = Stopwatch.StartNew();
            var results = profiles.Select(p => new QueueItemResult
            {
                ProfileId = p.Id,
                ProfileName = p.Name,
                SourcePath = p.SourcePath,
                TargetPath = p.TargetPath,
                Status = QueueJobStatus.Pending
            }).ToList();

            onProgress?.Invoke(results.ToList());

            bool halted = false;
            for (int i = 0; i < profiles.Count; i++)
            {
                var profile = profiles[i];
                if (halted || cancellationToken.IsCancellationRequested)
                {
                    results[i].Status = QueueJobStatus.Skipped;
                    results[i].ErrorMessage = halted
                        ? "이전 작업 실패로 중단됨"
                        : "사용자 요청으로 취소됨";
                    onProgress?.Invoke(results.ToList());
                    continue;
                }

                results[i].Status = QueueJobStatus.Running;
                onProgress?.Invoke(results.ToList());

                var itemSw = Stopwatch.StartNew();
                try
                {
                    var outcome = await executor(profile, cancellationToken).ConfigureAwait(false);
                    itemSw.Stop();

                    results[i].DurationMs = Math.Max(0, outcome.DurationMs > 0 ? outcome.DurationMs : itemSw.ElapsedMilliseconds);
                    results[i].ExitCode = outcome.ExitCode;
                    results[i].CopiedFiles = outcome.CopiedFiles;

                    if (outcome.Status == QueueJobStatus.Success)
                    {
                        results[i].Status = QueueJobStatus.Success;
                        results[i].ErrorMessage = string.Empty;
                    }
                    else
                    {
                        results[i].Status = QueueJobStatus.Failed;
                        results[i].ErrorMessage = string.IsNullOrWhiteSpace(outcome.ErrorMessage)
                            ? "백업 실행 실패 (다음 작업으로 계속 진행)"
                            : outcome.ErrorMessage;
                        if (!continueOnError) halted = true;
                    }
                }
                catch (OperationCanceledException)
                {
                    itemSw.Stop();
                    results[i].DurationMs = itemSw.ElapsedMilliseconds;
                    results[i].Status = QueueJobStatus.Skipped;
                    results[i].ErrorMessage = "사용자 요청으로 취소됨";
                    halted = true;
                }
                catch (Exception ex)
                {
                    itemSw.Stop();
                    results[i].DurationMs = itemSw.ElapsedMilliseconds;
                    results[i].Status = QueueJobStatus.Failed;
                    results[i].ExitCode = 16;
                    results[i].ErrorMessage = ex.Message;
                    if (!continueOnError) halted = true;
                }

                onProgress?.Invoke(results.ToList());
            }

            totalSw.Stop();
            return BuildSummary(results, totalSw.ElapsedMilliseconds, continueOnError);
        }
    }
}
