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
    /// [v2.27.4] MainViewModel 확장 - 전역 자동화/대량삭제 가드/GFS 보존 정책, 헤드리스 CLI 스케줄러 기본 연동(.bat 폴백),
    /// 변경 파일 우선 SHA-256 자동 검증 & 실패 파일 제한 재시도, 히스토리 로그 뷰어, schtasks 실시간 상태 조회,
    /// DPAPI 웹훅 저장소, 디스크 여유 공간/로그 로테이션, 영구 실행 이력 관리(JSON + CSV 내보내기)
    /// </summary>
    public partial class MainViewModel
    {
        private bool _isHydratingGlobalPolicy;

        private bool _snapshotAutoCreateEnabled;
        private string _snapshotCreatorStatusText = "보관소 경로에 YYYYMMDD_HHMMSS 형식의 스냅샷 폴더를 생성합니다.";

        private bool _useHeadlessCliDefault = true;
        private bool _headlessCliRunQueue;
        private bool _headlessCliSnapshotFlag;
        private bool _headlessCliVerifyHashFlag = true;
        private bool _headlessCliPruneFlag;
        private bool _headlessCliDryRunFlag;
        private string _headlessCliStatusText = "작업 스케줄러 등록 시 기본으로 헤드리스 CLI를 사용하며, 실행 파일이 없으면 .bat로 폴백합니다.";

        private bool _autoVerifyHashAfterBackup = true;
        private bool _autoRetryFailedFilesAfterBackup = true;
        private int _maxAutoRetryRounds = 1;
        private bool _enableMassDeleteGuard = true;
        private int _maxMirrorDeletePercent = 20;
        private int _maxMirrorDeleteCount = 500;
        private string _globalPolicyStatusText = "단일 전역 자동화·대량삭제 가드·GFS 보존 정책(automation_policy_v1.json)이 GUI와 CLI에 공통 적용됩니다.";

        private string _dpapiStatusText = "Windows DPAPI(현재 사용자 계정)로 웹훅 URL과 토큰을 암호화 저장/복원합니다.";
        private string _diskSpaceStatusText = "백업 시작 전 대상 드라이브 여유 공간을 점검합니다.";
        private string _logRotationStatusText = "오래된 RoboBackup_Log / Report 파일을 안전하게 정리합니다.";

        private int _verifyIntegritySampleCount = 50;
        private bool _isIntegrityCheckBusy;
        private string _integrityStatusText = "백업 완료 후 변경 파일 우선 SHA-256 해시 검증 및 실패 파일 자동 재시도를 수행합니다.";

        // [v2.28.0] Progressive Disclosure UI Mode (default Simple Mode for decluttered workspace)
        private bool _isExpertMode;

        // [v2.28.0] Post-Backup Integrity Check Summary & Alert Flow
        private PostBackupIntegritySummary? _lastIntegritySummary;
        private bool _isIntegritySummaryDismissed;
        private IntegrityVerificationResult? _lastIntegrityVerifyResult;
        private (bool Enabled, bool IsDryRun, int ExitCode, int RecoveredFiles, int RemainingFailedFiles)? _lastPostSummaryContext;

        private string _historySummaryText = "저장된 백업 실행 이력이 없습니다.";
        private string _historyStatusText = "실행 이력은 %LOCALAPPDATA%\\RoboBackupStudio\\history_v1.json에 최대 500건 보관됩니다.";
        private BackupHistoryEntry? _selectedHistoryEntry;
        private string _selectedHistoryLogPreview = "실행 이력 항목을 선택하고 '로그 미리보기'를 누르면 상세 로그를 표시합니다.";
        private string _scheduledTaskStatusSummary = "등록된 작업 스케줄러 상태를 아직 조회하지 않았습니다.";

        public ObservableCollection<string> ExtractedFailedFiles { get; } = new ObservableCollection<string>();
        public ObservableCollection<FileIntegrityMismatch> IntegritySummaryMismatches { get; } = new ObservableCollection<FileIntegrityMismatch>();
        public ObservableCollection<BackupHistoryEntry> BackupHistoryEntries { get; } = new ObservableCollection<BackupHistoryEntry>();
        public ObservableCollection<string> ScheduledTaskStatusRows { get; } = new ObservableCollection<string>();

        public ICommand JumpToTimeMachineTabCommand { get; private set; } = null!;
        public ICommand ToggleUiModeCommand { get; private set; } = null!;
        public ICommand SetUiModeCommand { get; private set; } = null!;
        public ICommand DismissIntegrityAlertCommand { get; private set; } = null!;
        public ICommand JumpToIntegrityHubCommand { get; private set; } = null!;
        public ICommand CreateSnapshotNowCommand { get; private set; } = null!;
        public ICommand CopyHeadlessCliCommandCommand { get; private set; } = null!;
        public ICommand RefreshScheduledTasksStatusCommand { get; private set; } = null!;
        public ICommand SaveGlobalPolicyCommand { get; private set; } = null!;
        public ICommand SaveWebhookDpapiCommand { get; private set; } = null!;
        public ICommand LoadWebhookDpapiCommand { get; private set; } = null!;
        public ICommand ClearWebhookDpapiCommand { get; private set; } = null!;
        public ICommand CheckDiskSpaceNowCommand { get; private set; } = null!;
        public ICommand RotateLogsNowCommand { get; private set; } = null!;
        public ICommand VerifyBackupIntegrityCommand { get; private set; } = null!;
        public ICommand ExtractFailedFilesCommand { get; private set; } = null!;
        public ICommand RetryExtractedFailedFilesCommand { get; private set; } = null!;
        public ICommand RefreshHistoryCommand { get; private set; } = null!;
        public ICommand OpenSelectedHistoryLogCommand { get; private set; } = null!;
        public ICommand ExportHistoryCsvCommand { get; private set; } = null!;
        public ICommand ClearHistoryCommand { get; private set; } = null!;

        public bool SnapshotAutoCreateEnabled
        {
            get => _snapshotAutoCreateEnabled;
            set { _snapshotAutoCreateEnabled = value; OnPropertyChanged(); }
        }

        public string SnapshotCreatorStatusText
        {
            get => _snapshotCreatorStatusText;
            set { _snapshotCreatorStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool UseHeadlessCliDefault
        {
            get => _useHeadlessCliDefault;
            set
            {
                _useHeadlessCliDefault = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(SchedulerActionModeLabel));
                PersistGlobalPolicySafe();
            }
        }

        public string SchedulerActionModeLabel =>
            UseHeadlessCliDefault ? "CLI 무인 모드 (기본 · .bat 폴백)" : "배치 스크립트(.bat) 모드";

        public bool HeadlessCliRunQueue
        {
            get => _headlessCliRunQueue;
            set { _headlessCliRunQueue = value; OnPropertyChanged(); OnPropertyChanged(nameof(HeadlessCliCommandPreview)); PersistGlobalPolicySafe(); }
        }

        public bool HeadlessCliSnapshotFlag
        {
            get => _headlessCliSnapshotFlag;
            set { _headlessCliSnapshotFlag = value; OnPropertyChanged(); OnPropertyChanged(nameof(HeadlessCliCommandPreview)); PersistGlobalPolicySafe(); }
        }

        public bool HeadlessCliVerifyHashFlag
        {
            get => _headlessCliVerifyHashFlag;
            set { _headlessCliVerifyHashFlag = value; OnPropertyChanged(); OnPropertyChanged(nameof(HeadlessCliCommandPreview)); PersistGlobalPolicySafe(); }
        }

        public bool HeadlessCliPruneFlag
        {
            get => _headlessCliPruneFlag;
            set { _headlessCliPruneFlag = value; OnPropertyChanged(); OnPropertyChanged(nameof(HeadlessCliCommandPreview)); PersistGlobalPolicySafe(); }
        }

        public bool HeadlessCliDryRunFlag
        {
            get => _headlessCliDryRunFlag;
            set { _headlessCliDryRunFlag = value; OnPropertyChanged(); OnPropertyChanged(nameof(HeadlessCliCommandPreview)); PersistGlobalPolicySafe(); }
        }

        public string HeadlessCliStatusText
        {
            get => _headlessCliStatusText;
            set { _headlessCliStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool AutoVerifyHashAfterBackup
        {
            get => _autoVerifyHashAfterBackup;
            set { _autoVerifyHashAfterBackup = value; OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public bool AutoRetryFailedFilesAfterBackup
        {
            get => _autoRetryFailedFilesAfterBackup;
            set { _autoRetryFailedFilesAfterBackup = value; OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public int MaxAutoRetryRounds
        {
            get => _maxAutoRetryRounds;
            set { _maxAutoRetryRounds = Math.Clamp(value, 0, 2); OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public bool EnableMassDeleteGuard
        {
            get => _enableMassDeleteGuard;
            set { _enableMassDeleteGuard = value; OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public int MaxMirrorDeletePercent
        {
            get => _maxMirrorDeletePercent;
            set { _maxMirrorDeletePercent = Math.Clamp(value, 1, 100); OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public int MaxMirrorDeleteCount
        {
            get => _maxMirrorDeleteCount;
            set { _maxMirrorDeleteCount = Math.Clamp(value, 0, 1_000_000); OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public BackupHistoryEntry? SelectedHistoryEntry
        {
            get => _selectedHistoryEntry;
            set
            {
                _selectedHistoryEntry = value;
                OnPropertyChanged();
                CommandManager.InvalidateRequerySuggested();
            }
        }

        public string SelectedHistoryLogPreview
        {
            get => _selectedHistoryLogPreview;
            set { _selectedHistoryLogPreview = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string ScheduledTaskStatusSummary
        {
            get => _scheduledTaskStatusSummary;
            set { _scheduledTaskStatusSummary = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string GlobalPolicyStatusText
        {
            get => _globalPolicyStatusText;
            set { _globalPolicyStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string HeadlessCliCommandPreview
        {
            get
            {
                string exePath = Environment.ProcessPath ?? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "RoboBackupStudio.exe");
                string profileName = SelectedProfile?.Name ?? "Default Backup";
                return RoboTimeMachineSnapshotCreator.BuildHeadlessCliCommand(
                    exePath,
                    profileName: profileName,
                    runQueue: HeadlessCliRunQueue,
                    createSnapshot: HeadlessCliSnapshotFlag,
                    verifyHash: HeadlessCliVerifyHashFlag,
                    autoPrune: HeadlessCliPruneFlag,
                    dryRun: HeadlessCliDryRunFlag);
            }
        }

        public string DpapiStatusText
        {
            get => _dpapiStatusText;
            set { _dpapiStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string DiskSpaceStatusText
        {
            get => _diskSpaceStatusText;
            set { _diskSpaceStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string LogRotationStatusText
        {
            get => _logRotationStatusText;
            set { _logRotationStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public int VerifyIntegritySampleCount
        {
            get => _verifyIntegritySampleCount;
            set { _verifyIntegritySampleCount = Math.Clamp(value, 0, 5000); OnPropertyChanged(); PersistGlobalPolicySafe(); }
        }

        public bool IsIntegrityCheckBusy
        {
            get => _isIntegrityCheckBusy;
            set
            {
                _isIntegrityCheckBusy = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(CanRetryIntegrityMismatches));
                CommandManager.InvalidateRequerySuggested();
            }
        }

        public string IntegrityStatusText
        {
            get => _integrityStatusText;
            set { _integrityStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string HistorySummaryText
        {
            get => _historySummaryText;
            set { _historySummaryText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public string HistoryStatusText
        {
            get => _historyStatusText;
            set { _historyStatusText = value ?? string.Empty; OnPropertyChanged(); }
        }

        public bool IsExpertMode
        {
            get => _isExpertMode;
            set
            {
                if (_isExpertMode == value) return;
                _isExpertMode = value;
                if (!_isExpertMode)
                {
                    // Collapse deep expert drawers when returning to Simple Mode
                    IsAdvancedPresetsOpen = false;
                    IsAdvancedFlagsOpen = false;
                }
                OnPropertyChanged();
                OnPropertyChanged(nameof(IsSimpleMode));
                OnPropertyChanged(nameof(UiModeLabel));
                PersistGlobalPolicySafe();
            }
        }

        public bool IsSimpleMode => !IsExpertMode;

        public string UiModeLabel => LocalizationService.Translate(_currentLanguage, IsExpertMode ? "ui_mode.label_expert" : "ui_mode.label_simple");
        public string UiModeSimpleButtonText => LocalizationService.Translate(_currentLanguage, "ui_mode.simple");
        public string UiModeExpertButtonText => LocalizationService.Translate(_currentLanguage, "ui_mode.expert");
        public string UiModeSimpleBannerTitleText => LocalizationService.Translate(_currentLanguage, "ui_mode.simple_banner_title");
        public string UiModeSimpleBannerDescText => LocalizationService.Translate(_currentLanguage, "ui_mode.simple_banner_desc");
        public string UiModeSwitchToExpertText => LocalizationService.Translate(_currentLanguage, "ui_mode.switch_to_expert");
        public string UiModeAutoVerifyLabelText => LocalizationService.Translate(_currentLanguage, "ui_mode.auto_verify_label");
        public string IntegrityRetryButtonText => LocalizationService.Translate(_currentLanguage, "integrity.retry_failed");
        public string IntegrityOpenHubButtonText => LocalizationService.Translate(_currentLanguage, "integrity.open_hub");
        public string IntegrityDismissButtonText => LocalizationService.Translate(_currentLanguage, "integrity.dismiss");
        public string TabDesignerHeaderText => LocalizationService.Translate(_currentLanguage, "tab.designer");
        public string TabRunnerHeaderText => LocalizationService.Translate(_currentLanguage, "tab.runner");
        public string TabSchedulerHeaderText => LocalizationService.Translate(_currentLanguage, "tab.scheduler");
        public string TabCleanupHeaderText => LocalizationService.Translate(_currentLanguage, "tab.cleanup");
        public string TabHelpHeaderText => LocalizationService.Translate(_currentLanguage, "tab.help");
        public string ThemeDarkLabelText => LocalizationService.Translate(_currentLanguage, "theme.dark");
        public string ThemeGreyLabelText => LocalizationService.Translate(_currentLanguage, "theme.grey");
        public string ThemeWhiteLabelText => LocalizationService.Translate(_currentLanguage, "theme.white");
        public string ThemeBeigeLabelText => LocalizationService.Translate(_currentLanguage, "theme.beige");
        public string StatusPrefixText => LocalizationService.Translate(_currentLanguage, "status.label");
        public string CustomFlagsLabelText => LocalizationService.Translate(_currentLanguage, "flags.custom_label");
        public string CustomFlagsHintText => LocalizationService.Translate(_currentLanguage, "flags.custom_hint");
        public string SchedulerWeeklyDaysLabelText => LocalizationService.Translate(_currentLanguage, "scheduler.weekly_days");
        public string SchedulerIntervalMinutesLabelText => LocalizationService.Translate(_currentLanguage, "scheduler.interval_minutes");
        public string FooterDeveloperLabelText => LocalizationService.Translate(_currentLanguage, "footer.developer");
        public string FooterGithubText => LocalizationService.Translate(_currentLanguage, "footer.github");
        public string FooterBlogText => LocalizationService.Translate(_currentLanguage, "footer.blog");

        public PostBackupIntegritySummary? LastIntegritySummary => _lastIntegritySummary;

        public bool IsIntegritySummaryVisible => _lastIntegritySummary != null && !_isIntegritySummaryDismissed;

        public bool HasPostBackupIntegrityAlert => IsIntegritySummaryVisible && (_lastIntegritySummary?.NeedsAttention ?? false);

        public bool HasIntegritySummaryMismatches => IntegritySummaryMismatches.Count > 0;

        public bool CanRetryIntegrityMismatches =>
            !IsIntegrityCheckBusy && ExtractedFailedFiles.Count > 0 &&
            !string.IsNullOrWhiteSpace(SourcePath) && !string.IsNullOrWhiteSpace(DestinationPath);

        public string IntegritySummaryBadgeText => (_lastIntegritySummary?.Status) switch
        {
            "passed" => LocalizationService.Translate(_currentLanguage, "integrity.badge_passed"),
            "recovered" => LocalizationService.Translate(_currentLanguage, "integrity.badge_recovered"),
            "warning" => LocalizationService.Translate(_currentLanguage, "integrity.badge_warning"),
            "failed" => LocalizationService.Translate(_currentLanguage, "integrity.badge_failed"),
            _ => LocalizationService.Translate(_currentLanguage, "integrity.badge_skipped")
        };

        public string IntegritySummaryToneBackground => (_lastIntegritySummary?.Status) switch
        {
            "passed" => "#062b22",
            "recovered" => "#082f49",
            "warning" => "#3b2306",
            "failed" => "#3b0a16",
            _ => "#1e293b"
        };

        public string IntegritySummaryToneBorder => (_lastIntegritySummary?.Status) switch
        {
            "passed" => "#10b981",
            "recovered" => "#06b6d4",
            "warning" => "#f59e0b",
            "failed" => "#ef4444",
            _ => "#475569"
        };

        public string IntegritySummaryHeadline => _lastIntegritySummary?.Headline ?? string.Empty;

        public string IntegritySummaryAlertMessage => _lastIntegritySummary?.AlertMessage ?? string.Empty;

        public string IntegritySummaryMetricsText
        {
            get
            {
                if (_lastIntegritySummary == null) return string.Empty;
                var s = _lastIntegritySummary;
                if (IsEnglishLanguage)
                {
                    string skippedEn = (s.SkippedExcludedFiles > 0 || s.SkippedExcludedDirs > 0)
                        ? $" · Excluded {s.SkippedExcludedFiles} file(s)/{s.SkippedExcludedDirs} dir(s)"
                        : string.Empty;
                    string recoveredEn = s.RecoveredFiles > 0 ? $" · Recovered {s.RecoveredFiles}" : string.Empty;
                    string failedEn = s.RemainingFailedFiles > 0 ? $" · Remaining {s.RemainingFailedFiles}" : string.Empty;
                    return $"Checked {s.CheckedFiles} · Matched {s.MatchedFiles} · Prioritized {s.PrioritizedCount}{recoveredEn}{failedEn}{skippedEn}";
                }
                string skipped = (s.SkippedExcludedFiles > 0 || s.SkippedExcludedDirs > 0)
                    ? $" · 제외 {s.SkippedExcludedFiles}파일/{s.SkippedExcludedDirs}폴더"
                    : string.Empty;
                string recovered = s.RecoveredFiles > 0 ? $" · 자동복구 {s.RecoveredFiles}개" : string.Empty;
                string failed = s.RemainingFailedFiles > 0 ? $" · 미복구 {s.RemainingFailedFiles}개" : string.Empty;
                return $"검사 {s.CheckedFiles}개 · 일치 {s.MatchedFiles}개 · 우선 {s.PrioritizedCount}개{recovered}{failed}{skipped}";
            }
        }

        private void ApplyIntegritySummary(
            PostBackupIntegritySummary summary,
            IntegrityVerificationResult? verifyResult = null,
            (bool Enabled, bool IsDryRun, int ExitCode, int RecoveredFiles, int RemainingFailedFiles)? context = null)
        {
            _lastIntegritySummary = summary;
            if (verifyResult != null || context != null)
            {
                _lastIntegrityVerifyResult = verifyResult;
            }
            if (context != null)
            {
                _lastPostSummaryContext = context;
            }
            _isIntegritySummaryDismissed = false;
            IntegritySummaryMismatches.Clear();
            foreach (var m in summary.TopMismatches)
                IntegritySummaryMismatches.Add(m);

            OnPropertyChanged(nameof(LastIntegritySummary));
            OnPropertyChanged(nameof(IsIntegritySummaryVisible));
            OnPropertyChanged(nameof(HasPostBackupIntegrityAlert));
            OnPropertyChanged(nameof(HasIntegritySummaryMismatches));
            OnPropertyChanged(nameof(CanRetryIntegrityMismatches));
            OnPropertyChanged(nameof(IntegritySummaryBadgeText));
            OnPropertyChanged(nameof(IntegritySummaryToneBackground));
            OnPropertyChanged(nameof(IntegritySummaryToneBorder));
            OnPropertyChanged(nameof(IntegritySummaryHeadline));
            OnPropertyChanged(nameof(IntegritySummaryAlertMessage));
            OnPropertyChanged(nameof(IntegritySummaryMetricsText));
        }

        private void NotifyV225LocalizedTexts()
        {
            OnPropertyChanged(nameof(UiModeLabel));
            OnPropertyChanged(nameof(UiModeSimpleButtonText));
            OnPropertyChanged(nameof(UiModeExpertButtonText));
            OnPropertyChanged(nameof(UiModeSimpleBannerTitleText));
            OnPropertyChanged(nameof(UiModeSimpleBannerDescText));
            OnPropertyChanged(nameof(UiModeSwitchToExpertText));
            OnPropertyChanged(nameof(UiModeAutoVerifyLabelText));
            OnPropertyChanged(nameof(IntegrityRetryButtonText));
            OnPropertyChanged(nameof(IntegrityOpenHubButtonText));
            OnPropertyChanged(nameof(IntegrityDismissButtonText));
            OnPropertyChanged(nameof(TabDesignerHeaderText));
            OnPropertyChanged(nameof(TabRunnerHeaderText));
            OnPropertyChanged(nameof(TabSchedulerHeaderText));
            OnPropertyChanged(nameof(TabCleanupHeaderText));
            OnPropertyChanged(nameof(TabHelpHeaderText));
            OnPropertyChanged(nameof(ThemeDarkLabelText));
            OnPropertyChanged(nameof(ThemeGreyLabelText));
            OnPropertyChanged(nameof(ThemeWhiteLabelText));
            OnPropertyChanged(nameof(ThemeBeigeLabelText));
            OnPropertyChanged(nameof(StatusPrefixText));
            OnPropertyChanged(nameof(CustomFlagsLabelText));
            OnPropertyChanged(nameof(CustomFlagsHintText));
            OnPropertyChanged(nameof(SchedulerWeeklyDaysLabelText));
            OnPropertyChanged(nameof(SchedulerIntervalMinutesLabelText));
            OnPropertyChanged(nameof(FooterDeveloperLabelText));
            OnPropertyChanged(nameof(FooterGithubText));
            OnPropertyChanged(nameof(FooterBlogText));

            if (_lastPostSummaryContext.HasValue && _lastIntegritySummary != null)
            {
                var ctx = _lastPostSummaryContext.Value;
                var relocalized = BackupIntegrityService.BuildPostBackupSummary(
                    enabled: ctx.Enabled,
                    isDryRun: ctx.IsDryRun,
                    exitCode: ctx.ExitCode,
                    verifyResult: _lastIntegrityVerifyResult,
                    recoveredFiles: ctx.RecoveredFiles,
                    remainingFailedFiles: ctx.RemainingFailedFiles,
                    isEnglish: IsEnglishLanguage);
                _lastIntegritySummary = relocalized;
                OnPropertyChanged(nameof(LastIntegritySummary));
                OnPropertyChanged(nameof(IntegritySummaryBadgeText));
                OnPropertyChanged(nameof(IntegritySummaryHeadline));
                OnPropertyChanged(nameof(IntegritySummaryAlertMessage));
                OnPropertyChanged(nameof(IntegritySummaryMetricsText));
            }
            else
            {
                OnPropertyChanged(nameof(IntegritySummaryBadgeText));
                OnPropertyChanged(nameof(IntegritySummaryMetricsText));
            }
        }

        private void InitializeV225Features()
        {
            JumpToTimeMachineTabCommand = new RelayCommand(_ => SelectedTabIndex = 3);
            ToggleUiModeCommand = new RelayCommand(_ => IsExpertMode = !IsExpertMode);
            SetUiModeCommand = new RelayCommand(p =>
            {
                string mode = (p?.ToString() ?? string.Empty).Trim().ToLowerInvariant();
                IsExpertMode = mode == "expert";
            });
            DismissIntegrityAlertCommand = new RelayCommand(_ =>
            {
                _isIntegritySummaryDismissed = true;
                OnPropertyChanged(nameof(IsIntegritySummaryVisible));
                OnPropertyChanged(nameof(HasPostBackupIntegrityAlert));
            });
            JumpToIntegrityHubCommand = new RelayCommand(_ => SelectedTabIndex = 3);
            CreateSnapshotNowCommand = new RelayCommand(_ => CreateSnapshotNowFromVm(), _ => !string.IsNullOrWhiteSpace(SnapshotRepositoryPath));
            CopyHeadlessCliCommandCommand = new RelayCommand(_ => CopyHeadlessCliCommandFromVm());
            RefreshScheduledTasksStatusCommand = new RelayCommand(async _ => await RefreshScheduledTasksStatusAsync());
            SaveGlobalPolicyCommand = new RelayCommand(_ => PersistGlobalPolicyExplicit());
            SaveWebhookDpapiCommand = new RelayCommand(_ => SaveWebhookDpapiFromVm());
            LoadWebhookDpapiCommand = new RelayCommand(_ => LoadWebhookDpapiFromVm());
            ClearWebhookDpapiCommand = new RelayCommand(_ => ClearWebhookDpapiFromVm());
            CheckDiskSpaceNowCommand = new RelayCommand(_ => CheckDiskSpaceNowFromVm(), _ => !string.IsNullOrWhiteSpace(DestinationPath));
            RotateLogsNowCommand = new RelayCommand(_ => RotateLogsNowFromVm());
            VerifyBackupIntegrityCommand = new RelayCommand(async _ => await VerifyBackupIntegrityFromVmAsync(), _ => !IsIntegrityCheckBusy && !string.IsNullOrWhiteSpace(SourcePath) && !string.IsNullOrWhiteSpace(DestinationPath));
            ExtractFailedFilesCommand = new RelayCommand(_ => ExtractFailedFilesFromVm());
            RetryExtractedFailedFilesCommand = new RelayCommand(async _ => await RetryExtractedFailedFilesFromVmAsync(), _ => !IsIntegrityCheckBusy && ExtractedFailedFiles.Count > 0 && !string.IsNullOrWhiteSpace(SourcePath) && !string.IsNullOrWhiteSpace(DestinationPath));
            RefreshHistoryCommand = new RelayCommand(_ => LoadBackupHistoryFromVm());
            OpenSelectedHistoryLogCommand = new RelayCommand(_ => LoadSelectedHistoryLogPreview(), _ => SelectedHistoryEntry != null);
            ExportHistoryCsvCommand = new RelayCommand(_ => ExportHistoryCsvFromVm(), _ => BackupHistoryEntries.Count > 0);
            ClearHistoryCommand = new RelayCommand(_ => ClearHistoryFromVm(), _ => BackupHistoryEntries.Count > 0);

            ExtractedFailedFiles.CollectionChanged += (_, _) => OnPropertyChanged(nameof(CanRetryIntegrityMismatches));

            LoadGlobalPolicyIntoVm();
            LoadBackupHistoryFromVm();
        }

        private GlobalAutomationPolicy BuildCurrentGlobalPolicy()
        {
            return new GlobalAutomationPolicy
            {
                UseHeadlessCliDefault = UseHeadlessCliDefault,
                CliRunQueue = HeadlessCliRunQueue,
                CliCreateSnapshot = HeadlessCliSnapshotFlag,
                CliVerifyHash = HeadlessCliVerifyHashFlag,
                CliAutoPrune = HeadlessCliPruneFlag,
                CliDryRun = HeadlessCliDryRunFlag,
                AutoVerifyHashAfterBackup = AutoVerifyHashAfterBackup,
                VerifySampleCount = VerifyIntegritySampleCount,
                AutoRetryFailedFilesAfterBackup = AutoRetryFailedFilesAfterBackup,
                MaxAutoRetryRounds = MaxAutoRetryRounds,
                EnableMassDeleteGuard = EnableMassDeleteGuard,
                MaxMirrorDeletePercent = MaxMirrorDeletePercent,
                MaxMirrorDeleteCount = MaxMirrorDeleteCount,
                RetentionMinKeepLatest = RetentionMinKeepLatest,
                RetentionKeepDaily = RetentionKeepDaily,
                RetentionKeepWeekly = RetentionKeepWeekly,
                RetentionKeepMonthly = RetentionKeepMonthly,
                RetentionMaxSnapshots = RetentionMaxSnapshots,
                RetentionMaxAgeDays = RetentionMaxAgeDays,
                RetentionMaxTotalSizeMb = RetentionMaxTotalSizeMb,
                PreferExpertMode = IsExpertMode,
                IsMinimizeToTrayEnabled = IsMinimizeToTrayEnabled,
                IsTrayNotificationEnabled = IsTrayNotificationEnabled,
                IsBackupTriggerNotifyEnabled = IsBackupTriggerNotifyEnabled,
                IsBackupCompleteNotifyEnabled = IsBackupCompleteNotifyEnabled,
                IsScheduledBackupNotifyEnabled = IsScheduledBackupNotifyEnabled
            }.Normalized();
        }

        private void LoadGlobalPolicyIntoVm()
        {
            _isHydratingGlobalPolicy = true;
            try
            {
                var p = GlobalAutomationPolicyService.Load();
                _useHeadlessCliDefault = p.UseHeadlessCliDefault;
                _headlessCliRunQueue = p.CliRunQueue;
                _headlessCliSnapshotFlag = p.CliCreateSnapshot;
                _headlessCliVerifyHashFlag = p.CliVerifyHash;
                _headlessCliPruneFlag = p.CliAutoPrune;
                _headlessCliDryRunFlag = p.CliDryRun;
                _autoVerifyHashAfterBackup = p.AutoVerifyHashAfterBackup;
                _verifyIntegritySampleCount = p.VerifySampleCount;
                _autoRetryFailedFilesAfterBackup = p.AutoRetryFailedFilesAfterBackup;
                _maxAutoRetryRounds = p.MaxAutoRetryRounds;
                _enableMassDeleteGuard = p.EnableMassDeleteGuard;
                _maxMirrorDeletePercent = p.MaxMirrorDeletePercent;
                _maxMirrorDeleteCount = p.MaxMirrorDeleteCount;

                _retentionMinKeepLatest = p.RetentionMinKeepLatest;
                _retentionKeepDaily = p.RetentionKeepDaily;
                _retentionKeepWeekly = p.RetentionKeepWeekly;
                _retentionKeepMonthly = p.RetentionKeepMonthly;
                _retentionMaxSnapshots = p.RetentionMaxSnapshots;
                _retentionMaxAgeDays = p.RetentionMaxAgeDays;
                _retentionMaxTotalSizeMb = p.RetentionMaxTotalSizeMb;
                _isExpertMode = p.PreferExpertMode;
                _isMinimizeToTrayEnabled = p.IsMinimizeToTrayEnabled;
                _isTrayNotificationEnabled = p.IsTrayNotificationEnabled;
                _isBackupTriggerNotifyEnabled = p.IsBackupTriggerNotifyEnabled;
                _isBackupCompleteNotifyEnabled = p.IsBackupCompleteNotifyEnabled;
                _isScheduledBackupNotifyEnabled = p.IsScheduledBackupNotifyEnabled;

                if (TrayNotifier != null)
                {
                    TrayNotifier.IsTrayEnabled = _isTrayNotificationEnabled;
                    TrayNotifier.ShowStartNotifications = _isBackupTriggerNotifyEnabled;
                    TrayNotifier.ShowCompletionNotifications = _isBackupCompleteNotifyEnabled;
                    TrayNotifier.ShowScheduledNotifications = _isScheduledBackupNotifyEnabled;
                }

                OnPropertyChanged(nameof(IsExpertMode));
                OnPropertyChanged(nameof(IsSimpleMode));
                OnPropertyChanged(nameof(UiModeLabel));
                OnPropertyChanged(nameof(IsMinimizeToTrayEnabled));
                OnPropertyChanged(nameof(IsTrayNotificationEnabled));
                OnPropertyChanged(nameof(IsBackupTriggerNotifyEnabled));
                OnPropertyChanged(nameof(IsBackupCompleteNotifyEnabled));
                OnPropertyChanged(nameof(IsScheduledBackupNotifyEnabled));
                OnPropertyChanged(nameof(EnableMassDeleteGuard));
                OnPropertyChanged(nameof(MaxMirrorDeletePercent));
                OnPropertyChanged(nameof(MaxMirrorDeleteCount));

                OnPropertyChanged(nameof(UseHeadlessCliDefault));
                OnPropertyChanged(nameof(SchedulerActionModeLabel));
                OnPropertyChanged(nameof(HeadlessCliRunQueue));
                OnPropertyChanged(nameof(HeadlessCliSnapshotFlag));
                OnPropertyChanged(nameof(HeadlessCliVerifyHashFlag));
                OnPropertyChanged(nameof(HeadlessCliPruneFlag));
                OnPropertyChanged(nameof(HeadlessCliDryRunFlag));
                OnPropertyChanged(nameof(HeadlessCliCommandPreview));
                OnPropertyChanged(nameof(AutoVerifyHashAfterBackup));
                OnPropertyChanged(nameof(VerifyIntegritySampleCount));
                OnPropertyChanged(nameof(AutoRetryFailedFilesAfterBackup));
                OnPropertyChanged(nameof(MaxAutoRetryRounds));
                OnPropertyChanged(nameof(RetentionMinKeepLatest));
                OnPropertyChanged(nameof(RetentionKeepDaily));
                OnPropertyChanged(nameof(RetentionKeepWeekly));
                OnPropertyChanged(nameof(RetentionKeepMonthly));
                OnPropertyChanged(nameof(RetentionMaxSnapshots));
                OnPropertyChanged(nameof(RetentionMaxAgeDays));
                OnPropertyChanged(nameof(RetentionMaxTotalSizeMb));
                OnPropertyChanged(nameof(RetentionPolicySummaryLineText));
            }
            finally
            {
                _isHydratingGlobalPolicy = false;
            }
        }

        private void PersistGlobalPolicySafe()
        {
            if (_isHydratingGlobalPolicy || !_isViewModelInitialized) return;
            GlobalAutomationPolicyService.Save(BuildCurrentGlobalPolicy(), out _);
        }

        private void PersistGlobalPolicyExplicit()
        {
            if (GlobalAutomationPolicyService.Save(BuildCurrentGlobalPolicy(), out var err))
            {
                GlobalPolicyStatusText = $"전역 정책 저장 완료 ({DateTime.Now:HH:mm:ss}) · GUI 및 헤드리스 CLI 공통 적용";
                Logs.Add($"[Global Policy] {GlobalPolicyStatusText}");
            }
            else
            {
                GlobalPolicyStatusText = $"전역 정책 저장 실패: {err}";
            }
        }

        private static async Task RunOnUiThreadAsync(Action action)
        {
            var dispatcher = Application.Current?.Dispatcher;
            if (dispatcher == null || dispatcher.CheckAccess())
            {
                action();
                return;
            }
            await dispatcher.InvokeAsync(action);
        }

        private async Task<(int AdjustedExitCode, string PostSummary, int RemainingFailed, int RecoveredFiles)> RunPostBackupVerifyAndRetryAsync(
            string effectiveTarget,
            IReadOnlyCollection<string> logSnapshot,
            int initialExitCode)
        {
            int adjustedExit = initialExitCode;
            var notes = new List<string>();
            var failedCandidates = new List<string>();
            FailedLogAnalysis logAnalysis = new FailedLogAnalysis();

            if (logSnapshot != null && logSnapshot.Count > 0)
            {
                logAnalysis = BackupIntegrityService.AnalyzeFailedLogs(logSnapshot);
                failedCandidates.AddRange(logAnalysis.FilePaths);
            }

            bool verifyTriggeredFailure = false;
            int recoveredFiles = 0;
            string currentSrc = SourcePath;
            string currentExclFiles = ExcludedFiles;
            string currentExclDirs = ExcludedDirs;
            bool shouldAutoVerify = AutoVerifyHashAfterBackup;
            int sampleCount = VerifyIntegritySampleCount;
            bool shouldAutoRetry = AutoRetryFailedFilesAfterBackup;
            int retryRounds = MaxAutoRetryRounds;

            var copiedPriority = (logSnapshot != null && logSnapshot.Count > 0)
                ? BackupIntegrityService.ExtractCopiedFilesFromLogs(logSnapshot)
                : new List<string>();

            IntegrityVerificationResult? lastVerifyResult = null;
            if (shouldAutoVerify && adjustedExit >= 0 && adjustedExit <= 7)
            {
                await RunOnUiThreadAsync(() => IsIntegrityCheckBusy = true);
                try
                {
                    var verify = await BackupIntegrityService.VerifyBackupIntegrityAsync(
                        currentSrc,
                        effectiveTarget,
                        sampleCount,
                        excludedFiles: currentExclFiles,
                        excludedDirs: currentExclDirs,
                        priorityFiles: copiedPriority);
                    lastVerifyResult = verify;
                    await RunOnUiThreadAsync(() =>
                    {
                        IntegrityStatusText = verify.SummaryMessage;
                        Logs.Add($"[Auto SHA-256] {verify.SummaryMessage}");
                    });
                    notes.Add(verify.SummaryMessage);

                    if (!verify.Passed)
                    {
                        verifyTriggeredFailure = true;
                        failedCandidates.AddRange(verify.Mismatches.Select(m => m.RelativePath));
                        if (adjustedExit < 8) adjustedExit = 8;
                    }
                }
                catch (Exception ex)
                {
                    await RunOnUiThreadAsync(() => Logs.Add($"[Auto SHA-256 Error] {ex.Message}"));
                }
                finally
                {
                    await RunOnUiThreadAsync(() => IsIntegrityCheckBusy = false);
                }
            }

            int remainingFailed = failedCandidates.Count;
            if (shouldAutoRetry && retryRounds > 0 && failedCandidates.Count > 0)
            {
                await RunOnUiThreadAsync(() => IsIntegrityCheckBusy = true);
                try
                {
                    var retryRes = await FailedFileRetryService.ExecuteBoundedRetryAsync(
                        currentSrc,
                        effectiveTarget,
                        failedCandidates,
                        maxRounds: retryRounds,
                        excludedFiles: currentExclFiles,
                        excludedDirs: currentExclDirs);

                    recoveredFiles = retryRes.RecoveredFiles;

                    await RunOnUiThreadAsync(() =>
                    {
                        IntegrityStatusText = retryRes.SummaryMessage;
                        Logs.Add($"[Auto Retry] {retryRes.SummaryMessage}");
                        ExtractedFailedFiles.Clear();
                        foreach (var f in retryRes.StillFailedFiles)
                            ExtractedFailedFiles.Add(f);
                    });
                    notes.Add(retryRes.SummaryMessage);

                    bool canSafelyDowngrade =
                        retryRes.AttemptedFiles > 0 &&
                        retryRes.StillFailedFiles.Count == 0 &&
                        adjustedExit >= 8 &&
                        adjustedExit < 16 &&
                        (verifyTriggeredFailure && initialExitCode < 8
                            ? true
                            : logAnalysis.AllErrorsRetryable);

                    if (canSafelyDowngrade)
                    {
                        remainingFailed = 0;
                        adjustedExit = 1; // Every detected failure recovered & SHA-256 verified
                    }
                    else if (retryRes.StillFailedFiles.Count > 0)
                    {
                        remainingFailed = retryRes.StillFailedFiles.Count;
                    }
                    else if (logAnalysis.HasDirectoryError || logAnalysis.HasUnparsedError || adjustedExit >= 8)
                    {
                        remainingFailed = Math.Max(1, Math.Max(remainingFailed, logAnalysis.ErrorLineCount));
                    }
                }
                catch (Exception ex)
                {
                    await RunOnUiThreadAsync(() => Logs.Add($"[Auto Retry Error] {ex.Message}"));
                }
                finally
                {
                    await RunOnUiThreadAsync(() => IsIntegrityCheckBusy = false);
                }
            }

            else
            {
                var distinctFailed = failedCandidates
                    .Where(p => !string.IsNullOrWhiteSpace(p))
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();
                await RunOnUiThreadAsync(() =>
                {
                    ExtractedFailedFiles.Clear();
                    foreach (var f in distinctFailed)
                        ExtractedFailedFiles.Add(f);
                    OnPropertyChanged(nameof(CanRetryIntegrityMismatches));
                });
            }

            bool effectiveSummaryEnabled = shouldAutoVerify || recoveredFiles > 0 || remainingFailed > 0 || adjustedExit >= 8;
            var postSummaryModel = BackupIntegrityService.BuildPostBackupSummary(
                enabled: effectiveSummaryEnabled,
                isDryRun: false,
                exitCode: adjustedExit,
                verifyResult: lastVerifyResult,
                recoveredFiles: recoveredFiles,
                remainingFailedFiles: remainingFailed,
                isEnglish: IsEnglishLanguage);

            await RunOnUiThreadAsync(() =>
            {
                ApplyIntegritySummary(
                    postSummaryModel,
                    lastVerifyResult,
                    (effectiveSummaryEnabled, false, adjustedExit, recoveredFiles, remainingFailed));
                if (postSummaryModel.NeedsAttention)
                {
                    TrayNotifier?.ShowNotification(
                        postSummaryModel.Headline,
                        postSummaryModel.AlertMessage,
                        System.Windows.Forms.ToolTipIcon.Warning);
                }
            });

            return (adjustedExit, string.Join(" | ", notes), remainingFailed, recoveredFiles);
        }

        private void CreateSnapshotNowFromVm()
        {
            var res = RoboTimeMachineSnapshotCreator.CreateSnapshotFolder(SnapshotRepositoryPath);
            SnapshotCreatorStatusText = res.Message;
            Logs.Add($"[Snapshot Create] {res.Message}");
            if (res.Success)
            {
                ScanSnapshots();
                SelectedSnapshotName = res.SnapshotFolderName;
            }
        }

        private void CopyHeadlessCliCommandFromVm()
        {
            try
            {
                string cmd = HeadlessCliCommandPreview;
                Clipboard.SetText(cmd);
                HeadlessCliStatusText = "무인 CLI 명령어가 클립보드에 복사되었습니다.";
            }
            catch (Exception ex)
            {
                HeadlessCliStatusText = $"클립보드 복사 실패: {ex.Message}";
            }
        }

        private void SaveWebhookDpapiFromVm()
        {
            var cfg = BuildCurrentWebhookConfig();
            if (DpapiSecretStore.SaveWebhookConfig(cfg, out var msg))
            {
                DpapiStatusText = msg;
                WebhookStatusText = msg;
                Logs.Add($"[DPAPI] {msg}");
            }
            else
            {
                DpapiStatusText = msg;
                WebhookStatusText = msg;
            }
        }

        private void LoadWebhookDpapiFromVm()
        {
            var cfg = DpapiSecretStore.LoadWebhookConfig(out var msg);
            DpapiStatusText = msg;
            WebhookStatusText = msg;
            if (cfg == null) return;

            WebhookEnabled = cfg.Enabled;
            WebhookProvider = cfg.Provider;
            WebhookTriggerMode = cfg.TriggerMode;
            WebhookUrl = cfg.WebhookUrl;
            WebhookTelegramChatId = cfg.TelegramChatId;
            WebhookTelegramBotToken = cfg.TelegramBotToken;
            Logs.Add("[DPAPI] 암호화 저장소에서 웹훅 설정을 복원했습니다.");
        }

        private void ClearWebhookDpapiFromVm()
        {
            var res = MessageBox.Show(
                "저장된 DPAPI 암호화 웹훅 설정 파일을 삭제하시겠습니까?",
                "DPAPI 보안 저장소 삭제",
                MessageBoxButton.YesNo,
                MessageBoxImage.Question);
            if (res != MessageBoxResult.Yes) return;

            DpapiSecretStore.ClearWebhookConfig(out var msg);
            DpapiStatusText = msg;
            WebhookStatusText = msg;
            Logs.Add($"[DPAPI] {msg}");
        }

        private void CheckDiskSpaceNowFromVm()
        {
            var res = DiskSpaceAndLogService.CheckDestinationFreeSpace(DestinationPath, estimatedRequiredBytes: 0, reserveMb: 512);
            DiskSpaceStatusText = res.Message;
            Logs.Add($"[Disk Check] {res.Message}");
        }

        private void RotateLogsNowFromVm()
        {
            string appDataLogDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "Logs");
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;

            var r1 = DiskSpaceAndLogService.RotateLogFiles(appDataLogDir, maxFiles: 30, maxTotalSizeMb: 100);
            var r2 = DiskSpaceAndLogService.RotateLogFiles(baseDir, maxFiles: 30, maxTotalSizeMb: 100);

            int totalKept = r1.KeptFiles + r2.KeptFiles;
            int totalDeleted = r1.DeletedFiles + r2.DeletedFiles;
            long totalReclaimed = r1.ReclaimedBytes + r2.ReclaimedBytes;
            LogRotationStatusText = $"로그 로테이션 완료 · 유지 {totalKept}개 / 삭제 {totalDeleted}개 (회수 {RoboTimeMachineRestoreService.FormatBytes(totalReclaimed)})";
            Logs.Add($"[Log Rotation] {LogRotationStatusText}");
        }

        private async Task VerifyBackupIntegrityFromVmAsync()
        {
            IsIntegrityCheckBusy = true;
            IntegrityStatusText = "SHA-256 해시 무결성 검증 중...";
            try
            {
                var result = await BackupIntegrityService.VerifyBackupIntegrityAsync(
                    SourcePath,
                    DestinationPath,
                    VerifyIntegritySampleCount,
                    excludedFiles: ExcludedFiles,
                    excludedDirs: ExcludedDirs);
                IntegrityStatusText = result.SummaryMessage;
                Logs.Add($"[SHA-256 Verify] {result.SummaryMessage}");
                ExtractedFailedFiles.Clear();
                foreach (var m in result.Mismatches)
                {
                    ExtractedFailedFiles.Add(m.RelativePath);
                    if (ExtractedFailedFiles.Count <= 5)
                        Logs.Add($"[SHA-256 Mismatch] {m.RelativePath} ({m.Reason}: {m.Detail})");
                }
                var manualSummary = BackupIntegrityService.BuildPostBackupSummary(
                    enabled: true,
                    isDryRun: false,
                    exitCode: result.Passed ? 1 : 8,
                    verifyResult: result,
                    recoveredFiles: 0,
                    remainingFailedFiles: result.Mismatches.Count,
                    isEnglish: IsEnglishLanguage);
                ApplyIntegritySummary(
                    manualSummary,
                    result,
                    (true, false, result.Passed ? 1 : 8, 0, result.Mismatches.Count));
            }
            catch (Exception ex)
            {
                IntegrityStatusText = $"무결성 검증 오류: {ex.Message}";
            }
            finally
            {
                IsIntegrityCheckBusy = false;
            }
        }

        private void ExtractFailedFilesFromVm()
        {
            ExtractedFailedFiles.Clear();
            var analysis = BackupIntegrityService.AnalyzeFailedLogs(Logs);
            foreach (var f in analysis.FilePaths)
                ExtractedFailedFiles.Add(f);

            if (analysis.FilePaths.Count > 0)
            {
                string extraWarn = (analysis.HasDirectoryError || analysis.HasUnparsedError)
                    ? " (주의: 디렉터리/비정형 오류 포함)"
                    : string.Empty;
                IntegrityStatusText = $"로그에서 실패 파일 {analysis.FilePaths.Count}건을 추출했습니다.{extraWarn}";
            }
            else if (analysis.ErrorLineCount > 0)
            {
                IntegrityStatusText = $"오류 {analysis.ErrorLineCount}줄이 감지되었으나 단일 파일 경로로 추출할 수 없는 오류입니다.";
            }
            else
            {
                IntegrityStatusText = "현재 로그에서 ERROR / 오류 / RETRY LIMIT 실패 파일이 발견되지 않았습니다.";
            }
            OnPropertyChanged(nameof(CanRetryIntegrityMismatches));
        }

        private async Task RetryExtractedFailedFilesFromVmAsync()
        {
            if (ExtractedFailedFiles.Count == 0) return;
            IsIntegrityCheckBusy = true;
            IntegrityStatusText = IsEnglishLanguage
                ? "Retrying extracted failed files (bounded)..."
                : "추출된 실패 파일 제한적 재시도 중...";
            try
            {
                var targets = ExtractedFailedFiles.ToList();
                int previouslyRecovered = _lastIntegritySummary?.RecoveredFiles ?? 0;
                var res = await FailedFileRetryService.ExecuteBoundedRetryAsync(
                    SourcePath,
                    DestinationPath,
                    targets,
                    maxRounds: Math.Max(1, MaxAutoRetryRounds),
                    excludedFiles: ExcludedFiles,
                    excludedDirs: ExcludedDirs);
                IntegrityStatusText = res.SummaryMessage;
                Logs.Add($"[Manual Retry] {res.SummaryMessage}");
                ExtractedFailedFiles.Clear();
                foreach (var f in res.StillFailedFiles)
                    ExtractedFailedFiles.Add(f);

                IntegrityVerificationResult updatedVerify;
                if (AutoVerifyHashAfterBackup && Directory.Exists(SourcePath) && Directory.Exists(DestinationPath))
                {
                    updatedVerify = await BackupIntegrityService.VerifyBackupIntegrityAsync(
                        SourcePath,
                        DestinationPath,
                        VerifyIntegritySampleCount,
                        excludedFiles: ExcludedFiles,
                        excludedDirs: ExcludedDirs,
                        priorityFiles: targets);
                }
                else
                {
                    var stillSet = new HashSet<string>(res.StillFailedFiles, StringComparer.OrdinalIgnoreCase);
                    int prevChecked = Math.Max(_lastIntegritySummary?.CheckedFiles ?? 0, targets.Count);
                    var remainingMismatches = (_lastIntegrityVerifyResult?.Mismatches ?? new List<FileIntegrityMismatch>())
                        .Where(m => stillSet.Contains(m.RelativePath))
                        .ToList();
                    foreach (var f in res.StillFailedFiles)
                    {
                        if (!remainingMismatches.Any(m => string.Equals(m.RelativePath, f, StringComparison.OrdinalIgnoreCase)))
                        {
                            remainingMismatches.Add(new FileIntegrityMismatch
                            {
                                RelativePath = f,
                                Reason = "error",
                                Detail = IsEnglishLanguage ? "Retry failed" : "재시도 후에도 복구 실패"
                            });
                        }
                    }
                    updatedVerify = new IntegrityVerificationResult
                    {
                        CheckedFiles = prevChecked,
                        MatchedFiles = Math.Max(0, prevChecked - res.StillFailedFiles.Count),
                        SkippedExcludedFiles = _lastIntegritySummary?.SkippedExcludedFiles ?? 0,
                        SkippedExcludedDirs = _lastIntegritySummary?.SkippedExcludedDirs ?? 0,
                        TotalCandidates = prevChecked,
                        PrioritizedCount = _lastIntegritySummary?.PrioritizedCount ?? targets.Count,
                        WasSampled = _lastIntegritySummary?.WasSampled ?? false,
                        Mismatches = remainingMismatches
                    };
                }

                int totalRecovered = previouslyRecovered + res.RecoveredFiles;
                int remainingCount = res.StillFailedFiles.Count;
                int summaryExit = remainingCount == 0 ? 1 : 8;
                var refreshedSummary = BackupIntegrityService.BuildPostBackupSummary(
                    enabled: true,
                    isDryRun: false,
                    exitCode: summaryExit,
                    verifyResult: updatedVerify,
                    recoveredFiles: totalRecovered,
                    remainingFailedFiles: remainingCount,
                    isEnglish: IsEnglishLanguage);
                ApplyIntegritySummary(
                    refreshedSummary,
                    updatedVerify,
                    (true, false, summaryExit, totalRecovered, remainingCount));
            }
            catch (Exception ex)
            {
                IntegrityStatusText = $"재시도 오류: {ex.Message}";
            }
            finally
            {
                IsIntegrityCheckBusy = false;
                OnPropertyChanged(nameof(CanRetryIntegrityMismatches));
            }
        }

        private void LoadBackupHistoryFromVm()
        {
            var entries = BackupHistoryService.LoadEntries();
            BackupHistoryEntries.Clear();
            foreach (var e in entries)
                BackupHistoryEntries.Add(e);

            var summary = BackupHistoryService.ComputeSummary(entries);
            HistorySummaryText = summary.TotalRuns == 0
                ? "저장된 백업 실행 이력이 없습니다."
                : $"총 {summary.TotalRuns}회 · 성공 {summary.SuccessRuns}회 ({summary.SuccessRatePercent:F1}%) · 실패 {summary.FailedRuns}회 · 최근 {summary.LastRunLabel}";
            CommandManager.InvalidateRequerySuggested();
        }

        public void RecordBackupHistoryFromVm(
            string triggerSource,
            int exitCode,
            bool isDryRun,
            double durationSeconds,
            string summaryMessage,
            int filesCopied = 0,
            int filesFailed = 0,
            long bytesCopied = 0,
            bool isCancelled = false,
            string snapshotPath = "",
            string logFilePath = "")
        {
            var entry = new BackupHistoryEntry
            {
                TriggerSource = triggerSource,
                ProfileName = SelectedProfile?.Name ?? "Default Backup",
                SourcePath = SourcePath,
                TargetPath = DestinationPath,
                SnapshotPath = snapshotPath,
                IsDryRun = isDryRun,
                ExitCode = exitCode,
                Success = !isCancelled && exitCode >= 0 && exitCode <= 7,
                FilesCopied = Math.Max(0, filesCopied),
                FilesFailed = Math.Max(0, filesFailed),
                BytesCopied = Math.Max(0, bytesCopied),
                DurationSeconds = Math.Max(0, durationSeconds),
                SummaryMessage = isCancelled ? $"사용자 중지 · {summaryMessage}" : summaryMessage,
                LogFilePath = logFilePath
            };
            BackupHistoryService.AppendEntry(entry, out _);
            LoadBackupHistoryFromVm();
        }

        private void ExportHistoryCsvFromVm()
        {
            try
            {
                var dlg = new Microsoft.Win32.SaveFileDialog
                {
                    Filter = "CSV Report (*.csv)|*.csv",
                    FileName = $"robobackup_history_{DateTime.Now:yyyy-MM-dd}.csv"
                };
                if (dlg.ShowDialog() != true) return;

                string csv = BackupHistoryService.ExportToCsv(BackupHistoryEntries);
                File.WriteAllText(dlg.FileName, csv, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
                HistoryStatusText = $"실행 이력 CSV 저장 완료: {dlg.FileName}";
                Logs.Add($"[History Export] {dlg.FileName}");
            }
            catch (Exception ex)
            {
                HistoryStatusText = $"CSV 저장 오류: {ex.Message}";
            }
        }

        private void ClearHistoryFromVm()
        {
            var res = MessageBox.Show(
                "저장된 모든 백업 실행 이력을 삭제하시겠습니까?",
                "실행 이력 초기화",
                MessageBoxButton.YesNo,
                MessageBoxImage.Warning);
            if (res != MessageBoxResult.Yes) return;

            if (BackupHistoryService.SaveEntries(Array.Empty<BackupHistoryEntry>(), out var err))
            {
                LoadBackupHistoryFromVm();
                HistoryStatusText = "백업 실행 이력이 초기화되었습니다.";
            }
            else
            {
                HistoryStatusText = $"이력 초기화 실패: {err}";
            }
        }

        private void LoadSelectedHistoryLogPreview()
        {
            var entry = SelectedHistoryEntry;
            if (entry == null)
            {
                SelectedHistoryLogPreview = "선택된 실행 이력이 없습니다.";
                return;
            }

            if (string.IsNullOrWhiteSpace(entry.LogFilePath) || !File.Exists(entry.LogFilePath))
            {
                SelectedHistoryLogPreview =
                    $"[{entry.DisplayTime}] {entry.ProfileName}\n" +
                    $"상태: {entry.StatusBadge} (ExitCode={entry.ExitCode})\n" +
                    $"요약: {entry.SummaryMessage}\n" +
                    $"(상세 로그 파일 없음: {(string.IsNullOrWhiteSpace(entry.LogFilePath) ? "미기록" : entry.LogFilePath)})";
                return;
            }

            try
            {
                var enc = RobocopyCommandBuilder.GetSafeOemEncoding();
                var allLines = File.ReadLines(entry.LogFilePath, enc).ToList();
                var tail = allLines.Skip(Math.Max(0, allLines.Count - 160)).ToList();
                string prefix = allLines.Count > tail.Count ? $"... (앞부분 {allLines.Count - tail.Count:N0}줄 생략) ...\n" : string.Empty;
                SelectedHistoryLogPreview = prefix + string.Join(Environment.NewLine, tail);
                HistoryStatusText = $"로그 열람 완료: {entry.LogFilePath} (총 {allLines.Count:N0}줄)";
            }
            catch (Exception ex)
            {
                SelectedHistoryLogPreview = $"로그 읽기 실패: {ex.Message}";
            }
        }

        private async Task RefreshScheduledTasksStatusAsync()
        {
            ScheduledTaskStatusSummary = "작업 스케줄러 상태 조회 중...";
            string targetBackupName = (BackupTaskName ?? string.Empty).Trim().TrimStart('\\');
            string targetCleanupName = (CleanupTaskName ?? string.Empty).Trim().TrimStart('\\');
            try
            {
                var rows = await Task.Run(() =>
                {
                    var list = new List<string>();
                    var enc = RobocopyCommandBuilder.GetSafeOemEncoding();
                    var psi = new System.Diagnostics.ProcessStartInfo
                    {
                        FileName = "schtasks.exe",
                        Arguments = "/query /fo CSV /nh",
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        StandardOutputEncoding = enc,
                        StandardErrorEncoding = enc
                    };
                    using var proc = System.Diagnostics.Process.Start(psi);
                    if (proc == null) return list;

                    var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                    var errTask = Task.Run(() => proc.StandardError.ReadToEnd());
                    if (!proc.WaitForExit(7000))
                    {
                        try { proc.Kill(entireProcessTree: true); } catch { }
                        return list;
                    }
                    string output = outTask.GetAwaiter().GetResult();
                    _ = errTask.GetAwaiter().GetResult();

                    foreach (var raw in output.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        bool matched = raw.IndexOf("RoboBackup", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                       (!string.IsNullOrEmpty(targetBackupName) && raw.IndexOf(targetBackupName, StringComparison.OrdinalIgnoreCase) >= 0) ||
                                       (!string.IsNullOrEmpty(targetCleanupName) && raw.IndexOf(targetCleanupName, StringComparison.OrdinalIgnoreCase) >= 0);
                        if (matched)
                        {
                            list.Add(raw.Replace("\",\"", " | ").Trim('"'));
                        }
                    }
                    return list;
                });

                await RunOnUiThreadAsync(() =>
                {
                    ScheduledTaskStatusRows.Clear();
                    foreach (var r in rows) ScheduledTaskStatusRows.Add(r);
                    ScheduledTaskStatusSummary = rows.Count == 0
                        ? $"등록된 RoboBackup 예약 작업이 감지되지 않았습니다. ({DateTime.Now:HH:mm:ss})"
                        : $"감지된 예약 작업 {rows.Count}건 ({DateTime.Now:HH:mm:ss})";
                });
            }
            catch (Exception ex)
            {
                await RunOnUiThreadAsync(() =>
                    ScheduledTaskStatusSummary = $"schtasks 조회 실패: {ex.Message}");
            }
        }
    }
}
