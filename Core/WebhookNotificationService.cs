using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class WebhookNotificationConfig
    {
        public bool Enabled { get; set; }
        public string Provider { get; set; } = "discord"; // discord | slack | telegram | generic
        // Security: in-memory only; never persisted or exported in plaintext
        public string WebhookUrl { get; set; } = string.Empty;
        public string TelegramChatId { get; set; } = string.Empty;
        public string TelegramBotToken { get; set; } = string.Empty;
        public string TriggerMode { get; set; } = "both"; // both | failure_only
    }

    public sealed class BackupNotificationEvent
    {
        public string Title { get; set; } = string.Empty;
        public bool Success { get; set; }
        public string JobName { get; set; } = string.Empty;
        public string SummaryText { get; set; } = string.Empty;
        public int TotalJobs { get; set; } = 1;
        public int SucceededJobs { get; set; }
        public int FailedJobs { get; set; }
        public string DurationText { get; set; } = string.Empty;
        public bool IsTest { get; set; }
    }

    /// <summary>
    /// [v2.23.4] 외부 알림(Discord/Slack/Telegram/Generic HTTPS Webhook) 발송 엔진
    /// 모든 웹훅 URL과 봇 토큰은 메모리에서만 유지하며 디스크/JSON에 평문 저장하지 않습니다.
    /// </summary>
    public static class WebhookNotificationService
    {
        private static readonly HttpClient SharedHttpClient = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(10)
        };

        public static string MaskSecret(string? raw)
        {
            var cleaned = (raw ?? string.Empty).Trim();
            if (cleaned.Length == 0) return string.Empty;
            if (cleaned.Length <= 10) return "••••••••";
            return $"{cleaned.Substring(0, 6)}••••••{cleaned.Substring(cleaned.Length - 4)}";
        }

        public static bool IsValidHttpsWebhookUrl(string? rawUrl)
        {
            if (string.IsNullOrWhiteSpace(rawUrl)) return false;
            var trimmed = rawUrl.Trim();
            if (trimmed.Any(c => char.IsWhiteSpace(c) || c == '\0')) return false;

            if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)) return false;
            if (!string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(uri.UserInfo)) return false;

            var host = uri.Host.ToLowerInvariant();
            if (string.IsNullOrEmpty(host) || host == "localhost" || host == "127.0.0.1" || host == "::1")
                return false;

            return true;
        }

        public static bool ShouldSend(WebhookNotificationConfig config, BackupNotificationEvent ev)
        {
            if (config == null || ev == null) return false;
            if (ev.IsTest) return true;
            if (!config.Enabled) return false;
            if (string.Equals(config.TriggerMode, "failure_only", StringComparison.OrdinalIgnoreCase))
                return !ev.Success;
            return true;
        }

        public static string ResolveEndpoint(WebhookNotificationConfig config)
        {
            if (config == null) return string.Empty;
            if (string.Equals(config.Provider, "telegram", StringComparison.OrdinalIgnoreCase))
            {
                var token = (config.TelegramBotToken ?? string.Empty).Trim();
                if (token.Length == 0 || token.Any(c => char.IsWhiteSpace(c) || c == '\0' || c == '/' || c == '?' || c == '#'))
                    return string.Empty;
                return $"https://api.telegram.org/bot{token}/sendMessage";
            }
            return IsValidHttpsWebhookUrl(config.WebhookUrl) ? config.WebhookUrl.Trim() : string.Empty;
        }

        public static string BuildPayloadJson(WebhookNotificationConfig config, BackupNotificationEvent ev)
        {
            var status = ev.IsTest ? "TEST" : ev.Success ? "SUCCESS" : "FAILED";
            var plain = string.Join("\n", new[]
            {
                $"[{status}] {ev.Title}",
                $"Job: {ev.JobName}",
                ev.SummaryText,
                string.IsNullOrWhiteSpace(ev.DurationText) ? string.Empty : $"Duration: {ev.DurationText}"
            }.Where(s => !string.IsNullOrEmpty(s)));

            object payload = (config.Provider ?? "generic").ToLowerInvariant() switch
            {
                "discord" => new
                {
                    username = "RoboBackup Studio",
                    embeds = new[]
                    {
                        new
                        {
                            title = $"[{status}] {ev.Title}",
                            description = $"{ev.JobName}\n{ev.SummaryText}",
                            color = ev.IsTest ? 3447003 : ev.Success ? 3066993 : 15158332
                        }
                    }
                },
                "slack" => new { text = plain },
                "telegram" => new { chat_id = (config.TelegramChatId ?? string.Empty).Trim(), text = plain },
                _ => new
                {
                    app = "RoboBackup Studio",
                    version = "v2.23.4",
                    status,
                    title = ev.Title,
                    jobName = ev.JobName,
                    success = ev.Success,
                    summary = ev.SummaryText,
                    totalJobs = ev.TotalJobs,
                    succeededJobs = ev.SucceededJobs,
                    failedJobs = ev.FailedJobs,
                    duration = ev.DurationText,
                    isTest = ev.IsTest,
                    timestamp = DateTime.UtcNow.ToString("O")
                }
            };

            return JsonSerializer.Serialize(payload);
        }

        public static List<string> GetFailedProfileIds(IEnumerable<QueueItemResult> results)
        {
            return (results ?? Array.Empty<QueueItemResult>())
                .Where(r => r.Status == QueueJobStatus.Failed || r.Status == QueueJobStatus.Skipped)
                .Select(r => r.ProfileId)
                .Where(id => !string.IsNullOrWhiteSpace(id))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }

        public static async Task<(bool Ok, string Message)> SendAsync(
            WebhookNotificationConfig config,
            BackupNotificationEvent ev,
            CancellationToken cancellationToken = default)
        {
            if (!ShouldSend(config, ev))
                return (true, "알림 발송 정책에 따라 건너뛰었습니다.");

            string endpoint = ResolveEndpoint(config);
            if (string.IsNullOrEmpty(endpoint))
                return (false, "유효한 HTTPS 웹훅 URL 또는 Telegram 봇 토큰을 입력하세요.");

            if (string.Equals(config.Provider, "telegram", StringComparison.OrdinalIgnoreCase) &&
                string.IsNullOrWhiteSpace(config.TelegramChatId))
            {
                return (false, "Telegram Chat ID를 입력하세요.");
            }

            try
            {
                string json = BuildPayloadJson(config, ev);
                using var content = new StringContent(json, Encoding.UTF8, "application/json");
                using var response = await SharedHttpClient.PostAsync(endpoint, content, cancellationToken).ConfigureAwait(false);
                if (response.IsSuccessStatusCode)
                    return (true, $"알림 발송 성공 (HTTP {(int)response.StatusCode})");

                return (false, $"알림 발송 실패 (HTTP {(int)response.StatusCode})");
            }
            catch (Exception ex)
            {
                return (false, $"알림 발송 오류: {ex.Message}");
            }
        }
    }
}
