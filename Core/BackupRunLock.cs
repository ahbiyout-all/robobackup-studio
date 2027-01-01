using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace RoboBackupStudio.Core
{
    public sealed class BackupRunLockInfo
    {
        public int ProcessId { get; set; }
        public string ProfileName { get; set; } = string.Empty;
        public string TargetPath { get; set; } = string.Empty;
        public string TriggerSource { get; set; } = "cli";
        public string StartedAtUtc { get; set; } = DateTime.UtcNow.ToString("O");
    }

    public sealed class BackupRunLockAcquireResult
    {
        public bool Acquired { get; set; }
        public BackupRunLock? Lock { get; set; }
        public string LockKey { get; set; } = string.Empty;
        public string LockFilePath { get; set; } = string.Empty;
        public string ExistingHolderSummary { get; set; } = string.Empty;
    }

    /// <summary>
    /// [v2.27.4] 동일 대상 경로(/MIR 등)에 대한 GUI·CLI·작업 스케줄러 간 동시 실행 충돌을
    /// OS 레벨 독점 파일 잠금(FileShare.None)으로 차단하는 크로스 프로세스 실행 락.
    /// 프로세스가 비정상 종료되어도 Windows가 파일 핸들을 자동 해제하므로 스테일 락이 남지 않습니다.
    /// </summary>
    public sealed class BackupRunLock : IDisposable
    {
        private FileStream? _stream;
        private bool _disposed;

        public string LockKey { get; }
        public string LockFilePath { get; }
        public BackupRunLockInfo Info { get; }

        private BackupRunLock(FileStream stream, string lockKey, string lockFilePath, BackupRunLockInfo info)
        {
            _stream = stream;
            LockKey = lockKey;
            LockFilePath = lockFilePath;
            Info = info;
        }

        public static string DefaultLockDirectory =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "locks");

        public static string ComputeLockKey(string targetPath, string? profileId = null)
        {
            string normalizedTarget = (targetPath ?? string.Empty).Trim().Replace('/', '\\').TrimEnd('\\').ToLowerInvariant();
            string basis = string.IsNullOrWhiteSpace(normalizedTarget)
                ? $"profile:{(profileId ?? "default").Trim().ToLowerInvariant()}"
                : $"target:{normalizedTarget}";

            byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(basis));
            return Convert.ToHexString(hash)[..16].ToLowerInvariant();
        }

        public static BackupRunLockAcquireResult TryAcquire(
            string targetPath,
            string? profileName = null,
            string triggerSource = "cli",
            string? profileId = null,
            string? lockDirectory = null)
        {
            string dir = string.IsNullOrWhiteSpace(lockDirectory) ? DefaultLockDirectory : lockDirectory;
            string key = ComputeLockKey(targetPath, profileId);
            string lockPath = Path.Combine(dir, $"run_{key}.lock");

            try
            {
                Directory.CreateDirectory(dir);
                var info = new BackupRunLockInfo
                {
                    ProcessId = Environment.ProcessId,
                    ProfileName = profileName ?? string.Empty,
                    TargetPath = targetPath ?? string.Empty,
                    TriggerSource = string.IsNullOrWhiteSpace(triggerSource) ? "cli" : triggerSource,
                    StartedAtUtc = DateTime.UtcNow.ToString("O")
                };

                var fs = new FileStream(lockPath, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                string metaPath = lockPath + ".meta";
                try
                {
                    string json = JsonSerializer.Serialize(info);
                    byte[] bytes = Encoding.UTF8.GetBytes(json);
                    fs.SetLength(0);
                    fs.Write(bytes, 0, bytes.Length);
                    fs.Flush(true);
                    // Sidecar metadata file allows contending processes to read holder details
                    // even though Windows blocks reading a FileShare.None handle directly.
                    File.WriteAllText(metaPath, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                }
                catch
                {
                    // Lock handle itself is already held exclusively; ignore metadata write failure.
                }

                return new BackupRunLockAcquireResult
                {
                    Acquired = true,
                    Lock = new BackupRunLock(fs, key, lockPath, info),
                    LockKey = key,
                    LockFilePath = lockPath
                };
            }
            catch (IOException)
            {
                string holder = ReadExistingHolderSummary(lockPath);
                return new BackupRunLockAcquireResult
                {
                    Acquired = false,
                    LockKey = key,
                    LockFilePath = lockPath,
                    ExistingHolderSummary = holder
                };
            }
            catch (Exception ex)
            {
                return new BackupRunLockAcquireResult
                {
                    Acquired = false,
                    LockKey = key,
                    LockFilePath = lockPath,
                    ExistingHolderSummary = $"잠금 파일 생성 실패: {ex.Message}"
                };
            }
        }

        private static string ReadExistingHolderSummary(string lockPath)
        {
            foreach (string candidate in new[] { lockPath + ".meta", lockPath })
            {
                try
                {
                    if (!File.Exists(candidate)) continue;
                    using var fs = new FileStream(candidate, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                    using var reader = new StreamReader(fs, Encoding.UTF8);
                    string raw = reader.ReadToEnd();
                    if (!string.IsNullOrWhiteSpace(raw))
                    {
                        var info = JsonSerializer.Deserialize<BackupRunLockInfo>(raw);
                        if (info != null)
                        {
                            return $"다른 백업 프로세스가 동일 대상을 실행 중입니다 (PID={info.ProcessId}, 작업={info.ProfileName}, 시작={info.StartedAtUtc})";
                        }
                    }
                }
                catch { }
            }
            return "다른 백업 프로세스가 동일 대상 폴더를 이미 사용 중입니다.";
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            try
            {
                _stream?.Dispose();
            }
            catch { }
            _stream = null;
            try
            {
                string metaPath = LockFilePath + ".meta";
                if (File.Exists(metaPath)) File.Delete(metaPath);
            }
            catch { }
            // Intentionally keep the tiny .lock file in place instead of unlinking after release
            // to prevent TOCTOU races where another process acquires a new handle on a replaced inode.
        }
    }
}
