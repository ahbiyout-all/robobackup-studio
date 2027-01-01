using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace RoboBackupStudio.Core
{
    public sealed class DiskSpaceCheckResult
    {
        public string Status { get; set; } = "info"; // ok | warn | insufficient | info
        public string TargetPath { get; set; } = string.Empty;
        public long FreeBytes { get; set; }
        public long TotalBytes { get; set; }
        public long RequiredBytes { get; set; }
        public long ReserveBytes { get; set; }
        public bool CanProceed { get; set; } = true;
        public string Message { get; set; } = string.Empty;
    }

    public sealed class LogRotationResult
    {
        public int KeptFiles { get; set; }
        public int DeletedFiles { get; set; }
        public long ReclaimedBytes { get; set; }
        public List<string> DeletedNames { get; set; } = new List<string>();
        public string SummaryMessage { get; set; } = string.Empty;
    }

    /// <summary>
    /// [v2.26.0] 백업 전 대상 드라이브 여유 공간 검사(DriveInfo) 및 로그 파일 자동 로테이션 서비스.
    /// </summary>
    public static class DiskSpaceAndLogService
    {
        public static DiskSpaceCheckResult CheckDestinationFreeSpace(
            string? destinationPath,
            long estimatedRequiredBytes = 0,
            long reserveMb = 512)
        {
            string target = (destinationPath ?? string.Empty).Trim();
            long reserveBytes = Math.Max(0L, reserveMb) * 1024L * 1024L;
            long reqBytes = Math.Max(0L, estimatedRequiredBytes);

            if (string.IsNullOrWhiteSpace(target))
            {
                return new DiskSpaceCheckResult
                {
                    Status = "warn",
                    CanProceed = false,
                    Message = "대상 경로가 비어 있어 디스크 여유 공간을 확인할 수 없습니다."
                };
            }

            // Unmapped UNC shares cannot reliably report space via DriveInfo
            if (target.StartsWith(@"\\", StringComparison.Ordinal) || target.StartsWith("//", StringComparison.Ordinal))
            {
                return new DiskSpaceCheckResult
                {
                    Status = "info",
                    TargetPath = target,
                    RequiredBytes = reqBytes,
                    ReserveBytes = reserveBytes,
                    CanProceed = true,
                    Message = "UNC 네트워크 경로는 로컬 DriveInfo 여유 공간 조회가 제한되어 건너뜁니다."
                };
            }

            try
            {
                string? root = Path.GetPathRoot(Path.GetFullPath(target));
                if (string.IsNullOrWhiteSpace(root))
                {
                    return new DiskSpaceCheckResult
                    {
                        Status = "warn",
                        TargetPath = target,
                        CanProceed = true,
                        Message = "드라이브 루트를 확인할 수 없어 여유 공간 사전 점검을 건너뜁니다."
                    };
                }

                var drive = new DriveInfo(root);
                if (!drive.IsReady)
                {
                    return new DiskSpaceCheckResult
                    {
                        Status = "insufficient",
                        TargetPath = target,
                        CanProceed = false,
                        Message = $"대상 드라이브({root})가 준비되지 않았거나 연결되어 있지 않습니다."
                    };
                }

                long free = drive.AvailableFreeSpace;
                long total = drive.TotalSize;
                long needed = reqBytes + reserveBytes;

                if (needed > 0 && free < needed)
                {
                    return new DiskSpaceCheckResult
                    {
                        Status = "insufficient",
                        TargetPath = target,
                        FreeBytes = free,
                        TotalBytes = total,
                        RequiredBytes = reqBytes,
                        ReserveBytes = reserveBytes,
                        CanProceed = false,
                        Message = $"여유 공간 부족: 사용 가능 {FormatBytes(free)} < 필요+예비 {FormatBytes(needed)}"
                    };
                }

                if (free < Math.Max(reserveBytes * 2, 1024L * 1024L * 1024L))
                {
                    return new DiskSpaceCheckResult
                    {
                        Status = "warn",
                        TargetPath = target,
                        FreeBytes = free,
                        TotalBytes = total,
                        RequiredBytes = reqBytes,
                        ReserveBytes = reserveBytes,
                        CanProceed = true,
                        Message = $"여유 공간 주의: {root} 남은 용량 {FormatBytes(free)} / 전체 {FormatBytes(total)}"
                    };
                }

                return new DiskSpaceCheckResult
                {
                    Status = "ok",
                    TargetPath = target,
                    FreeBytes = free,
                    TotalBytes = total,
                    RequiredBytes = reqBytes,
                    ReserveBytes = reserveBytes,
                    CanProceed = true,
                    Message = $"여유 공간 정상: {root} 사용 가능 {FormatBytes(free)} / 전체 {FormatBytes(total)}"
                };
            }
            catch (Exception ex)
            {
                return new DiskSpaceCheckResult
                {
                    Status = "warn",
                    TargetPath = target,
                    CanProceed = true,
                    Message = $"여유 공간 조회 중 경고: {ex.Message}"
                };
            }
        }

        public static LogRotationResult RotateLogFiles(
            string logDirectory,
            int maxFiles = 30,
            long maxTotalSizeMb = 100,
            string? activeLogFilePath = null)
        {
            var result = new LogRotationResult();
            if (string.IsNullOrWhiteSpace(logDirectory) || !Directory.Exists(logDirectory))
            {
                result.SummaryMessage = "로테이션할 로그 디렉터리가 없습니다.";
                return result;
            }

            string normalizedActive = string.Empty;
            if (!string.IsNullOrWhiteSpace(activeLogFilePath))
            {
                try { normalizedActive = Path.GetFullPath(activeLogFilePath); } catch { normalizedActive = string.Empty; }
            }

            int safeMaxFiles = Math.Max(1, maxFiles);
            long maxBytes = Math.Max(1L, maxTotalSizeMb) * 1024L * 1024L;

            List<FileInfo> files;
            try
            {
                files = new DirectoryInfo(logDirectory)
                    .GetFiles("*.txt", SearchOption.TopDirectoryOnly)
                    .Where(f =>
                        (f.Name.StartsWith("RoboBackup_Log_", StringComparison.OrdinalIgnoreCase) ||
                         f.Name.StartsWith("RoboBackup_Report_", StringComparison.OrdinalIgnoreCase)))
                    .OrderByDescending(f => f.LastWriteTimeUtc)
                    .ThenByDescending(f => f.Name, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }
            catch (Exception ex)
            {
                result.SummaryMessage = $"로그 디렉터리 조회 실패: {ex.Message}";
                return result;
            }

            long runningBytes = 0;
            int keptCount = 0;

            foreach (var file in files)
            {
                bool isActive = !string.IsNullOrEmpty(normalizedActive) &&
                                string.Equals(Path.GetFullPath(file.FullName), normalizedActive, StringComparison.OrdinalIgnoreCase);

                bool overCount = keptCount >= safeMaxFiles;
                bool overSize = (runningBytes + file.Length) > maxBytes;

                if (!isActive && (overCount || overSize))
                {
                    try
                    {
                        long len = file.Length;
                        file.Delete();
                        result.DeletedFiles++;
                        result.ReclaimedBytes += len;
                        result.DeletedNames.Add(file.Name);
                    }
                    catch
                    {
                        keptCount++;
                        runningBytes += file.Length;
                    }
                }
                else
                {
                    keptCount++;
                    runningBytes += file.Length;
                }
            }

            result.KeptFiles = keptCount;
            result.SummaryMessage = $"로그 로테이션 완료 · 유지 {result.KeptFiles}개 / 삭제 {result.DeletedFiles}개 (회수 {FormatBytes(result.ReclaimedBytes)})";
            return result;
        }

        private static string FormatBytes(long bytes)
        {
            if (bytes < 1024) return $"{bytes} B";
            double kb = bytes / 1024.0;
            if (kb < 1024) return $"{kb:F1} KB";
            double mb = kb / 1024.0;
            if (mb < 1024) return $"{mb:F1} MB";
            return $"{mb / 1024.0:F2} GB";
        }
    }
}
