using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.24.0] GitHub Releases 기반 사용자 확인형 셀프 업데이트(Self-Update) 엔진
    /// - 공식 GitHub HTTPS 엔드포인트 검증, 스트리밍 다운로드 + 진행률 보고
    /// - Windows PE 헤더('MZ') & SHA-256 무결성 해시 검증 및 SemVer 비교
    /// - Inno Setup 설치형(/SILENT 또는 마법사) 및 Portable 단일 EXE 자동 교체 + 롤백 복구 + 자동 재시작 지원
    /// </summary>
    public static class SelfUpdateService
    {
        public enum UpdatePackageType
        {
            SetupInstaller,
            PortableExecutable
        }

        public sealed class ReleaseAssetCandidate
        {
            public string Name { get; init; } = string.Empty;
            public string DownloadUrl { get; init; } = string.Empty;
            public long SizeBytes { get; init; }
            public string ExpectedSha256 { get; init; } = string.Empty;
            public UpdatePackageType PackageType { get; init; }

            public string PackageTypeLabel => PackageType == UpdatePackageType.SetupInstaller
                ? "설치 관리자 (Inno Setup)"
                : "포터블 단일 실행 파일 (Portable)";

            public string SizeDisplay
            {
                get
                {
                    if (SizeBytes <= 0) return "크기 정보 없음";
                    if (SizeBytes >= 1024L * 1024L)
                        return $"{SizeBytes / (1024.0 * 1024.0):F1} MB";
                    return $"{Math.Max(1, SizeBytes / 1024.0):F0} KB";
                }
            }
        }

        public sealed class UpdateDownloadProgress
        {
            public long BytesDownloaded { get; init; }
            public long TotalBytes { get; init; }
            public double Percentage { get; init; }
            public string ProgressText { get; init; } = string.Empty;
        }

        public sealed class DownloadedUpdatePackage
        {
            public ReleaseAssetCandidate Asset { get; init; } = new();
            public string LocalFilePath { get; init; } = string.Empty;
            public string ActualSha256 { get; init; } = string.Empty;
            public bool VerifiedPeHeader { get; init; }
            public bool VerifiedSha256Match { get; init; }
            public string VerificationSummary { get; init; } = string.Empty;
        }

        public static string GetUpdatesDirectory()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "Updates");
        }

        public static string GetCurrentExecutablePath()
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(Environment.ProcessPath) && File.Exists(Environment.ProcessPath))
                    return Environment.ProcessPath;
            }
            catch { }

            try
            {
                string? mainModule = Process.GetCurrentProcess().MainModule?.FileName;
                if (!string.IsNullOrWhiteSpace(mainModule) && File.Exists(mainModule))
                    return mainModule;
            }
            catch { }

            return Path.Combine(AppContext.BaseDirectory, "RoboBackupStudio.exe");
        }

        public static bool IsInstalledApplication()
        {
            try
            {
                string baseDir = AppContext.BaseDirectory;
                if (File.Exists(Path.Combine(baseDir, "unins000.exe")))
                    return true;

                string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string pfx86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
                if ((!string.IsNullOrEmpty(pf) && baseDir.StartsWith(pf, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrEmpty(pfx86) && baseDir.StartsWith(pfx86, StringComparison.OrdinalIgnoreCase)))
                {
                    return true;
                }
            }
            catch { }
            return false;
        }

        public static bool IsAllowedGitHubDownloadUrl(string? url)
        {
            if (string.IsNullOrWhiteSpace(url)) return false;
            if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)) return false;
            if (!string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
                return false;

            string host = uri.Host.ToLowerInvariant();
            return host == "github.com" ||
                   host.EndsWith(".github.com", StringComparison.Ordinal) ||
                   host == "githubusercontent.com" ||
                   host.EndsWith(".githubusercontent.com", StringComparison.Ordinal);
        }

        public static int CompareVersions(string? v1, string? v2)
        {
            static (int[] Nums, string[] PreIds) SplitVersion(string? raw)
            {
                string clean = (raw ?? string.Empty).Trim().TrimStart('v', 'V');
                int plusIdx = clean.IndexOf('+');
                if (plusIdx >= 0) clean = clean[..plusIdx];

                int dashIdx = clean.IndexOf('-');
                string core = dashIdx >= 0 ? clean[..dashIdx] : clean;
                string pre = dashIdx >= 0 ? clean[(dashIdx + 1)..].ToLowerInvariant() : string.Empty;

                var nums = core
                    .Split('.', StringSplitOptions.RemoveEmptyEntries)
                    .Select(seg => int.TryParse(seg, out int val) && val >= 0 ? val : 0)
                    .ToArray();
                var preIds = string.IsNullOrEmpty(pre)
                    ? Array.Empty<string>()
                    : pre.Split('.', StringSplitOptions.RemoveEmptyEntries);

                return (nums, preIds);
            }

            static int ComparePrerelease(string[] a, string[] b)
            {
                if (a.Length == 0 && b.Length == 0) return 0;
                if (a.Length == 0) return 1;
                if (b.Length == 0) return -1;

                int minLen = Math.Min(a.Length, b.Length);
                for (int i = 0; i < minLen; i++)
                {
                    if (string.Equals(a[i], b[i], StringComparison.Ordinal)) continue;
                    bool aNum = int.TryParse(a[i], out int av);
                    bool bNum = int.TryParse(b[i], out int bv);
                    if (aNum && bNum) return av.CompareTo(bv);
                    if (aNum) return -1;
                    if (bNum) return 1;
                    return string.Compare(a[i], b[i], StringComparison.Ordinal);
                }
                return a.Length.CompareTo(b.Length);
            }

            var p1 = SplitVersion(v1);
            var p2 = SplitVersion(v2);
            int maxLen = Math.Max(p1.Nums.Length, p2.Nums.Length);

            for (int i = 0; i < maxLen; i++)
            {
                int n1 = i < p1.Nums.Length ? p1.Nums[i] : 0;
                int n2 = i < p2.Nums.Length ? p2.Nums[i] : 0;
                if (n1 > n2) return 1;
                if (n1 < n2) return -1;
            }

            return ComparePrerelease(p1.PreIds, p2.PreIds);
        }

        public static bool ValidatePeHeaderAndSize(
            string filePath,
            out string errorMessage,
            int minFileSizeBytes = 65536)
        {
            errorMessage = string.Empty;

            if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
            {
                errorMessage = "검증할 업데이트 패키지 파일을 찾을 수 없습니다.";
                return false;
            }

            var fi = new FileInfo(filePath);
            if (fi.Length < minFileSizeBytes)
            {
                errorMessage = "다운로드된 파일 크기가 정상 실행 파일 규격보다 작아 손상이 의심됩니다.";
                return false;
            }

            using var stream = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            byte[] magic = new byte[2];
            int read = stream.Read(magic, 0, 2);
            if (read != 2 || magic[0] != 0x4D || magic[1] != 0x5A)
            {
                errorMessage = "다운로드된 파일이 유효한 Windows 실행 파일(PE/MZ)이 아닙니다.";
                return false;
            }

            return true;
        }

        public static bool ValidateDownloadedBinaryFile(
            string filePath,
            string? expectedSha256,
            out string actualSha256,
            out string errorMessage,
            int minFileSizeBytes = 65536)
        {
            actualSha256 = string.Empty;
            if (!ValidatePeHeaderAndSize(filePath, out errorMessage, minFileSizeBytes))
                return false;

            using var stream = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            using var sha256 = SHA256.Create();
            byte[] hash = sha256.ComputeHash(stream);
            actualSha256 = Convert.ToHexString(hash).ToLowerInvariant();

            if (!string.IsNullOrWhiteSpace(expectedSha256) &&
                !string.Equals(actualSha256, expectedSha256.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                errorMessage = $"SHA-256 해시 불일치!\n기대값: {expectedSha256.Trim()}\n실측값: {actualSha256}";
                return false;
            }

            return true;
        }

        public static List<ReleaseAssetCandidate> ParseReleaseAssets(JsonElement root)
        {
            var list = new List<ReleaseAssetCandidate>();
            if (!root.TryGetProperty("assets", out var assetsElem) || assetsElem.ValueKind != JsonValueKind.Array)
                return list;

            foreach (var asset in assetsElem.EnumerateArray())
            {
                string name = asset.TryGetProperty("name", out var an) ? an.GetString() ?? "" : "";
                string downloadUrl = asset.TryGetProperty("browser_download_url", out var bdu) ? bdu.GetString() ?? "" : "";
                long size = asset.TryGetProperty("size", out var sz) && sz.TryGetInt64(out long sVal) ? sVal : 0L;

                string expectedSha256 = "";
                if (asset.TryGetProperty("digest", out var digestElem) && digestElem.ValueKind == JsonValueKind.String)
                {
                    string rawDigest = digestElem.GetString() ?? "";
                    if (rawDigest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
                    {
                        expectedSha256 = rawDigest.Substring("sha256:".Length).Trim().ToLowerInvariant();
                    }
                }

                if (string.IsNullOrWhiteSpace(name) || !name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                    continue;
                if (!IsAllowedGitHubDownloadUrl(downloadUrl))
                    continue;

                bool isSetup = name.Contains("Setup", StringComparison.OrdinalIgnoreCase) ||
                               name.Contains("Installer", StringComparison.OrdinalIgnoreCase);

                list.Add(new ReleaseAssetCandidate
                {
                    Name = name,
                    DownloadUrl = downloadUrl,
                    SizeBytes = size,
                    ExpectedSha256 = expectedSha256,
                    PackageType = isSetup ? UpdatePackageType.SetupInstaller : UpdatePackageType.PortableExecutable
                });
            }

            return list;
        }

        public static ReleaseAssetCandidate? SelectPreferredAsset(IReadOnlyList<ReleaseAssetCandidate> candidates)
        {
            if (candidates == null || candidates.Count == 0)
                return null;

            bool isInstalled = IsInstalledApplication();
            if (isInstalled)
            {
                return candidates.FirstOrDefault(c => c.PackageType == UpdatePackageType.SetupInstaller)
                       ?? candidates.FirstOrDefault(c => c.PackageType == UpdatePackageType.PortableExecutable)
                       ?? candidates[0];
            }

            // 포터블 단일 파일 실행 환경에서는 Portable 자산을 우선하고, 없으면 Setup 인스톨러를 사용합니다.
            return candidates.FirstOrDefault(c => c.PackageType == UpdatePackageType.PortableExecutable)
                   ?? candidates.FirstOrDefault(c => c.PackageType == UpdatePackageType.SetupInstaller)
                   ?? candidates[0];
        }

        public static async Task<DownloadedUpdatePackage> DownloadAndVerifyAssetAsync(
            ReleaseAssetCandidate asset,
            string currentAppVersion,
            IProgress<UpdateDownloadProgress>? progress,
            CancellationToken cancellationToken)
        {
            if (asset == null || !IsAllowedGitHubDownloadUrl(asset.DownloadUrl))
                throw new InvalidOperationException("신뢰할 수 있는 공식 GitHub HTTPS 다운로드 URL이 아닙니다.");

            string updatesDir = GetUpdatesDirectory();
            Directory.CreateDirectory(updatesDir);

            string safeFileName = SanitizeExeFileName(asset.Name);
            string finalPath = Path.Combine(updatesDir, safeFileName);
            string partPath = finalPath + ".part";

            try
            {
                if (File.Exists(partPath))
                    File.Delete(partPath);
            }
            catch { }

            using var client = new HttpClient();
            client.Timeout = TimeSpan.FromMinutes(10);
            client.DefaultRequestHeaders.UserAgent.Add(
                new ProductInfoHeaderValue("RoboBackupStudio-SelfUpdater", currentAppVersion.TrimStart('v', 'V')));

            using var response = await client.GetAsync(
                asset.DownloadUrl,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);

            response.EnsureSuccessStatusCode();

            string? finalUri = response.RequestMessage?.RequestUri?.ToString();
            if (!string.IsNullOrEmpty(finalUri) && !IsAllowedGitHubDownloadUrl(finalUri))
                throw new InvalidOperationException($"허용되지 않은 리다이렉트 호스트입니다: {finalUri}");

            long totalBytes = response.Content.Headers.ContentLength ?? asset.SizeBytes;
            long downloaded = 0;

            using var hasher = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);

            try
            {
                await using var remoteStream = await response.Content.ReadAsStreamAsync(cancellationToken);
                await using var fileStream = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);

                byte[] buffer = new byte[81920];
                DateTime lastReport = DateTime.MinValue;
                int bytesRead;

                while ((bytesRead = await remoteStream.ReadAsync(buffer.AsMemory(0, buffer.Length), cancellationToken)) > 0)
                {
                    await fileStream.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
                    hasher.AppendData(buffer, 0, bytesRead);
                    downloaded += bytesRead;

                    DateTime now = DateTime.UtcNow;
                    if ((now - lastReport).TotalMilliseconds >= 100 || (totalBytes > 0 && downloaded >= totalBytes))
                    {
                        lastReport = now;
                        double pct = totalBytes > 0 ? Math.Min(100.0, (downloaded * 100.0) / totalBytes) : 0.0;
                        string text = totalBytes > 0
                            ? $"{downloaded / (1024.0 * 1024.0):F1} MB / {totalBytes / (1024.0 * 1024.0):F1} MB ({pct:F0}%)"
                            : $"{downloaded / (1024.0 * 1024.0):F1} MB 다운로드 완료";

                        progress?.Report(new UpdateDownloadProgress
                        {
                            BytesDownloaded = downloaded,
                            TotalBytes = totalBytes,
                            Percentage = pct,
                            ProgressText = text
                        });
                    }
                }

                await fileStream.FlushAsync(cancellationToken);
            }
            catch
            {
                TryDeleteFile(partPath);
                throw;
            }

            // 파일 크기 및 Windows PE('MZ') 헤더 무결성 검사 (공통 검증기 재사용)
            if (!ValidatePeHeaderAndSize(partPath, out string peValidationError))
            {
                TryDeleteFile(partPath);
                throw new InvalidDataException(peValidationError);
            }
            bool isPeHeaderValid = true;

            string actualSha256 = Convert.ToHexString(hasher.GetHashAndReset()).ToLowerInvariant();
            bool hasExpectedHash = !string.IsNullOrWhiteSpace(asset.ExpectedSha256);
            bool sha256Matched = !hasExpectedHash ||
                                 string.Equals(actualSha256, asset.ExpectedSha256, StringComparison.OrdinalIgnoreCase);

            if (!sha256Matched)
            {
                TryDeleteFile(partPath);
                throw new InvalidDataException(
                    $"SHA-256 해시 불일치!\n기대값: {asset.ExpectedSha256}\n실측값: {actualSha256}");
            }

            File.Move(partPath, finalPath, overwrite: true);

            string verificationSummary = hasExpectedHash
                ? $"PE(MZ) 정상 · GitHub SHA-256 일치 확인 ({actualSha256[..12]}...)"
                : $"PE(MZ) 정상 · SHA-256: {actualSha256[..16]}...";

            return new DownloadedUpdatePackage
            {
                Asset = asset,
                LocalFilePath = finalPath,
                ActualSha256 = actualSha256,
                VerifiedPeHeader = isPeHeaderValid,
                VerifiedSha256Match = sha256Matched,
                VerificationSummary = verificationSummary
            };
        }

        public static bool LaunchUpdaterScriptAndPrepareExit(
            DownloadedUpdatePackage package,
            bool silentInstallerMode,
            out string errorMessage)
        {
            errorMessage = string.Empty;

            try
            {
                if (package == null || string.IsNullOrWhiteSpace(package.LocalFilePath) || !File.Exists(package.LocalFilePath))
                {
                    errorMessage = "다운로드된 업데이트 패키지를 찾을 수 없습니다.";
                    return false;
                }

                string currentExe = GetCurrentExecutablePath();
                if (string.IsNullOrWhiteSpace(currentExe) || !File.Exists(currentExe))
                {
                    errorMessage = "현재 실행 파일 경로를 확인할 수 없어 자동 업데이트를 진행할 수 없습니다.";
                    return false;
                }

                int currentPid = Environment.ProcessId;
                string updatesDir = GetUpdatesDirectory();
                Directory.CreateDirectory(updatesDir);
                string updateLogPath = Path.Combine(updatesDir, "last_self_update.log");
                string scriptPath = Path.Combine(Path.GetTempPath(), $"RoboBackupStudio_SelfUpdate_{currentPid}.cmd");

                string cleanDownloaded = SanitizeBatchPath(package.LocalFilePath);
                string cleanCurrentExe = SanitizeBatchPath(currentExe);
                string cleanBackupExe = SanitizeBatchPath(currentExe + ".bak");
                string cleanLogPath = SanitizeBatchPath(updateLogPath);

                var sb = new StringBuilder();
                sb.AppendLine("@echo off");
                sb.AppendLine("chcp 65001 > nul");
                sb.AppendLine($"title RoboBackup Studio Self-Updater (PID {currentPid})");
                sb.AppendLine($"echo [%DATE% %TIME%] Starting self-update for PID {currentPid}... > \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                sb.AppendLine();
                sb.AppendLine("REM Wait up to 30s until old RoboBackupStudio.exe exits cleanly");
                sb.AppendLine("set /a WAIT_COUNT=0");
                sb.AppendLine(":WAIT_EXIT");
                sb.AppendLine($"tasklist /FI \"PID eq {currentPid}\" /FO CSV /NH 2>nul | findstr /R /C:\"^\\\"[^\\\"]*\\\",\\\"{currentPid}\\\",\" >nul");
                sb.AppendLine("if %errorlevel% neq 0 goto :PROCESS_EXITED");
                sb.AppendLine("set /a WAIT_COUNT+=1");
                sb.AppendLine("if %WAIT_COUNT% geq 30 goto :PROCESS_EXITED");
                sb.AppendLine("timeout /t 1 /nobreak >nul");
                sb.AppendLine("goto :WAIT_EXIT");
                sb.AppendLine();
                sb.AppendLine(":PROCESS_EXITED");
                sb.AppendLine("timeout /t 1 /nobreak >nul");

                if (package.Asset.PackageType == UpdatePackageType.SetupInstaller)
                {

                    if (silentInstallerMode)
                    {
                        string pfInstallExe = SanitizeBatchPath(Path.Combine(
                            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                            "RoboBackup Studio",
                            "RoboBackupStudio.exe"));
                        sb.AppendLine($"echo [%DATE% %TIME%] Launching silent Setup installer... >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                        sb.AppendLine($"\"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanDownloaded)}\" /SP- /SILENT /SUPPRESSMSGBOXES /CLOSEAPPLICATIONS /NORESTART");
                        sb.AppendLine("set SETUP_EXIT=%ERRORLEVEL%");
                        sb.AppendLine($"echo [%DATE% %TIME%] Setup exit code: %SETUP_EXIT% >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                        sb.AppendLine("if %SETUP_EXIT% equ 0 (");
                        sb.AppendLine("    timeout /t 1 /nobreak >nul");
                        sb.AppendLine($"    if exist \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\" (");
                        sb.AppendLine($"        start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\"");
                        sb.AppendLine($"    ) else if exist \"{RobocopyCommandBuilder.EscapeBatchCommandLine(pfInstallExe)}\" (");
                        sb.AppendLine($"        start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(pfInstallExe)}\"");
                        sb.AppendLine("    )");
                        sb.AppendLine(") else (");
                        sb.AppendLine("    REM Fall back to interactive Setup wizard if silent install returned error");
                        sb.AppendLine($"    start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanDownloaded)}\"");
                        sb.AppendLine(")");
                    }
                    else
                    {
                        sb.AppendLine($"echo [%DATE% %TIME%] Launching interactive Setup installer... >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                        sb.AppendLine($"start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanDownloaded)}\"");
                    }
                }
                else
                {
                    // Portable single-file EXE swap with automatic rollback protection
                    sb.AppendLine($"echo [%DATE% %TIME%] Creating rollback backup... >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                    sb.AppendLine($"copy /y \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanBackupExe)}\" >nul 2>&1");
                    sb.AppendLine();
                    sb.AppendLine("set /a COPY_TRY=0");
                    sb.AppendLine(":COPY_RETRY");
                    sb.AppendLine($"copy /y \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanDownloaded)}\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\" >nul 2>&1");
                    sb.AppendLine("if %errorlevel% equ 0 goto :COPY_OK");
                    sb.AppendLine("set /a COPY_TRY+=1");
                    sb.AppendLine("if %COPY_TRY% geq 6 goto :COPY_FAIL");
                    sb.AppendLine("timeout /t 1 /nobreak >nul");
                    sb.AppendLine("goto :COPY_RETRY");
                    sb.AppendLine();
                    sb.AppendLine(":COPY_OK");
                    sb.AppendLine($"echo [%DATE% %TIME%] Portable binary replaced successfully. Relaunching... >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                    sb.AppendLine($"del /f /q \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanBackupExe)}\" >nul 2>&1");
                    sb.AppendLine($"del /f /q \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanDownloaded)}\" >nul 2>&1");
                    sb.AppendLine($"start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\"");
                    sb.AppendLine("goto :SELF_CLEANUP");
                    sb.AppendLine();
                    sb.AppendLine(":COPY_FAIL");
                    sb.AppendLine($"echo [%DATE% %TIME%] Portable replacement failed. Restoring rollback backup... >> \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanLogPath)}\"");
                    sb.AppendLine($"if exist \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanBackupExe)}\" copy /y \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanBackupExe)}\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\" >nul 2>&1");
                    sb.AppendLine($"start \"\" \"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanCurrentExe)}\"");
                }

                sb.AppendLine();
                sb.AppendLine(":SELF_CLEANUP");
                sb.AppendLine("(goto) 2>nul & del \"%~f0\"");

                // Write CMD script with UTF-8 without BOM so Windows cmd.exe reads line 1 (@echo off) cleanly
                File.WriteAllText(scriptPath, sb.ToString(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));

                var psi = new ProcessStartInfo
                {
                    FileName = scriptPath,
                    UseShellExecute = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };

                Process.Start(psi);
                return true;
            }
            catch (Exception ex)
            {
                errorMessage = ex.Message;
                return false;
            }
        }

        public static void CleanupOldUpdateArtifacts()
        {
            try
            {
                string currentExe = GetCurrentExecutablePath();
                string bakPath = currentExe + ".bak";
                if (File.Exists(bakPath))
                {
                    TryDeleteFile(bakPath);
                }

                string updatesDir = GetUpdatesDirectory();
                if (!Directory.Exists(updatesDir)) return;

                foreach (string file in Directory.EnumerateFiles(updatesDir))
                {
                    try
                    {
                        var info = new FileInfo(file);
                        if (file.EndsWith(".part", StringComparison.OrdinalIgnoreCase) ||
                            (file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && info.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-2)))
                        {
                            info.Delete();
                        }
                    }
                    catch { }
                }
            }
            catch { }
        }

        private static string SanitizeExeFileName(string name)
        {
            string baseName = Path.GetFileName(string.IsNullOrWhiteSpace(name) ? "RoboBackupStudio_Update.exe" : name.Trim());
            foreach (char bad in Path.GetInvalidFileNameChars())
            {
                baseName = baseName.Replace(bad, '_');
            }
            if (!baseName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
            {
                baseName += ".exe";
            }
            return baseName;
        }

        private static string SanitizeBatchPath(string path)
        {
            return path.Replace("\"", "").Replace("\r", "").Replace("\n", "").Trim();
        }

        private static void TryDeleteFile(string path)
        {
            try
            {
                if (File.Exists(path))
                    File.Delete(path);
            }
            catch { }
        }
    }
}
