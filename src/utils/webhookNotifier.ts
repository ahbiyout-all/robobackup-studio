export type WebhookProvider = 'discord' | 'slack' | 'telegram' | 'generic';
export type WebhookTriggerMode = 'both' | 'failure_only';

export interface WebhookNotificationConfig {
  enabled: boolean;
  provider: WebhookProvider;
  // Security: held in memory only; never persisted to localStorage, disk, or exported JSON
  webhookUrl: string;
  telegramChatId: string;
  telegramBotToken: string;
  triggerMode: WebhookTriggerMode;
}

export interface BackupNotificationEvent {
  title: string;
  success: boolean;
  jobName: string;
  summaryText: string;
  totalJobs?: number;
  succeededJobs?: number;
  failedJobs?: number;
  durationText?: string;
  isTest?: boolean;
}

export function createEmptyWebhookConfig(): WebhookNotificationConfig {
  return {
    enabled: false,
    provider: 'discord',
    webhookUrl: '',
    telegramChatId: '',
    telegramBotToken: '',
    triggerMode: 'both',
  };
}

/**
 * Security: strips all secret webhook URLs and bot tokens before any persistence/export.
 */
export function sanitizeWebhookConfigForStorage(
  config: WebhookNotificationConfig
): Omit<WebhookNotificationConfig, 'webhookUrl' | 'telegramBotToken'> & {
  webhookUrl: '';
  telegramBotToken: '';
} {
  return {
    enabled: Boolean(config.enabled),
    provider: config.provider,
    webhookUrl: '',
    telegramChatId: (config.telegramChatId || '').replace(/[\r\n\0]+/g, '').trim(),
    telegramBotToken: '',
    triggerMode: config.triggerMode === 'failure_only' ? 'failure_only' : 'both',
  };
}

export function maskSecret(raw: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (cleaned.length <= 10) return '••••••••';
  return `${cleaned.slice(0, 6)}••••••${cleaned.slice(-4)}`;
}

export function isValidWebhookUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n\0\s]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return true;
  } catch {
    return false;
  }
}

export function shouldSendWebhook(
  config: WebhookNotificationConfig,
  event: BackupNotificationEvent
): boolean {
  if (event.isTest) return true;
  if (!config.enabled) return false;
  if (config.triggerMode === 'failure_only') {
    return !event.success;
  }
  return true;
}

export function resolveWebhookEndpoint(config: WebhookNotificationConfig): string {
  if (config.provider === 'telegram') {
    const token = config.telegramBotToken.trim();
    if (!token || /[\r\n\0\s/?#]/.test(token)) return '';
    return `https://api.telegram.org/bot${token}/sendMessage`;
  }
  return isValidWebhookUrl(config.webhookUrl) ? config.webhookUrl.trim() : '';
}

export function buildWebhookPayload(
  config: WebhookNotificationConfig,
  event: BackupNotificationEvent
): Record<string, unknown> {
  const statusIcon = event.isTest ? 'TEST' : event.success ? 'SUCCESS' : 'FAILED';
  const bodyLines = [
    `[${statusIcon}] ${event.title}`,
    `Job: ${event.jobName}`,
    event.summaryText,
  ];
  if (event.durationText) bodyLines.push(`Duration: ${event.durationText}`);
  const plainText = bodyLines.join('\n');

  switch (config.provider) {
    case 'discord':
      return {
        username: 'RoboBackup Studio',
        embeds: [
          {
            title: `[${statusIcon}] ${event.title}`,
            description: `${event.jobName}\n${event.summaryText}`,
            color: event.isTest ? 3447003 : event.success ? 3066993 : 15158332,
          },
        ],
      };
    case 'slack':
      return {
        text: plainText,
      };
    case 'telegram':
      return {
        chat_id: config.telegramChatId.trim(),
        text: plainText,
      };
    default:
      return {
        app: 'RoboBackup Studio',
        version: 'v2.23.4',
        status: statusIcon,
        title: event.title,
        jobName: event.jobName,
        success: event.success,
        summary: event.summaryText,
        totalJobs: event.totalJobs ?? 1,
        succeededJobs: event.succeededJobs ?? (event.success ? 1 : 0),
        failedJobs: event.failedJobs ?? (event.success ? 0 : 1),
        duration: event.durationText ?? '',
        isTest: Boolean(event.isTest),
        timestamp: new Date().toISOString(),
      };
  }
}

export function getFailedProfileIds(
  results: Array<{ profileId: string; status: string }>
): string[] {
  const ids = new Set<string>();
  for (const r of results) {
    if (r.status === 'failed' || r.status === 'skipped') {
      if (r.profileId) ids.add(r.profileId);
    }
  }
  return Array.from(ids);
}
