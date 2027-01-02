using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using Microsoft.Win32;
using RoboBackupStudio.Core;

namespace RoboBackupStudio.ViewModels
{
    /// <summary>
    /// [v2.24.0] MainViewModel 확장 - 다중 백업 프로필 관리, JSON 내보내기/가져오기(비밀번호 제외),
    /// 작업별 NAS 인증·스케줄 바인딩, 오류 건너뛰기(continue-on-error) 순차 실행 큐 및 KO/EN 다국어 전환
    /// </summary>
    public partial class MainViewModel
    {
        private string _currentLanguage = "ko";
        private string? _savedActiveProfileId;
        private BackupProfileItem? _selectedProfile;
        private bool _isQueueRunning;
        private bool _isSwitchingProfile;
        private string _queueSummaryText = "순차 큐 대기 중 (오류 시 건너뛰고 계속 실행)";
        private bool _hasQueueSummary;
        private CancellationTokenSource? _queueCts;
        // Security: in-memory only per-profile NAS password cache (never written to disk/JSON)
        private readonly Dictionary<string, string> _sessionNasPasswords = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        private static string ProfilesStoreFilePath =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "profiles_v1.json");

        private static string UiPrefsFilePath =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "ui_prefs.json");

        public ObservableCollection<BackupProfileItem> Profiles { get; } = new ObservableCollection<BackupProfileItem>();
        public ObservableCollection<QueueItemResult> QueueExecutionResults { get; } = new ObservableCollection<QueueItemResult>();

        public ICommand ChangeLanguageCommand { get; private set; } = null!;
        public ICommand AddProfileCommand { get; private set; } = null!;
        public ICommand DuplicateProfileCommand { get; private set; } = null!;
        public ICommand DeleteProfileCommand { get; private set; } = null!;
        public ICommand MoveProfileUpCommand { get; private set; } = null!;
        public ICommand MoveProfileDownCommand { get; private set; } = null!;
        public ICommand ExportProfilesJsonCommand { get; private set; } = null!;
        public ICommand ImportProfilesJsonCommand { get; private set; } = null!;
        public ICommand RunProfileQueueCommand { get; private set; } = null!;
        public ICommand StopProfileQueueCommand { get; private set; } = null!;

        public string CurrentLanguage
        {
            get => _currentLanguage;
            set
            {
                var normalized = LocalizationService.NormalizeLanguage(value);
                if (_currentLanguage != normalized)
                {
                    _currentLanguage = normalized;
                    OnPropertyChanged();
                    OnPropertyChanged(nameof(IsKoreanLanguage));
                    OnPropertyChanged(nameof(IsEnglishLanguage));
                    NotifyLocalizedTextsChanged();
                    SaveUiPreferencesSafe(normalized, _selectedProfile?.Id ?? _savedActiveProfileId);
                }
            }
        }

        public bool IsKoreanLanguage => string.Equals(_currentLanguage, "ko", StringComparison.OrdinalIgnoreCase);
        public bool IsEnglishLanguage => string.Equals(_currentLanguage, "en", StringComparison.OrdinalIgnoreCase);

        public string HeaderSubtitleText => LocalizationService.Translate(_currentLanguage, "header.subtitle");
        public string EasyWizardButtonText => LocalizationService.Translate(_currentLanguage, "header.easy_wizard");
        public string ProfilePanelTitleText => LocalizationService.Translate(_currentLanguage, "profile.panel_title");
        public string ProfileAddButtonText => LocalizationService.Translate(_currentLanguage, "profile.add");
        public string ProfileDuplicateButtonText => LocalizationService.Translate(_currentLanguage, "profile.duplicate");
        public string ProfileDeleteButtonText => LocalizationService.Translate(_currentLanguage, "profile.delete");
        public string ProfileExportJsonButtonText => LocalizationService.Translate(_currentLanguage, "profile.export_json");
        public string ProfileImportJsonButtonText => LocalizationService.Translate(_currentLanguage, "profile.import_json");
        public string ProfileRunQueueButtonText => LocalizationService.Translate(_currentLanguage, "profile.run_queue");
        public string QueueMonitorTitleText => LocalizationService.Translate(_currentLanguage, "queue.title");
        public string QueueContinueOnErrorText => LocalizationService.Translate(_currentLanguage, "queue.continue_on_error");
        public string QueueStopButtonText => LocalizationService.Translate(_currentLanguage, "queue.stop");

        public BackupProfileItem? SelectedProfile
        {
            get => _selectedProfile;
            set
            {
                if (_selectedProfile == value) return;
                if (_selectedProfile != null && !_isSwitchingProfile)
                {
                    CaptureCurrentJobIntoProfile(_selectedProfile);
                    SaveProfilesStoreSafe();
                }
                _selectedProfile = value;
                OnPropertyChanged();
                if (_selectedProfile != null && !_isSwitchingProfile)
                {
                    ApplyProfileToCurrentJob(_selectedProfile);
                }
                if (_isViewModelInitialized && _selectedProfile != null)
                {
                    _savedActiveProfileId = _selectedProfile.Id;
                    SaveUiPreferencesSafe(_currentLanguage, _savedActiveProfileId);
                }
            }
        }

        public bool IsQueueRunning
        {
            get => _isQueueRunning;
            set
            {
                if (_isQueueRunning != value)
                {
                    _isQueueRunning = value;
                    OnPropertyChanged();
                    OnPropertyChanged(nameof(IsQueueNotRunning));
                }
            }
        }

        public bool IsQueueNotRunning => !IsQueueRunning;

        public string QueueSummaryText
        {
            get => _queueSummaryText;
            set { _queueSummaryText = value; OnPropertyChanged(); }
        }

        public bool HasQueueSummary
        {
            get => _hasQueueSummary;
            set { _hasQueueSummary = value; OnPropertyChanged(); }
        }

        private void NotifyLocalizedTextsChanged()
        {
            OnPropertyChanged(nameof(HeaderSubtitleText));
            OnPropertyChanged(nameof(EasyWizardButtonText));
            OnPropertyChanged(nameof(ProfilePanelTitleText));
            OnPropertyChanged(nameof(ProfileAddButtonText));
            OnPropertyChanged(nameof(ProfileDuplicateButtonText));
            OnPropertyChanged(nameof(ProfileDeleteButtonText));
            OnPropertyChanged(nameof(ProfileExportJsonButtonText));
            OnPropertyChanged(nameof(ProfileImportJsonButtonText));
            OnPropertyChanged(nameof(ProfileRunQueueButtonText));
            OnPropertyChanged(nameof(QueueMonitorTitleText));
            OnPropertyChanged(nameof(QueueContinueOnErrorText));
            OnPropertyChanged(nameof(QueueStopButtonText));
            NotifyRestoreAndAlertsLocalizedTexts();
            NotifyV225LocalizedTexts();
        }

        private void LoadUiPreferencesSafe()
        {
            try
            {
                if (!File.Exists(UiPrefsFilePath)) return;
                using var doc = System.Text.Json.JsonDocument.Parse(File.ReadAllText(UiPrefsFilePath));
                if (doc.RootElement.TryGetProperty("language", out var langEl) && langEl.ValueKind == System.Text.Json.JsonValueKind.String)
                {
                    _currentLanguage = LocalizationService.NormalizeLanguage(langEl.GetString());
                    OnPropertyChanged(nameof(CurrentLanguage));
                    OnPropertyChanged(nameof(IsKoreanLanguage));
                    OnPropertyChanged(nameof(IsEnglishLanguage));
                    NotifyLocalizedTextsChanged();
                }
                if (doc.RootElement.TryGetProperty("activeProfileId", out var profEl) && profEl.ValueKind == System.Text.Json.JsonValueKind.String)
                {
                    _savedActiveProfileId = profEl.GetString();
                }
            }
            catch
            {
                // Keep default Korean safely
            }
        }

        private void SaveUiPreferencesSafe(string lang, string? activeProfileId = null)
        {
            try
            {
                var json = System.Text.Json.JsonSerializer.Serialize(new
                {
                    language = lang,
                    activeProfileId = activeProfileId ?? _selectedProfile?.Id ?? _savedActiveProfileId ?? string.Empty
                });
                WriteTextAtomically(UiPrefsFilePath, json);
            }
            catch
            {
                // Ignore non-critical UI preference write errors
            }
        }

        private static void WriteTextAtomically(string targetPath, string content)
        {
            var dir = Path.GetDirectoryName(targetPath);
            if (!string.IsNullOrEmpty(dir))
                Directory.CreateDirectory(dir);

            string tempPath = $"{targetPath}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp";
            try
            {
                File.WriteAllText(tempPath, content, new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                File.Move(tempPath, targetPath, overwrite: true);
            }
            catch
            {
                try { if (File.Exists(tempPath)) File.Delete(tempPath); } catch { }
                throw;
            }
        }

        private void InitializeProfilesAndLanguage()
        {
            LoadUiPreferencesSafe();

            ChangeLanguageCommand = new RelayCommand(param =>
            {
                CurrentLanguage = param?.ToString() ?? "ko";
            });
            AddProfileCommand = new RelayCommand(_ => AddNewProfile());
            DuplicateProfileCommand = new RelayCommand(_ => DuplicateSelectedProfile(), _ => SelectedProfile != null);
            DeleteProfileCommand = new RelayCommand(_ => DeleteSelectedProfile(), _ => Profiles.Count > 1 && SelectedProfile != null);
            MoveProfileUpCommand = new RelayCommand(_ => MoveSelectedProfile(-1), _ => SelectedProfile != null && Profiles.IndexOf(SelectedProfile) > 0);
            MoveProfileDownCommand = new RelayCommand(_ => MoveSelectedProfile(1), _ => SelectedProfile != null && Profiles.IndexOf(SelectedProfile) >= 0 && Profiles.IndexOf(SelectedProfile) < Profiles.Count - 1);
            ExportProfilesJsonCommand = new RelayCommand(_ => ExportProfilesToJsonDialog());
            ImportProfilesJsonCommand = new RelayCommand(_ => ImportProfilesFromJsonDialog());
            RunProfileQueueCommand = new RelayCommand(async _ => await RunProfileQueueAsync(), _ => !IsQueueRunning && !IsRobocopyRunning);
            StopProfileQueueCommand = new RelayCommand(_ =>
            {
                _queueCts?.Cancel();
                StopRobocopy();
            }, _ => IsQueueRunning);

            LoadProfilesStoreSafe();
            bool createdInitialProfile = false;
            if (Profiles.Count == 0)
            {
                var initial = new BackupProfileItem
                {
                    Id = "job-1",
                    Name = "중요 문서 고속 미러 백업",
                    Description = "현재 설정에서 초기화된 기본 백업 프로필",
                    QueueEnabled = true,
                    Order = 0
                };
                CaptureCurrentJobIntoProfile(initial);
                Profiles.Add(initial);
                createdInitialProfile = true;
            }

            BackupProfileItem targetSelection = Profiles[0];
            if (!string.IsNullOrWhiteSpace(_savedActiveProfileId))
            {
                var matched = Profiles.FirstOrDefault(p => string.Equals(p.Id, _savedActiveProfileId, StringComparison.OrdinalIgnoreCase));
                if (matched != null) targetSelection = matched;
            }

            bool keepLoadedAutoSave = false;
            if (!createdInitialProfile && IsAutoSaveEnabled)
            {
                try
                {
                    string autoPath = GetAutoSaveFilePath();
                    if (File.Exists(autoPath) &&
                        (!File.Exists(ProfilesStoreFilePath) || File.GetLastWriteTimeUtc(autoPath) > File.GetLastWriteTimeUtc(ProfilesStoreFilePath)))
                    {
                        keepLoadedAutoSave = true;
                    }
                }
                catch { }
            }

            _isSwitchingProfile = true;
            SelectedProfile = targetSelection;
            _isSwitchingProfile = false;
            if (keepLoadedAutoSave && SelectedProfile != null)
            {
                CaptureCurrentJobIntoProfile(SelectedProfile);
            }
            else if (!createdInitialProfile && SelectedProfile != null)
            {
                ApplyProfileToCurrentJob(SelectedProfile);
            }
            CommandManager.InvalidateRequerySuggested();
        }

        private void CaptureCurrentJobIntoProfile(BackupProfileItem target)
        {
            target.SourcePath = SourcePath ?? string.Empty;
            target.TargetPath = DestinationPath ?? string.Empty;
            target.IsMirror = IsMir;
            target.IsSubdirsWithEmpty = IsE;
            target.Threads = Math.Clamp(Threads <= 0 ? 16 : Threads, 1, 128);
            target.IsFft = IsFft;
            target.IsRestartableBackup = IsZb;
            target.RetryCount = Math.Max(0, RetryCount);
            target.WaitTime = Math.Max(0, WaitTime);
            target.ExcludeFiles = ExcludedFiles ?? string.Empty;
            target.ExcludeDirs = ExcludedDirs ?? string.Empty;
            target.CustomFlags = RoboProfileQueueService.StripControlChars(CustomFlags);

            // [v2.27.4] Persist all RobocopyCommandOptions flags losslessly (prevents silent flag drops on profile switch / CLI)
            try
            {
                target.RobocopyOptionsJson = RobocopyCommandBuilder.SerializeOptions(BuildCommandOptions());
            }
            catch
            {
                target.RobocopyOptionsJson = string.Empty;
            }

            // Security: preserve typed NAS password only in memory per profile ID (never persisted to disk/JSON)
            if (!string.IsNullOrEmpty(target.Id))
            {
                _sessionNasPasswords[target.Id] = NasPassword ?? string.Empty;
            }

            // Per-job NAS auth binding (password intentionally excluded from persisted JSON)
            target.NasAuth = new BackupProfileNasAuth
            {
                IsNasDetected = !string.IsNullOrWhiteSpace(NasServerAddress) ||
                                (DestinationPath?.StartsWith(@"\\", StringComparison.Ordinal) ?? false) ||
                                (SourcePath?.StartsWith(@"\\", StringComparison.Ordinal) ?? false),
                Server = NasServerAddress ?? string.Empty,
                SharePath = NasSharePath ?? string.Empty,
                Username = NasUsername ?? string.Empty,
                Password = string.Empty,
                AuthMode = string.Equals(NasAuthMode, "net_use", StringComparison.OrdinalIgnoreCase) ? "net_use" : "cmdkey",
                AutoDisconnect = AutoDisconnectNetUse
            };

            // Per-job schedule binding
            target.Schedule = new BackupProfileSchedule
            {
                Enabled = target.Schedule?.Enabled ?? false,
                Frequency = RoboProfileQueueService.NormalizeScheduleFrequency(ScheduleFrequency),
                IntervalMinutes = Math.Clamp(ScheduleIntervalMinutes, 1, 1440),
                DailyTime = RoboProfileQueueService.NormalizeDailyTime($"{ScheduleHour:D2}:{ScheduleMinute:D2}"),
                WeeklyDays = GetSelectedScheduleWeeklyDaysList(),
                RunWithHighestPrivileges = RunWithHighestPrivileges
            };
        }

        private void ApplyProfileToCurrentJob(BackupProfileItem profile)
        {
            _isSwitchingProfile = true;
            try
            {
                SourcePath = profile.SourcePath ?? string.Empty;
                DestinationPath = profile.TargetPath ?? string.Empty;

                var fullOpts = RobocopyCommandBuilder.DeserializeOptions(profile.RobocopyOptionsJson);
                if (fullOpts != null)
                {
                    IsMir = fullOpts.IsMir;
                    IsE = fullOpts.IsE;
                    IsS = fullOpts.IsS;
                    IsMt16 = fullOpts.IsMt16;
                    Threads = Math.Clamp(fullOpts.Threads <= 0 ? 16 : fullOpts.Threads, 1, 128);
                    IsZb = fullOpts.IsZb;
                    IsFft = fullOpts.IsFft;
                    IsXo = fullOpts.IsXo;
                    IsNp = fullOpts.IsNp;
                    IsCopyAll = fullOpts.IsCopyAll;
                    IsCopySec = fullOpts.IsCopySec;
                    IsSecFix = fullOpts.IsSecFix;
                    IsTimFix = fullOpts.IsTimFix;
                    IsNoOffload = fullOpts.IsNoOffload;
                    Ipg = fullOpts.Ipg;
                    IsExcludeJunctions = fullOpts.IsExcludeJunctions;
                    IsCopySymlink = fullOpts.IsCopySymlink;
                    IsCopyJunction = fullOpts.IsCopyJunction;
                    IsExcludeNewer = fullOpts.IsExcludeNewer;
                    IsExcludeChanged = fullOpts.IsExcludeChanged;
                    IsExcludeSame = fullOpts.IsExcludeSame;
                    IsExcludeExtra = fullOpts.IsExcludeExtra;
                    IsExcludeLonely = fullOpts.IsExcludeLonely;
                    MinFileSizeMb = fullOpts.MinFileSizeMb;
                    MaxFileSizeMb = fullOpts.MaxFileSizeMb;
                    MinFileAgeDays = fullOpts.MinFileAgeDays;
                    MaxFileAgeDays = fullOpts.MaxFileAgeDays;
                    MonitorCount = fullOpts.MonitorCount;
                    MonitorMinutes = fullOpts.MonitorMinutes;
                    RunHoursWindow = fullOpts.RunHoursWindow ?? string.Empty;
                    IsPerFileTimeCheck = fullOpts.IsPerFileTimeCheck;
                    IsFatNames = fullOpts.IsFatNames;
                    IsIncludeTimestamps = fullOpts.IsIncludeTimestamps;
                    IsFullPathNames = fullOpts.IsFullPathNames;
                    IsBytesLogging = fullOpts.IsBytesLogging;
                    RetryCount = Math.Max(0, fullOpts.RetryCount);
                    WaitTime = Math.Max(0, fullOpts.WaitTime);
                    ExcludedFiles = fullOpts.ExcludedFiles ?? string.Empty;
                    ExcludedDirs = fullOpts.ExcludedDirs ?? string.Empty;
                    CustomFlags = !string.IsNullOrWhiteSpace(fullOpts.CustomFlags)
                        ? fullOpts.CustomFlags
                        : (profile.CustomFlags ?? string.Empty);
                    IsListOnly = fullOpts.IsListOnly;
                }
                else
                {
                    IsMir = profile.IsMirror;
                    IsE = profile.IsSubdirsWithEmpty;
                    Threads = Math.Clamp(profile.Threads <= 0 ? 16 : profile.Threads, 1, 128);
                    IsFft = profile.IsFft;
                    IsZb = profile.IsRestartableBackup;
                    RetryCount = Math.Max(0, profile.RetryCount);
                    WaitTime = Math.Max(0, profile.WaitTime);
                    ExcludedFiles = profile.ExcludeFiles ?? string.Empty;
                    ExcludedDirs = profile.ExcludeDirs ?? string.Empty;
                    CustomFlags = profile.CustomFlags ?? string.Empty;
                }

                if (profile.NasAuth != null)
                {
                    NasServerAddress = profile.NasAuth.Server ?? string.Empty;
                    NasSharePath = profile.NasAuth.SharePath ?? string.Empty;
                    NasUsername = profile.NasAuth.Username ?? string.Empty;
                    NasPassword = (!string.IsNullOrEmpty(profile.Id) && _sessionNasPasswords.TryGetValue(profile.Id, out var cachedPw))
                        ? cachedPw
                        : string.Empty;
                    NasAuthMode = string.Equals(profile.NasAuth.AuthMode, "net_use", StringComparison.OrdinalIgnoreCase)
                        ? "net_use"
                        : "cmdkey";
                    AutoDisconnectNetUse = profile.NasAuth.AutoDisconnect;
                    IsNasConnected = false;
                }
                else
                {
                    NasServerAddress = string.Empty;
                    NasSharePath = string.Empty;
                    NasUsername = string.Empty;
                    NasPassword = string.Empty;
                    NasAuthMode = "cmdkey";
                    AutoDisconnectNetUse = false;
                    IsNasConnected = false;
                }

                if (profile.Schedule != null)
                {
                    ScheduleFrequency = RoboProfileQueueService.NormalizeScheduleFrequency(profile.Schedule.Frequency);
                    ScheduleIntervalMinutes = Math.Clamp(profile.Schedule.IntervalMinutes <= 0 ? 60 : profile.Schedule.IntervalMinutes, 1, 1440);
                    ApplyScheduleWeeklyDays(profile.Schedule.WeeklyDays);
                    var normalizedTime = RoboProfileQueueService.NormalizeDailyTime(profile.Schedule.DailyTime);
                    var parts = normalizedTime.Split(':');
                    if (parts.Length == 2 &&
                        int.TryParse(parts[0], out var hh) &&
                        int.TryParse(parts[1], out var mm))
                    {
                        ScheduleHour = Math.Clamp(hh, 0, 23);
                        ScheduleMinute = Math.Clamp(mm, 0, 59);
                    }
                }

                UpdateCommand();
            }
            finally
            {
                _isSwitchingProfile = false;
            }
        }

        private void AddNewProfile()
        {
            if (SelectedProfile != null)
                CaptureCurrentJobIntoProfile(SelectedProfile);

            var uniqueId = RoboProfileQueueService.GenerateUniqueId(Profiles.Select(p => p.Id), $"job-{Profiles.Count + 1}");
            var item = new BackupProfileItem
            {
                Id = uniqueId,
                Name = $"새 백업 프로필 #{Profiles.Count + 1}",
                Description = "개별 NAS 인증 및 스케줄이 연결된 독립 백업 작업",
                SourcePath = string.Empty,
                TargetPath = string.Empty,
                QueueEnabled = true,
                Order = Profiles.Count
            };
            Profiles.Add(item);
            SelectedProfile = item;
            SaveProfilesStoreSafe();
        }

        private void DuplicateSelectedProfile()
        {
            if (SelectedProfile == null) return;
            CaptureCurrentJobIntoProfile(SelectedProfile);

            var newId = RoboProfileQueueService.GenerateUniqueId(Profiles.Select(p => p.Id), $"{SelectedProfile.Id}-copy");
            var clone = RoboProfileQueueService.CloneSanitized(SelectedProfile, newId);
            clone.Name = $"{SelectedProfile.Name} (Copy)";
            clone.Order = Profiles.Count;
            Profiles.Add(clone);
            SelectedProfile = clone;
            SaveProfilesStoreSafe();
        }

        private void DeleteSelectedProfile()
        {
            if (SelectedProfile == null || Profiles.Count <= 1)
            {
                StatusText = LocalizationService.Translate(_currentLanguage, "profile.delete_last_warn");
                return;
            }
            int idx = Profiles.IndexOf(SelectedProfile);
            var removing = SelectedProfile;
            if (!string.IsNullOrEmpty(removing.Id))
                _sessionNasPasswords.Remove(removing.Id);
            Profiles.Remove(removing);
            int nextIdx = Math.Clamp(idx, 0, Profiles.Count - 1);
            SelectedProfile = Profiles[nextIdx];
            SaveProfilesStoreSafe();
            CommandManager.InvalidateRequerySuggested();
        }

        private void MoveSelectedProfile(int delta)
        {
            if (SelectedProfile == null) return;
            var current = SelectedProfile;
            int idx = Profiles.IndexOf(current);
            if (RoboProfileQueueService.MoveProfile(Profiles, idx, delta))
            {
                for (int i = 0; i < Profiles.Count; i++)
                    Profiles[i].Order = i;
                SelectedProfile = current;
                SaveProfilesStoreSafe();
            }
        }

        private void LoadProfilesStoreSafe()
        {
            try
            {
                if (!File.Exists(ProfilesStoreFilePath)) return;
                string raw = File.ReadAllText(ProfilesStoreFilePath);
                if (RoboProfileQueueService.TryImportFromJson(raw, Array.Empty<string>(), mergeMode: false, out var loaded, out _))
                {
                    Profiles.Clear();
                    foreach (var p in loaded)
                        Profiles.Add(p);
                }
            }
            catch
            {
                // Ignore corrupt local profile cache safely
            }
        }

        private void SaveProfilesStoreSafe()
        {
            try
            {
                string json = RoboProfileQueueService.ExportToJson(Profiles);
                WriteTextAtomically(ProfilesStoreFilePath, json);
            }
            catch
            {
                // Ignore disk write failure on non-critical store flush
            }
        }

        private void ExportProfilesToJsonDialog()
        {
            try
            {
                if (SelectedProfile != null)
                    CaptureCurrentJobIntoProfile(SelectedProfile);
                SaveProfilesStoreSafe();

                var dialog = new SaveFileDialog
                {
                    Filter = "JSON Files (*.json)|*.json",
                    FileName = $"robobackup-profiles-{DateTime.Now:yyyyMMdd}.json",
                    Title = "다중 백업 프로필 JSON 내보내기 (비밀번호 자동 제외)"
                };
                if (dialog.ShowDialog() == true)
                {
                    string json = RoboProfileQueueService.ExportToJson(Profiles);
                    File.WriteAllText(dialog.FileName, json);
                    StatusText = $"프로필 {Profiles.Count}개 JSON 내보내기 완료 (비밀번호 제외)";
                }
            }
            catch (Exception ex)
            {
                StatusText = $"JSON 내보내기 오류: {ex.Message}";
            }
        }

        private void ImportProfilesFromJsonDialog()
        {
            try
            {
                var dialog = new OpenFileDialog
                {
                    Filter = "JSON Files (*.json)|*.json",
                    Title = "다중 백업 프로필 JSON 가져오기 (병합)"
                };
                if (dialog.ShowDialog() != true) return;

                string raw = File.ReadAllText(dialog.FileName);
                if (!RoboProfileQueueService.TryImportFromJson(raw, Profiles.Select(p => p.Id), mergeMode: true, out var imported, out var err))
                {
                    StatusText = $"JSON 가져오기 실패: {err}";
                    return;
                }
                foreach (var p in imported)
                {
                    p.Order = Profiles.Count;
                    Profiles.Add(p);
                }
                SelectedProfile = imported[0];
                SaveProfilesStoreSafe();
                StatusText = $"프로필 {imported.Count}개 가져오기 완료";
            }
            catch (Exception ex)
            {
                StatusText = $"JSON 가져오기 오류: {ex.Message}";
            }
        }

        private async Task RunProfileQueueAsync(IEnumerable<string>? overrideProfileIds = null)
        {
            if (SelectedProfile != null)
                CaptureCurrentJobIntoProfile(SelectedProfile);
            SaveProfilesStoreSafe();

            List<BackupProfileItem> queued;
            if (overrideProfileIds != null)
            {
                var idSet = new HashSet<string>(overrideProfileIds, StringComparer.OrdinalIgnoreCase);
                queued = Profiles.Where(p => idSet.Contains(p.Id)).ToList();
            }
            else
            {
                queued = Profiles.Where(p => p.QueueEnabled).ToList();
            }

            if (queued.Count == 0)
            {
                StatusText = LocalizationService.Translate(_currentLanguage, "profile.empty_queue_warn");
                return;
            }

            _queueCts?.Dispose();
            _queueCts = new CancellationTokenSource();
            IsQueueRunning = true;
            HasQueueSummary = true;
            QueueSummaryText = $"순차 큐 실행 중 (총 {queued.Count}개 · 오류 시 건너뛰고 계속 실행)";
            SelectedTabIndex = 1; // Switch to Live Runner tab

            try
            {
                var summary = await RoboProfileQueueService.ExecuteSequentialQueueAsync(
                    queued,
                    async (profile, ct) =>
                    {
                        ct.ThrowIfCancellationRequested();

                        var dispatcher = Application.Current?.Dispatcher;
                        if (dispatcher != null)
                        {
                            await dispatcher.InvokeAsync(() =>
                            {
                                SelectedProfile = profile;
                                Logs.Add($"[Queue] ▶ 시작: {profile.Name} ({profile.SourcePath} → {profile.TargetPath})");
                                HasSummaryReport = false;
                                SummaryReport = null;
                            });
                        }

                        // Pre-validate paths without blocking unattended queue with modal MessageBox
                        bool effectiveMirror = RobocopyCommandBuilder.DeserializeOptions(profile.RobocopyOptionsJson)?.IsMir ?? profile.IsMirror;
                        var pathValidation = BackupSafetyValidator.ValidatePaths(
                            profile.SourcePath,
                            profile.TargetPath,
                            effectiveMirror);
                        if (!pathValidation.IsValid)
                        {
                            return new QueueItemResult
                            {
                                ProfileId = profile.Id,
                                ProfileName = profile.Name,
                                Status = QueueJobStatus.Failed,
                                ExitCode = 16,
                                ErrorMessage = $"안전 검증 차단: {pathValidation.GetSummaryMessage()}"
                            };
                        }

                        await RunRobocopyAsync(isUnattended: true);
                        if (ct.IsCancellationRequested)
                        {
                            throw new OperationCanceledException(ct);
                        }

                        // Never treat a missing SummaryReport as success (e.g., cancelled dry-run or early guard abort)
                        if (SummaryReport == null)
                        {
                            return new QueueItemResult
                            {
                                ProfileId = profile.Id,
                                ProfileName = profile.Name,
                                Status = QueueJobStatus.Failed,
                                ExitCode = 16,
                                ErrorMessage = "백업이 완료되지 않았거나 사전 안전 검증에서 중단되어 건너뛰었습니다."
                            };
                        }

                        int exitCode = SummaryReport.ExitCode;
                        bool ok = exitCode >= 0 && exitCode < 8;
                        return new QueueItemResult
                        {
                            ProfileId = profile.Id,
                            ProfileName = profile.Name,
                            Status = ok ? QueueJobStatus.Success : QueueJobStatus.Failed,
                            ExitCode = exitCode,
                            ErrorMessage = ok ? string.Empty : $"Robocopy 종료 코드 {exitCode} (다음 작업으로 계속 진행)"
                        };
                    },
                    continueOnError: true,
                    cancellationToken: _queueCts.Token,
                    onProgress: snapshot =>
                    {
                        var dispatcher = Application.Current?.Dispatcher;
                        if (dispatcher == null) return;
                        dispatcher.InvokeAsync(() =>
                        {
                            QueueExecutionResults.Clear();
                            foreach (var r in snapshot)
                                QueueExecutionResults.Add(r);
                        });
                    });

                var elapsedSec = Math.Max(0, Math.Round(summary.DurationMs / 1000.0, 1));
                QueueSummaryText =
                    $"큐 완료 · 전체 {summary.Total} / 성공 {summary.Succeeded} / 실패(건너뜀) {summary.Failed} / 중단 {summary.Skipped} ({elapsedSec:0.0}s)";
                Logs.Add($"[Queue Summary] {QueueSummaryText}");
                StatusText = QueueSummaryText;
                OnPropertyChanged(nameof(HasFailedQueueItems));
                await SendQueueWebhookNotificationAsync(summary);
            }
            catch (OperationCanceledException)
            {
                QueueSummaryText = "순차 큐가 사용자 요청으로 중단되었습니다.";
                Logs.Add($"[Queue] {QueueSummaryText}");
                StatusText = QueueSummaryText;
            }
            finally
            {
                IsQueueRunning = false;
                _queueCts?.Dispose();
                _queueCts = null;
                OnPropertyChanged(nameof(HasFailedQueueItems));
                CommandManager.InvalidateRequerySuggested();
            }
        }
    }
}
