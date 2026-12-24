import React, { useState } from 'react';
import {
  Bell,
  Send,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import { AppLanguage, t } from '../utils/i18n';
import {
  WebhookNotificationConfig,
  WebhookProvider,
  buildWebhookPayload,
  isValidWebhookUrl,
  maskSecret,
  resolveWebhookEndpoint,
} from '../utils/webhookNotifier';
import { TimeMachineRestoreWizard, TimeMachineRestoreWizardProps } from './TimeMachineRestoreWizard';

export { TimeMachineRestoreWizard };
export const SnapshotRestorePanel: React.FC<TimeMachineRestoreWizardProps> = (props) => (
  <TimeMachineRestoreWizard {...props} />
);

interface WebhookNotificationCardProps {
  language: AppLanguage;
  config: WebhookNotificationConfig;
  onChange: (next: WebhookNotificationConfig) => void;
}

export const WebhookNotificationCard: React.FC<WebhookNotificationCardProps> = ({
  language,
  config,
  onChange,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [testNotice, setTestNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleTestAlert = async () => {
    const endpoint = resolveWebhookEndpoint(config);
    if (!endpoint) {
      setTestNotice({
        type: 'err',
        text:
          language === 'en'
            ? 'Enter a valid HTTPS webhook URL (or Telegram bot token).'
            : '유효한 HTTPS 웹훅 URL(또는 Telegram 봇 토큰)을 입력하세요.',
      });
      return;
    }
    if (config.provider === 'telegram' && !config.telegramChatId.trim()) {
      setTestNotice({
        type: 'err',
        text: language === 'en' ? 'Enter Telegram Chat ID.' : 'Telegram Chat ID를 입력하세요.',
      });
      return;
    }

    const payload = buildWebhookPayload(config, {
      title: 'RoboBackup Studio Test Alert',
      success: true,
      jobName: 'Test Notification',
      summaryText: 'Webhook channel connectivity verified (secrets kept in memory only).',
      isTest: true,
    });

    const masked =
      config.provider === 'telegram'
        ? maskSecret(config.telegramBotToken)
        : maskSecret(config.webhookUrl);

    setTestNotice({
      type: 'ok',
      text:
        language === 'en'
          ? `Payload prepared & HTTPS endpoint validated (${masked}). Real HTTP POST runs in Windows .exe (${Object.keys(payload).join(', ')}).`
          : `HTTPS 엔드포인트(${masked}) 및 페이로드 검증 완료. 실제 외부 POST 전송은 Windows .exe 환경에서 실행됩니다.`,
    });
  };

  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 shadow-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-800/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center space-x-2.5">
          <Bell className="w-4 h-4 text-amber-400" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-100">{t(language, 'webhook.title')}</span>
              <span className="inline-flex items-center space-x-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                <Lock className="w-2.5 h-2.5" />
                <span>Memory-Only</span>
              </span>
            </div>
            <div className="text-[11px] text-slate-400">{t(language, 'webhook.subtitle')}</div>
          </div>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {expanded && (
        <div className="p-5 pt-2 border-t border-slate-800/80 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center space-x-2 text-slate-200 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
                className="accent-amber-500 rounded"
              />
              <span>{t(language, 'webhook.enable')}</span>
            </label>

            <div className="flex items-center space-x-2">
              <select
                value={config.provider}
                onChange={(e) => onChange({ ...config, provider: e.target.value as WebhookProvider })}
                aria-label={t(language, 'webhook.provider')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 text-xs font-semibold"
              >
                <option value="discord">Discord</option>
                <option value="slack">Slack</option>
                <option value="telegram">Telegram</option>
                <option value="generic">Generic Webhook</option>
              </select>

              <select
                value={config.triggerMode}
                onChange={(e) =>
                  onChange({
                    ...config,
                    triggerMode: e.target.value === 'failure_only' ? 'failure_only' : 'both',
                  })
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 text-xs font-semibold"
              >
                <option value="both">{t(language, 'webhook.trigger_both')}</option>
                <option value="failure_only">{t(language, 'webhook.trigger_failure')}</option>
              </select>
            </div>
          </div>

          {config.provider === 'telegram' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  autoComplete="off"
                  value={config.telegramBotToken}
                  onChange={(e) => onChange({ ...config, telegramBotToken: e.target.value })}
                  placeholder={t(language, 'webhook.token_placeholder')}
                  className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <input
                type="text"
                autoComplete="off"
                value={config.telegramChatId}
                onChange={(e) => onChange({ ...config, telegramChatId: e.target.value })}
                placeholder={t(language, 'webhook.chat_id_placeholder')}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
          ) : (
            <div className="relative">
              <input
                type={showSecret ? 'text' : 'password'}
                autoComplete="off"
                value={config.webhookUrl}
                onChange={(e) => onChange({ ...config, webhookUrl: e.target.value })}
                placeholder={t(language, 'webhook.url_placeholder')}
                className={`w-full px-3 py-2 pr-9 rounded-xl bg-slate-950 border text-slate-100 font-mono text-xs focus:outline-none ${
                  config.webhookUrl && !isValidWebhookUrl(config.webhookUrl)
                    ? 'border-rose-500/70'
                    : 'border-slate-800 focus:border-amber-500'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-emerald-400/90 flex items-center space-x-1">
              <Lock className="w-3 h-3" />
              <span>{t(language, 'webhook.secret_notice')}</span>
            </span>
            <button
              type="button"
              onClick={handleTestAlert}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-200 font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t(language, 'webhook.test_btn')}</span>
            </button>
          </div>

          {testNotice && (
            <div
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold ${
                testNotice.type === 'ok'
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              {testNotice.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
