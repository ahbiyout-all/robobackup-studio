using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [Core DLL 2/5] RoboVssProvider
    /// Windows 볼륨 섀도 복사본(Volume Shadow Copy Service, VSS) 스냅샷 프로바이더
    /// 열려 있는 엑셀 파일, SQL 데이터베이스(.mdf), Outlook(.pst) 등 잠긴 파일을 무중단 상태에서 100% 무결점 복제할 수 있도록 지원합니다.
    /// </summary>
    public class RoboVssProvider : IDisposable
    {
        public class VssSnapshotInfo
        {
            public string SourceDrive { get; set; } = string.Empty;
            public string ShadowCopyVolume { get; set; } = string.Empty; // e.g. \\?\GLOBALROOT\Device\HarddiskVolumeShadowCopy1
            public string ShadowId { get; set; } = string.Empty;
            public string MountPoint { get; set; } = string.Empty; // Win32 mklink /d junction for Robocopy
            public string ErrorMessage { get; set; } = string.Empty;
            public bool IsMock { get; set; } = false;
            public DateTime CreatedAt { get; set; } = DateTime.Now;
            public bool IsActive => !string.IsNullOrEmpty(ShadowCopyVolume) && !IsMock;
        }

        private VssSnapshotInfo? _currentSnapshot;

        public VssSnapshotInfo? CurrentSnapshot => _currentSnapshot;

        private static readonly Regex DriveLetterRegex = new(@"^[A-Za-z]:$", RegexOptions.Compiled);

        /// <summary>
        /// 지정한 드라이브(예: "C:")의 볼륨 섀도 스냅샷을 생성합니다.
        /// 절대 임의의 Mock 경로를 반환하지 않으며, 실패 시 IsActive=false 및 ErrorMessage를 반환합니다.
        /// </summary>
        public async Task<VssSnapshotInfo> CreateSnapshotAsync(string driveLetter)
        {
            if (string.IsNullOrWhiteSpace(driveLetter))
                throw new ArgumentException("드라이브 문자를 지정해야 합니다.", nameof(driveLetter));

            driveLetter = driveLetter.Trim().TrimEnd('\\', '/');
            if (driveLetter.Length == 1 && char.IsLetter(driveLetter[0]))
            {
                driveLetter += ":";
            }

            if (!DriveLetterRegex.IsMatch(driveLetter))
                throw new ArgumentException($"유효하지 않은 드라이브 문자 형식입니다: {driveLetter}", nameof(driveLetter));

            string safeDrive = driveLetter.ToUpperInvariant();
            if (_currentSnapshot != null && _currentSnapshot.IsActive)
            {
                await ReleaseSnapshotAsync().ConfigureAwait(false);
            }
            var info = new VssSnapshotInfo { SourceDrive = safeDrive };

            await Task.Run(() =>
            {
                try
                {
                    // 1단계: Windows Server 표준 vssadmin create shadow 시도 (ArgumentList 사용)
                    var psi = new ProcessStartInfo
                    {
                        FileName = "vssadmin.exe",
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    psi.ArgumentList.Add("create");
                    psi.ArgumentList.Add("shadow");
                    psi.ArgumentList.Add($"/for={safeDrive}");

                    using var proc = Process.Start(psi);
                    if (proc != null)
                    {
                        var outTask = System.Threading.Tasks.Task.Run(() => proc.StandardOutput.ReadToEnd());
                        var errTask = System.Threading.Tasks.Task.Run(() => proc.StandardError.ReadToEnd());
                        if (!proc.WaitForExit(30000))
                        {
                            try { proc.Kill(entireProcessTree: true); } catch { }
                            info.ErrorMessage = "vssadmin 섀도 복사본 생성 시간이 초과되었습니다 (30초).";
                        }
                        else
                        {
                            string output = outTask.GetAwaiter().GetResult();
                            _ = errTask.GetAwaiter().GetResult();

                            var matchVolume = Regex.Match(output, @"(?:Shadow Copy Volume Name|섀도 복사본 볼륨 이름)\s*:\s*([^\r\n]+)", RegexOptions.IgnoreCase);
                            if (matchVolume.Success)
                            {
                                info.ShadowCopyVolume = matchVolume.Groups[1].Value.Trim().TrimEnd('\\');
                            }

                            var matchId = Regex.Match(output, @"(?:Shadow Copy ID|섀도 복사본 ID)\s*:\s*\{?([a-fA-F0-9-]+)\}?", RegexOptions.IgnoreCase);
                            if (matchId.Success && Guid.TryParse(matchId.Groups[1].Value.Trim(), out Guid parsedId))
                            {
                                info.ShadowId = parsedId.ToString("D");
                            }
                        }
                    }

                    // 2단계: vssadmin 실패 시 (Windows 10/11 클라이언트 OS), PowerShell WMI Win32_ShadowCopy 시도
                    if (string.IsNullOrEmpty(info.ShadowCopyVolume))
                    {
                        string escapedDriveRoot = RobocopyCommandBuilder.EscapePowerShellSingleQuoted($"{safeDrive}\\");
                        string psCmd = $"$r = (Get-WmiObject -List Win32_ShadowCopy).Create('{escapedDriveRoot}', 'ClientAccessible'); " +
                                       "if ($r.ReturnValue -eq 0) { " +
                                       "  $s = Get-WmiObject Win32_ShadowCopy | Where-Object { $_.ID -eq $r.ShadowID }; " +
                                       "  Write-Output ('SHADOW_VOL:' + $s.DeviceObject); " +
                                       "  Write-Output ('SHADOW_ID:' + $r.ShadowID) " +
                                       "} else { Write-Output ('ERROR_CODE:' + $r.ReturnValue) }";

                        var psiPs = new ProcessStartInfo
                        {
                            FileName = "powershell.exe",
                            RedirectStandardOutput = true,
                            RedirectStandardError = true,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        psiPs.ArgumentList.Add("-NoProfile");
                        psiPs.ArgumentList.Add("-NonInteractive");
                        psiPs.ArgumentList.Add("-ExecutionPolicy");
                        psiPs.ArgumentList.Add("Bypass");
                        psiPs.ArgumentList.Add("-Command");
                        psiPs.ArgumentList.Add(psCmd);

                        using var procPs = Process.Start(psiPs);
                        if (procPs != null)
                        {
                            var psOutTask = System.Threading.Tasks.Task.Run(() => procPs.StandardOutput.ReadToEnd());
                            var psErrTask = System.Threading.Tasks.Task.Run(() => procPs.StandardError.ReadToEnd());
                            if (!procPs.WaitForExit(30000))
                            {
                                try { procPs.Kill(entireProcessTree: true); } catch { }
                                info.ErrorMessage = "PowerShell WMI 섀도 복사본 생성 시간이 초과되었습니다 (30초).";
                            }
                            else
                            {
                                string psOutput = psOutTask.GetAwaiter().GetResult();
                                _ = psErrTask.GetAwaiter().GetResult();

                                var mVol = Regex.Match(psOutput, @"SHADOW_VOL:([^\r\n]+)", RegexOptions.IgnoreCase);
                                if (mVol.Success)
                                {
                                    info.ShadowCopyVolume = mVol.Groups[1].Value.Trim().TrimEnd('\\');
                                }

                                var mId = Regex.Match(psOutput, @"SHADOW_ID:\{?([a-fA-F0-9\-]+)\}?", RegexOptions.IgnoreCase);
                                if (mId.Success && Guid.TryParse(mId.Groups[1].Value.Trim(), out Guid parsedPsId))
                                {
                                    info.ShadowId = parsedPsId.ToString("D");
                                }

                                if (string.IsNullOrEmpty(info.ShadowCopyVolume))
                                {
                                    var mErr = Regex.Match(psOutput, @"ERROR_CODE:(\d+)", RegexOptions.IgnoreCase);
                                    if (mErr.Success)
                                    {
                                        info.ErrorMessage = $"PowerShell WMI 섀도 복사본 생성 실패 (Win32_ShadowCopy ReturnValue={mErr.Groups[1].Value}).";
                                    }
                                }
                            }
                        }
                    }

                    // 3단계: 섀도 복사본이 생성된 경우, Win32 / Robocopy 호환을 위한 임시 마운트 포인트(디렉터리 심볼릭 링크) 생성
                    if (!string.IsNullOrEmpty(info.ShadowCopyVolume))
                    {
                        string tempMount = Path.Combine(Path.GetTempPath(), $"RoboVss_{Guid.NewGuid():N}");
                        string targetDevice = info.ShadowCopyVolume.EndsWith("\\", StringComparison.Ordinal)
                            ? info.ShadowCopyVolume
                            : (info.ShadowCopyVolume + "\\");

                        var linkPsi = new ProcessStartInfo
                        {
                            FileName = "cmd.exe",
                            RedirectStandardOutput = true,
                            RedirectStandardError = true,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        linkPsi.ArgumentList.Add("/c");
                        linkPsi.ArgumentList.Add("mklink");
                        linkPsi.ArgumentList.Add("/d");
                        linkPsi.ArgumentList.Add(tempMount);
                        linkPsi.ArgumentList.Add(targetDevice);

                        RunProcessWithDrain(linkPsi, 3000, out _);

                        if (Directory.Exists(tempMount))
                        {
                            info.MountPoint = tempMount;
                        }
                        else if (string.IsNullOrWhiteSpace(info.ErrorMessage))
                        {
                            info.ErrorMessage = "임시 VSS 마운트 포인트(mklink /d) 생성에 실패하여 네이티브 볼륨 경로로 폴백합니다.";
                        }
                    }
                    else if (string.IsNullOrWhiteSpace(info.ErrorMessage))
                    {
                        info.ErrorMessage = "Windows VSS 서비스 또는 권한 제약으로 섀도 복사본을 생성할 수 없습니다.";
                    }
                }
                catch (Exception ex)
                {
                    info.ErrorMessage = ex.Message;
                    info.ShadowCopyVolume = string.Empty;
                    info.ShadowId = string.Empty;
                    info.MountPoint = string.Empty;
                }
            });

            _currentSnapshot = info;
            return info;
        }

        /// <summary>
        /// 원본 경로를 VSS 스냅샷 볼륨의 읽기 전용 경로로 변환합니다.
        /// 마운트 포인트(심볼릭 링크)가 존재하면 해당 링크를 통해 Win32 경로를 제공하며, 접근 불가능할 경우 원본 경로를 반환합니다.
        /// </summary>
        public string GetVssPath(string originalFullPath)
        {
            if (_currentSnapshot == null || !_currentSnapshot.IsActive)
                return originalFullPath;

            string root = Path.GetPathRoot(originalFullPath) ?? "";
            if (!string.Equals(root.TrimEnd('\\'), _currentSnapshot.SourceDrive, StringComparison.OrdinalIgnoreCase))
                return originalFullPath;

            string relative = originalFullPath.Substring(root.Length).TrimStart('\\');

            // 1순위: Win32 호환 임시 마운트 포인트 사용 (Robocopy Error 53 원천 방지)
            if (!string.IsNullOrEmpty(_currentSnapshot.MountPoint) && Directory.Exists(_currentSnapshot.MountPoint))
            {
                string mountedPath = Path.Combine(_currentSnapshot.MountPoint, relative);
                if (Directory.Exists(mountedPath) || File.Exists(mountedPath))
                {
                    return mountedPath;
                }
            }

            // 2순위: 네이티브 섀도 볼륨 디바이스 경로 (존재 검증 완료 시에만 반환)
            if (!string.IsNullOrEmpty(_currentSnapshot.ShadowCopyVolume))
            {
                string rawVssPath = Path.Combine(_currentSnapshot.ShadowCopyVolume, relative);
                if (Directory.Exists(rawVssPath) || File.Exists(rawVssPath))
                {
                    return rawVssPath;
                }
            }

            // 검증되지 않은 경로는 절대 반환하지 않고 원본 경로 유지
            return originalFullPath;
        }

        /// <summary>
        /// 생성된 섀도 스냅샷 및 임시 마운트 심볼릭 링크를 안전하게 삭제하여 시스템 리소스를 환수합니다.
        /// </summary>
        public async Task ReleaseSnapshotAsync()
        {
            if (_currentSnapshot == null)
                return;

            string shadowId = _currentSnapshot.ShadowId;
            string mountPoint = _currentSnapshot.MountPoint;
            _currentSnapshot = null;

            await Task.Run(() =>
            {
                // 1. 임시 마운트 심볼릭 링크 안전 제거 (Temp 디렉터리 내 RoboVss_ 접두어 검증 필수)
                if (!string.IsNullOrEmpty(mountPoint))
                {
                    try
                    {
                        string tempRoot = Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\', '/');
                        string fullMount = Path.GetFullPath(mountPoint).TrimEnd('\\', '/');
                        string dirName = Path.GetFileName(fullMount);
                        if (fullMount.StartsWith(tempRoot + "\\", StringComparison.OrdinalIgnoreCase) &&
                            dirName.StartsWith("RoboVss_", StringComparison.OrdinalIgnoreCase))
                        {
                            var rmPsi = new ProcessStartInfo
                            {
                                FileName = "cmd.exe",
                                RedirectStandardOutput = true,
                                RedirectStandardError = true,
                                UseShellExecute = false,
                                CreateNoWindow = true
                            };
                            rmPsi.ArgumentList.Add("/c");
                            rmPsi.ArgumentList.Add("rmdir");
                            rmPsi.ArgumentList.Add(fullMount);

                            RunProcessWithDrain(rmPsi, 3000, out _);
                        }
                    }
                    catch { }
                }

                // 2. VSS 스냅샷 삭제 (GUID 화이트리스트 검증 완료 후 vssadmin 우선, 실패 시에만 WMI 폴백)
                if (Guid.TryParse(shadowId, out Guid validGuid))
                {
                    string canonicalId = validGuid.ToString("D");
                    bool deletedByVssadmin = false;

                    try
                    {
                        var psi = new ProcessStartInfo
                        {
                            FileName = "vssadmin.exe",
                            RedirectStandardOutput = true,
                            RedirectStandardError = true,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        psi.ArgumentList.Add("delete");
                        psi.ArgumentList.Add("shadows");
                        psi.ArgumentList.Add($"/shadow={{{canonicalId}}}");
                        psi.ArgumentList.Add("/quiet");

                        deletedByVssadmin = RunProcessWithDrain(psi, 4000, out int exitCode) && exitCode == 0;
                    }
                    catch { }

                    if (!deletedByVssadmin)
                    {
                        try
                        {
                            var psiPs = new ProcessStartInfo
                            {
                                FileName = "powershell.exe",
                                RedirectStandardOutput = true,
                                RedirectStandardError = true,
                                UseShellExecute = false,
                                CreateNoWindow = true
                            };
                            psiPs.ArgumentList.Add("-NoProfile");
                            psiPs.ArgumentList.Add("-NonInteractive");
                            psiPs.ArgumentList.Add("-ExecutionPolicy");
                            psiPs.ArgumentList.Add("Bypass");
                            psiPs.ArgumentList.Add("-Command");
                            psiPs.ArgumentList.Add($"(Get-WmiObject Win32_ShadowCopy | Where-Object {{ $_.ID -eq '{{{canonicalId}}}' -or $_.ID -eq '{canonicalId}' }}).Delete()");

                            RunProcessWithDrain(psiPs, 4000, out _);
                        }
                        catch { }
                    }
                }
            }).ConfigureAwait(false);
        }

        private static bool RunProcessWithDrain(ProcessStartInfo psi, int timeoutMs, out int exitCode)
        {
            exitCode = -1;
            using var proc = Process.Start(psi);
            if (proc == null) return false;

            var outTask = Task.Run(() => { try { return proc.StandardOutput.ReadToEnd(); } catch { return string.Empty; } });
            var errTask = Task.Run(() => { try { return proc.StandardError.ReadToEnd(); } catch { return string.Empty; } });

            if (!proc.WaitForExit(timeoutMs))
            {
                try { proc.Kill(entireProcessTree: true); } catch { }
                return false;
            }

            try { _ = outTask.GetAwaiter().GetResult(); } catch { }
            try { _ = errTask.GetAwaiter().GetResult(); } catch { }
            exitCode = proc.ExitCode;
            return true;
        }

        public void Dispose()
        {
            ReleaseSnapshotAsync().GetAwaiter().GetResult();
        }
    }
}
