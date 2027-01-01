using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class NetworkShareValidationStep
    {
        public string Key { get; set; } = string.Empty;
        public string Label { get; set; } = string.Empty;
        /// <summary>pass | warn | fail | info</summary>
        public string Status { get; set; } = "info";
        public string Detail { get; set; } = string.Empty;

        public string BadgeText => Status switch
        {
            "pass" => "PASS",
            "warn" => "WARN",
            "fail" => "FAIL",
            _ => "INFO"
        };

        public string ForegroundHex => Status switch
        {
            "pass" => "#34d399",
            "warn" => "#fbbf24",
            "fail" => "#f87171",
            _ => "#93c5fd"
        };

        public string BackgroundHex => Status switch
        {
            "pass" => "#064e3b",
            "warn" => "#451a03",
            "fail" => "#450a0a",
            _ => "#1e293b"
        };

        public string BorderHex => Status switch
        {
            "pass" => "#10b981",
            "warn" => "#f59e0b",
            "fail" => "#ef4444",
            _ => "#475569"
        };
    }

    public sealed class NetworkShareValidationReport
    {
        public bool IsValid { get; set; }
        public bool HasErrors { get; set; }
        public bool HasWarnings { get; set; }
        public string RawPath { get; set; } = string.Empty;
        public string NormalizedSharePath { get; set; } = string.Empty;
        public string ServerHost { get; set; } = string.Empty;
        public string ShareName { get; set; } = string.Empty;
        public string SubPath { get; set; } = string.Empty;
        public string SummaryText { get; set; } = string.Empty;
        public List<NetworkShareValidationStep> Steps { get; set; } = new List<NetworkShareValidationStep>();
    }

    public sealed class CmdkeyWrapperPreview
    {
        /// <summary>cli | batch | powershell</summary>
        public string Format { get; set; } = "cli";
        public string DirectCommand { get; set; } = string.Empty;
        public string PreviewText { get; set; } = string.Empty;
        public string SafeCopyText { get; set; } = string.Empty;
        public string DeleteCommand { get; set; } = string.Empty;
        public string RiskWarning { get; set; } = string.Empty;
        public bool IsPasswordMasked { get; set; } = true;
    }

    /// <summary>
    /// [v2.26.0] NAS Windows 자격 증명 관리자(cmdkey /add) 안전 래퍼 생성기 및
    /// UNC 네트워크 공유 경로 자동 검증 테스트 엔진.
    /// 평문 비밀번호는 저장·로그·기본 복사 대상에서 제외하고 마스킹/대화형 입력을 기본값으로 사용합니다.
    /// </summary>
    public static class NasAuthHelper
    {
        private static readonly char[] UnsafeShellChars =
        {
            '\0', '\r', '\n', '"', '\'', '&', '|', '<', '>', '^', ';', '`'
        };

        private static readonly char[] InvalidShareNameChars =
        {
            ':', '*', '?', '"', '<', '>', '|'
        };

        private static readonly Regex HostnameRegex = new Regex(
            @"^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,251}[a-zA-Z0-9])?$",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);

        public static string SanitizeCredentialToken(string? input)
        {
            if (string.IsNullOrEmpty(input))
                return string.Empty;

            var sb = new StringBuilder(input.Length);
            foreach (char ch in input)
            {
                if (ch == '\0' || ch == '\r' || ch == '\n' || ch == '"')
                    continue;
                sb.Append(ch);
            }
            return sb.ToString().Trim();
        }

        public static bool ContainsUnsafeShellChars(string? input)
        {
            if (string.IsNullOrEmpty(input))
                return false;

            return input.IndexOfAny(UnsafeShellChars) >= 0
                   || input.Contains("$(", StringComparison.Ordinal);
        }

        public static bool IsValidHostOrIpv4(string? host)
        {
            if (string.IsNullOrWhiteSpace(host))
                return false;

            string trimmed = host.Trim();
            if (trimmed.Contains("..", StringComparison.Ordinal))
                return false;

            if (Regex.IsMatch(trimmed, @"^\d+(?:\.\d+)+$", RegexOptions.CultureInvariant))
            {
                string[] octets = trimmed.Split('.');
                if (octets.Length != 4)
                    return false;

                foreach (string octet in octets)
                {
                    if (!int.TryParse(octet, out int value) || value < 0 || value > 255)
                        return false;
                }
                return true;
            }

            if (trimmed.Equals("localhost", StringComparison.OrdinalIgnoreCase))
                return true;

            return HostnameRegex.IsMatch(trimmed);
        }

        public static CmdkeyWrapperPreview BuildCmdkeyAddWrapper(
            string? server,
            string? username,
            string? password = null,
            bool revealPassword = false,
            string format = "cli")
        {
            string normalizedFormat = (format ?? "cli").Trim().ToLowerInvariant();
            if (normalizedFormat != "batch" && normalizedFormat != "powershell")
                normalizedFormat = "cli";

            string cleanServer = SanitizeCredentialToken(server);
            if (string.IsNullOrWhiteSpace(cleanServer))
                cleanServer = "YOUR_NAS_IP_OR_HOST";

            string cleanUser = SanitizeCredentialToken(username);
            if (string.IsNullOrWhiteSpace(cleanUser))
                cleanUser = "admin";

            bool hasPassword = !string.IsNullOrEmpty(password);
            string sanitizedPassword = SanitizeCredentialToken(password);
            bool effectiveMasked = !revealPassword || !hasPassword;
            string passwordDisplay = hasPassword
                ? (revealPassword ? sanitizedPassword : "********")
                : "<PROMPT_OR_PASSWORD>";

            string safeCliCommand = $"cmdkey /add:\"{cleanServer}\" /user:\"{cleanUser}\" /pass";
            string directCommand = $"cmdkey /add:\"{cleanServer}\" /user:\"{cleanUser}\" /pass:\"{passwordDisplay}\"";
            string deleteCommand = $"cmdkey /delete:\"{cleanServer}\"";

            string psServer = RobocopyCommandBuilder.EscapePowerShellSingleQuoted(cleanServer);
            string psUser = RobocopyCommandBuilder.EscapePowerShellSingleQuoted(cleanUser);
            string echoServer = RobocopyCommandBuilder.EscapeBatchEchoText(cleanServer);

            string batchWrapper = string.Join(Environment.NewLine, new[]
            {
                "@echo off",
                "setlocal",
                "chcp 65001 >nul",
                $"echo [RoboBackup Studio] Windows Credential Manager 등록 래퍼: {echoServer}",
                "for /f \"usebackq delims=\" %%P in (`powershell -NoProfile -Command \"$s=Read-Host 'NAS 비밀번호 입력(화면에 표시되지 않음)' -AsSecureString; $b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)}\"`) do set \"NAS_PASS=%%P\"",
                "if not defined NAS_PASS (",
                "    echo [ABORT] 비밀번호가 입력되지 않아 등록을 취소했습니다.",
                "    exit /b 1",
                ")",
                $"cmdkey /add:\"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanServer)}\" /user:\"{RobocopyCommandBuilder.EscapeBatchCommandLine(cleanUser)}\" /pass:\"%NAS_PASS%\"",
                "set \"CMDKEY_EXIT=%errorlevel%\"",
                "set \"NAS_PASS=\"",
                "if %CMDKEY_EXIT% equ 0 (",
                $"    echo [OK] Windows 자격 증명 등록 완료: {echoServer}",
                ") else (",
                "    echo [ERROR] cmdkey 등록 실패 (ExitCode: %CMDKEY_EXIT%)",
                ")",
                "endlocal & exit /b %CMDKEY_EXIT%"
            });

            string powershellWrapper = string.Join(Environment.NewLine, new[]
            {
                "# [RoboBackup Studio] Secure cmdkey /add PowerShell Wrapper",
                $"$target = '{psServer}'",
                $"$user   = '{psUser}'",
                "$secPwd = Read-Host -Prompt \"NAS 비밀번호 입력 ($target)\" -AsSecureString",
                "$bstr   = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPwd)",
                "try {",
                "    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)",
                "    & cmdkey.exe \"/add:$target\" \"/user:$user\" \"/pass:$plain\"",
                "} finally {",
                "    $plain = $null",
                "    if ($bstr -ne [IntPtr]::Zero) {",
                "        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)",
                "    }",
                "}",
                "# 등록 확인: cmdkey /list | Select-String -Pattern $target"
            });

            string previewText = normalizedFormat switch
            {
                "batch" => batchWrapper,
                "powershell" => powershellWrapper,
                _ => directCommand
            };

            string safeCopyText = normalizedFormat switch
            {
                "batch" => batchWrapper,
                "powershell" => powershellWrapper,
                _ => safeCliCommand
            };

            string riskWarning = normalizedFormat == "cli"
                ? (revealPassword && hasPassword
                    ? "경고: 평문 비밀번호가 미리보기에 표시 중입니다. 기본 복사 버튼은 평문을 제외하고 대화형(/pass) 명령만 복사합니다."
                    : "보안 기본값: /pass 값이 마스킹되어 있습니다. 실제 저장은 앱의 [자격 증명 등록] 버튼 또는 CMD/PowerShell 대화형 래퍼를 권장합니다.")
                : "안전 래퍼: 스크립트에 평문 비밀번호를 포함하지 않고 실행 시점에 마스킹 입력받아 메모리에서 즉시 해제합니다.";

            return new CmdkeyWrapperPreview
            {
                Format = normalizedFormat,
                DirectCommand = directCommand,
                PreviewText = previewText,
                SafeCopyText = safeCopyText,
                DeleteCommand = deleteCommand,
                RiskWarning = riskWarning,
                IsPasswordMasked = normalizedFormat != "cli" || effectiveMasked
            };
        }

        public static NetworkShareValidationReport ValidateNetworkSharePath(
            string? rawPath,
            string? serverOverride = null,
            string? username = null,
            bool hasPassword = false,
            IEnumerable<(string Target, string Username)>? existingTargets = null)
        {
            var report = new NetworkShareValidationReport
            {
                RawPath = rawPath ?? string.Empty
            };

            string trimmedRaw = (rawPath ?? string.Empty).Trim().Trim('"');
            if (string.IsNullOrWhiteSpace(trimmedRaw))
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "unc_syntax",
                    Label = "UNC 경로 구문",
                    Status = "fail",
                    Detail = "공유 경로가 비어 있습니다. 예: \\\\192.168.0.100\\Backup"
                });
                return FinalizeReport(report);
            }

            // 1. Unsafe shell/control characters check on raw input
            if (ContainsUnsafeShellChars(trimmedRaw))
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "safety_chars",
                    Label = "제어/특수문자 보안 검사",
                    Status = "fail",
                    Detail = "허용되지 않는 제어 문자 또는 셸 메타문자(\", ', &, |, <, >, ^, ;, $, `, 개행)가 포함되어 차단되었습니다."
                });
            }
            else
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "safety_chars",
                    Label = "제어/특수문자 보안 검사",
                    Status = "pass",
                    Detail = "위험한 제어 문자 및 명령 주입 문자가 감지되지 않았습니다."
                });
            }

            // 2. UNC syntax check
            string normalizedInput = trimmedRaw.Replace('/', '\\');
            bool startsWithUnc = normalizedInput.StartsWith(@"\\", StringComparison.Ordinal);
            if (!startsWithUnc)
            {
                bool isLocalDrive = Regex.IsMatch(normalizedInput, @"^[a-zA-Z]:\\", RegexOptions.CultureInvariant);
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "unc_syntax",
                    Label = "UNC 경로 구문",
                    Status = "fail",
                    Detail = isLocalDrive
                        ? "로컬 드라이브 경로입니다. 네트워크 공유 검증에는 \\\\서버\\공유폴더 형식이 필요합니다."
                        : "올바른 UNC 경로(\\\\서버\\공유폴더)로 시작하지 않습니다."
                });
                return FinalizeReport(report);
            }

            string[] segments = normalizedInput.TrimStart('\\').Split('\\', StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length < 2)
            {
                string onlyHost = segments.Length == 1 ? segments[0] : string.Empty;
                report.ServerHost = onlyHost;
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "unc_syntax",
                    Label = "UNC 경로 구문",
                    Status = "fail",
                    Detail = "공유 폴더명이 누락되었습니다. 예: \\\\서버\\공유폴더"
                });
                if (!string.IsNullOrWhiteSpace(onlyHost))
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "host_format",
                        Label = "호스트/IP 형식",
                        Status = IsValidHostOrIpv4(onlyHost) ? "pass" : "fail",
                        Detail = IsValidHostOrIpv4(onlyHost)
                            ? $"유효한 호스트/IP 형식입니다 ({onlyHost})."
                            : $"유효하지 않은 호스트/IP 형식입니다 ({onlyHost})."
                    });
                }
                return FinalizeReport(report);
            }

            string serverHost = segments[0].Trim();
            string shareName = segments[1].Trim();
            string subPath = segments.Length > 2 ? string.Join("\\", segments.Skip(2)) : string.Empty;
            string normalizedSharePath = string.IsNullOrWhiteSpace(subPath)
                ? $@"\\{serverHost}\{shareName}"
                : $@"\\{serverHost}\{shareName}\{subPath}";

            report.ServerHost = serverHost;
            report.ShareName = shareName;
            report.SubPath = subPath;
            report.NormalizedSharePath = normalizedSharePath;

            report.Steps.Add(new NetworkShareValidationStep
            {
                Key = "unc_syntax",
                Label = "UNC 경로 구문",
                Status = "pass",
                Detail = $"정규화 완료: {normalizedSharePath}"
            });

            // 3. Path traversal guard
            bool hasTraversal = segments.Any(s => s == "..");
            report.Steps.Add(hasTraversal
                ? new NetworkShareValidationStep
                {
                    Key = "traversal",
                    Label = "상위 경로 이탈(..) 검사",
                    Status = "fail",
                    Detail = "보안상 상위 디렉터리 이동(..) 세그먼트가 포함된 경로는 허용되지 않습니다."
                }
                : new NetworkShareValidationStep
                {
                    Key = "traversal",
                    Label = "상위 경로 이탈(..) 검사",
                    Status = "pass",
                    Detail = "경로 이탈(..) 패턴이 없습니다."
                });

            // 4. Host / IPv4 format validation
            bool hostValid = IsValidHostOrIpv4(serverHost);
            report.Steps.Add(hostValid
                ? new NetworkShareValidationStep
                {
                    Key = "host_format",
                    Label = "호스트/IP 형식",
                    Status = "pass",
                    Detail = $"유효한 NAS 서버 주소입니다 ({serverHost})."
                }
                : new NetworkShareValidationStep
                {
                    Key = "host_format",
                    Label = "호스트/IP 형식",
                    Status = "fail",
                    Detail = $"유효하지 않은 IPv4 또는 호스트명입니다 ({serverHost})."
                });

            // 5. Share name validation
            bool shareInvalidChars = shareName.IndexOfAny(InvalidShareNameChars) >= 0 || shareName is "." or "..";
            bool isAdminShare = shareName.EndsWith("$", StringComparison.Ordinal);
            if (shareInvalidChars)
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "share_name",
                    Label = "공유 폴더명 규칙",
                    Status = "fail",
                    Detail = $"공유 이름 '{shareName}'에 Windows 금지 문자(: * ? \" < > |)가 포함되어 있습니다."
                });
            }
            else if (isAdminShare)
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "share_name",
                    Label = "공유 폴더명 규칙",
                    Status = "warn",
                    Detail = $"관리자 숨김 공유({shareName})입니다. 일반 백업은 전용 공유 폴더 사용을 권장합니다."
                });
            }
            else
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "share_name",
                    Label = "공유 폴더명 규칙",
                    Status = "pass",
                    Detail = $"정상 공유 폴더명입니다 ({shareName})."
                });
            }

            // 6. Server consistency with explicit serverOverride
            string cleanOverride = (serverOverride ?? string.Empty).Trim();
            if (!string.IsNullOrWhiteSpace(cleanOverride))
            {
                if (string.Equals(cleanOverride, serverHost, StringComparison.OrdinalIgnoreCase))
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "server_consistency",
                        Label = "서버 주소 일치 여부",
                        Status = "pass",
                        Detail = $"입력된 NAS 서버({cleanOverride})와 공유 경로 호스트가 일치합니다."
                    });
                }
                else
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "server_consistency",
                        Label = "서버 주소 일치 여부",
                        Status = "warn",
                        Detail = $"입력된 NAS 서버({cleanOverride})와 공유 경로 호스트({serverHost})가 서로 다릅니다."
                    });
                }
            }

            // 7. Duplicate / Error 1219 account conflict check
            if (existingTargets != null)
            {
                string cleanUser = (username ?? string.Empty).Trim();
                var conflict = existingTargets.FirstOrDefault(item =>
                {
                    if (string.IsNullOrWhiteSpace(item.Target)) return false;
                    string tgt = item.Target.Trim();
                    bool targetMatch = tgt.Contains(serverHost, StringComparison.OrdinalIgnoreCase)
                                       || serverHost.Contains(tgt, StringComparison.OrdinalIgnoreCase);
                    if (!targetMatch) return false;
                    if (string.IsNullOrWhiteSpace(item.Username) || item.Username == "(활성 SMB 세션)") return false;
                    return !string.IsNullOrWhiteSpace(cleanUser)
                           && !string.Equals(item.Username.Trim(), cleanUser, StringComparison.OrdinalIgnoreCase);
                });

                if (!string.IsNullOrWhiteSpace(conflict.Target))
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "credential_conflict",
                        Label = "중복/1219 계정 충돌 검사",
                        Status = "warn",
                        Detail = $"동일 서버({conflict.Target})에 다른 계정({conflict.Username})이 등록되어 오류 1219가 발생할 수 있습니다."
                    });
                }
                else
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "credential_conflict",
                        Label = "중복/1219 계정 충돌 검사",
                        Status = "pass",
                        Detail = "기존 자격 증명/세션과의 계정 충돌이 감지되지 않았습니다."
                    });
                }
            }

            // 8. Auth readiness
            string cleanUsername = (username ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(cleanUsername))
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "auth_readiness",
                    Label = "자격 증명 준비 상태",
                    Status = "warn",
                    Detail = "사용자 계정이 비어 있습니다. 익명 공유가 아니라면 cmdkey 등록을 위해 계정을 입력하세요."
                });
            }
            else if (ContainsUnsafeShellChars(cleanUsername))
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "auth_readiness",
                    Label = "자격 증명 준비 상태",
                    Status = "fail",
                    Detail = "사용자 계정에 허용되지 않는 제어/특수문자가 포함되어 있습니다."
                });
            }
            else if (!hasPassword)
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "auth_readiness",
                    Label = "자격 증명 준비 상태",
                    Status = "info",
                    Detail = $"계정 '{cleanUsername}' 확인됨 (비밀번호 미입력 — 대화형 /pass 또는 기존 cmdkey 사용)."
                });
            }
            else
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "auth_readiness",
                    Label = "자격 증명 준비 상태",
                    Status = "pass",
                    Detail = $"계정 '{cleanUsername}' 및 비밀번호 입력 준비 완료 (평문 미저장)."
                });
            }

            return FinalizeReport(report);
        }

        public static async Task<NetworkShareValidationReport> RunAutomatedShareValidationAsync(
            string? rawPath,
            string? serverOverride,
            string? username,
            string? password,
            bool probeWriteAccess,
            IEnumerable<(string Target, string Username)>? existingTargets = null,
            CancellationToken ct = default)
        {
            var report = ValidateNetworkSharePath(
                rawPath,
                serverOverride,
                username,
                hasPassword: !string.IsNullOrEmpty(password),
                existingTargets: existingTargets);

            if (report.HasErrors || string.IsNullOrWhiteSpace(report.ServerHost) || string.IsNullOrWhiteSpace(report.NormalizedSharePath))
            {
                return FinalizeReport(report);
            }

            // Live Windows Probe 1: TCP 445 SMB port
            bool tcp445Open = await ProbeTcpPortAsync(report.ServerHost, 445, 1500, ct);
            report.Steps.Add(tcp445Open
                ? new NetworkShareValidationStep
                {
                    Key = "tcp_445",
                    Label = "SMB 포트(TCP 445) 응답",
                    Status = "pass",
                    Detail = $"{report.ServerHost}:445 포트 연결 성공"
                }
                : new NetworkShareValidationStep
                {
                    Key = "tcp_445",
                    Label = "SMB 포트(TCP 445) 응답",
                    Status = "fail",
                    Detail = $"{report.ServerHost}:445 포트 응답 없음 (전원/방화벽/IP를 확인하세요)"
                });

            // Live Windows Probe 2: ICMP Ping (optional informational/warn if firewall drops ICMP)
            bool pingOk = false;
            long pingMs = 0;
            try
            {
                using var ping = new Ping();
                var reply = await ping.SendPingAsync(report.ServerHost, 1500);
                pingOk = reply.Status == IPStatus.Success;
                pingMs = reply.RoundtripTime;
            }
            catch { }

            report.Steps.Add(pingOk
                ? new NetworkShareValidationStep
                {
                    Key = "icmp_ping",
                    Label = "네트워크 Ping 응답",
                    Status = "pass",
                    Detail = $"Ping 응답 정상 ({pingMs}ms)"
                }
                : new NetworkShareValidationStep
                {
                    Key = "icmp_ping",
                    Label = "네트워크 Ping 응답",
                    Status = "warn",
                    Detail = "ICMP 응답 없음 (방화벽 차단일 수 있으며 TCP 445가 정상이면 백업 가능합니다)"
                });

            // Live Windows Probe 3: Share Directory accessibility
            bool dirOk = false;
            try
            {
                dirOk = await Task.Run(() => Directory.Exists(report.NormalizedSharePath), ct);
            }
            catch { }

            report.Steps.Add(dirOk
                ? new NetworkShareValidationStep
                {
                    Key = "dir_exists",
                    Label = "공유 폴더 접근 검증",
                    Status = "pass",
                    Detail = $"경로 접근 성공: {report.NormalizedSharePath}"
                }
                : new NetworkShareValidationStep
                {
                    Key = "dir_exists",
                    Label = "공유 폴더 접근 검증",
                    Status = "warn",
                    Detail = "공유 폴더에 바로 접근하지 못했습니다. cmdkey 자격 증명 등록 또는 net use 연결이 필요할 수 있습니다."
                });

            // Live Windows Probe 4: Optional temp write/delete check
            if (probeWriteAccess && dirOk)
            {
                string probeFile = Path.Combine(report.NormalizedSharePath, $".robo_probe_{Guid.NewGuid():N}.tmp");
                try
                {
                    await File.WriteAllTextAsync(probeFile, "probe", Encoding.UTF8, ct);
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "write_probe",
                        Label = "임시 쓰기/삭제 권한 확인",
                        Status = "pass",
                        Detail = "임시 프로브 파일 생성 및 자동 정리 성공 (쓰기 권한 정상)"
                    });
                }
                catch (Exception ex)
                {
                    report.Steps.Add(new NetworkShareValidationStep
                    {
                        Key = "write_probe",
                        Label = "임시 쓰기/삭제 권한 확인",
                        Status = "fail",
                        Detail = $"쓰기 권한 확인 실패: {ex.Message}"
                    });
                }
                finally
                {
                    try
                    {
                        if (File.Exists(probeFile))
                            File.Delete(probeFile);
                    }
                    catch { }
                }
            }
            else if (probeWriteAccess && !dirOk)
            {
                report.Steps.Add(new NetworkShareValidationStep
                {
                    Key = "write_probe",
                    Label = "임시 쓰기/삭제 권한 확인",
                    Status = "info",
                    Detail = "공유 폴더 접근이 확인되지 않아 쓰기 테스트를 건너뛰었습니다."
                });
            }

            return FinalizeReport(report);
        }

        private static async Task<bool> ProbeTcpPortAsync(string host, int port, int timeoutMs, CancellationToken ct)
        {
            try
            {
                using var client = new TcpClient();
                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeoutCts.CancelAfter(timeoutMs);
                await client.ConnectAsync(host, port, timeoutCts.Token);
                return client.Connected;
            }
            catch
            {
                return false;
            }
        }

        private static NetworkShareValidationReport FinalizeReport(NetworkShareValidationReport report)
        {
            int failCount = report.Steps.Count(s => s.Status == "fail");
            int warnCount = report.Steps.Count(s => s.Status == "warn");
            int passCount = report.Steps.Count(s => s.Status == "pass");

            report.HasErrors = failCount > 0;
            report.HasWarnings = warnCount > 0;
            report.IsValid = failCount == 0;

            report.SummaryText = failCount > 0
                ? $"검증 실패 (오류 {failCount}건 · 주의 {warnCount}건 · 통과 {passCount}건)"
                : (warnCount > 0
                    ? $"검증 완료 — 주의 사항 있음 (주의 {warnCount}건 · 통과 {passCount}건)"
                    : $"모든 검증 통과 (통과 {passCount}건)");

            return report;
        }
    }
}
