using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.26.0] Windows DPAPI(crypt32.dll) 기반 사용자 계정 종속 암호화 시크릿 저장소.
    /// NuGet 추가 의존성 없이 Webhook URL/봇 토큰 등 민감 설정을 평문 없이 디스크에 보관합니다.
    /// </summary>
    public static class DpapiSecretStore
    {
        private const uint CRYPTPROTECT_UI_FORBIDDEN = 0x1;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DATA_BLOB
        {
            public int cbData;
            public IntPtr pbData;
        }

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CryptProtectData(
            ref DATA_BLOB pDataIn,
            string? szDataDescr,
            IntPtr pOptionalEntropy,
            IntPtr pvReserved,
            IntPtr pPromptStruct,
            uint dwFlags,
            out DATA_BLOB pDataOut);

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool CryptUnprotectData(
            ref DATA_BLOB pDataIn,
            IntPtr ppszDataDescr,
            IntPtr pOptionalEntropy,
            IntPtr pvReserved,
            IntPtr pPromptStruct,
            uint dwFlags,
            out DATA_BLOB pDataOut);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr LocalFree(IntPtr hMem);

        public static string DefaultStorePath =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "secrets_dpapi.json");

        public static bool IsSupportedOnCurrentOs => RuntimeInformation.IsOSPlatform(OSPlatform.Windows);

        public static byte[] ProtectBytes(byte[] plainBytes)
        {
            if (plainBytes == null || plainBytes.Length == 0) return Array.Empty<byte>();
            if (!IsSupportedOnCurrentOs)
                throw new PlatformNotSupportedException("Windows DPAPI는 Windows 환경에서만 지원됩니다.");

            var inBlob = new DATA_BLOB();
            var outBlob = new DATA_BLOB();
            try
            {
                inBlob.cbData = plainBytes.Length;
                inBlob.pbData = Marshal.AllocHGlobal(plainBytes.Length);
                Marshal.Copy(plainBytes, 0, inBlob.pbData, plainBytes.Length);

                if (!CryptProtectData(ref inBlob, "RoboBackupStudio", IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob))
                {
                    int err = Marshal.GetLastWin32Error();
                    throw new InvalidOperationException($"DPAPI 암호화 실패 (Win32 Error: {err})");
                }

                byte[] cipher = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, cipher, 0, outBlob.cbData);
                return cipher;
            }
            finally
            {
                if (inBlob.pbData != IntPtr.Zero) Marshal.FreeHGlobal(inBlob.pbData);
                if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            }
        }

        public static byte[] UnprotectBytes(byte[] cipherBytes)
        {
            if (cipherBytes == null || cipherBytes.Length == 0) return Array.Empty<byte>();
            if (!IsSupportedOnCurrentOs)
                throw new PlatformNotSupportedException("Windows DPAPI는 Windows 환경에서만 지원됩니다.");

            var inBlob = new DATA_BLOB();
            var outBlob = new DATA_BLOB();
            try
            {
                inBlob.cbData = cipherBytes.Length;
                inBlob.pbData = Marshal.AllocHGlobal(cipherBytes.Length);
                Marshal.Copy(cipherBytes, 0, inBlob.pbData, cipherBytes.Length);

                if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob))
                {
                    int err = Marshal.GetLastWin32Error();
                    throw new InvalidOperationException($"DPAPI 복호화 실패 (Win32 Error: {err})");
                }

                byte[] plain = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, plain, 0, outBlob.cbData);
                return plain;
            }
            finally
            {
                if (inBlob.pbData != IntPtr.Zero) Marshal.FreeHGlobal(inBlob.pbData);
                if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            }
        }

        public static bool SaveWebhookConfig(WebhookNotificationConfig config, out string message, string? storePath = null)
        {
            message = string.Empty;
            if (config == null)
            {
                message = "저장할 웹훅 설정이 없습니다.";
                return false;
            }
            if (!IsSupportedOnCurrentOs)
            {
                message = "DPAPI 보안 저장은 Windows 환경에서만 사용할 수 있습니다.";
                return false;
            }

            try
            {
                string targetPath = string.IsNullOrWhiteSpace(storePath) ? DefaultStorePath : storePath;
                string? dir = Path.GetDirectoryName(targetPath);
                if (!string.IsNullOrWhiteSpace(dir)) Directory.CreateDirectory(dir);

                var payload = new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    ["enabled"] = config.Enabled ? "1" : "0",
                    ["provider"] = config.Provider ?? "discord",
                    ["triggerMode"] = config.TriggerMode ?? "both",
                    ["webhookUrl"] = string.IsNullOrWhiteSpace(config.WebhookUrl)
                        ? string.Empty
                        : Convert.ToBase64String(ProtectBytes(Encoding.UTF8.GetBytes(config.WebhookUrl.Trim()))),
                    ["telegramChatId"] = config.TelegramChatId?.Trim() ?? string.Empty,
                    ["telegramBotToken"] = string.IsNullOrWhiteSpace(config.TelegramBotToken)
                        ? string.Empty
                        : Convert.ToBase64String(ProtectBytes(Encoding.UTF8.GetBytes(config.TelegramBotToken.Trim()))),
                    ["savedAtUtc"] = DateTime.UtcNow.ToString("O"),
                    ["scheme"] = "DPAPI_CurrentUser"
                };

                string json = JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true });
                string tempPath = $"{targetPath}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp";
                try
                {
                    File.WriteAllText(tempPath, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                    File.Move(tempPath, targetPath, overwrite: true);
                }
                catch
                {
                    try { if (File.Exists(tempPath)) File.Delete(tempPath); } catch { }
                    throw;
                }
                message = $"DPAPI(현재 사용자 계정) 암호화 저장 완료: {Path.GetFileName(targetPath)}";
                return true;
            }
            catch (Exception ex)
            {
                message = $"DPAPI 저장 실패: {ex.Message}";
                return false;
            }
        }

        public static WebhookNotificationConfig? LoadWebhookConfig(out string message, string? storePath = null)
        {
            message = string.Empty;
            string targetPath = string.IsNullOrWhiteSpace(storePath) ? DefaultStorePath : storePath;
            if (!File.Exists(targetPath))
            {
                message = "저장된 DPAPI 웹훅 설정이 없습니다.";
                return null;
            }
            if (!IsSupportedOnCurrentOs)
            {
                message = "DPAPI 복호화는 Windows 환경에서만 사용할 수 있습니다.";
                return null;
            }

            try
            {
                string json = File.ReadAllText(targetPath, Encoding.UTF8);
                var payload = JsonSerializer.Deserialize<Dictionary<string, string>>(json);
                if (payload == null)
                {
                    message = "DPAPI 설정 파일 형식이 올바르지 않습니다.";
                    return null;
                }

                string url = string.Empty;
                if (payload.TryGetValue("webhookUrl", out var encUrl) && !string.IsNullOrWhiteSpace(encUrl))
                {
                    url = Encoding.UTF8.GetString(UnprotectBytes(Convert.FromBase64String(encUrl)));
                }

                string token = string.Empty;
                if (payload.TryGetValue("telegramBotToken", out var encToken) && !string.IsNullOrWhiteSpace(encToken))
                {
                    token = Encoding.UTF8.GetString(UnprotectBytes(Convert.FromBase64String(encToken)));
                }

                message = "DPAPI 보안 저장소에서 웹훅 설정을 복호화하여 불러왔습니다.";
                return new WebhookNotificationConfig
                {
                    Enabled = payload.TryGetValue("enabled", out var en) && en == "1",
                    Provider = payload.TryGetValue("provider", out var pr) && !string.IsNullOrWhiteSpace(pr) ? pr : "discord",
                    TriggerMode = payload.TryGetValue("triggerMode", out var tm) && !string.IsNullOrWhiteSpace(tm) ? tm : "both",
                    WebhookUrl = url,
                    TelegramChatId = payload.TryGetValue("telegramChatId", out var cid) ? cid : string.Empty,
                    TelegramBotToken = token
                };
            }
            catch (Exception ex)
            {
                message = $"DPAPI 복호화 실패: {ex.Message}";
                return null;
            }
        }

        public static bool ClearWebhookConfig(out string message, string? storePath = null)
        {
            string targetPath = string.IsNullOrWhiteSpace(storePath) ? DefaultStorePath : storePath;
            try
            {
                if (File.Exists(targetPath)) File.Delete(targetPath);
                message = "저장된 DPAPI 웹훅 암호화 파일이 삭제되었습니다.";
                return true;
            }
            catch (Exception ex)
            {
                message = $"DPAPI 파일 삭제 실패: {ex.Message}";
                return false;
            }
        }
    }
}
