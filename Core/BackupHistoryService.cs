using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;

namespace RoboBackupStudio.Core
{
    public sealed class BackupHistoryEntry
    {
        public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
        public string TimestampUtc { get; set; } = DateTime.UtcNow.ToString("O");
        public string TriggerSource { get; set; } = "gui"; // gui | cli | queue | scheduler
        public string ProfileName { get; set; } = string.Empty;
        public string SourcePath { get; set; } = string.Empty;
        public string TargetPath { get; set; } = string.Empty;
        public string SnapshotPath { get; set; } = string.Empty;
        public bool IsDryRun { get; set; }
        public int ExitCode { get; set; }
        public bool Success { get; set; }
        public int FilesCopied { get; set; }
        public int FilesFailed { get; set; }
        public long BytesCopied { get; set; }
        public double DurationSeconds { get; set; }
        public string SummaryMessage { get; set; } = string.Empty;
        public string LogFilePath { get; set; } = string.Empty;

        public string DisplayTime =>
            DateTimeOffset.TryParse(TimestampUtc, out var dto)
                ? dto.LocalDateTime.ToString("yyyy-MM-dd HH:mm:ss")
                : TimestampUtc;

        public string StatusBadge =>
            IsDryRun ? "DRY-RUN" : (Success ? "성공" : "실패");

        public string StatusColorHex =>
            IsDryRun ? "#38bdf8" : (Success ? "#34d399" : "#f87171");

        public string FormattedDuration =>
            DurationSeconds >= 60
                ? $"{(int)(DurationSeconds / 60)}m {(int)(DurationSeconds % 60)}s"
                : $"{DurationSeconds:F1}s";
    }

    public sealed class BackupHistorySummary
    {
        public int TotalRuns { get; set; }
        public int SuccessRuns { get; set; }
        public int FailedRuns { get; set; }
        public long TotalBytesCopied { get; set; }
        public double SuccessRatePercent { get; set; }
        public string LastRunLabel { get; set; } = "-";
    }

    /// <summary>
    /// [v2.26.0] 영구 백업 실행 이력 저장소(JSON, 최대 500건 자동 보관) 및 CSV 내보내기 서비스.
    /// </summary>
    public static class BackupHistoryService
    {
        public const int DefaultMaxEntries = 500;
        private static readonly object _ioLock = new object();

        public static string DefaultHistoryFilePath =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "history_v1.json");

        public static List<BackupHistoryEntry> LoadEntries(string? filePath = null)
        {
            lock (_ioLock)
            {
                return LoadEntriesUnlocked(filePath);
            }
        }

        private static List<BackupHistoryEntry> LoadEntriesUnlocked(string? filePath)
        {
            string target = string.IsNullOrWhiteSpace(filePath) ? DefaultHistoryFilePath : filePath;
            if (!File.Exists(target)) return new List<BackupHistoryEntry>();

            try
            {
                string json = File.ReadAllText(target, Encoding.UTF8);
                var items = JsonSerializer.Deserialize<List<BackupHistoryEntry>>(json);
                return items ?? new List<BackupHistoryEntry>();
            }
            catch
            {
                try
                {
                    string backupPath = $"{target}.corrupt_{DateTime.UtcNow:yyyyMMdd_HHmmss}";
                    if (!File.Exists(backupPath)) File.Copy(target, backupPath);
                }
                catch { }
                return new List<BackupHistoryEntry>();
            }
        }

        public static bool SaveEntries(IEnumerable<BackupHistoryEntry> entries, out string error, string? filePath = null, int maxEntries = DefaultMaxEntries)
        {
            lock (_ioLock)
            {
                return SaveEntriesUnlocked(entries, out error, filePath, maxEntries);
            }
        }

        private static bool SaveEntriesUnlocked(IEnumerable<BackupHistoryEntry> entries, out string error, string? filePath, int maxEntries)
        {
            error = string.Empty;
            string target = string.IsNullOrWhiteSpace(filePath) ? DefaultHistoryFilePath : filePath;
            string tempPath = $"{target}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp";
            try
            {
                string? dir = Path.GetDirectoryName(target);
                if (!string.IsNullOrWhiteSpace(dir)) Directory.CreateDirectory(dir);

                var capped = entries
                    .Where(e => e != null)
                    .OrderByDescending(e => e.TimestampUtc, StringComparer.Ordinal)
                    .Take(Math.Max(1, maxEntries))
                    .ToList();

                string json = JsonSerializer.Serialize(capped, new JsonSerializerOptions { WriteIndented = true });
                File.WriteAllText(tempPath, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                File.Move(tempPath, target, overwrite: true);
                return true;
            }
            catch (Exception ex)
            {
                try { if (File.Exists(tempPath)) File.Delete(tempPath); } catch { }
                error = ex.Message;
                return false;
            }
        }

        public static List<BackupHistoryEntry> AppendEntry(BackupHistoryEntry entry, out string error, string? filePath = null, int maxEntries = DefaultMaxEntries)
        {
            lock (_ioLock)
            {
                var list = LoadEntriesUnlocked(filePath);
                list.Insert(0, entry);
                SaveEntriesUnlocked(list, out error, filePath, maxEntries);
                return list.Take(Math.Max(1, maxEntries)).ToList();
            }
        }

        public static BackupHistorySummary ComputeSummary(IEnumerable<BackupHistoryEntry> entries)
        {
            var list = (entries ?? Enumerable.Empty<BackupHistoryEntry>()).Where(e => e != null).ToList();
            if (list.Count == 0) return new BackupHistorySummary();

            var realRuns = list.Where(e => !e.IsDryRun).ToList();
            int succeeded = realRuns.Count(e => e.Success);
            int failed = realRuns.Count(e => !e.Success);
            var latest = list.OrderByDescending(e => e.TimestampUtc, StringComparer.Ordinal).First();

            return new BackupHistorySummary
            {
                TotalRuns = list.Count,
                SuccessRuns = succeeded,
                FailedRuns = failed,
                TotalBytesCopied = realRuns.Sum(e => Math.Max(0L, e.BytesCopied)),
                SuccessRatePercent = realRuns.Count > 0 ? Math.Round(succeeded * 100.0 / realRuns.Count, 1) : 0,
                LastRunLabel = latest.DisplayTime
            };
        }

        public static string ExportToCsv(IEnumerable<BackupHistoryEntry> entries)
        {
            var sb = new StringBuilder();
            sb.Append('\uFEFF'); // UTF-8 BOM for Excel
            sb.AppendLine("Timestamp,Trigger,Profile,Status,DryRun,ExitCode,FilesCopied,FilesFailed,BytesCopied,DurationSec,SourcePath,TargetPath,SnapshotPath,Summary");
            foreach (var e in entries ?? Enumerable.Empty<BackupHistoryEntry>())
            {
                sb.AppendLine(string.Join(",",
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.DisplayTime),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.TriggerSource),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.ProfileName),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.StatusBadge),
                    e.IsDryRun ? "true" : "false",
                    e.ExitCode.ToString(),
                    e.FilesCopied.ToString(),
                    e.FilesFailed.ToString(),
                    e.BytesCopied.ToString(),
                    e.DurationSeconds.ToString("F1"),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.SourcePath),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.TargetPath),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.SnapshotPath),
                    RoboSnapshotRetentionService.SanitizeCsvCell(e.SummaryMessage)));
            }
            return sb.ToString();
        }
    }
}
