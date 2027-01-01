using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public enum RestoreChangeType
    {
        New,
        Overwrite,
        Identical
    }

    public sealed class RestorePlanItem : INotifyPropertyChanged
    {
        private bool _isSelected = true;

        public event PropertyChangedEventHandler? PropertyChanged;

        public string RelativePath { get; set; } = string.Empty;
        public RestoreChangeType ChangeType { get; set; }
        public long SnapshotSizeBytes { get; set; }
        public long TargetSizeBytes { get; set; }
        public bool IsSelected
        {
            get => _isSelected;
            set
            {
                if (_isSelected == value) return;
                _isSelected = value;
                OnPropertyChanged();
            }
        }

        private void OnPropertyChanged([CallerMemberName] string? propertyName = null) =>
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        public string StatusLabel => ChangeType switch
        {
            RestoreChangeType.New => "신규 복원",
            RestoreChangeType.Overwrite => "덮어쓰기 주의",
            _ => "동일 (스킵)"
        };
        public string StatusGlyph => ChangeType switch
        {
            RestoreChangeType.New => "+",
            RestoreChangeType.Overwrite => "Δ",
            _ => "="
        };
        public string BadgeBackgroundHex => ChangeType switch
        {
            RestoreChangeType.New => "#123426",
            RestoreChangeType.Overwrite => "#3b2509",
            _ => "#1e293b"
        };
        public string BadgeForegroundHex => ChangeType switch
        {
            RestoreChangeType.New => "#6ee7b7",
            RestoreChangeType.Overwrite => "#fcd34d",
            _ => "#94a3b8"
        };
        public string BadgeBorderHex => ChangeType switch
        {
            RestoreChangeType.New => "#10b981",
            RestoreChangeType.Overwrite => "#f59e0b",
            _ => "#475569"
        };
        public string SizeDeltaLabel => RoboTimeMachineRestoreService.FormatSizeDelta(TargetSizeBytes, SnapshotSizeBytes, ChangeType);
    }

    public sealed class RestorePlanSummary
    {
        public int Total { get; set; }
        public int NewCount { get; set; }
        public int OverwriteCount { get; set; }
        public int IdenticalCount { get; set; }
        public int SelectedCount { get; set; }
        public long SelectedBytes { get; set; }
        public List<RestorePlanItem> Items { get; set; } = new List<RestorePlanItem>();
    }

    public sealed class RestoreExecutionResult
    {
        public int RestoredCount { get; set; }
        public int BackedUpCount { get; set; }
        public int FailedCount { get; set; }
        public List<string> Errors { get; set; } = new List<string>();
    }

    public enum SnapshotTreeDiffStatus
    {
        Added,
        Removed,
        Modified,
        Unchanged
    }

    public sealed class SnapshotFileEntryInfo
    {
        public string RelativePath { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public DateTime LastWriteTimeUtc { get; set; }
    }

    public sealed class SnapshotTreeDiffRow
    {
        public string Key { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string RelativePath { get; set; } = string.Empty;
        public bool IsDirectory { get; set; }
        public int Depth { get; set; }
        public SnapshotTreeDiffStatus Status { get; set; }
        public long? LeftSizeBytes { get; set; }
        public long? RightSizeBytes { get; set; }
        public long DeltaBytes { get; set; }
        public string DeltaLabel { get; set; } = "Δ0 B";
        public int ChildChangedCount { get; set; }

        public string DisplayName => $"{new string(' ', Math.Max(0, Depth) * 2)}{(IsDirectory ? "📁 " : "📄 ")}{Name}";
        public string LeftDisplay => LeftSizeBytes.HasValue ? RoboTimeMachineRestoreService.FormatBytes(LeftSizeBytes.Value) : "—";
        public string RightDisplay => RightSizeBytes.HasValue ? RoboTimeMachineRestoreService.FormatBytes(RightSizeBytes.Value) : "—";
        public string StatusGlyph => Status switch
        {
            SnapshotTreeDiffStatus.Added => "+",
            SnapshotTreeDiffStatus.Removed => "−",
            SnapshotTreeDiffStatus.Modified => "Δ",
            _ => "="
        };
        public string StatusLabel => Status switch
        {
            SnapshotTreeDiffStatus.Added => "추가됨",
            SnapshotTreeDiffStatus.Removed => "삭제됨",
            SnapshotTreeDiffStatus.Modified => "변경됨",
            _ => "동일"
        };
        public string BadgeBackgroundHex => Status switch
        {
            SnapshotTreeDiffStatus.Added => "#123426",
            SnapshotTreeDiffStatus.Removed => "#3b1420",
            SnapshotTreeDiffStatus.Modified => "#3b2509",
            _ => "#1e293b"
        };
        public string BadgeForegroundHex => Status switch
        {
            SnapshotTreeDiffStatus.Added => "#6ee7b7",
            SnapshotTreeDiffStatus.Removed => "#fda4af",
            SnapshotTreeDiffStatus.Modified => "#fcd34d",
            _ => "#94a3b8"
        };
        public string BadgeBorderHex => Status switch
        {
            SnapshotTreeDiffStatus.Added => "#10b981",
            SnapshotTreeDiffStatus.Removed => "#f43f5e",
            SnapshotTreeDiffStatus.Modified => "#f59e0b",
            _ => "#475569"
        };
    }

    public sealed class SnapshotTreeDiffSummary
    {
        public string LeftSnapshot { get; set; } = string.Empty;
        public string RightSnapshot { get; set; } = string.Empty;
        public int AddedFiles { get; set; }
        public int RemovedFiles { get; set; }
        public int ModifiedFiles { get; set; }
        public int UnchangedFiles { get; set; }
        public long TotalBytesDelta { get; set; }
        public List<SnapshotTreeDiffRow> Rows { get; set; } = new List<SnapshotTreeDiffRow>();
    }

    /// <summary>
    /// [v2.24.0] 타임머신 스냅샷 브라우저 & 안전 복원 마법사 엔진
    /// 경로 이탈(Path Traversal), 드라이브 루트 복원, 스냅샷 자기덮어쓰기를 차단하고
    /// 덮어쓰기 전 선택적 .bak 백업 생성을 지원합니다.
    /// </summary>
    public static class RoboTimeMachineRestoreService
    {
        private static readonly Regex SnapshotNameRegex =
            new Regex(@"^(?:(\d{4})-(\d{2})-(\d{2})|(\d{4})(\d{2})(\d{2}))_(\d{2})(\d{2})(\d{2})(?:_\d{2})?$", RegexOptions.Compiled);

        public static DateTime? ParseSnapshotTimestamp(string folderName)
        {
            if (string.IsNullOrWhiteSpace(folderName)) return null;
            var m = SnapshotNameRegex.Match(folderName.Trim());
            if (!m.Success) return null;

            string yStr = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[4].Value;
            string mStr = m.Groups[2].Success ? m.Groups[2].Value : m.Groups[5].Value;
            string dStr = m.Groups[3].Success ? m.Groups[3].Value : m.Groups[6].Value;

            if (!int.TryParse(yStr, out int year) ||
                !int.TryParse(mStr, out int month) ||
                !int.TryParse(dStr, out int day) ||
                !int.TryParse(m.Groups[7].Value, out int hour) ||
                !int.TryParse(m.Groups[8].Value, out int minute) ||
                !int.TryParse(m.Groups[9].Value, out int second))
            {
                return null;
            }

            try
            {
                return new DateTime(year, month, day, hour, minute, second);
            }
            catch (ArgumentOutOfRangeException)
            {
                return null;
            }
        }

        public static bool IsSafeRelativePath(string? relativePath)
        {
            if (string.IsNullOrWhiteSpace(relativePath) || relativePath.IndexOf('\0') >= 0)
                return false;
            if (relativePath.StartsWith("\\") || relativePath.StartsWith("/"))
                return false;
            if (Regex.IsMatch(relativePath, @"^[a-zA-Z]:"))
                return false;

            var normalized = relativePath.Replace('/', '\\');
            var parts = normalized.Split('\\');
            return parts.All(p => p.Length > 0 && p != "." && p != "..");
        }

        public static bool ValidateRestoreTarget(string snapshotDir, string restoreTargetDir, out string error)
        {
            error = string.Empty;
            if (string.IsNullOrWhiteSpace(snapshotDir) || snapshotDir.IndexOf('\0') >= 0)
            {
                error = "복원할 스냅샷 경로가 비어 있거나 올바르지 않습니다.";
                return false;
            }
            if (string.IsNullOrWhiteSpace(restoreTargetDir) || restoreTargetDir.IndexOf('\0') >= 0)
            {
                error = "복원 대상 폴더 경로가 비어 있거나 올바르지 않습니다.";
                return false;
            }

            string normSnap = Path.GetFullPath(snapshotDir).TrimEnd('\\', '/');
            string normDst = Path.GetFullPath(restoreTargetDir).TrimEnd('\\', '/');

            if (Regex.IsMatch(normDst, @"^[a-zA-Z]:$"))
            {
                error = "드라이브 루트 전체로의 직접 복원은 안전을 위해 차단됩니다.";
                return false;
            }

            if (string.Equals(normSnap, normDst, StringComparison.OrdinalIgnoreCase) ||
                normDst.StartsWith(normSnap + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            {
                error = "복원 대상은 스냅샷 폴더와 같거나 그 내부 하위 폴더일 수 없습니다.";
                return false;
            }

            if (normSnap.StartsWith(normDst + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            {
                error = "복원 대상이 스냅샷 상위 폴더를 포함하므로 충돌 위험으로 차단됩니다.";
                return false;
            }

            return true;
        }

        public static List<string> ListSnapshotsDescending(string repoRootDir)
        {
            if (string.IsNullOrWhiteSpace(repoRootDir) || !Directory.Exists(repoRootDir))
                return new List<string>();

            return Directory.GetDirectories(repoRootDir)
                .Select(Path.GetFileName)
                .Where(n => !string.IsNullOrEmpty(n))
                .Select(n => new { Name = n!, Timestamp = ParseSnapshotTimestamp(n!) })
                .OrderByDescending(x => x.Timestamp.HasValue)
                .ThenByDescending(x => x.Timestamp ?? DateTime.MinValue)
                .ThenByDescending(x => x.Name, StringComparer.OrdinalIgnoreCase)
                .Select(x => x.Name)
                .ToList();
        }

        public static string FormatBytes(long bytes)
        {
            double safe = Math.Max(0, bytes);
            if (safe >= 1024d * 1024d * 1024d) return $"{safe / (1024d * 1024d * 1024d):0.00} GB";
            if (safe >= 1024d * 1024d) return $"{safe / (1024d * 1024d):0.00} MB";
            if (safe >= 1024d) return $"{safe / 1024d:0.0} KB";
            return $"{Math.Round(safe):0} B";
        }

        public static string FormatSizeDelta(long targetBytes, long snapshotBytes, RestoreChangeType changeType)
        {
            long safeSnap = Math.Max(0, snapshotBytes);
            long safeTarget = Math.Max(0, targetBytes);
            if (changeType == RestoreChangeType.New)
                return $"+{FormatBytes(safeSnap)}";
            if (changeType == RestoreChangeType.Identical)
                return "Δ0 B";
            long diff = safeSnap - safeTarget;
            if (diff > 0) return $"+{FormatBytes(diff)}";
            if (diff < 0) return $"−{FormatBytes(Math.Abs(diff))}";
            return "Δ0 B";
        }

        public static Task<RestorePlanSummary> AnalyzeRestorePlanAsync(
            string snapshotDir,
            string restoreTargetDir,
            CancellationToken cancellationToken = default)
        {
            return Task.Run(() =>
            {
                if (!Directory.Exists(snapshotDir))
                    throw new DirectoryNotFoundException($"스냅샷 폴더를 찾을 수 없습니다: {snapshotDir}");

                var summary = new RestorePlanSummary();
                var snapRoot = Path.GetFullPath(snapshotDir);

                var enumOpts = new EnumerationOptions
                {
                    RecurseSubdirectories = true,
                    AttributesToSkip = FileAttributes.ReparsePoint,
                    IgnoreInaccessible = true
                };
                foreach (var file in Directory.EnumerateFiles(snapRoot, "*", enumOpts))
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    string rel = Path.GetRelativePath(snapRoot, file);
                    if (!IsSafeRelativePath(rel)) continue;

                    var snapInfo = new FileInfo(file);
                    string targetFile = Path.Combine(restoreTargetDir, rel);
                    RestoreChangeType changeType;
                    long targetSize = 0;

                    if (!File.Exists(targetFile))
                    {
                        changeType = RestoreChangeType.New;
                        summary.NewCount++;
                    }
                    else
                    {
                        var targetInfo = new FileInfo(targetFile);
                        targetSize = targetInfo.Length;
                        if (targetInfo.Length == snapInfo.Length &&
                            Math.Abs((targetInfo.LastWriteTimeUtc - snapInfo.LastWriteTimeUtc).TotalSeconds) <= 2)
                        {
                            changeType = RestoreChangeType.Identical;
                            summary.IdenticalCount++;
                        }
                        else
                        {
                            changeType = RestoreChangeType.Overwrite;
                            summary.OverwriteCount++;
                        }
                    }

                    bool selected = changeType != RestoreChangeType.Identical;
                    if (selected)
                    {
                        summary.SelectedCount++;
                        summary.SelectedBytes += snapInfo.Length;
                    }

                    summary.Items.Add(new RestorePlanItem
                    {
                        RelativePath = rel,
                        ChangeType = changeType,
                        SnapshotSizeBytes = snapInfo.Length,
                        TargetSizeBytes = targetSize,
                        IsSelected = selected
                    });
                }

                summary.Total = summary.Items.Count;
                return summary;
            }, cancellationToken);
        }

        public static Task<RestoreExecutionResult> RestoreSelectedFilesAsync(
            string snapshotDir,
            string restoreTargetDir,
            IEnumerable<string> relativePaths,
            bool backupExistingBeforeOverwrite = true,
            CancellationToken cancellationToken = default,
            IProgress<string>? progress = null)
        {
            return Task.Run(() =>
            {
                if (!ValidateRestoreTarget(snapshotDir, restoreTargetDir, out var validationError))
                    throw new InvalidOperationException(validationError);

                var result = new RestoreExecutionResult();
                string fullSnap = Path.GetFullPath(snapshotDir);
                string fullDst = Path.GetFullPath(restoreTargetDir);
                Directory.CreateDirectory(fullDst);

                string backupStamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");

                foreach (var rel in relativePaths ?? Array.Empty<string>())
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    if (!IsSafeRelativePath(rel))
                    {
                        result.FailedCount++;
                        result.Errors.Add($"안전하지 않은 경로 차단: {rel}");
                        continue;
                    }

                    try
                    {
                        string srcFile = Path.GetFullPath(Path.Combine(fullSnap, rel));
                        string dstFile = Path.GetFullPath(Path.Combine(fullDst, rel));

                        if (!srcFile.StartsWith(fullSnap + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
                            !dstFile.StartsWith(fullDst + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                        {
                            result.FailedCount++;
                            result.Errors.Add($"경로 경계 이탈 차단: {rel}");
                            continue;
                        }

                        if (!File.Exists(srcFile))
                        {
                            result.FailedCount++;
                            result.Errors.Add($"스냅샷 원본 없음: {rel}");
                            continue;
                        }

                        string? dstDir = Path.GetDirectoryName(dstFile);
                        if (!string.IsNullOrEmpty(dstDir))
                            Directory.CreateDirectory(dstDir);

                        if (backupExistingBeforeOverwrite && File.Exists(dstFile))
                        {
                            string bakFile = $"{dstFile}.bak_{backupStamp}";
                            ClearReadOnlyIfExists(bakFile);
                            File.Copy(dstFile, bakFile, overwrite: true);
                            result.BackedUpCount++;
                        }

                        ClearReadOnlyIfExists(dstFile);
                        File.Copy(srcFile, dstFile, overwrite: true);
                        result.RestoredCount++;
                        progress?.Report($"복원 완료: {rel}");
                    }
                    catch (Exception ex)
                    {
                        result.FailedCount++;
                        result.Errors.Add($"{rel}: {ex.Message}");
                    }
                }

                return result;
            }, cancellationToken);
        }

        private static void ClearReadOnlyIfExists(string path)
        {
            if (!File.Exists(path)) return;
            var attrs = File.GetAttributes(path);
            if ((attrs & FileAttributes.ReadOnly) != 0)
            {
                File.SetAttributes(path, attrs & ~FileAttributes.ReadOnly);
            }
        }

        public static string BuildRestoreDryRunCommand(
            string snapshotDir,
            string restoreTargetDir,
            IEnumerable<string> relativePaths)
        {
            static string QuoteCli(string raw)
            {
                var cleaned = (raw ?? string.Empty).Replace("\r", "").Replace("\n", "").Replace("\0", "").Replace("\"", "").Trim();
                if (cleaned.Length == 0) return "\"\"";
                if (Regex.IsMatch(cleaned, @"^[a-zA-Z]:\\?$"))
                    return $"\"{cleaned.Substring(0, 2)}\\\\\"";
                return $"\"{cleaned.TrimEnd('\\', '/')}\"";
            }

            static string CombineSubDir(string baseDir, string subDir)
            {
                if (string.IsNullOrEmpty(subDir)) return baseDir;
                string cleanBase = (baseDir ?? string.Empty).Trim().TrimEnd('\\', '/');
                if (Regex.IsMatch(cleanBase, @"^[a-zA-Z]:$"))
                    return $"{cleanBase}\\{subDir}";
                return $"{cleanBase}\\{subDir}";
            }

            var safeItems = (relativePaths ?? Array.Empty<string>())
                .Where(IsSafeRelativePath)
                .Take(12)
                .Select(p => p.Replace("\r", "").Replace("\n", "").Replace("\0", "").Replace("\"", "").Replace('/', '\\'))
                .ToList();

            if (safeItems.Count == 0)
            {
                return string.Join(" ", new[]
                {
                    "robocopy.exe",
                    QuoteCli(snapshotDir),
                    QuoteCli(restoreTargetDir),
                    "*",
                    "/L", "/E", "/NP", "/NDL", "/NJH", "/V", "/R:1", "/W:1"
                });
            }

            var groups = safeItems
                .GroupBy(norm =>
                {
                    int idx = norm.LastIndexOf('\\');
                    return idx >= 0 ? norm[..idx] : string.Empty;
                }, StringComparer.OrdinalIgnoreCase);

            var commands = new List<string>();
            foreach (var group in groups)
            {
                string subDir = group.Key;
                var fileTokens = group
                    .Select(norm =>
                    {
                        int idx = norm.LastIndexOf('\\');
                        string fileName = idx >= 0 ? norm[(idx + 1)..] : norm;
                        return fileName.Contains(' ') ? $"\"{fileName}\"" : fileName;
                    })
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();

                var parts = new List<string>
                {
                    "robocopy.exe",
                    QuoteCli(CombineSubDir(snapshotDir, subDir)),
                    QuoteCli(CombineSubDir(restoreTargetDir, subDir))
                };
                parts.AddRange(fileTokens);
                parts.AddRange(new[] { "/L", "/NP", "/NDL", "/NJH", "/V", "/R:1", "/W:1" });
                commands.Add(string.Join(" ", parts));
            }

            return string.Join(Environment.NewLine, commands);
        }

        public sealed class RestoreDryRunVerificationResult
        {
            public string CommandLine { get; set; } = string.Empty;
            public int SimulatedExitCode { get; set; }
            public RobocopyExitCodeAnalyzer.ExitCodeAnalysis ExitAnalysis { get; set; } = RobocopyExitCodeAnalyzer.Analyze(0);
            public bool IsSafeToCommit { get; set; }
            public int NewCount { get; set; }
            public int OverwriteCount { get; set; }
            public int IdenticalCount { get; set; }
            public int BlockedPathCount { get; set; }
            public List<string> PreviewLines { get; set; } = new List<string>();
        }

        public static bool CanCommitRestore(RestoreDryRunVerificationResult? verification)
        {
            if (verification == null) return false;
            return verification.IsSafeToCommit
                && verification.BlockedPathCount == 0
                && verification.ExitAnalysis.IsSuccess
                && !verification.ExitAnalysis.HasFailures
                && !verification.ExitAnalysis.IsFatal
                && !verification.ExitAnalysis.IsCancelled;
        }

        public static Task<RestoreDryRunVerificationResult> VerifyRestoreDryRunAsync(
            string snapshotDir,
            string restoreTargetDir,
            IEnumerable<string> relativePaths,
            CancellationToken cancellationToken = default)
        {
            return Task.Run(() =>
            {
                var relList = (relativePaths ?? Array.Empty<string>()).ToList();
                var res = new RestoreDryRunVerificationResult
                {
                    CommandLine = BuildRestoreDryRunCommand(snapshotDir, restoreTargetDir, relList)
                };
                res.PreviewLines.Add($"> {res.CommandLine}");
                res.PreviewLines.Add("[DRY-RUN /L] No files written or deleted.");

                if (!ValidateRestoreTarget(snapshotDir, restoreTargetDir, out var validationError))
                {
                    res.SimulatedExitCode = 16;
                    res.ExitAnalysis = RobocopyExitCodeAnalyzer.Analyze(16);
                    res.IsSafeToCommit = false;
                    res.PreviewLines.Add($"[BLOCKED] {validationError}");
                    return res;
                }

                if (!Directory.Exists(snapshotDir))
                {
                    res.SimulatedExitCode = 16;
                    res.ExitAnalysis = RobocopyExitCodeAnalyzer.Analyze(16);
                    res.IsSafeToCommit = false;
                    res.PreviewLines.Add($"[BLOCKED] 스냅샷 폴더 없음: {snapshotDir}");
                    return res;
                }

                string fullSnap = Path.GetFullPath(snapshotDir);
                string fullDst = Path.GetFullPath(restoreTargetDir);
                bool hasFailures = false;

                foreach (var rel in relList)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    if (!IsSafeRelativePath(rel))
                    {
                        res.BlockedPathCount++;
                        res.PreviewLines.Add($"[BLOCKED PATH] {rel}");
                        continue;
                    }

                    string srcFile = Path.GetFullPath(Path.Combine(fullSnap, rel));
                    string dstFile = Path.GetFullPath(Path.Combine(fullDst, rel));
                    if (!srcFile.StartsWith(fullSnap + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
                        !dstFile.StartsWith(fullDst + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    {
                        res.BlockedPathCount++;
                        res.PreviewLines.Add($"[BLOCKED BOUNDARY] {rel}");
                        continue;
                    }

                    if (!File.Exists(srcFile))
                    {
                        hasFailures = true;
                        res.PreviewLines.Add($"[MISSING SOURCE] {rel}");
                        continue;
                    }

                    if (!File.Exists(dstFile))
                    {
                        res.NewCount++;
                        res.PreviewLines.Add($"*NEW FILE       {rel}");
                    }
                    else
                    {
                        var sInfo = new FileInfo(srcFile);
                        var dInfo = new FileInfo(dstFile);
                        if (sInfo.Length == dInfo.Length && Math.Abs((sInfo.LastWriteTimeUtc - dInfo.LastWriteTimeUtc).TotalSeconds) <= 2)
                        {
                            res.IdenticalCount++;
                            res.PreviewLines.Add($"SAME (skip)     {rel}");
                        }
                        else
                        {
                            res.OverwriteCount++;
                            res.PreviewLines.Add($"*OVERWRITE      {rel}");
                        }
                    }
                }

                int code = 0;
                if (res.BlockedPathCount > 0) code |= 16;
                if (hasFailures) code |= 8;
                if (res.NewCount > 0 || res.OverwriteCount > 0) code |= 1;
                if (res.OverwriteCount > 0) code |= 2;

                res.SimulatedExitCode = code;
                res.ExitAnalysis = RobocopyExitCodeAnalyzer.Analyze(code);
                res.IsSafeToCommit = res.BlockedPathCount == 0
                    && res.ExitAnalysis.IsSuccess
                    && !res.ExitAnalysis.HasFailures
                    && !res.ExitAnalysis.IsFatal;
                res.PreviewLines.Add($"[EXIT CODE] {code} -> {res.ExitAnalysis.BitmaskSummary}");
                return res;
            }, cancellationToken);
        }

        private sealed class TreeNodeInternal
        {
            public string Key { get; set; } = string.Empty;
            public string Name { get; set; } = string.Empty;
            public string RelativePath { get; set; } = string.Empty;
            public bool IsDirectory { get; set; }
            public SnapshotFileEntryInfo? Left { get; set; }
            public SnapshotFileEntryInfo? Right { get; set; }
            public Dictionary<string, TreeNodeInternal> Children { get; } = new Dictionary<string, TreeNodeInternal>(StringComparer.OrdinalIgnoreCase);
        }

        public static string FormatSignedDeltaBytes(long deltaBytes)
        {
            if (deltaBytes > 0) return $"+{FormatBytes(deltaBytes)}";
            if (deltaBytes < 0) return $"−{FormatBytes(Math.Abs(deltaBytes))}";
            return "Δ0 B";
        }

        public static SnapshotTreeDiffSummary BuildSnapshotTreeDiff(
            string leftSnapshotName,
            IEnumerable<SnapshotFileEntryInfo> leftFiles,
            string rightSnapshotName,
            IEnumerable<SnapshotFileEntryInfo> rightFiles)
        {
            var root = new TreeNodeInternal { IsDirectory = true };

            void Insert(SnapshotFileEntryInfo entry, bool isLeft)
            {
                if (!IsSafeRelativePath(entry.RelativePath)) return;
                string norm = entry.RelativePath.Replace('/', '\\');
                var parts = norm.Split('\\');
                var cur = root;
                string acc = string.Empty;
                for (int i = 0; i < parts.Length; i++)
                {
                    bool isLast = i == parts.Length - 1;
                    string seg = parts[i];
                    acc = acc.Length == 0 ? seg : $"{acc}\\{seg}";
                    if (!cur.Children.TryGetValue(seg, out var child))
                    {
                        child = new TreeNodeInternal
                        {
                            Key = acc.ToLowerInvariant(),
                            Name = seg,
                            RelativePath = acc,
                            IsDirectory = !isLast
                        };
                        cur.Children[seg] = child;
                    }
                    else if (!isLast)
                    {
                        child.IsDirectory = true;
                    }

                    if (isLast)
                    {
                        var copy = new SnapshotFileEntryInfo
                        {
                            RelativePath = acc,
                            SizeBytes = Math.Max(0, entry.SizeBytes),
                            LastWriteTimeUtc = entry.LastWriteTimeUtc
                        };
                        if (isLeft) child.Left = copy;
                        else child.Right = copy;
                    }
                    cur = child;
                }
            }

            foreach (var lf in leftFiles ?? Array.Empty<SnapshotFileEntryInfo>()) Insert(lf, true);
            foreach (var rf in rightFiles ?? Array.Empty<SnapshotFileEntryInfo>()) Insert(rf, false);

            var summary = new SnapshotTreeDiffSummary
            {
                LeftSnapshot = leftSnapshotName ?? string.Empty,
                RightSnapshot = rightSnapshotName ?? string.Empty
            };

            SnapshotTreeDiffStatus FileStatus(TreeNodeInternal n)
            {
                if (n.Left == null && n.Right != null) return SnapshotTreeDiffStatus.Added;
                if (n.Left != null && n.Right == null) return SnapshotTreeDiffStatus.Removed;
                if (n.Left != null && n.Right != null &&
                    n.Left.SizeBytes == n.Right.SizeBytes &&
                    Math.Abs((n.Left.LastWriteTimeUtc - n.Right.LastWriteTimeUtc).TotalSeconds) <= 2)
                {
                    return SnapshotTreeDiffStatus.Unchanged;
                }
                return SnapshotTreeDiffStatus.Modified;
            }

            void Flatten(TreeNodeInternal parent, int depth)
            {
                var ordered = parent.Children.Values
                    .OrderByDescending(n => n.IsDirectory)
                    .ThenBy(n => n.Name, StringComparer.OrdinalIgnoreCase);

                foreach (var node in ordered)
                {
                    if (node.IsDirectory)
                    {
                        long lSum = 0, rSum = 0;
                        int changed = 0;
                        bool anyL = false, anyR = false, allAdd = true, allRem = true;

                        void Collect(TreeNodeInternal dir)
                        {
                            foreach (var ch in dir.Children.Values)
                            {
                                if (ch.IsDirectory) Collect(ch);
                                else
                                {
                                    var st = FileStatus(ch);
                                    if (ch.Left != null) { anyL = true; lSum += ch.Left.SizeBytes; }
                                    if (ch.Right != null) { anyR = true; rSum += ch.Right.SizeBytes; }
                                    if (st != SnapshotTreeDiffStatus.Unchanged) changed++;
                                    if (st != SnapshotTreeDiffStatus.Added) allAdd = false;
                                    if (st != SnapshotTreeDiffStatus.Removed) allRem = false;
                                }
                            }
                        }
                        Collect(node);

                        var dirStatus = (allAdd && anyR) ? SnapshotTreeDiffStatus.Added
                            : (allRem && anyL) ? SnapshotTreeDiffStatus.Removed
                            : changed > 0 ? SnapshotTreeDiffStatus.Modified
                            : SnapshotTreeDiffStatus.Unchanged;
                        long delta = rSum - lSum;
                        summary.Rows.Add(new SnapshotTreeDiffRow
                        {
                            Key = $"dir:{node.Key}",
                            Name = node.Name,
                            RelativePath = node.RelativePath,
                            IsDirectory = true,
                            Depth = depth,
                            Status = dirStatus,
                            LeftSizeBytes = anyL ? lSum : (long?)null,
                            RightSizeBytes = anyR ? rSum : (long?)null,
                            DeltaBytes = delta,
                            DeltaLabel = FormatSignedDeltaBytes(delta),
                            ChildChangedCount = changed
                        });
                        Flatten(node, depth + 1);
                    }
                    else
                    {
                        var st = FileStatus(node);
                        if (st == SnapshotTreeDiffStatus.Added) summary.AddedFiles++;
                        else if (st == SnapshotTreeDiffStatus.Removed) summary.RemovedFiles++;
                        else if (st == SnapshotTreeDiffStatus.Modified) summary.ModifiedFiles++;
                        else summary.UnchangedFiles++;

                        long lVal = node.Left?.SizeBytes ?? 0;
                        long rVal = node.Right?.SizeBytes ?? 0;
                        long delta = rVal - lVal;
                        summary.TotalBytesDelta += delta;

                        summary.Rows.Add(new SnapshotTreeDiffRow
                        {
                            Key = $"file:{node.Key}",
                            Name = node.Name,
                            RelativePath = node.RelativePath,
                            IsDirectory = false,
                            Depth = depth,
                            Status = st,
                            LeftSizeBytes = node.Left?.SizeBytes,
                            RightSizeBytes = node.Right?.SizeBytes,
                            DeltaBytes = delta,
                            DeltaLabel = FormatSignedDeltaBytes(delta)
                        });
                    }
                }
            }

            Flatten(root, 0);
            return summary;
        }

        public static Task<SnapshotTreeDiffSummary> CompareSnapshotFoldersAsync(
            string leftSnapshotDir,
            string rightSnapshotDir,
            CancellationToken cancellationToken = default)
        {
            return Task.Run(() =>
            {
                List<SnapshotFileEntryInfo> Scan(string dir)
                {
                    var list = new List<SnapshotFileEntryInfo>();
                    if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return list;
                    string root = Path.GetFullPath(dir);
                    var enumOpts = new EnumerationOptions
                    {
                        RecurseSubdirectories = true,
                        AttributesToSkip = FileAttributes.ReparsePoint,
                        IgnoreInaccessible = true
                    };
                    foreach (var file in Directory.EnumerateFiles(root, "*", enumOpts))
                    {
                        cancellationToken.ThrowIfCancellationRequested();
                        string rel = Path.GetRelativePath(root, file);
                        if (!IsSafeRelativePath(rel)) continue;
                        var info = new FileInfo(file);
                        list.Add(new SnapshotFileEntryInfo
                        {
                            RelativePath = rel,
                            SizeBytes = info.Length,
                            LastWriteTimeUtc = info.LastWriteTimeUtc
                        });
                    }
                    return list;
                }

                var leftName = Path.GetFileName(leftSnapshotDir.TrimEnd('\\', '/'));
                var rightName = Path.GetFileName(rightSnapshotDir.TrimEnd('\\', '/'));
                return BuildSnapshotTreeDiff(leftName, Scan(leftSnapshotDir), rightName, Scan(rightSnapshotDir));
            }, cancellationToken);
        }
    }
}
