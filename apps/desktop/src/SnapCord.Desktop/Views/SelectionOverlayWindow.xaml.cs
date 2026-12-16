using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using SnapCord.Core.Geometry;
using SnapCord.Core.Models;

namespace SnapCord.Desktop.Views;

public partial class SelectionOverlayWindow : Window
{
    private const double HandleSize = 10.0;
    private const double ToolbarMargin = 10.0;

    private readonly MonitorInfo _monitor;
    private LogicalRect _currentRect;
    private bool _hasSelection;

    private InteractionMode _mode = InteractionMode.None;
    private ResizeHandle _activeHandle = ResizeHandle.None;
    private Point _dragStartPoint;
    private LogicalRect _dragOriginRect;

    public ScreenshotRegion? ConfirmedRegion { get; private set; }

    public SelectionOverlayWindow(MonitorInfo monitor, ScreenshotRegion? initialRegion = null)
    {
        InitializeComponent();
        _monitor = monitor ?? throw new ArgumentNullException(nameof(monitor));

        Left = _monitor.PhysicalX / _monitor.DpiScaleX;
        Top = _monitor.PhysicalY / _monitor.DpiScaleY;
        Width = _monitor.LogicalWidth;
        Height = _monitor.LogicalHeight;

        SourceInitialized += OnSourceInitialized;
        Loaded += (_, _) =>
        {
            if (initialRegion is not null &&
                string.Equals(initialRegion.MonitorId, _monitor.MonitorId, StringComparison.OrdinalIgnoreCase))
            {
                LogicalRect logical = CoordinateConverter.PhysicalToLogical(initialRegion, _monitor);
                if (!logical.IsEmpty)
                {
                    _currentRect = ClampToOverlay(logical);
                    _hasSelection = true;
                }
            }

            UpdateVisuals();
            Activate();
            Focus();
        };
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        // Position the overlay using exact physical pixels so there is zero DPI rounding gap.
        IntPtr hwnd = new WindowInteropHelper(this).Handle;
        SetWindowPos(
            hwnd,
            new IntPtr(-1), // HWND_TOPMOST
            _monitor.PhysicalX,
            _monitor.PhysicalY,
            _monitor.PhysicalWidth,
            _monitor.PhysicalHeight,
            0x0040); // SWP_SHOWWINDOW
    }

    private double BoundsWidth => ActualWidth > 0 ? ActualWidth : _monitor.LogicalWidth;
    private double BoundsHeight => ActualHeight > 0 ? ActualHeight : _monitor.LogicalHeight;

    private double MinLogicalWidth => ScreenshotLimits.MinWidthPx / Math.Max(0.5, _monitor.DpiScaleX);
    private double MinLogicalHeight => ScreenshotLimits.MinHeightPx / Math.Max(0.5, _monitor.DpiScaleY);

    private LogicalRect ClampToOverlay(LogicalRect rect)
    {
        double left = Math.Clamp(rect.X, 0, BoundsWidth);
        double top = Math.Clamp(rect.Y, 0, BoundsHeight);
        double right = Math.Clamp(rect.Right, left, BoundsWidth);
        double bottom = Math.Clamp(rect.Bottom, top, BoundsHeight);
        return new LogicalRect(left, top, right - left, bottom - top);
    }

    private void OnWindowKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            e.Handled = true;
            CancelSelection();
        }
        else if (e.Key == Key.Enter)
        {
            e.Handled = true;
            TryConfirmSelection();
        }
    }

    private void OnRootMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.Handled)
        {
            return;
        }

        Point pos = e.GetPosition(OverlayCanvas);
        _mode = InteractionMode.Creating;
        _activeHandle = ResizeHandle.None;
        _dragStartPoint = pos;
        _currentRect = new LogicalRect(pos.X, pos.Y, 0, 0);
        _hasSelection = true;

        RootGrid.CaptureMouse();
        UpdateVisuals();
        e.Handled = true;
    }

    private void OnSelectionMoveMouseDown(object sender, MouseButtonEventArgs e)
    {
        Point pos = e.GetPosition(OverlayCanvas);
        _mode = InteractionMode.Moving;
        _activeHandle = ResizeHandle.Move;
        _dragStartPoint = pos;
        _dragOriginRect = _currentRect;

        RootGrid.CaptureMouse();
        e.Handled = true;
    }

    private void OnHandleMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (sender is not FrameworkElement element || element.Tag is not string tag ||
            !Enum.TryParse(tag, out ResizeHandle handle))
        {
            return;
        }

        Point pos = e.GetPosition(OverlayCanvas);
        _mode = InteractionMode.Resizing;
        _activeHandle = handle;
        _dragStartPoint = pos;
        _dragOriginRect = _currentRect;

        RootGrid.CaptureMouse();
        e.Handled = true;
    }

    private void OnRootMouseMove(object sender, MouseEventArgs e)
    {
        if (_mode == InteractionMode.None || e.LeftButton != MouseButtonState.Pressed)
        {
            return;
        }

        Point pos = e.GetPosition(OverlayCanvas);
        double deltaX = pos.X - _dragStartPoint.X;
        double deltaY = pos.Y - _dragStartPoint.Y;

        _currentRect = _mode switch
        {
            InteractionMode.Creating => SelectionGeometry.CreateFromDrag(
                _dragStartPoint.X, _dragStartPoint.Y, pos.X, pos.Y, BoundsWidth, BoundsHeight),
            InteractionMode.Moving => SelectionGeometry.Move(
                _dragOriginRect, deltaX, deltaY, BoundsWidth, BoundsHeight),
            InteractionMode.Resizing => SelectionGeometry.Resize(
                _dragOriginRect, _activeHandle, deltaX, deltaY, BoundsWidth, BoundsHeight, MinLogicalWidth, MinLogicalHeight),
            _ => _currentRect
        };

        UpdateVisuals();
    }

    private void OnRootMouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (_mode == InteractionMode.None)
        {
            return;
        }

        _mode = InteractionMode.None;
        _activeHandle = ResizeHandle.None;
        if (RootGrid.IsMouseCaptured)
        {
            RootGrid.ReleaseMouseCapture();
        }

        if (_currentRect.Width < MinLogicalWidth || _currentRect.Height < MinLogicalHeight)
        {
            _hasSelection = false;
            _currentRect = default;
        }

        UpdateVisuals();
    }

    private void OnConfirmClick(object sender, RoutedEventArgs e) => TryConfirmSelection();

    private void OnCancelClick(object sender, RoutedEventArgs e) => CancelSelection();

    private void TryConfirmSelection()
    {
        if (!_hasSelection)
        {
            return;
        }

        ScreenshotRegion physical = CoordinateConverter.LogicalToPhysical(_currentRect, _monitor);
        if (!physical.IsValid(out _))
        {
            return;
        }

        ConfirmedRegion = physical;
        DialogResult = true;
        Close();
    }

    private void CancelSelection()
    {
        ConfirmedRegion = null;
        DialogResult = false;
        Close();
    }

    private void UpdateVisuals()
    {
        var fullScreen = new RectangleGeometry(new Rect(0, 0, BoundsWidth, BoundsHeight));

        if (!_hasSelection || _currentRect.IsEmpty)
        {
            DimBackdropPath.Data = fullScreen;
            InstructionBanner.Visibility = Visibility.Visible;
            SelectionBorder.Visibility = Visibility.Collapsed;
            FloatingToolbar.Visibility = Visibility.Collapsed;
            SetHandlesVisibility(Visibility.Collapsed);
            return;
        }

        InstructionBanner.Visibility = Visibility.Collapsed;

        var cutout = new RectangleGeometry(new Rect(_currentRect.X, _currentRect.Y, _currentRect.Width, _currentRect.Height));
        DimBackdropPath.Data = new CombinedGeometry(GeometryCombineMode.Exclude, fullScreen, cutout);

        SelectionBorder.Visibility = Visibility.Visible;
        Canvas.SetLeft(SelectionBorder, _currentRect.X);
        Canvas.SetTop(SelectionBorder, _currentRect.Y);
        SelectionBorder.Width = _currentRect.Width;
        SelectionBorder.Height = _currentRect.Height;

        PositionHandles();

        ScreenshotRegion physical = CoordinateConverter.LogicalToPhysical(_currentRect, _monitor);
        bool valid = physical.IsValid(out _);
        DimensionsText.Text = $"{physical.Width} × {physical.Height} px  ({physical.X}, {physical.Y})";
        ConfirmButton.IsEnabled = valid;

        FloatingToolbar.Visibility = Visibility.Visible;
        FloatingToolbar.UpdateLayout();

        double toolbarWidth = FloatingToolbar.ActualWidth > 0 ? FloatingToolbar.ActualWidth : 280;
        double toolbarHeight = FloatingToolbar.ActualHeight > 0 ? FloatingToolbar.ActualHeight : 38;

        double toolbarX = Math.Clamp(_currentRect.X, 8, Math.Max(8, BoundsWidth - toolbarWidth - 8));
        double toolbarY;

        if (_currentRect.Y - toolbarHeight - ToolbarMargin >= 8)
        {
            // Place above selection (non-obstructive)
            toolbarY = _currentRect.Y - toolbarHeight - ToolbarMargin;
        }
        else if (_currentRect.Bottom + ToolbarMargin + toolbarHeight <= BoundsHeight - 8)
        {
            // Place below selection (non-obstructive)
            toolbarY = _currentRect.Bottom + ToolbarMargin;
        }
        else
        {
            // Full-screen selection fallback: dock neatly near bottom-right inside bounds
            toolbarY = Math.Max(8, BoundsHeight - toolbarHeight - 16);
        }

        Canvas.SetLeft(FloatingToolbar, toolbarX);
        Canvas.SetTop(FloatingToolbar, toolbarY);
    }

    private void PositionHandles()
    {
        SetHandlesVisibility(Visibility.Visible);
        double half = HandleSize / 2.0;
        double midX = _currentRect.X + (_currentRect.Width / 2.0);
        double midY = _currentRect.Y + (_currentRect.Height / 2.0);

        PlaceHandle(HandleNW, _currentRect.X - half, _currentRect.Y - half);
        PlaceHandle(HandleN,  midX - half,           _currentRect.Y - half);
        PlaceHandle(HandleNE, _currentRect.Right - half, _currentRect.Y - half);
        PlaceHandle(HandleE,  _currentRect.Right - half, midY - half);
        PlaceHandle(HandleSE, _currentRect.Right - half, _currentRect.Bottom - half);
        PlaceHandle(HandleS,  midX - half,           _currentRect.Bottom - half);
        PlaceHandle(HandleSW, _currentRect.X - half, _currentRect.Bottom - half);
        PlaceHandle(HandleW,  _currentRect.X - half, midY - half);
    }

    private static void PlaceHandle(UIElement handle, double left, double top)
    {
        Canvas.SetLeft(handle, left);
        Canvas.SetTop(handle, top);
    }

    private void SetHandlesVisibility(Visibility visibility)
    {
        HandleNW.Visibility = visibility;
        HandleN.Visibility = visibility;
        HandleNE.Visibility = visibility;
        HandleE.Visibility = visibility;
        HandleSE.Visibility = visibility;
        HandleS.Visibility = visibility;
        HandleSW.Visibility = visibility;
        HandleW.Visibility = visibility;
    }

    private enum InteractionMode
    {
        None,
        Creating,
        Moving,
        Resizing
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(
        IntPtr hWnd,
        IntPtr hWndInsertAfter,
        int X,
        int Y,
        int cx,
        int cy,
        uint uFlags);
}
