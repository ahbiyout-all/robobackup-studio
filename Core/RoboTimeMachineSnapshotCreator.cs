using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

namespace RoboBackupStudio.Core
{
    public sealed class HardlinkSeedPair
    {
        public string RelativePath { get; set; } = string.Empty;
        public string PreviousSnapshotFile { get; set; } = string.Empty;
    }

    public sealed class HardlinkSeedPlan
    {
        public List<HardlinkSeedPair> UnchangedToLink { get; set; } = new List<HardlinkSeedPair>();
        public int SkippedChangedOrNew { get; set; }
    }

    public sealed class SnapshotCreationResult
    {
        public bool Success { get; set; }
        public string SnapshotFolderName { get; set; } = string.Empty;
        public string SnapshotFullPath { get; set; } = string.Empty;
        public string Mode { get; set; } = "full_copy"; // full_copy | hardlink_incremental
        public string BaseSnapshotName { get; set; } = string.Empty;
        public int HardlinkedFiles { get; set; }
        public string Message { get; set; } = string.Empty;
    }

    /// <summary>
    /// [v2.27.4] 타임머신 스냅샷 폴더(YYYYMMDD_HHMMSS) 자동 생성 및 불변(Immutable) NTFS 하드링크 증분 엔진.
    /// 주의: 변경된 파일까지 하드링크하면 Robocopy 덮어쓰기 시 이전 스냅샷 inode가 훼손되므로,
    /// 원본과 크기·수정시각(2초 FAT 오차 허용)이 완전히 동일한 파일만 선별하여 CreateHardLinkW로 연결합니다.
    /// </summary>
    public static class RoboTimeMachineSnapshotCreator
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CreateHardLinkW(string lpFileName, string lpExistingFileName, IntPtr lpSecurityAttributes);

        public static string FormatSnapshotFolderName(DateTime timestampUtc)
        {
            return timestampUtc.ToLocalTime().ToString("yyyyMMdd_HHmmss");
        }

        public static HardlinkSeedPlan PlanHardlinkSeed(
            string sourceDir,
            string previousSnapshotDir,
            string? excludedFiles = null,
            string? excludedDirs = null)
        {
            var plan = new HardlinkSeedPlan();
            if (string.IsNullOrWhiteSpace(sourceDir) || !Directory.Exists(sourceDir)) return plan;
            if (string.IsNullOrWhiteSpace(previousSnapshotDir) || !Directory.Exists(previousSnapshotDir)) return plan;

            string normSrc = Path.GetFullPath(sourceDir);
            string normPrev = Path.GetFullPath(previousSnapshotDir);
            var filePatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedFiles);
            var dirPatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedDirs);
            var stack = new Stack<string>();
            stack.Push(normSrc);

            while (stack.Count > 0)
            {
                string cur = stack.Pop();
                string[] files = Array.Empty<string>();
                try { files = Directory.GetFiles(cur); } catch { }

                foreach (var srcFile in files)
                {
                    try
                    {
                        var srcAttrs = File.GetAttributes(srcFile);
                        if ((srcAttrs & FileAttributes.ReparsePoint) != 0) continue;

                        string rel = Path.GetRelativePath(normSrc, srcFile);
                        if (filePatterns.Count > 0 &&
                            RoboDirectoryCrawler.IsExcludedFile(srcFile, Path.GetFileName(srcFile), rel, filePatterns))
                            continue;

                        string prevFile = Path.Combine(normPrev, rel);
                        if (!File.Exists(prevFile))
                        {
                            plan.SkippedChangedOrNew++;
                            continue;
                        }

                        var prevAttrs = File.GetAttributes(prevFile);
                        if ((prevAttrs & FileAttributes.ReparsePoint) != 0)
                        {
                            plan.SkippedChangedOrNew++;
                            continue;
                        }

                        var srcInfo = new FileInfo(srcFile);
                        var prevInfo = new FileInfo(prevFile);
                        bool sameSize = srcInfo.Length == prevInfo.Length;
                        bool sameMtime = Math.Abs((srcInfo.LastWriteTimeUtc - prevInfo.LastWriteTimeUtc).TotalSeconds) <= 2.0;

                        if (sameSize && sameMtime)
                        {
                            plan.UnchangedToLink.Add(new HardlinkSeedPair
                            {
                                RelativePath = rel,
                                PreviousSnapshotFile = prevFile
                            });
                        }
                        else
                        {
                            plan.SkippedChangedOrNew++;
                        }
                    }
                    catch
                    {
                        plan.SkippedChangedOrNew++;
                    }
                }

                string[] subDirs = Array.Empty<string>();
                try { subDirs = Directory.GetDirectories(cur); } catch { }
                foreach (var sub in subDirs)
                {
                    try
                    {
                        if ((File.GetAttributes(sub) & FileAttributes.ReparsePoint) != 0) continue;
                        if (dirPatterns.Count > 0)
                        {
                            string relSub = Path.GetRelativePath(normSrc, sub);
                            if (RoboDirectoryCrawler.IsExcludedDirectory(sub, Path.GetFileName(sub), relSub, dirPatterns))
                                continue;
                        }
                        stack.Push(sub);
                    }
                    catch { }
                }
            }

            return plan;
        }

        private static string? FindLatestPriorSnapshot(string repositoryPath, string currentCandidateName)
        {
            try
            {
                return Directory.GetDirectories(repositoryPath)
                    .Select(Path.GetFileName)
                    .Where(name => !string.IsNullOrEmpty(name) &&
                                   !string.Equals(name, currentCandidateName, StringComparison.OrdinalIgnoreCase))
                    .Select(name => new { Name = name!, Timestamp = RoboTimeMachineRestoreService.ParseSnapshotTimestamp(name!) })
                    .Where(x => x.Timestamp.HasValue)
                    .OrderByDescending(x => x.Timestamp!.Value)
                    .ThenByDescending(x => x.Name, StringComparer.OrdinalIgnoreCase)
                    .Select(x => x.Name)
                    .FirstOrDefault();
            }
            catch
            {
                return null;
            }
        }

        private static bool IsLocalNtfsSupported(string path)
        {
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return false;
            string clean = (path ?? string.Empty).Trim();
            if (clean.StartsWith(@"\\", StringComparison.Ordinal)) return false; // UNC SMB does not support CreateHardLinkW
            try
            {
                string? root = Path.GetPathRoot(Path.GetFullPath(clean));
                if (string.IsNullOrWhiteSpace(root)) return false;
                var di = new DriveInfo(root);
                return string.Equals(di.DriveFormat, "NTFS", StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        public static SnapshotCreationResult CreateSnapshotFolder(
            string? repositoryPath,
            DateTime? timestampUtc = null,
            bool enableHardlinkIncremental = false,
            string? sourcePathForUnchangedCheck = null,
            string? excludedFiles = null,
            string? excludedDirs = null)
        {
            string repo = (repositoryPath ?? string.Empty).Trim();
            if (!RoboSnapshotRetentionService.ValidateRepoPath(repo, out var validationError))
            {
                return new SnapshotCreationResult
                {
                    Success = false,
                    Message = $"스냅샷 보관소 경로가 안전하지 않습니다: {validationError}"
                };
            }

            try
            {
                Directory.CreateDirectory(repo);
                DateTime ts = timestampUtc ?? DateTime.UtcNow;
                string baseName = FormatSnapshotFolderName(ts);
                string candidateName = baseName;
                string candidatePath = Path.Combine(repo, candidateName);

                int suffix = 1;
                while (Directory.Exists(candidatePath) && suffix <= 99)
                {
                    candidateName = $"{baseName}_{suffix:D2}";
                    candidatePath = Path.Combine(repo, candidateName);
                    suffix++;
                }

                if (Directory.Exists(candidatePath))
                {
                    return new SnapshotCreationResult
                    {
                        Success = false,
                        Message = "동일 시각 스냅샷 폴더 충돌 한도를 초과했습니다."
                    };
                }

                Directory.CreateDirectory(candidatePath);

                int hardlinked = 0;
                string baseSnapName = string.Empty;
                string mode = "full_copy";

                if (enableHardlinkIncremental &&
                    !string.IsNullOrWhiteSpace(sourcePathForUnchangedCheck) &&
                    Directory.Exists(sourcePathForUnchangedCheck) &&
                    IsLocalNtfsSupported(repo))
                {
                    string? latest = FindLatestPriorSnapshot(repo, candidateName);
                    if (!string.IsNullOrEmpty(latest))
                    {
                        string prevPath = Path.Combine(repo, latest);
                        var plan = PlanHardlinkSeed(sourcePathForUnchangedCheck, prevPath, excludedFiles, excludedDirs);
                        foreach (var pair in plan.UnchangedToLink)
                        {
                            try
                            {
                                string dstFile = Path.Combine(candidatePath, pair.RelativePath);
                                string? dstDir = Path.GetDirectoryName(dstFile);
                                if (!string.IsNullOrWhiteSpace(dstDir)) Directory.CreateDirectory(dstDir);
                                if (!File.Exists(dstFile) && CreateHardLinkW(dstFile, pair.PreviousSnapshotFile, IntPtr.Zero))
                                {
                                    hardlinked++;
                                }
                            }
                            catch { }
                        }

                        if (hardlinked > 0)
                        {
                            mode = "hardlink_incremental";
                            baseSnapName = latest;
                        }
                    }
                }

                string msg = mode == "hardlink_incremental"
                    ? $"증분 하드링크 스냅샷 생성 완료: {candidateName} (기준 {baseSnapName}, 변경 없음 {hardlinked:N0}개 파일 0-byte 연결)"
                    : $"타임머신 스냅샷 폴더 생성 완료: {candidateName}";

                return new SnapshotCreationResult
                {
                    Success = true,
                    SnapshotFolderName = candidateName,
                    SnapshotFullPath = candidatePath,
                    Mode = mode,
                    BaseSnapshotName = baseSnapName,
                    HardlinkedFiles = hardlinked,
                    Message = msg
                };
            }
            catch (Exception ex)
            {
                return new SnapshotCreationResult
                {
                    Success = false,
                    Message = $"스냅샷 폴더 생성 실패: {ex.Message}"
                };
            }
        }

        public static string BuildHeadlessCliCommand(
            string exePath,
            string? profileName = null,
            bool runQueue = false,
            bool createSnapshot = false,
            bool verifyHash = false,
            bool autoPrune = false,
            bool dryRun = false)
        {
            string safeExe = string.IsNullOrWhiteSpace(exePath) ? "RoboBackupStudio.exe" : exePath.Trim().Replace("\"", "");
            var parts = new List<string> { $"\"{safeExe}\"" };

            if (runQueue)
            {
                parts.Add("--run-queue");
            }
            else if (!string.IsNullOrWhiteSpace(profileName))
            {
                string safeName = profileName.Trim().Replace("\"", "").Replace("\r", "").Replace("\n", "");
                parts.Add("--run-profile");
                parts.Add($"\"{safeName}\"");
            }

            if (createSnapshot) parts.Add("--snapshot");
            if (verifyHash) parts.Add("--verify-hash");
            if (autoPrune) parts.Add("--prune");
            if (dryRun) parts.Add("--dry-run");

            return string.Join(" ", parts);
        }
    }
}
