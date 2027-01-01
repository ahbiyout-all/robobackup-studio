using System;
using System.Collections.ObjectModel;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using RoboBackupStudio.Core;

namespace RoboBackupStudio.ViewModels
{
    /// <summary>
    /// [v2.26.0] MainViewModel 확장 - 보안 Windows 자격 증명 관리자(cmdkey /add) 래퍼 미리보기 및
    /// 자동화된 네트워크 공유 경로 검증 테스트(정적 구문/보안 검사 + TCP 445 / Ping / NTFS 접근·쓰기 프로브).
    /// </summary>
    public partial class MainViewModel
    {
        private bool _isCmdkeyPreviewRevealed;
        private string _cmdkeyWrapperFormat = "cli";
        private string _cmdkeyWrapperPreviewText = string.Empty;
        private string _cmdkeyDeletePreviewText = string.Empty;
        private string _cmdkeySecurityNoticeText = string.Empty;

        private bool _shareValidationProbeWriteAccess;
        private bool _hasShareValidationResult;
        private bool _isShareValidationPassed;
        private bool _isValidatingSharePath;
        private string _shareValidationSummaryText = string.Empty;
        private string _shareValidationBadgeBackgroundHex = "#1e293b";
        private string _shareValidationBadgeForegroundHex = "#93c5fd";

        public ObservableCollection<NetworkShareValidationStep> ShareValidationSteps { get; } =
            new ObservableCollection<NetworkShareValidationStep>();

        public ICommand ToggleCmdkeyPasswordRevealCommand { get; private set; } = null!;
        public ICommand SetCmdkeyWrapperFormatCommand { get; private set; } = null!;
        public ICommand CopyCmdkeyWrapperCommand { get; private set; } = null!;
        public ICommand CopyCmdkeyDeleteCommand { get; private set; } = null!;
        public ICommand ValidateNasSharePathCommand { get; private set; } = null!;

        private void InitializeNasAuthValidationCommands()
        {
            ToggleCmdkeyPasswordRevealCommand = new RelayCommand(_ =>
            {
                IsCmdkeyPreviewRevealed = !IsCmdkeyPreviewRevealed;
            });

            SetCmdkeyWrapperFormatCommand = new RelayCommand(param =>
            {
                string fmt = param?.ToString()?.Trim().ToLowerInvariant() ?? "cli";
                CmdkeyWrapperFormat = (fmt == "batch" || fmt == "powershell") ? fmt : "cli";
            });

            CopyCmdkeyWrapperCommand = new RelayCommand(_ => CopyCmdkeyWrapperToClipboard());
            CopyCmdkeyDeleteCommand = new RelayCommand(_ => CopyCmdkeyDeleteToClipboard());
            ValidateNasSharePathCommand = new RelayCommand(async _ => await ValidateNasSharePathAsync(), _ => !IsValidatingSharePath && !IsNasBusy);

            RefreshCmdkeyWrapperPreview();
        }

        public bool IsCmdkeyPreviewRevealed
        {
            get => _isCmdkeyPreviewRevealed;
            set
            {
                if (_isCmdkeyPreviewRevealed != value)
                {
                    _isCmdkeyPreviewRevealed = value;
                    OnPropertyChanged();
                    OnPropertyChanged(nameof(CmdkeyRevealToggleText));
                    RefreshCmdkeyWrapperPreview();
                }
            }
        }

        public string CmdkeyRevealToggleText => IsCmdkeyPreviewRevealed ? "🙈 비밀번호 마스킹" : "👁️ 비밀번호 미리보기";

        public string CmdkeyWrapperFormat
        {
            get => _cmdkeyWrapperFormat;
            set
            {
                string norm = (value ?? "cli").Trim().ToLowerInvariant();
                if (norm != "batch" && norm != "powershell") norm = "cli";
                if (_cmdkeyWrapperFormat != norm)
                {
                    _cmdkeyWrapperFormat = norm;
                    OnPropertyChanged();
                    OnPropertyChanged(nameof(IsCmdkeyFormatCli));
                    OnPropertyChanged(nameof(IsCmdkeyFormatBatch));
                    OnPropertyChanged(nameof(IsCmdkeyFormatPowerShell));
                    RefreshCmdkeyWrapperPreview();
                }
            }
        }

        public bool IsCmdkeyFormatCli => CmdkeyWrapperFormat == "cli";
        public bool IsCmdkeyFormatBatch => CmdkeyWrapperFormat == "batch";
        public bool IsCmdkeyFormatPowerShell => CmdkeyWrapperFormat == "powershell";

        public string CmdkeyWrapperPreviewText
        {
            get => _cmdkeyWrapperPreviewText;
            private set { _cmdkeyWrapperPreviewText = value; OnPropertyChanged(); }
        }

        public string CmdkeyDeletePreviewText
        {
            get => _cmdkeyDeletePreviewText;
            private set { _cmdkeyDeletePreviewText = value; OnPropertyChanged(); }
        }

        public string CmdkeySecurityNoticeText
        {
            get => _cmdkeySecurityNoticeText;
            private set { _cmdkeySecurityNoticeText = value; OnPropertyChanged(); }
        }

        public bool ShareValidationProbeWriteAccess
        {
            get => _shareValidationProbeWriteAccess;
            set { _shareValidationProbeWriteAccess = value; OnPropertyChanged(); }
        }

        public bool HasShareValidationResult
        {
            get => _hasShareValidationResult;
            private set { _hasShareValidationResult = value; OnPropertyChanged(); }
        }

        public bool IsShareValidationPassed
        {
            get => _isShareValidationPassed;
            private set { _isShareValidationPassed = value; OnPropertyChanged(); }
        }

        public bool IsValidatingSharePath
        {
            get => _isValidatingSharePath;
            private set
            {
                _isValidatingSharePath = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(ValidateNasShareButtonText));
            }
        }

        public string ValidateNasShareButtonText =>
            IsValidatingSharePath ? "⏳ 공유 경로 검증 중..." : "🧪 공유 경로 자동 검증 테스트";

        public string ShareValidationSummaryText
        {
            get => _shareValidationSummaryText;
            private set { _shareValidationSummaryText = value; OnPropertyChanged(); }
        }

        public string ShareValidationBadgeBackgroundHex
        {
            get => _shareValidationBadgeBackgroundHex;
            private set { _shareValidationBadgeBackgroundHex = value; OnPropertyChanged(); }
        }

        public string ShareValidationBadgeForegroundHex
        {
            get => _shareValidationBadgeForegroundHex;
            private set { _shareValidationBadgeForegroundHex = value; OnPropertyChanged(); }
        }

        private string ResolveCmdkeyTargetHost()
        {
            if (!string.IsNullOrWhiteSpace(NasServerAddress))
                return NasServerAddress.Trim();

            string fromShare = ExtractServerFromUnc(GetEffectiveNasSharePath());
            return !string.IsNullOrWhiteSpace(fromShare) ? fromShare : string.Empty;
        }

        private void RefreshCmdkeyWrapperPreview()
        {
            var preview = NasAuthHelper.BuildCmdkeyAddWrapper(
                ResolveCmdkeyTargetHost(),
                NasUsername,
                NasPassword,
                revealPassword: IsCmdkeyPreviewRevealed,
                format: CmdkeyWrapperFormat);

            CmdkeyWrapperPreviewText = preview.PreviewText;
            CmdkeyDeletePreviewText = preview.DeleteCommand;
            CmdkeySecurityNoticeText = preview.RiskWarning;
        }

        private void CopyCmdkeyWrapperToClipboard()
        {
            try
            {
                var preview = NasAuthHelper.BuildCmdkeyAddWrapper(
                    ResolveCmdkeyTargetHost(),
                    NasUsername,
                    NasPassword,
                    revealPassword: false,
                    format: CmdkeyWrapperFormat);

                Clipboard.SetText(preview.SafeCopyText);
                NasStatusMessage = $"보안 cmdkey 래퍼({CmdkeyWrapperFormat.ToUpperInvariant()})가 평문 비밀번호 없이 클립보드에 복사되었습니다.";
                Logs.Add($"[{DateTime.Now:HH:mm:ss}] [NAS-AUTH] 보안 cmdkey 래퍼 복사 완료 (format={CmdkeyWrapperFormat}, masked=true)");
            }
            catch (Exception ex)
            {
                MessageBox.Show($"복사 실패: {ex.Message}", "오류", MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private void CopyCmdkeyDeleteToClipboard()
        {
            try
            {
                var preview = NasAuthHelper.BuildCmdkeyAddWrapper(ResolveCmdkeyTargetHost(), NasUsername, null, false, "cli");
                Clipboard.SetText(preview.DeleteCommand);
                NasStatusMessage = $"자격 증명 삭제 명령({preview.DeleteCommand})이 클립보드에 복사되었습니다.";
            }
            catch (Exception ex)
            {
                MessageBox.Show($"복사 실패: {ex.Message}", "오류", MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private async Task ValidateNasSharePathAsync()
        {
            string targetPath = GetEffectiveNasSharePath();
            var existingTargets = SavedNasCredentials
                .Select(c => (c.Target ?? string.Empty, c.Username ?? string.Empty))
                .ToList();

            IsValidatingSharePath = true;
            try
            {
                var report = await NasAuthHelper.RunAutomatedShareValidationAsync(
                    targetPath,
                    NasServerAddress,
                    NasUsername,
                    NasPassword,
                    ShareValidationProbeWriteAccess,
                    existingTargets,
                    CancellationToken.None);

                ApplyShareValidationReport(report);
                Logs.Add($"[{DateTime.Now:HH:mm:ss}] [NAS-VALIDATE] {report.SummaryText} ({(string.IsNullOrWhiteSpace(report.NormalizedSharePath) ? targetPath : report.NormalizedSharePath)})");
            }
            catch (Exception ex)
            {
                NasStatusMessage = $"공유 경로 검증 중 오류: {ex.Message}";
            }
            finally
            {
                IsValidatingSharePath = false;
            }
        }

        private void ApplyShareValidationReport(NetworkShareValidationReport report)
        {
            ShareValidationSteps.Clear();
            foreach (var step in report.Steps)
            {
                ShareValidationSteps.Add(step);
            }

            HasShareValidationResult = true;
            IsShareValidationPassed = report.IsValid;
            ShareValidationSummaryText = report.SummaryText;

            if (report.HasErrors)
            {
                ShareValidationBadgeBackgroundHex = "#450a0a";
                ShareValidationBadgeForegroundHex = "#fca5a5";
                NasStatusMessage = report.SummaryText;
            }
            else if (report.HasWarnings)
            {
                ShareValidationBadgeBackgroundHex = "#451a03";
                ShareValidationBadgeForegroundHex = "#fcd34d";
                NasStatusMessage = report.SummaryText;
            }
            else
            {
                ShareValidationBadgeBackgroundHex = "#064e3b";
                ShareValidationBadgeForegroundHex = "#6ee7b7";
                NasStatusMessage = report.SummaryText;
            }
        }
    }
}
