using System.IO;
using System.Windows;
using System.Windows.Media.Imaging;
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
    private readonly BackendClientService _backendClient;

    private ScreenshotRegion? _currentRegion;
    private ScreenshotRegion? _savedRegion;
    private LocalPreferences _preferences;
    private bool _isInitializing = true;

    public MainWindow()
    {
        InitializeComponent();

        _monitorService = new Win32MonitorService();
        _captureService = new GdiScreenCaptureService();
        _regionStore = new RegionStore();
        _preferencesStore = new PreferencesStore();
        _backendClient = new BackendClientService(new DpapiCredentialStore());
        _backendClient.StateChanged += () => Dispatcher.Invoke(RefreshConnectionUi);

        _preferences = _preferencesStore.Load();
        _savedRegion = _regionStore.Load();
        _currentRegion = _savedRegion;

        InitializeUiState();
        _isInitializing = false;

        if (_backendClient.Credentials is not null)
        {
            BackendUrlTextBox.Text = _backendClient.Credentials.BackendUrl;
            _backendClient.StartConnectionLoop(
                () => _preferences.AllowRemoteScreenshots,
                () => _savedRegion is not null,
                HandleRemoteCaptureRequestAsync);
        }

        Closed += (_, _) => _backendClient.Dispose();
    }

    private void InitializeUiState()
    {
        OverviewDeviceName.Text = Environment.MachineName;
        SettingsRegionPathText.Text = $"Selection: {_regionStore.FilePath}";
        SettingsPrefsPathText.Text = $"Preferences: {_preferencesStore.FilePath}";

        AllowRemoteCheckBox.IsChecked = _preferences.AllowRemoteScreenshots;
        UpdateRemotePermissionLabels();

        IReadOnlyList<MonitorInfo> monitors = _monitorService.GetMonitors();
        MonitorInfo primary = _monitorService.GetPrimaryMonitor();
        OverviewMonitorSummary.Text =
            $"{monitors.Count} display(s) detected • Primary: {primary.PhysicalWidth}×{primary.PhysicalHeight} px ({Math.Round(primary.DpiScaleX * 100)}% DPI)";

        if (_currentRegion is not null)
        {
            RegionValidationResult validation = CoordinateConverter.ValidateAgainstMonitors(_currentRegion, monitors);
            if (!validation.IsValid)
            {
                ShowBanner(validation.ErrorMessage ?? "Saved selection needs to be updated for the current display configuration.");
            }
        }

        RefreshSelectionUi();
        RefreshConnectionUi();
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

    private async void OnSelectAreaClick(object sender, RoutedEventArgs e)
    {
        HideBanner();
        MonitorInfo primary = _monitorService.GetPrimaryMonitor();

        // Hide the main window so the user can freely see and select any area behind it.
        WindowState previousState = WindowState;
        Hide();

        try
        {
            // Allow DWM to finish hiding the main window before showing the overlay.
            await Task.Delay(80);

            var overlay = new SelectionOverlayWindow(primary, _currentRegion);
            bool? result = overlay.ShowDialog();

            if (result == true && overlay.ConfirmedRegion is not null)
            {
                _currentRegion = overlay.ConfirmedRegion;

                // Ensure the overlay is completely gone from the desktop compositor before capturing.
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
        MonitorInfo primary = _monitorService.GetPrimaryMonitor();
        _currentRegion = primary.ToFullRegion();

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

        bool enabled = AllowRemoteCheckBox.IsChecked == true;
        _preferences = _preferences with { AllowRemoteScreenshots = enabled };
        _preferencesStore.Save(_preferences);
        UpdateRemotePermissionLabels();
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

            OverviewRegionSummary.Text = "None selected";
            OverviewRegionCoords.Text = "Open the Screenshot tab to select a capture area.";
            return;
        }

        MetricMonitorText.Text = _currentRegion.MonitorId;
        MetricCoordsText.Text = $"({_currentRegion.X}, {_currentRegion.Y})";
        MetricSizeText.Text = $"{_currentRegion.Width} × {_currentRegion.Height}";
        MetricSavedText.Text = isSaved ? "Saved locally" : "Unsaved changes";

        OverviewRegionSummary.Text = $"{_currentRegion.Width} × {_currentRegion.Height} px";
        OverviewRegionCoords.Text = $"{_currentRegion.MonitorId} at ({_currentRegion.X}, {_currentRegion.Y}) • {(isSaved ? "Saved" : "Unsaved")}";
    }

    private void UpdateRemotePermissionLabels()
    {
        bool enabled = _preferences.AllowRemoteScreenshots;
        SidebarRemoteStatusText.Text = enabled ? "ON (Enabled locally)" : "OFF (Protected)";
        OverviewRemotePermission.Text = enabled ? "Enabled (ON)" : "Disabled (OFF)";
    }

    private async void OnPairDeviceClick(object sender, RoutedEventArgs e)
    {
        string url = BackendUrlTextBox.Text.Trim();
        string code = PairingCodeTextBox.Text.Trim();

        if (string.IsNullOrWhiteSpace(code))
        {
            ShowPairingFeedback("Enter a pairing code from the SnapCord web dashboard.");
            return;
        }

        PairDeviceButton.IsEnabled = false;
        ShowPairingFeedback("Validating pairing code...");

        try
        {
            await _backendClient.PairAsync(url, code, Environment.MachineName);
            PairingCodeTextBox.Clear();
            ShowPairingFeedback("Device paired and encrypted via Windows DPAPI. Establishing WebSocket connection...");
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
        ShowPairingFeedback("Disconnected and removed local DPAPI device credential.");
        RefreshConnectionUi();
    }

    private void RefreshConnectionUi()
    {
        bool isPaired = _backendClient.Credentials is not null;
        UnpairDeviceButton.IsEnabled = isPaired;

        OverviewConnectionStatus.Text = _backendClient.State switch
        {
            BackendConnectionState.Connected => "Online (Connected)",
            BackendConnectionState.Connecting => "Connecting...",
            BackendConnectionState.Reconnecting => "Reconnecting...",
            BackendConnectionState.Revoked => "Revoked (Pair again)",
            BackendConnectionState.Disconnected => "Offline",
            _ => "Not paired"
        };

        string hb = _backendClient.LastHeartbeatUtc.HasValue
            ? $"Last heartbeat: {_backendClient.LastHeartbeatUtc.Value.ToLocalTime():HH:mm:ss}"
            : (_backendClient.LastStatusMessage ?? "Enter a pairing code below to link this PC.");

        OverviewConnectionDetail.Text = isPaired
            ? $"{_backendClient.Credentials!.DeviceName} • {hb}"
            : hb;
    }

    private void ShowPairingFeedback(string message)
    {
        PairingFeedbackText.Text = message;
        PairingFeedbackText.Visibility = Visibility.Visible;
    }

    private Task<DesktopCaptureOutcome> HandleRemoteCaptureRequestAsync()
    {
        // Re-check consent & saved region locally on the UI thread before touching GDI capture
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
