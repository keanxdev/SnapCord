using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using SnapCord.Core.Capture;
using SnapCord.Core.Geometry;
using SnapCord.Core.Models;
using SnapCord.Core.Storage;
using SnapCord.Desktop.Security;
using SnapCord.Desktop.Services;
using SnapCord.Desktop.Views;

namespace SnapCord.Desktop;

public partial class MainWindow : Window
{
    private readonly IMonitorService _monitorService;
    private readonly IScreenCaptureService _captureService;
    private readonly RegionStore _regionStore;
    private readonly PreferencesStore _preferencesStore;
    private readonly StartupService _startupService;
    private readonly BackendClientService _backendClient;
    private readonly TrayIconService _trayIcon;

    private IReadOnlyList<MonitorInfo> _monitors = Array.Empty<MonitorInfo>();
    private ScreenshotRegion? _currentRegion;
    private ScreenshotRegion? _savedRegion;
    private LocalPreferences _preferences;
    private bool _isInitializing = true;
    private bool _allowExit;

    private static readonly SolidColorBrush BrushGreen = new(Color.FromRgb(0x22, 0xC5, 0x5E));
    private static readonly SolidColorBrush BrushAmber = new(Color.FromRgb(0xF5, 0x9E, 0x0B));
    private static readonly SolidColorBrush BrushRed = new(Color.FromRgb(0xEF, 0x44, 0x44));
    private static readonly SolidColorBrush BrushMuted = new(Color.FromRgb(0x71, 0x71, 0x82));
    private static readonly SolidColorBrush BrushSecondary = new(Color.FromRgb(0xA6, 0xA6, 0xB4));

    public MainWindow(bool startMinimized = false)
    {
        InitializeComponent();

        _monitorService = new Win32MonitorService();
        _captureService = new GdiScreenCaptureService();
        _regionStore = new RegionStore();
        _preferencesStore = new PreferencesStore();
        _startupService = new StartupService();
        _backendClient = new BackendClientService(new DpapiCredentialStore());
        _backendClient.StateChanged += () => Dispatcher.Invoke(RefreshConnectionUi);

        _preferences = _preferencesStore.Load();
        _savedRegion = _regionStore.Load();
        _currentRegion = _savedRegion;

        _trayIcon = new TrayIconService(_preferences.AllowRemoteScreenshots);
        _trayIcon.OpenRequested += () => Dispatcher.Invoke(RestoreFromTray);
        _trayIcon.RemotePermissionToggled += enabled => Dispatcher.Invoke(() => SetRemotePermission(enabled));
        _trayIcon.ExitRequested += () => Dispatcher.Invoke(ExitApplication);

        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;

        InitializeUiState();
        _isInitializing = false;

        if (_backendClient.Credentials is not null)
        {
            // Keep official server default in Advanced Settings unless explicitly using a non-localhost custom host
            string savedUrl = _backendClient.Credentials.BackendUrl;
            BackendUrlTextBox.Text = savedUrl.Contains("localhost", StringComparison.OrdinalIgnoreCase)
                ? BackendClientService.DefaultProductionUrl
                : savedUrl;

            _backendClient.StartConnectionLoop(
                () => _preferences.AllowRemoteScreenshots,
                () => _savedRegion is not null,
                HandleRemoteCaptureRequestAsync);
        }
        else
        {
            BackendUrlTextBox.Text = BackendClientService.DefaultProductionUrl;
        }

        if (startMinimized)
        {
            Hide();
        }
    }

    private void InitializeUiState()
    {
        OverviewDeviceName.Text = $"This PC: {Environment.MachineName}";
        SettingsRegionPathText.Text = $"Selection: {_regionStore.FilePath}";
        SettingsPrefsPathText.Text = $"Preferences: {_preferencesStore.FilePath}";

        AllowRemoteCheckBox.IsChecked = _preferences.AllowRemoteScreenshots;
        OverviewRemoteToggle.IsChecked = _preferences.AllowRemoteScreenshots;
        MinimizeToTrayCheckBox.IsChecked = _preferences.MinimizeToTray;
        StartWithWindowsCheckBox.IsChecked = _preferences.StartWithWindows || _startupService.IsEnabled();
        UpdateRemotePermissionLabels();

        RefreshMonitorsAndValidation();
        RefreshSelectionUi();
        RefreshConnectionUi();
    }

    private void OnDisplaySettingsChanged(object? sender, EventArgs e)
    {
        Dispatcher.Invoke(() =>
        {
            RefreshMonitorsAndValidation();
            RefreshSelectionUi();
        });
    }

    private void RefreshMonitorsAndValidation()
    {
        _monitors = _monitorService.GetMonitors();
        MonitorInfo primary = _monitorService.GetPrimaryMonitor();

        OverviewMonitorSummary.Text =
            $"{_monitors.Count} display(s) detected • Primary: {primary.PhysicalWidth}×{primary.PhysicalHeight} px ({Math.Round(primary.DpiScaleX * 100)}% DPI)";

        int previousSelectedIndex = TargetMonitorComboBox.SelectedIndex;
        TargetMonitorComboBox.Items.Clear();
        foreach (MonitorInfo m in _monitors)
        {
            TargetMonitorComboBox.Items.Add(
                $"{m.FriendlyName} — {m.PhysicalWidth}×{m.PhysicalHeight} ({Math.Round(m.DpiScaleX * 100)}% DPI)");
        }

        if (_currentRegion is not null)
        {
            int matchingIdx = -1;
            for (int i = 0; i < _monitors.Count; i++)
            {
                if (string.Equals(_monitors[i].MonitorId, _currentRegion.MonitorId, StringComparison.OrdinalIgnoreCase))
                {
                    matchingIdx = i;
                    break;
                }
            }

            TargetMonitorComboBox.SelectedIndex = matchingIdx >= 0 ? matchingIdx : 0;

            RegionValidationResult validation = CoordinateConverter.ValidateAgainstMonitors(_currentRegion, _monitors);
            if (!validation.IsValid)
            {
                ShowBanner(validation.ErrorMessage ?? "Saved selection needs to be updated for the current display configuration.");
            }
            else
            {
                HideBanner();
            }
        }
        else if (TargetMonitorComboBox.Items.Count > 0)
        {
            TargetMonitorComboBox.SelectedIndex =
                previousSelectedIndex >= 0 && previousSelectedIndex < TargetMonitorComboBox.Items.Count
                    ? previousSelectedIndex
                    : 0;
        }
    }

    private MonitorInfo GetSelectedMonitor()
    {
        if (TargetMonitorComboBox.SelectedIndex >= 0 && TargetMonitorComboBox.SelectedIndex < _monitors.Count)
        {
            return _monitors[TargetMonitorComboBox.SelectedIndex];
        }
        return _monitorService.GetPrimaryMonitor();
    }

    private void OnRefreshDisplaysClick(object sender, RoutedEventArgs e)
    {
        RefreshMonitorsAndValidation();
    }

    private void OnNavChanged(object sender, RoutedEventArgs e)
    {
        if (!IsLoaded)
        {
            return;
        }

        OverviewPanel.Visibility = NavOverview.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        ScreenshotPanel.Visibility = NavScreenshot.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        DiscordPanel.Visibility = NavDiscord.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        SettingsPanel.Visibility = NavSettings.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        AboutPanel.Visibility = NavAbout.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
    }

    private void OnOpenDashboardClick(object sender, RoutedEventArgs e)
    {
        OpenBrowserUrl($"{GetEffectiveBackendOrigin()}/dashboard");
    }

    private void OnOpenGuideClick(object sender, RoutedEventArgs e)
    {
        OpenBrowserUrl($"{GetEffectiveBackendOrigin()}/guide");
    }

    private string GetEffectiveBackendOrigin()
    {
        try
        {
            return BackendClientService.NormalizeBackendOrigin(BackendUrlTextBox.Text);
        }
        catch
        {
            return BackendClientService.DefaultProductionUrl;
        }
    }

    private static void OpenBrowserUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch
        {
            // Ignore shell launch errors on restricted systems
        }
    }

    private void OnPasteCodeClick(object sender, RoutedEventArgs e)
    {
        try
        {
            if (Clipboard.ContainsText())
            {
                string pasted = Clipboard.GetText().Trim().ToUpperInvariant();
                if (pasted.Length > 16)
                {
                    pasted = pasted[..16];
                }
                PairingCodeTextBox.Text = pasted;
                PairingCodeTextBox.Focus();
                PairingCodeTextBox.CaretIndex = PairingCodeTextBox.Text.Length;
            }
        }
        catch
        {
            // Ignore clipboard lock errors
        }
    }

    private void OnPairingCodeTextChanged(object sender, System.Windows.Controls.TextChangedEventArgs e)
    {
        if (PairingCodePlaceholder is not null)
        {
            PairingCodePlaceholder.Visibility = string.IsNullOrEmpty(PairingCodeTextBox.Text)
                ? Visibility.Visible
                : Visibility.Collapsed;
        }
    }

    private void OnPairingCodeKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && PairDeviceButton.IsEnabled)
        {
            OnPairDeviceClick(sender, e);
        }
    }

    private void OnResetServerUrlClick(object sender, RoutedEventArgs e)
    {
        BackendUrlTextBox.Text = BackendClientService.DefaultProductionUrl;
    }

    private async void OnSelectAreaClick(object sender, RoutedEventArgs e)
    {
        HideBanner();
        RefreshMonitorsAndValidation();
        MonitorInfo targetMonitor = GetSelectedMonitor();

        WindowState previousState = WindowState;
        Hide();

        try
        {
            await Task.Delay(80);

            var overlay = new SelectionOverlayWindow(targetMonitor, _currentRegion);
            bool? result = overlay.ShowDialog();

            if (result == true && overlay.ConfirmedRegion is not null)
            {
                _currentRegion = overlay.ConfirmedRegion;
                // Auto-save immediately so beginners never forget to save
                _regionStore.Save(_currentRegion);
                _savedRegion = _currentRegion;

                await Task.Delay(120);
                CaptureAndDisplayPreview(_currentRegion);
                RefreshSelectionUi();
            }
        }
        catch (Exception ex)
        {
            ShowBanner($"Selection failed: {ex.Message}");
        }
        finally
        {
            Show();
            WindowState = previousState;
            Activate();
        }
    }

    private async void OnSelectFullMonitorClick(object sender, RoutedEventArgs e)
    {
        HideBanner();
        RefreshMonitorsAndValidation();
        MonitorInfo targetMonitor = GetSelectedMonitor();
        _currentRegion = targetMonitor.ToFullRegion();

        // Auto-save immediately so beginners never forget to save
        _regionStore.Save(_currentRegion);
        _savedRegion = _currentRegion;

        WindowState previousState = WindowState;
        Hide();

        try
        {
            await Task.Delay(100);
            CaptureAndDisplayPreview(_currentRegion);
            RefreshSelectionUi();
        }
        catch (Exception ex)
        {
            ShowBanner($"Full-monitor capture failed: {ex.Message}");
        }
        finally
        {
            Show();
            WindowState = previousState;
            Activate();
        }
    }

    private void OnTestCaptureClick(object sender, RoutedEventArgs e)
    {
        if (_currentRegion is null)
        {
            return;
        }

        HideBanner();
        IReadOnlyList<MonitorInfo> monitors = _monitorService.GetMonitors();
        RegionValidationResult validation = CoordinateConverter.ValidateAgainstMonitors(_currentRegion, monitors);
        if (!validation.IsValid)
        {
            ShowBanner(validation.ErrorMessage ?? "Selected region is not valid for the current monitor layout.");
            return;
        }

        try
        {
            CaptureAndDisplayPreview(_currentRegion);
        }
        catch (Exception ex)
        {
            ShowBanner($"Test capture failed: {ex.Message}");
        }
    }

    private void OnSaveSelectionClick(object sender, RoutedEventArgs e)
    {
        if (_currentRegion is null)
        {
            return;
        }

        try
        {
            _regionStore.Save(_currentRegion);
            _savedRegion = _currentRegion;
            HideBanner();
            RefreshSelectionUi();
        }
        catch (Exception ex)
        {
            ShowBanner($"Failed to save selection: {ex.Message}");
        }
    }

    private void OnClearSelectionClick(object sender, RoutedEventArgs e)
    {
        try
        {
            _regionStore.Clear();
            _savedRegion = null;
            _currentRegion = null;

            PreviewImage.Source = null;
            PreviewImage.Visibility = Visibility.Collapsed;
            PreviewEmptyState.Visibility = Visibility.Visible;
            PreviewMetaText.Text = "No capture taken yet";

            HideBanner();
            RefreshSelectionUi();
        }
        catch (Exception ex)
        {
            ShowBanner($"Failed to clear selection: {ex.Message}");
        }
    }

    private void OnRemotePermissionChanged(object sender, RoutedEventArgs e)
    {
        if (_isInitializing)
        {
            return;
        }

        SetRemotePermission(AllowRemoteCheckBox.IsChecked == true);
    }

    private void OnOverviewRemoteToggleChanged(object sender, RoutedEventArgs e)
    {
        if (_isInitializing)
        {
            return;
        }

        SetRemotePermission(OverviewRemoteToggle.IsChecked == true);
    }

    private void SetRemotePermission(bool enabled)
    {
        _preferences = _preferences with { AllowRemoteScreenshots = enabled };
        _preferencesStore.Save(_preferences);

        _isInitializing = true;
        if (AllowRemoteCheckBox.IsChecked != enabled)
        {
            AllowRemoteCheckBox.IsChecked = enabled;
        }
        if (OverviewRemoteToggle.IsChecked != enabled)
        {
            OverviewRemoteToggle.IsChecked = enabled;
        }
        _isInitializing = false;

        UpdateRemotePermissionLabels();
    }

    private void OnDesktopBehaviorPreferenceChanged(object sender, RoutedEventArgs e)
    {
        if (_isInitializing)
        {
            return;
        }

        _preferences = _preferences with { MinimizeToTray = MinimizeToTrayCheckBox.IsChecked == true };
        _preferencesStore.Save(_preferences);
    }

    private void OnStartWithWindowsChanged(object sender, RoutedEventArgs e)
    {
        if (_isInitializing)
        {
            return;
        }

        bool enabled = StartWithWindowsCheckBox.IsChecked == true;
        try
        {
            _startupService.SetEnabled(enabled);
            _preferences = _preferences with { StartWithWindows = enabled };
            _preferencesStore.Save(_preferences);
        }
        catch (Exception ex)
        {
            ShowBanner($"Could not update Windows startup setting: {ex.Message}");
        }
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (!_allowExit && _preferences.MinimizeToTray)
        {
            e.Cancel = true;
            Hide();
            return;
        }

        SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
        _trayIcon.Dispose();
        _backendClient.Dispose();
        base.OnClosing(e);
    }

    private void RestoreFromTray()
    {
        Show();
        if (WindowState == WindowState.Minimized)
        {
            WindowState = WindowState.Normal;
        }
        Activate();
    }

    private void ExitApplication()
    {
        _allowExit = true;
        Close();
        Application.Current.Shutdown();
    }

    private void CaptureAndDisplayPreview(ScreenshotRegion region)
    {
        CaptureResult result = _captureService.CaptureRegion(region);

        var bitmap = new BitmapImage();
        using (var ms = new MemoryStream(result.PngBytes))
        {
            bitmap.BeginInit();
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.StreamSource = ms;
            bitmap.EndInit();
        }
        bitmap.Freeze();

        PreviewImage.Source = bitmap;
        PreviewImage.Visibility = Visibility.Visible;
        PreviewEmptyState.Visibility = Visibility.Collapsed;

        double sizeKb = result.PngBytes.Length / 1024.0;
        PreviewMetaText.Text =
            $"{result.Width} × {result.Height} px  •  {sizeKb:F1} KB PNG  •  {result.CapturedAtUtc.ToLocalTime():HH:mm:ss}";
    }

    private void RefreshSelectionUi()
    {
        bool hasRegion = _currentRegion is not null;
        bool isSaved = hasRegion && _currentRegion == _savedRegion;

        TestCaptureButton.IsEnabled = hasRegion;
        SaveSelectionButton.IsEnabled = hasRegion && !isSaved;
        ClearSelectionButton.IsEnabled = hasRegion || _savedRegion is not null;

        if (_currentRegion is null)
        {
            MetricMonitorText.Text = "—";
            MetricCoordsText.Text = "—";
            MetricSizeText.Text = "—";
            MetricSavedText.Text = "No selection";
            MetricSavedText.Foreground = BrushSecondary;

            OverviewRegionSummary.Text = "No area selected yet";
            OverviewRegionCoords.Text = "Draw any rectangle on your screen or capture your full monitor. Saved automatically.";
            Step2Badge.Background = BrushAmber;
            Step2BadgeText.Text = "2";
            return;
        }

        MetricMonitorText.Text = _currentRegion.MonitorId;
        MetricCoordsText.Text = $"({_currentRegion.X}, {_currentRegion.Y})";
        MetricSizeText.Text = $"{_currentRegion.Width} × {_currentRegion.Height}";
        MetricSavedText.Text = isSaved ? "Saved automatically" : "Unsaved changes";
        MetricSavedText.Foreground = isSaved ? BrushGreen : BrushAmber;

        OverviewRegionSummary.Text = $"{_currentRegion.Width} × {_currentRegion.Height} px  •  Saved";
        OverviewRegionCoords.Text = $"Monitor {_currentRegion.MonitorId} at ({_currentRegion.X}, {_currentRegion.Y})";
        Step2Badge.Background = isSaved ? BrushGreen : BrushAmber;
        Step2BadgeText.Text = isSaved ? "✓" : "2";
    }

    private void UpdateRemotePermissionLabels()
    {
        bool enabled = _preferences.AllowRemoteScreenshots;

        SidebarRemoteStatusText.Text = enabled ? "ON (Ready)" : "OFF (Protected)";
        SidebarRemoteStatusText.Foreground = enabled ? BrushGreen : BrushSecondary;
        SidebarRemoteDot.Fill = enabled ? BrushGreen : BrushMuted;

        OverviewRemoteToggle.Content = enabled ? "ON" : "OFF";
        Step3Badge.Background = enabled ? BrushGreen : BrushAmber;
        Step3BadgeText.Text = enabled ? "✓" : "3";

        _trayIcon.UpdateRemotePermissionState(enabled);
    }

    private async void OnPairDeviceClick(object sender, RoutedEventArgs e)
    {
        string url = BackendUrlTextBox.Text.Trim();
        if (string.IsNullOrWhiteSpace(url))
        {
            url = BackendClientService.DefaultProductionUrl;
            BackendUrlTextBox.Text = url;
        }

        string code = PairingCodeTextBox.Text.Trim();
        if (string.IsNullOrWhiteSpace(code))
        {
            ShowPairingFeedback("Paste your 8-character pairing code from the SnapCord web dashboard first.");
            return;
        }

        PairDeviceButton.IsEnabled = false;
        ShowPairingFeedback("Connecting your PC...");

        try
        {
            await _backendClient.PairAsync(url, code, Environment.MachineName);
            PairingCodeTextBox.Clear();
            ShowPairingFeedback("Connected! Your device token is encrypted locally with Windows DPAPI.");
            _backendClient.StartConnectionLoop(
                () => _preferences.AllowRemoteScreenshots,
                () => _savedRegion is not null,
                HandleRemoteCaptureRequestAsync);
        }
        catch (Exception ex)
        {
            ShowPairingFeedback(ex.Message);
        }
        finally
        {
            PairDeviceButton.IsEnabled = true;
            RefreshConnectionUi();
        }
    }

    private void OnUnpairDeviceClick(object sender, RoutedEventArgs e)
    {
        _backendClient.Unpair();
        ShowPairingFeedback("Disconnected and removed local device token.");
        RefreshConnectionUi();
    }

    private void RefreshConnectionUi()
    {
        bool isPaired = _backendClient.Credentials is not null;
        bool isOnline = _backendClient.State == BackendConnectionState.Connected;
        UnpairDeviceButton.Visibility = isPaired ? Visibility.Visible : Visibility.Collapsed;
        UnpairDeviceButton.IsEnabled = isPaired;

        (string label, SolidColorBrush dotColor) = _backendClient.State switch
        {
            BackendConnectionState.Connected => ("Online", BrushGreen),
            BackendConnectionState.Connecting => ("Connecting...", BrushAmber),
            BackendConnectionState.Reconnecting => ("Reconnecting...", BrushAmber),
            BackendConnectionState.Revoked => ("Revoked — pair again", BrushRed),
            BackendConnectionState.Disconnected => ("Offline", BrushMuted),
            _ => ("Not paired", BrushMuted)
        };

        // Sidebar pill
        SidebarConnectionText.Text = label;
        SidebarConnectionText.Foreground = isOnline ? BrushGreen : BrushSecondary;
        SidebarConnectionDot.Fill = dotColor;

        // Overview Step 1 badge & pill
        OverviewConnectionStatus.Text = label;
        OverviewConnectionStatus.Foreground = isOnline ? BrushGreen : BrushSecondary;
        Step1Badge.Background = isOnline ? BrushGreen : BrushAmber;
        Step1BadgeText.Text = isOnline ? "✓" : "1";

        string hb = _backendClient.LastHeartbeatUtc.HasValue
            ? $"Last sync {_backendClient.LastHeartbeatUtc.Value.ToLocalTime():HH:mm:ss}"
            : (_backendClient.LastStatusMessage ?? "Open the SnapCord Web Dashboard, click 'Pair a New PC', and paste your code below.");

        if (isPaired && _backendClient.Credentials!.BackendUrl.Contains("localhost", StringComparison.OrdinalIgnoreCase) && !isOnline)
        {
            OverviewConnectionDetail.Text =
                "Saved token points to old local dev server (localhost:4000). Paste a new code from the Web Dashboard and click Connect This PC to switch to the official server.";
        }
        else if (isPaired)
        {
            OverviewConnectionDetail.Text = $"Linked as {_backendClient.Credentials!.DeviceName} • {hb}";
        }
        else
        {
            OverviewConnectionDetail.Text = "Open the SnapCord Web Dashboard, click 'Pair a New PC', and paste your 8-character code below.";
        }

        // Discord Status Tab live card
        DiscordStatusDot.Fill = dotColor;
        DiscordConnectionHeading.Text = isOnline
            ? $"Online — {_backendClient.Credentials!.DeviceName}"
            : (isPaired ? $"{label} — {_backendClient.Credentials!.DeviceName}" : "Not paired yet");
        DiscordConnectionSubtext.Text = isOnline
            ? $"Connected to SnapCord cloud ({hb}). Make sure your Discord server/channel is authorized on the Web Dashboard, then type /screenshot in Discord."
            : (isPaired
                ? hb
                : "Go to Home & Setup, paste your pairing code from the Web Dashboard, and click Connect This PC.");
    }

    private void ShowPairingFeedback(string message)
    {
        PairingFeedbackText.Text = message;
        PairingFeedbackText.Visibility = Visibility.Visible;
    }

    private Task<DesktopCaptureOutcome> HandleRemoteCaptureRequestAsync()
    {
        return Dispatcher.InvokeAsync(() =>
        {
            if (!_preferences.AllowRemoteScreenshots)
            {
                return new DesktopCaptureOutcome(
                    false, null, "PERMISSION_DISABLED", "Remote screenshots are disabled on this PC.");
            }

            if (_savedRegion is null)
            {
                return new DesktopCaptureOutcome(
                    false, null, "NO_REGION_SELECTED", "No screenshot region is saved on this PC.");
            }

            IReadOnlyList<MonitorInfo> monitors = _monitorService.GetMonitors();
            RegionValidationResult validation = CoordinateConverter.ValidateAgainstMonitors(_savedRegion, monitors);
            if (!validation.IsValid)
            {
                return new DesktopCaptureOutcome(
                    false, null, "MONITOR_UNAVAILABLE", validation.ErrorMessage ?? "Saved monitor is unavailable.");
            }

            try
            {
                CaptureResult result = _captureService.CaptureRegion(_savedRegion);
                return new DesktopCaptureOutcome(true, result);
            }
            catch (Exception ex)
            {
                return new DesktopCaptureOutcome(false, null, "CAPTURE_FAILED", ex.Message);
            }
        }).Task;
    }

    private void ShowBanner(string message)
    {
        StatusBannerText.Text = message;
        StatusBanner.Visibility = Visibility.Visible;
    }

    private void HideBanner()
    {
        StatusBanner.Visibility = Visibility.Collapsed;
        StatusBannerText.Text = string.Empty;
    }
}
