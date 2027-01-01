using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using RoboBackupStudio.Core;

namespace RoboBackupStudio.ViewModels
{
    /// <summary>
    /// [v2.26.0] MainViewModel 확장 - 타임머신 스냅샷 브라우저 & 안전 복원 마법사,
    /// 메모리 전용 외부 알림(Discord/Slack/Telegram/Generic HTTPS Webhook), 실패 작업 원클릭 큐 재실행
    /// </summary>
    public partial class MainViewModel
    {
        private string _snapshotRepositoryPath = @"D:\TimeMachine_Repo";
        private string _restoreDestinationPath = @"D:\Restore_Sandbox";
        private string _selectedSnapshotName = string.Empty;
        private bool _restoreBackupExisting = true;
        private string _restoreStatusText = "스냅샷 보관소 경로를 확인한 뒤 [스냅샷 목록 조회]를 실행하세요.";
        private bool _isRestoreBusy;
        private string _restoreSearchQuery = string.Empty;
        private RoboTimeMachineRestoreService.RestoreDryRunVerificationResult? _lastRestoreDryRun;
        private string _restoreDryRunStatusText = "복원 확정 전에 [/L 드라이런 검증]을 실행하여 종료 코드 비트마스크(0~7)를 확인하세요.";
        private string _restoreDryRunCommandText = string.Empty;

        // Dual snapshot side-by-side tree comparison state
        private string _compareLeftSnapshotName = string.Empty;
        private string _compareRightSnapshotName = string.Empty;
        private string _compareSearchQuery = string.Empty;
        private bool _compareChangedOnly;
        private string _compareSummaryText = "두 스냅샷(A, B)을 선택하고 [트리 비교 실행]을 클릭하세요.";

        // GFS Snapshot Retention Policy & Safe Auto-Pruning state (v2.26.0)
        private int _retentionMinKeepLatest = 2;
        private int _retentionKeepDaily = 7;
        private int _retentionKeepWeekly = 4;
        private int _retentionKeepMonthly = 6;
        private int _retentionMaxSnapshots;
        private int _retentionMaxAgeDays;
        private int _retentionMaxTotalSizeMb;
        private bool _retentionDeleteConfirmed;
        private RetentionPlanSummary? _lastRetentionPreview;
        private string _retentionStatusText = "보존 정책(GFS)을 설정한 뒤 [드라이런 미리보기]를 먼저 실행하세요.";
        private bool _isRetentionPreviewModalOpen;
        private string _retentionModalFilterMode = "prune";
        private string _retentionModalSearchQuery = string.Empty;

        // Security: Webhook URL & Telegram bot token stay strictly in memory (never written to disk/JSON)
        private bool _webhookEnabled;
        private string _webhookProvider = "discord";
        private string _webhookUrl = string.Empty;
        private string _webhookTelegramChatId = string.Empty;
        private string _webhookTelegramBotToken = string.Empty;
        private string _webhookTriggerMode = "both";
        private string _webhookStatusText = "보안 안내: 웹훅 URL과 토큰은 메모리에만 보관되며 파일에 저장되지 않습니다.";

        public ObservableCollection<string> AvailableSnapshots { get; } = new ObservableCollection<string>();
        public ObservableCollection<RestorePlanItem> RestorePlanItems { get; } = new ObservableCollection<RestorePlanItem>();
        public ObservableCollection<RestorePlanItem> FilteredRestorePlanItems { get; } = new ObservableCollection<RestorePlanItem>();
        public ObservableCollection<SnapshotTreeDiffRow> CompareTreeRows { get; } = new ObservableCollection<SnapshotTreeDiffRow>();
        public ObservableCollection<SnapshotTreeDiffRow> FilteredCompareTreeRows { get; } = new ObservableCollection<SnapshotTreeDiffRow>();
        public ObservableCollection<SnapshotRetentionDecision> RetentionDecisions { get; } = new ObservableCollection<SnapshotRetentionDecision>();
        public ObservableCollection<SnapshotRetentionDecision> FilteredRetentionModalDecisions { get; } = new ObservableCollection<SnapshotRetentionDecision>();

        public ICommand ScanSnapshotsCommand { get; private set; } = null!;
        public ICommand AnalyzeRestorePlanCommand { get; private set; } = null!;
        public ICommand RunRestoreDryRunCommand { get; private set; } = null!;
        public ICommand ExecuteRestoreCommand { get; private set; } = null!;
        public ICommand SelectChangedRestoreItemsCommand { get; private set; } = null!;
        public ICommand SelectAllRestoreItemsCommand { get; private set; } = null!;
        public ICommand ClearRestoreSelectionCommand { get; private set; } = null!;
        public ICommand CompareSnapshotsCommand { get; private set; } = null!;
        public ICommand SwapCompareSnapshotsCommand { get; private set; } = null!;
        public ICommand PreviewRetentionCommand { get; private set; } = null!;
        public ICommand OpenRetentionPreviewModalCommand { get; private set; } = null!;
        public ICommand CloseRetentionPreviewModalCommand { get; private set; } = null!;
        public ICommand SetRetentionModalFilterCommand { get; private set; } = null!;
        public ICommand ExecuteRetentionPruneCommand { get; private set; } = null!;
        public ICommand ExportRetentionCsvCommand { get; private set; } = null!;
        public ICommand ExportRetentionJsonCommand { get; private set; } = null!;
        public ICommand ApplyRetentionPresetCommand { get; private set; } = null!;
        public ICommand ResetRetentionPolicyCommand { get; private set; } = null!;
        public ICommand SendTestWebhookCommand { get; private set; } = null!;
        public ICommand RetryFailedQueueCommand { get; private set; } = null!;

        public List<string> WebhookProviderOptions { get; } = new List<string> { "discord", "slack", "telegram", "generic" };
        public List<string> WebhookTriggerModeOptions { get; } = new List<string> { "both", "failure_only" };

        // Localized labels (synced with Core/LocalizationService.cs)
        public string RestoreTitleText => LocalizationService.Translate(_currentLanguage, "restore.title");
        public string RestoreSubtitleText => LocalizationService.Translate(_currentLanguage, "restore.subtitle");
        public string RestoreScanButtonText => LocalizationService.Translate(_currentLanguage, "restore.scan_btn");
        public string RestorePreviewButtonText => LocalizationService.Translate(_currentLanguage, "restore.preview_btn");
        public string RestoreExecuteButtonText => LocalizationService.Translate(_currentLanguage, "restore.execute_btn");
        public string RestoreBakOptionText => LocalizationService.Translate(_currentLanguage, "restore.bak_option");
        public string RestoreSelectChangedButtonText => LocalizationService.Translate(_currentLanguage, "restore.select_changed");
        public string RestoreSelectAllButtonText => LocalizationService.Translate(_currentLanguage, "restore.select_all");
        public string RestoreClearAllButtonText => LocalizationService.Translate(_currentLanguage, "restore.clear_all");
        public string RestoreDryRunButtonText => LocalizationService.Translate(_currentLanguage, "restore.dryrun_btn");
        public string RestoreCommitButtonText => LocalizationService.Translate(_currentLanguage, "restore.commit_btn");
        public string RestoreCompareTitleText => LocalizationService.Translate(_currentLanguage, "restore.compare_title");
        public string RestoreCompareSwapText => LocalizationService.Translate(_currentLanguage, "restore.compare_swap");
        public string RestoreCompareButtonText => LocalizationService.Translate(_currentLanguage, "restore.compare_btn");
        public string RestoreCompareChangedOnlyText => LocalizationService.Translate(_currentLanguage, "restore.compare_changed_only");
        public string RetentionTitleText => LocalizationService.Translate(_currentLanguage, "retention.title");
        public string RetentionSubtitleText => LocalizationService.Translate(_currentLanguage, "retention.subtitle");
        public string RetentionMinLatestLabelText => LocalizationService.Translate(_currentLanguage, "retention.min_latest");
        public string RetentionKeepDailyLabelText => LocalizationService.Translate(_currentLanguage, "retention.keep_daily");
        public string RetentionKeepWeeklyLabelText => LocalizationService.Translate(_currentLanguage, "retention.keep_weekly");
        public string RetentionKeepMonthlyLabelText => LocalizationService.Translate(_currentLanguage, "retention.keep_monthly");
        public string RetentionMaxSnapshotsLabelText => LocalizationService.Translate(_currentLanguage, "retention.max_snapshots");
        public string RetentionMaxAgeDaysLabelText => LocalizationService.Translate(_currentLanguage, "retention.max_age_days");
        public string RetentionMaxSizeMbLabelText => LocalizationService.Translate(_currentLanguage, "retention.max_size_mb");
        public string RetentionSubPanelBadgeText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_badge");
        public string RetentionSubPanelTitleText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_title");
        public string RetentionSubPanelSubtitleText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_subtitle");
        public string RetentionSubPanelToggleAdvancedText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_toggle_advanced");
        public string RetentionResetDefaultsText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_reset_btn");
        public string RetentionProtectedNoteText => LocalizationService.Translate(_currentLanguage, "retention.subpanel_protected_note");
        public string RetentionPreviewButtonText => LocalizationService.Translate(_currentLanguage, "retention.preview_btn");
        public string RetentionExecuteButtonText => LocalizationService.Translate(_currentLanguage, "retention.execute_btn");
        public string RetentionConfirmLabelText => LocalizationService.Translate(_currentLanguage, "retention.confirm_label");
        public string RetentionExportCsvText => LocalizationService.Translate(_currentLanguage, "retention.export_csv");
        public string RetentionExportJsonText => LocalizationService.Translate(_currentLanguage, "retention.export_json");
        public string RetentionModalBadgeText => LocalizationService.Translate(_currentLanguage, "retention.modal_badge");
        public string RetentionModalTitleText => LocalizationService.Translate(_currentLanguage, "retention.modal_title");
        public string RetentionModalSubtitleText => LocalizationService.Translate(_currentLanguage, "retention.modal_subtitle");
        public string RetentionModalCancelButtonText => LocalizationService.Translate(_currentLanguage, "retention.modal_cancel_btn");
        public string RetentionModalApplyButtonText => LocalizationService.Translate(_currentLanguage, "retention.modal_apply_btn");
        public string RetentionModalOpenButtonText => LocalizationService.Translate(_currentLanguage, "retention.modal_open_btn");
        public string RetentionModalFilterAllText => LocalizationService.Translate(_currentLanguage, "retention.modal_filter_all");
        public string RetentionModalFilterPruneText => LocalizationService.Translate(_currentLanguage, "retention.modal_filter_prune");
        public string RetentionModalFilterKeepText => LocalizationService.Translate(_currentLanguage, "retention.modal_filter_keep");
        public string RetentionModalFilterProtectedText => LocalizationService.Translate(_currentLanguage, "retention.modal_filter_protected");
        public string WebhookTitleText => LocalizationService.Translate(_currentLanguage, "webhook.title");
        public string WebhookSubtitleText => LocalizationService.Translate(_currentLanguage, "webhook.subtitle");
        public string WebhookEnableText => LocalizationService.Translate(_currentLanguage, "webhook.enable");
        public string WebhookTestButtonText => LocalizationService.Translate(_currentLanguage, "webhook.test_btn");
        public string WebhookSecretNoticeText => LocalizationService.Translate(_currentLanguage, "webhook.secret_notice");
        public string QueueRetryFailedButtonText => LocalizationService.Translate(_currentLanguage, "queue.retry_failed");

        public bool HasFailedQueueItems =>
            !IsQueueRunning && WebhookNotificationService.GetFailedProfileIds(QueueExecutionResults).Count > 0;

        public string SnapshotRepositoryPath
        {
            get => _snapshotRepositoryPath;
            set { _snapshotRepositoryPath = value ?? string.Empty; InvalidateRestoreDryRun(); InvalidateRetentionPreview(); OnPropertyChanged(); }
        }

        public string RestoreDestinationPath
        {
            get => _restoreDestinationPath;
            set { _restoreDestinationPath = value ?? string.Empty; InvalidateRestoreDryRun(); OnPropertyChanged(); }
        }

        public string SelectedSnapshotName
        {
            get => _selectedSnapshotName;
            set { _selectedSnapshotName = value ?? string.Empty; InvalidateRestoreDryRun(); OnPropertyChanged(); }
        }

        public bool RestoreBackupExisting
        {
            get => _restoreBackupExisting;
            set { _restoreBackupExisting = value; OnPropertyChanged(); }
        }

        public string RestoreStatusText
        {
            get => _restoreStatusText;
            set { _restoreStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool IsRestoreBusy
        {
            get => _isRestoreBusy;
            set
            {
                _isRestoreBusy = value;
                OnPropertyChanged();
                CommandManager.InvalidateRequerySuggested();
            }
        }

        public string RestoreSearchQuery
        {
            get => _restoreSearchQuery;
            set
            {
                _restoreSearchQuery = value ?? string.Empty;
                OnPropertyChanged();
                RefreshFilteredRestorePlanItems();
            }
        }

        public string RestoreDryRunStatusText
        {
            get => _restoreDryRunStatusText;
            set { _restoreDryRunStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string RestoreDryRunCommandText
        {
            get => _restoreDryRunCommandText;
            set { _restoreDryRunCommandText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool IsRestoreDryRunVerified => RoboTimeMachineRestoreService.CanCommitRestore(_lastRestoreDryRun);

        public string CompareLeftSnapshotName
        {
            get => _compareLeftSnapshotName;
            set { _compareLeftSnapshotName = value ?? string.Empty; OnPropertyChanged(); CommandManager.InvalidateRequerySuggested(); }
        }

        public string CompareRightSnapshotName
        {
            get => _compareRightSnapshotName;
            set { _compareRightSnapshotName = value ?? string.Empty; OnPropertyChanged(); CommandManager.InvalidateRequerySuggested(); }
        }

        public string CompareSearchQuery
        {
            get => _compareSearchQuery;
            set { _compareSearchQuery = value ?? string.Empty; OnPropertyChanged(); RefreshFilteredCompareTreeRows(); }
        }

        public bool CompareChangedOnly
        {
            get => _compareChangedOnly;
            set { _compareChangedOnly = value; OnPropertyChanged(); RefreshFilteredCompareTreeRows(); }
        }

        public string CompareSummaryText
        {
            get => _compareSummaryText;
            set { _compareSummaryText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public int RetentionMinKeepLatest
        {
            get => _retentionMinKeepLatest;
            set { _retentionMinKeepLatest = Math.Clamp(value, 1, 50); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionKeepDaily
        {
            get => _retentionKeepDaily;
            set { _retentionKeepDaily = Math.Clamp(value, 0, 365); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionKeepWeekly
        {
            get => _retentionKeepWeekly;
            set { _retentionKeepWeekly = Math.Clamp(value, 0, 104); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionKeepMonthly
        {
            get => _retentionKeepMonthly;
            set { _retentionKeepMonthly = Math.Clamp(value, 0, 120); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionMaxSnapshots
        {
            get => _retentionMaxSnapshots;
            set { _retentionMaxSnapshots = Math.Clamp(value, 0, 1000); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionMaxAgeDays
        {
            get => _retentionMaxAgeDays;
            set { _retentionMaxAgeDays = Math.Clamp(value, 0, 3650); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public int RetentionMaxTotalSizeMb
        {
            get => _retentionMaxTotalSizeMb;
            set { _retentionMaxTotalSizeMb = Math.Clamp(value, 0, 10_000_000); InvalidateRetentionPreview(); OnPropertyChanged(); OnPropertyChanged(nameof(RetentionPolicySummaryLineText)); }
        }

        public string RetentionPolicySummaryLineText
        {
            get
            {
                string unlimited = LocalizationService.Translate(_currentLanguage, "retention.subpanel_limit_unlimited");
                string maxCount = RetentionMaxSnapshots > 0 ? $"{RetentionMaxSnapshots} max" : unlimited;
                string maxAge = RetentionMaxAgeDays > 0 ? $"{RetentionMaxAgeDays}d" : unlimited;
                string maxSize = RetentionMaxTotalSizeMb > 0 ? $"{RetentionMaxTotalSizeMb} MB" : unlimited;
                return $"Count: {maxCount} · Age: {maxAge} · GFS: Min {RetentionMinKeepLatest} / D{RetentionKeepDaily} / W{RetentionKeepWeekly} / M{RetentionKeepMonthly} · Size: {maxSize}";
            }
        }

        public bool RetentionDeleteConfirmed
        {
            get => _retentionDeleteConfirmed;
            set { _retentionDeleteConfirmed = value; OnPropertyChanged(); CommandManager.InvalidateRequerySuggested(); }
        }

        public string RetentionStatusText
        {
            get => _retentionStatusText;
            set { _retentionStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool IsRetentionPreviewModalOpen
        {
            get => _isRetentionPreviewModalOpen;
            set
            {
                _isRetentionPreviewModalOpen = value;
                OnPropertyChanged();
                CommandManager.InvalidateRequerySuggested();
            }
        }

        public string RetentionModalFilterMode
        {
            get => _retentionModalFilterMode;
            set
            {
                _retentionModalFilterMode = string.IsNullOrWhiteSpace(value) ? "all" : value.Trim().ToLowerInvariant();
                OnPropertyChanged();
                RefreshFilteredRetentionModalDecisions();
            }
        }

        public string RetentionModalSearchQuery
        {
            get => _retentionModalSearchQuery;
            set
            {
                _retentionModalSearchQuery = value ?? string.Empty;
                OnPropertyChanged();
                RefreshFilteredRetentionModalDecisions();
            }
        }

        public string RetentionModalHeadlineText => _lastRetentionPreview == null
            ? "스냅샷 보존 정책 드라이런 미리보기를 실행하세요."
            : !_lastRetentionPreview.IsRepoValid
                ? $"안전 차단: {_lastRetentionPreview.ValidationError}"
                : $"총 {_lastRetentionPreview.TotalSnapshots}개 중 {_lastRetentionPreview.PruneCount}개 영구 삭제 예정 · 회수 가능 {RoboTimeMachineRestoreService.FormatBytes(_lastRetentionPreview.ReclaimableBytes)}";

        public string RetentionTotalCountText => _lastRetentionPreview != null ? $"{_lastRetentionPreview.TotalSnapshots}개" : "0개";
        public string RetentionKeepCountText => _lastRetentionPreview != null ? $"{_lastRetentionPreview.KeepCount}개 ({RoboTimeMachineRestoreService.FormatBytes(_lastRetentionPreview.KeptBytes)})" : "0개 (0 B)";
        public string RetentionPruneCountText => _lastRetentionPreview != null ? $"{_lastRetentionPreview.PruneCount}개 ({RoboTimeMachineRestoreService.FormatBytes(_lastRetentionPreview.ReclaimableBytes)})" : "0개 (0 B)";
        public string RetentionProtectedCountText => _lastRetentionPreview != null ? $"{_lastRetentionPreview.Decisions.Count(d => d.IsProtected)}개" : "0개";
        public bool IsRetentionModalRepoInvalid => _lastRetentionPreview != null && !_lastRetentionPreview.IsRepoValid;
        public bool IsRetentionModalEmpty => FilteredRetentionModalDecisions.Count == 0;
        public string RetentionModalEmptyMessageText =>
            string.Equals(_retentionModalFilterMode, "prune", StringComparison.OrdinalIgnoreCase)
            && (_lastRetentionPreview?.PruneCount ?? 0) == 0
            && string.IsNullOrWhiteSpace(_retentionModalSearchQuery)
                ? LocalizationService.Translate(_currentLanguage, "retention.modal_empty_prune")
                : LocalizationService.Translate(_currentLanguage, "retention.modal_empty_filter");

        public bool WebhookEnabled
        {
            get => _webhookEnabled;
            set { _webhookEnabled = value; OnPropertyChanged(); }
        }

        public string WebhookProvider
        {
            get => _webhookProvider;
            set
            {
                _webhookProvider = string.IsNullOrWhiteSpace(value) ? "discord" : value.Trim().ToLowerInvariant();
                OnPropertyChanged();
                OnPropertyChanged(nameof(IsTelegramWebhookSelected));
                OnPropertyChanged(nameof(IsStandardWebhookSelected));
            }
        }

        public bool IsTelegramWebhookSelected => string.Equals(_webhookProvider, "telegram", StringComparison.OrdinalIgnoreCase);
        public bool IsStandardWebhookSelected => !IsTelegramWebhookSelected;

        public string WebhookUrl
        {
            get => _webhookUrl;
            set { _webhookUrl = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string WebhookTelegramChatId
        {
            get => _webhookTelegramChatId;
            set { _webhookTelegramChatId = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string WebhookTelegramBotToken
        {
            get => _webhookTelegramBotToken;
            set { _webhookTelegramBotToken = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string WebhookTriggerMode
        {
            get => _webhookTriggerMode;
            set
            {
                _webhookTriggerMode = string.Equals(value, "failure_only", StringComparison.OrdinalIgnoreCase)
                    ? "failure_only"
                    : "both";
                OnPropertyChanged();
            }
        }

        public string WebhookStatusText
        {
            get => _webhookStatusText;
            set { _webhookStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        private void NotifyRestoreAndAlertsLocalizedTexts()
        {
            OnPropertyChanged(nameof(RestoreTitleText));
            OnPropertyChanged(nameof(RestoreSubtitleText));
            OnPropertyChanged(nameof(RestoreScanButtonText));
            OnPropertyChanged(nameof(RestorePreviewButtonText));
            OnPropertyChanged(nameof(RestoreExecuteButtonText));
            OnPropertyChanged(nameof(RestoreBakOptionText));
            OnPropertyChanged(nameof(RestoreSelectChangedButtonText));
            OnPropertyChanged(nameof(RestoreSelectAllButtonText));
            OnPropertyChanged(nameof(RestoreClearAllButtonText));
            OnPropertyChanged(nameof(RestoreDryRunButtonText));
            OnPropertyChanged(nameof(RestoreCommitButtonText));
            OnPropertyChanged(nameof(RestoreCompareTitleText));
            OnPropertyChanged(nameof(RestoreCompareSwapText));
            OnPropertyChanged(nameof(RestoreCompareButtonText));
            OnPropertyChanged(nameof(RestoreCompareChangedOnlyText));
            OnPropertyChanged(nameof(RetentionTitleText));
            OnPropertyChanged(nameof(RetentionSubtitleText));
            OnPropertyChanged(nameof(RetentionMinLatestLabelText));
            OnPropertyChanged(nameof(RetentionKeepDailyLabelText));
            OnPropertyChanged(nameof(RetentionKeepWeeklyLabelText));
            OnPropertyChanged(nameof(RetentionKeepMonthlyLabelText));
            OnPropertyChanged(nameof(RetentionMaxSnapshotsLabelText));
            OnPropertyChanged(nameof(RetentionMaxAgeDaysLabelText));
            OnPropertyChanged(nameof(RetentionMaxSizeMbLabelText));
            OnPropertyChanged(nameof(RetentionSubPanelBadgeText));
            OnPropertyChanged(nameof(RetentionSubPanelTitleText));
            OnPropertyChanged(nameof(RetentionSubPanelSubtitleText));
            OnPropertyChanged(nameof(RetentionSubPanelToggleAdvancedText));
            OnPropertyChanged(nameof(RetentionResetDefaultsText));
            OnPropertyChanged(nameof(RetentionProtectedNoteText));
            OnPropertyChanged(nameof(RetentionPreviewButtonText));
            OnPropertyChanged(nameof(RetentionExecuteButtonText));
            OnPropertyChanged(nameof(RetentionConfirmLabelText));
            OnPropertyChanged(nameof(RetentionExportCsvText));
            OnPropertyChanged(nameof(RetentionExportJsonText));
            OnPropertyChanged(nameof(RetentionModalBadgeText));
            OnPropertyChanged(nameof(RetentionModalTitleText));
            OnPropertyChanged(nameof(RetentionModalSubtitleText));
            OnPropertyChanged(nameof(RetentionModalCancelButtonText));
            OnPropertyChanged(nameof(RetentionModalApplyButtonText));
            OnPropertyChanged(nameof(RetentionModalOpenButtonText));
            OnPropertyChanged(nameof(RetentionModalFilterAllText));
            OnPropertyChanged(nameof(RetentionModalFilterPruneText));
            OnPropertyChanged(nameof(RetentionModalFilterKeepText));
            OnPropertyChanged(nameof(RetentionModalFilterProtectedText));
            OnPropertyChanged(nameof(RetentionPolicySummaryLineText));
            OnPropertyChanged(nameof(RetentionModalEmptyMessageText));
            OnPropertyChanged(nameof(WebhookTitleText));
            OnPropertyChanged(nameof(WebhookSubtitleText));
            OnPropertyChanged(nameof(WebhookEnableText));
            OnPropertyChanged(nameof(WebhookTestButtonText));
            OnPropertyChanged(nameof(WebhookSecretNoticeText));
            OnPropertyChanged(nameof(QueueRetryFailedButtonText));
        }

        private void InitializeRestoreAndAlerts()
        {
            if (!string.IsNullOrWhiteSpace(DestinationPath))
                _snapshotRepositoryPath = DestinationPath;
            if (!string.IsNullOrWhiteSpace(SourcePath))
                _restoreDestinationPath = $"{SourcePath.TrimEnd('\\', '/')}_Restored";

            ScanSnapshotsCommand = new RelayCommand(_ => ScanSnapshots(), _ => !IsRestoreBusy);
            AnalyzeRestorePlanCommand = new RelayCommand(async _ => await AnalyzeRestorePlanFromVmAsync(), _ => !IsRestoreBusy && !string.IsNullOrWhiteSpace(SelectedSnapshotName));
            RunRestoreDryRunCommand = new RelayCommand(async _ => await RunRestoreDryRunFromVmAsync(), _ => !IsRestoreBusy && !string.IsNullOrWhiteSpace(SelectedSnapshotName) && RestorePlanItems.Any(i => i.IsSelected));
            ExecuteRestoreCommand = new RelayCommand(async _ => await ExecuteSafeRestoreFromVmAsync(), _ => !IsRestoreBusy && IsRestoreDryRunVerified && RestorePlanItems.Any(i => i.IsSelected));
            SelectChangedRestoreItemsCommand = new RelayCommand(_ => SetRestoreItemsSelection(mode: "changed"), _ => RestorePlanItems.Count > 0);
            SelectAllRestoreItemsCommand = new RelayCommand(_ => SetRestoreItemsSelection(mode: "all"), _ => RestorePlanItems.Count > 0);
            ClearRestoreSelectionCommand = new RelayCommand(_ => SetRestoreItemsSelection(mode: "clear"), _ => RestorePlanItems.Count > 0);
            CompareSnapshotsCommand = new RelayCommand(async _ => await CompareSnapshotsFromVmAsync(), _ => !IsRestoreBusy && !string.IsNullOrWhiteSpace(CompareLeftSnapshotName) && !string.IsNullOrWhiteSpace(CompareRightSnapshotName));
            SwapCompareSnapshotsCommand = new RelayCommand(_ => SwapCompareSnapshots(), _ => !IsRestoreBusy && (!string.IsNullOrWhiteSpace(CompareLeftSnapshotName) || !string.IsNullOrWhiteSpace(CompareRightSnapshotName)));
            PreviewRetentionCommand = new RelayCommand(async _ => await PreviewRetentionFromVmAsync(openModal: false), _ => !IsRestoreBusy && !string.IsNullOrWhiteSpace(SnapshotRepositoryPath));
            OpenRetentionPreviewModalCommand = new RelayCommand(async _ => await PreviewRetentionFromVmAsync(openModal: true), _ => !IsRestoreBusy && !string.IsNullOrWhiteSpace(SnapshotRepositoryPath));
            CloseRetentionPreviewModalCommand = new RelayCommand(_ => { IsRetentionPreviewModalOpen = false; });
            SetRetentionModalFilterCommand = new RelayCommand(param => { RetentionModalFilterMode = param?.ToString() ?? "all"; });
            ExecuteRetentionPruneCommand = new RelayCommand(async _ => await ExecuteRetentionPruneFromVmAsync(), _ => !IsRestoreBusy && _lastRetentionPreview != null && _lastRetentionPreview.IsRepoValid && _lastRetentionPreview.PruneCount > 0 && RetentionDeleteConfirmed);
            ExportRetentionCsvCommand = new RelayCommand(_ => ExportRetentionReportFromVm("csv"), _ => _lastRetentionPreview != null);
            ExportRetentionJsonCommand = new RelayCommand(_ => ExportRetentionReportFromVm("json"), _ => _lastRetentionPreview != null);
            ApplyRetentionPresetCommand = new RelayCommand(param => ApplyRetentionPresetFromVm(param?.ToString()));
            ResetRetentionPolicyCommand = new RelayCommand(_ => ApplyRetentionPresetFromVm("balanced"));
            SendTestWebhookCommand = new RelayCommand(async _ => await SendTestWebhookAsync());
            RetryFailedQueueCommand = new RelayCommand(async _ => await RetryFailedQueueAsync(), _ => !IsQueueRunning && !IsRobocopyRunning && HasFailedQueueItems);
        }

        private void NotifyRetentionModalStats()
        {
            OnPropertyChanged(nameof(RetentionModalHeadlineText));
            OnPropertyChanged(nameof(RetentionTotalCountText));
            OnPropertyChanged(nameof(RetentionKeepCountText));
            OnPropertyChanged(nameof(RetentionPruneCountText));
            OnPropertyChanged(nameof(RetentionProtectedCountText));
            OnPropertyChanged(nameof(IsRetentionModalRepoInvalid));
        }

        private void RefreshFilteredRetentionModalDecisions()
        {
            FilteredRetentionModalDecisions.Clear();
            var filtered = RoboSnapshotRetentionService.FilterDecisions(
                RetentionDecisions,
                _retentionModalFilterMode,
                _retentionModalSearchQuery);
            foreach (var d in filtered)
                FilteredRetentionModalDecisions.Add(d);
            OnPropertyChanged(nameof(IsRetentionModalEmpty));
            OnPropertyChanged(nameof(RetentionModalEmptyMessageText));
        }

        private void InvalidateRetentionPreview()
        {
            bool hadPreview = _lastRetentionPreview != null || RetentionDecisions.Count > 0;
            _lastRetentionPreview = null;
            _retentionDeleteConfirmed = false;
            _isRetentionPreviewModalOpen = false;
            OnPropertyChanged(nameof(RetentionDeleteConfirmed));
            OnPropertyChanged(nameof(IsRetentionPreviewModalOpen));
            NotifyRetentionModalStats();
            if (hadPreview)
                RetentionStatusText = "보존 정책 또는 보관소 경로가 변경되었습니다. [드라이런 미리보기]를 다시 실행하세요.";
            PersistGlobalPolicySafe();
            CommandManager.InvalidateRequerySuggested();
        }

        private async Task PreviewRetentionFromVmAsync(bool openModal = false)
        {
            IsRestoreBusy = true;
            RetentionStatusText = "스냅샷 보존 정책(GFS) 드라이런 미리보기 계산 중...";
            try
            {
                var policy = new RetentionPolicyConfig
                {
                    MinKeepLatest = RetentionMinKeepLatest,
                    KeepDaily = RetentionKeepDaily,
                    KeepWeekly = RetentionKeepWeekly,
                    KeepMonthly = RetentionKeepMonthly,
                    MaxSnapshots = RetentionMaxSnapshots,
                    MaxAgeDays = RetentionMaxAgeDays,
                    MaxTotalSizeMb = RetentionMaxTotalSizeMb
                };
                var plan = await RoboSnapshotRetentionService.PreviewRepositoryRetentionAsync(SnapshotRepositoryPath, policy);
                _lastRetentionPreview = plan;
                _retentionDeleteConfirmed = false;
                OnPropertyChanged(nameof(RetentionDeleteConfirmed));

                RetentionDecisions.Clear();
                foreach (var d in plan.Decisions)
                    RetentionDecisions.Add(d);

                _retentionModalSearchQuery = string.Empty;
                _retentionModalFilterMode = plan.PruneCount > 0 ? "prune" : "all";
                OnPropertyChanged(nameof(RetentionModalSearchQuery));
                OnPropertyChanged(nameof(RetentionModalFilterMode));
                RefreshFilteredRetentionModalDecisions();
                NotifyRetentionModalStats();

                RetentionStatusText = plan.IsRepoValid
                    ? $"드라이런 완료 · 보존 {plan.KeepCount}개 / 삭제 예정 {plan.PruneCount}개 (회수 가능: {RoboTimeMachineRestoreService.FormatBytes(plan.ReclaimableBytes)})"
                    : $"안전 차단: {plan.ValidationError}";
                Logs.Add($"[Retention Preview] {RetentionStatusText}");

                if (openModal)
                    IsRetentionPreviewModalOpen = true;
            }
            catch (Exception ex)
            {
                _lastRetentionPreview = null;
                NotifyRetentionModalStats();
                RetentionStatusText = $"드라이런 미리보기 오류: {ex.Message}";
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private async Task ExecuteRetentionPruneFromVmAsync()
        {
            if (_lastRetentionPreview == null || !RetentionDeleteConfirmed)
            {
                RetentionStatusText = "먼저 드라이런 미리보기와 삭제 동의를 완료하세요.";
                return;
            }

            IsRestoreBusy = true;
            try
            {
                var res = await RoboSnapshotRetentionService.ExecutePruneAsync(_lastRetentionPreview, RetentionDeleteConfirmed);
                var deletedCandidates = _lastRetentionPreview.Decisions
                    .Where(d => d.IsPrune && !d.IsProtected)
                    .Select(d => d.Name)
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);

                RetentionStatusText = $"안전 정리 완료 · 삭제 {res.DeletedCount}개 / 실패 {res.FailedCount}개 (회수: {RoboTimeMachineRestoreService.FormatBytes(res.ReclaimedBytes)})";
                Logs.Add($"[Retention Prune] {RetentionStatusText}");
                if (res.Errors.Count > 0)
                    Logs.Add($"[Retention Warning] {string.Join(" | ", res.Errors.Take(3))}");

                _lastRetentionPreview = null;
                _retentionDeleteConfirmed = false;
                _isRetentionPreviewModalOpen = false;
                OnPropertyChanged(nameof(RetentionDeleteConfirmed));
                OnPropertyChanged(nameof(IsRetentionPreviewModalOpen));
                if (res.FailedCount == 0 && deletedCandidates.Count > 0)
                {
                    for (int i = RetentionDecisions.Count - 1; i >= 0; i--)
                    {
                        if (deletedCandidates.Contains(RetentionDecisions[i].Name))
                            RetentionDecisions.RemoveAt(i);
                    }
                }
                RefreshFilteredRetentionModalDecisions();
                NotifyRetentionModalStats();
                ScanSnapshots();
            }
            catch (Exception ex)
            {
                RetentionStatusText = $"안전 정리 오류: {ex.Message}";
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private void ApplyRetentionPresetFromVm(string? presetKey)
        {
            switch ((presetKey ?? "balanced").Trim().ToLowerInvariant())
            {
                case "strict":
                    RetentionMinKeepLatest = 2;
                    RetentionKeepDaily = 14;
                    RetentionKeepWeekly = 4;
                    RetentionKeepMonthly = 2;
                    RetentionMaxSnapshots = 10;
                    RetentionMaxAgeDays = 30;
                    RetentionMaxTotalSizeMb = 0;
                    RetentionStatusText = "프리셋 적용: 엄격 (최대 10개 · 30일 보존)";
                    break;
                case "compact":
                    RetentionMinKeepLatest = 1;
                    RetentionKeepDaily = 5;
                    RetentionKeepWeekly = 2;
                    RetentionKeepMonthly = 1;
                    RetentionMaxSnapshots = 5;
                    RetentionMaxAgeDays = 14;
                    RetentionMaxTotalSizeMb = 0;
                    RetentionStatusText = "프리셋 적용: 절약 (최대 5개 · 14일 보존)";
                    break;
                case "longterm":
                    RetentionMinKeepLatest = 3;
                    RetentionKeepDaily = 14;
                    RetentionKeepWeekly = 8;
                    RetentionKeepMonthly = 12;
                    RetentionMaxSnapshots = 30;
                    RetentionMaxAgeDays = 365;
                    RetentionMaxTotalSizeMb = 0;
                    RetentionStatusText = "프리셋 적용: 장기 (최대 30개 · 365일 보존)";
                    break;
                default:
                    RetentionMinKeepLatest = 2;
                    RetentionKeepDaily = 7;
                    RetentionKeepWeekly = 4;
                    RetentionKeepMonthly = 6;
                    RetentionMaxSnapshots = 0;
                    RetentionMaxAgeDays = 0;
                    RetentionMaxTotalSizeMb = 0;
                    RetentionStatusText = "프리셋 적용: 기본 균형 (개수/일수 무제한 · GFS 2/7/4/6)";
                    break;
            }
            OnPropertyChanged(nameof(RetentionPolicySummaryLineText));
        }

        private void ExportRetentionReportFromVm(string format)
        {
            if (_lastRetentionPreview == null) return;
            try
            {
                var dlg = new Microsoft.Win32.SaveFileDialog
                {
                    Filter = format == "csv" ? "CSV Report (*.csv)|*.csv" : "JSON Report (*.json)|*.json",
                    FileName = $"robobackup_retention_{DateTime.Now:yyyy-MM-dd}.{format}"
                };
                if (dlg.ShowDialog() != true) return;

                string content = format == "csv"
                    ? RoboSnapshotRetentionService.ExportReportToCsv(_lastRetentionPreview)
                    : RoboSnapshotRetentionService.ExportReportToJson(_lastRetentionPreview, "v2.28.1");
                var encoding = format == "csv"
                    ? new UTF8Encoding(encoderShouldEmitUTF8Identifier: true)
                    : new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
                File.WriteAllText(dlg.FileName, content, encoding);
                RetentionStatusText = $"보존 정책 리포트 저장 완료: {dlg.FileName}";
                Logs.Add($"[Retention Report] Saved {dlg.FileName}");
            }
            catch (Exception ex)
            {
                RetentionStatusText = $"리포트 저장 오류: {ex.Message}";
            }
        }

        private void InvalidateRestoreDryRun()
        {
            if (_lastRestoreDryRun == null) return;
            _lastRestoreDryRun = null;
            RestoreDryRunStatusText = "설정이 변경되었습니다. [/L 드라이런 검증]을 다시 실행하세요.";
            OnPropertyChanged(nameof(IsRestoreDryRunVerified));
            CommandManager.InvalidateRequerySuggested();
        }

        private void RefreshFilteredRestorePlanItems()
        {
            FilteredRestorePlanItems.Clear();
            string q = (_restoreSearchQuery ?? string.Empty).Trim();
            foreach (var item in RestorePlanItems)
            {
                if (string.IsNullOrEmpty(q) ||
                    item.RelativePath.IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    FilteredRestorePlanItems.Add(item);
                }
            }
        }

        private void SetRestoreItemsSelection(string mode)
        {
            foreach (var item in RestorePlanItems)
            {
                item.IsSelected = mode switch
                {
                    "all" => true,
                    "changed" => item.ChangeType != RestoreChangeType.Identical,
                    _ => false
                };
            }
            RefreshFilteredRestorePlanItems();
            InvalidateRestoreDryRun();
            CommandManager.InvalidateRequerySuggested();
        }

        private WebhookNotificationConfig BuildCurrentWebhookConfig()
        {
            return new WebhookNotificationConfig
            {
                Enabled = WebhookEnabled,
                Provider = WebhookProvider,
                WebhookUrl = WebhookUrl,
                TelegramChatId = WebhookTelegramChatId,
                TelegramBotToken = WebhookTelegramBotToken,
                TriggerMode = WebhookTriggerMode
            };
        }

        private void ScanSnapshots()
        {
            try
            {
                AvailableSnapshots.Clear();
                RestorePlanItems.Clear();
                FilteredRestorePlanItems.Clear();
                InvalidateRestoreDryRun();

                if (string.IsNullOrWhiteSpace(SnapshotRepositoryPath) || !Directory.Exists(SnapshotRepositoryPath))
                {
                    RestoreStatusText = $"스냅샷 보관소 폴더를 찾을 수 없습니다: {SnapshotRepositoryPath}";
                    return;
                }

                var found = RoboTimeMachineRestoreService.ListSnapshotsDescending(SnapshotRepositoryPath);
                foreach (var name in found)
                    AvailableSnapshots.Add(name);

                SelectedSnapshotName = found.FirstOrDefault() ?? string.Empty;
                CompareRightSnapshotName = found.FirstOrDefault() ?? string.Empty;
                CompareLeftSnapshotName = found.Count > 1 ? found[1] : (found.FirstOrDefault() ?? string.Empty);
                CompareTreeRows.Clear();
                FilteredCompareTreeRows.Clear();
                RestoreStatusText = found.Count > 0
                    ? $"총 {found.Count}개의 스냅샷 시점을 찾았습니다 (최신: {SelectedSnapshotName})."
                    : "지정한 보관소에 스냅샷 하위 폴더가 없습니다.";
                CommandManager.InvalidateRequerySuggested();
            }
            catch (Exception ex)
            {
                RestoreStatusText = $"스냅샷 조회 오류: {ex.Message}";
            }
        }

        private void RefreshFilteredCompareTreeRows()
        {
            FilteredCompareTreeRows.Clear();
            string q = (_compareSearchQuery ?? string.Empty).Trim();
            foreach (var row in CompareTreeRows)
            {
                if (_compareChangedOnly && row.Status == SnapshotTreeDiffStatus.Unchanged)
                    continue;
                if (!string.IsNullOrEmpty(q) &&
                    row.RelativePath.IndexOf(q, StringComparison.OrdinalIgnoreCase) < 0 &&
                    row.Name.IndexOf(q, StringComparison.OrdinalIgnoreCase) < 0)
                    continue;
                FilteredCompareTreeRows.Add(row);
            }
        }

        private void SwapCompareSnapshots()
        {
            var tmp = CompareLeftSnapshotName;
            CompareLeftSnapshotName = CompareRightSnapshotName;
            CompareRightSnapshotName = tmp;
        }

        private async Task CompareSnapshotsFromVmAsync()
        {
            if (string.IsNullOrWhiteSpace(SnapshotRepositoryPath) ||
                string.IsNullOrWhiteSpace(CompareLeftSnapshotName) ||
                string.IsNullOrWhiteSpace(CompareRightSnapshotName))
            {
                CompareSummaryText = "보관소 경로와 비교할 두 스냅샷(A, B)을 먼저 선택하세요.";
                return;
            }

            string leftDir = Path.Combine(SnapshotRepositoryPath.Trim(), CompareLeftSnapshotName.Trim());
            string rightDir = Path.Combine(SnapshotRepositoryPath.Trim(), CompareRightSnapshotName.Trim());
            IsRestoreBusy = true;
            CompareSummaryText = $"트리 비교 분석 중: {CompareLeftSnapshotName} ⇄ {CompareRightSnapshotName} ...";
            try
            {
                var summary = await RoboTimeMachineRestoreService.CompareSnapshotFoldersAsync(leftDir, rightDir);
                CompareTreeRows.Clear();
                foreach (var row in summary.Rows)
                    CompareTreeRows.Add(row);
                RefreshFilteredCompareTreeRows();

                CompareSummaryText =
                    $"비교 완료 · +{summary.AddedFiles} 추가 / −{summary.RemovedFiles} 삭제 / Δ{summary.ModifiedFiles} 변경 / ={summary.UnchangedFiles} 동일 (총 변화: {RoboTimeMachineRestoreService.FormatSignedDeltaBytes(summary.TotalBytesDelta)})";
                Logs.Add($"[TimeMachine Compare] {summary.LeftSnapshot} ⇄ {summary.RightSnapshot}: {CompareSummaryText}");
            }
            catch (Exception ex)
            {
                CompareSummaryText = $"스냅샷 트리 비교 오류: {ex.Message}";
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private async Task AnalyzeRestorePlanFromVmAsync()
        {
            if (string.IsNullOrWhiteSpace(SelectedSnapshotName))
            {
                RestoreStatusText = "복원할 스냅샷 시점을 먼저 선택하세요.";
                return;
            }

            string snapshotDir = Path.Combine(SnapshotRepositoryPath.Trim(), SelectedSnapshotName.Trim());
            if (!RoboTimeMachineRestoreService.ValidateRestoreTarget(snapshotDir, RestoreDestinationPath, out var validationError))
            {
                RestoreStatusText = $"안전 검증 차단: {validationError}";
                return;
            }

            IsRestoreBusy = true;
            RestoreStatusText = $"스냅샷 비교 분석 중: {SelectedSnapshotName} ...";
            try
            {
                var summary = await RoboTimeMachineRestoreService.AnalyzeRestorePlanAsync(snapshotDir, RestoreDestinationPath);
                RestorePlanItems.Clear();
                foreach (var item in summary.Items)
                {
                    item.PropertyChanged += (_, e) =>
                    {
                        if (e.PropertyName == nameof(RestorePlanItem.IsSelected))
                        {
                            InvalidateRestoreDryRun();
                            CommandManager.InvalidateRequerySuggested();
                        }
                    };
                    RestorePlanItems.Add(item);
                }
                RefreshFilteredRestorePlanItems();
                InvalidateRestoreDryRun();

                RestoreStatusText =
                    $"비교 완료 · 전체 {summary.Total}개 (신규 {summary.NewCount} / 덮어쓰기 {summary.OverwriteCount} / 동일 {summary.IdenticalCount})";
            }
            catch (Exception ex)
            {
                RestoreStatusText = $"복원 미리보기 오류: {ex.Message}";
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private async Task RunRestoreDryRunFromVmAsync()
        {
            string snapshotDir = Path.Combine(SnapshotRepositoryPath.Trim(), SelectedSnapshotName.Trim());
            var selectedPaths = RestorePlanItems.Where(i => i.IsSelected).Select(i => i.RelativePath).ToList();
            if (selectedPaths.Count == 0)
            {
                RestoreDryRunStatusText = "검증할 파일을 1개 이상 선택하세요.";
                return;
            }

            IsRestoreBusy = true;
            RestoreDryRunStatusText = "/L 드라이런 시뮬레이션 및 종료 코드 비트마스크 검증 중...";
            try
            {
                var verify = await RoboTimeMachineRestoreService.VerifyRestoreDryRunAsync(
                    snapshotDir,
                    RestoreDestinationPath,
                    selectedPaths);

                _lastRestoreDryRun = verify;
                RestoreDryRunCommandText = verify.CommandLine;
                RestoreDryRunStatusText = verify.IsSafeToCommit
                    ? $"✅ /L 검증 통과 (Exit {verify.SimulatedExitCode}: {verify.ExitAnalysis.BitmaskSummary}) — 복원 확정 가능"
                    : $"⛔ /L 검증 차단 (Exit {verify.SimulatedExitCode}: {verify.ExitAnalysis.BitmaskSummary}) — {verify.ExitAnalysis.RecommendedAction}";

                Logs.Add($"[Restore /L] {verify.CommandLine}");
                Logs.Add($"[Restore /L] {RestoreDryRunStatusText}");
                OnPropertyChanged(nameof(IsRestoreDryRunVerified));
            }
            catch (Exception ex)
            {
                _lastRestoreDryRun = null;
                RestoreDryRunStatusText = $"/L 드라이런 검증 오류: {ex.Message}";
                OnPropertyChanged(nameof(IsRestoreDryRunVerified));
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private async Task ExecuteSafeRestoreFromVmAsync()
        {
            if (!RoboTimeMachineRestoreService.CanCommitRestore(_lastRestoreDryRun))
            {
                RestoreStatusText = LocalizationService.Translate(_currentLanguage, "restore.dryrun_required");
                return;
            }

            string snapshotDir = Path.Combine(SnapshotRepositoryPath.Trim(), SelectedSnapshotName.Trim());
            var selectedPaths = RestorePlanItems.Where(i => i.IsSelected).Select(i => i.RelativePath).ToList();
            if (selectedPaths.Count == 0)
            {
                RestoreStatusText = "복원할 파일을 1개 이상 선택하세요.";
                return;
            }

            if (!RoboTimeMachineRestoreService.ValidateRestoreTarget(snapshotDir, RestoreDestinationPath, out var validationError))
            {
                RestoreStatusText = $"안전 검증 차단: {validationError}";
                return;
            }

            IsRestoreBusy = true;
            RestoreStatusText = $"안전 복원 실행 중 ({selectedPaths.Count}개 파일)...";
            try
            {
                var result = await RoboTimeMachineRestoreService.RestoreSelectedFilesAsync(
                    snapshotDir,
                    RestoreDestinationPath,
                    selectedPaths,
                    RestoreBackupExisting);

                RestoreStatusText =
                    $"복원 확정 완료 · 성공 {result.RestoredCount}개 / .bak 백업 {result.BackedUpCount}개 / 실패 {result.FailedCount}개 (Verified Exit {_lastRestoreDryRun!.SimulatedExitCode})";
                Logs.Add($"[Restore] {RestoreStatusText} ({snapshotDir} → {RestoreDestinationPath})");
                if (result.Errors.Count > 0)
                    Logs.Add($"[Restore Warning] {string.Join(" | ", result.Errors.Take(3))}");
            }
            catch (Exception ex)
            {
                RestoreStatusText = $"안전 복원 오류: {ex.Message}";
            }
            finally
            {
                IsRestoreBusy = false;
            }
        }

        private async Task SendTestWebhookAsync()
        {
            var cfg = BuildCurrentWebhookConfig();
            var ev = new BackupNotificationEvent
            {
                Title = "RoboBackup Studio Test Alert",
                Success = true,
                JobName = SelectedProfile?.Name ?? "Test Notification",
                SummaryText = "외부 알림 채널 연결 테스트 메시지입니다. (시크릿은 메모리 전용)",
                IsTest = true
            };

            var (ok, message) = await WebhookNotificationService.SendAsync(cfg, ev);
            var masked = cfg.Provider == "telegram"
                ? WebhookNotificationService.MaskSecret(cfg.TelegramBotToken)
                : WebhookNotificationService.MaskSecret(cfg.WebhookUrl);
            WebhookStatusText = string.IsNullOrEmpty(masked) ? message : $"{message} [{masked}]";
            Logs.Add($"[Webhook Test] {(ok ? "OK" : "FAIL")} - {WebhookStatusText}");
        }

        private async Task SendQueueWebhookNotificationAsync(QueueExecutionSummary summary)
        {
            var cfg = BuildCurrentWebhookConfig();
            bool allOk = summary.Failed == 0 && summary.Skipped == 0;
            var elapsedSec = Math.Max(0, Math.Round(summary.DurationMs / 1000.0, 1));
            var ev = new BackupNotificationEvent
            {
                Title = allOk ? "순차 백업 큐 완료" : "순차 백업 큐 완료 (오류/건너뜀 포함)",
                Success = allOk,
                JobName = $"Queue ({summary.Total})",
                SummaryText = $"전체 {summary.Total} / 성공 {summary.Succeeded} / 실패 {summary.Failed} / 중단 {summary.Skipped}",
                TotalJobs = summary.Total,
                SucceededJobs = summary.Succeeded,
                FailedJobs = summary.Failed,
                DurationText = $"{elapsedSec:0.0}s"
            };

            if (!WebhookNotificationService.ShouldSend(cfg, ev))
                return;

            var (ok, message) = await WebhookNotificationService.SendAsync(cfg, ev);
            var dispatcher = Application.Current?.Dispatcher;
            if (dispatcher != null)
            {
                await dispatcher.InvokeAsync(() =>
                {
                    WebhookStatusText = message;
                    Logs.Add($"[Webhook] {(ok ? "OK" : "FAIL")} - {message}");
                });
            }
        }

        private async Task RetryFailedQueueAsync()
        {
            var failedIds = WebhookNotificationService.GetFailedProfileIds(QueueExecutionResults);
            if (failedIds.Count == 0)
            {
                StatusText = "재실행할 실패/건너뜀 작업이 없습니다.";
                return;
            }
            await RunProfileQueueAsync(failedIds);
        }
    }
}
