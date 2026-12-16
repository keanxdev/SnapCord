using SnapCord.Core.Models;

namespace SnapCord.Core.Geometry;

public sealed record RegionValidationResult(
    bool IsValid,
    string? ErrorMessage,
    ScreenshotRegion? ClampedRegion = null);

/// <summary>
/// Converts between WPF overlay-local logical DIPs and physical desktop pixel coordinates,
/// preserving exact monitor offsets (including negative multi-monitor coordinates) and DPI scaling.
/// </summary>
public static class CoordinateConverter
{
    public static ScreenshotRegion LogicalToPhysical(LogicalRect logicalRect, MonitorInfo monitor)
    {
        ArgumentNullException.ThrowIfNull(monitor);

        double scaleX = monitor.DpiScaleX > 0 ? monitor.DpiScaleX : 1.0;
        double scaleY = monitor.DpiScaleY > 0 ? monitor.DpiScaleY : 1.0;

        int rawLeft = monitor.PhysicalX + (int)Math.Round(logicalRect.X * scaleX, MidpointRounding.AwayFromZero);
        int rawTop = monitor.PhysicalY + (int)Math.Round(logicalRect.Y * scaleY, MidpointRounding.AwayFromZero);
        int rawRight = monitor.PhysicalX + (int)Math.Round(logicalRect.Right * scaleX, MidpointRounding.AwayFromZero);
        int rawBottom = monitor.PhysicalY + (int)Math.Round(logicalRect.Bottom * scaleY, MidpointRounding.AwayFromZero);

        int clampedLeft = Math.Clamp(rawLeft, monitor.PhysicalX, monitor.PhysicalRight);
        int clampedTop = Math.Clamp(rawTop, monitor.PhysicalY, monitor.PhysicalBottom);
        int clampedRight = Math.Clamp(rawRight, clampedLeft, monitor.PhysicalRight);
        int clampedBottom = Math.Clamp(rawBottom, clampedTop, monitor.PhysicalBottom);

        return new ScreenshotRegion(
            monitor.MonitorId,
            clampedLeft,
            clampedTop,
            clampedRight - clampedLeft,
            clampedBottom - clampedTop);
    }

    public static LogicalRect PhysicalToLogical(ScreenshotRegion region, MonitorInfo monitor)
    {
        ArgumentNullException.ThrowIfNull(region);
        ArgumentNullException.ThrowIfNull(monitor);

        double scaleX = monitor.DpiScaleX > 0 ? monitor.DpiScaleX : 1.0;
        double scaleY = monitor.DpiScaleY > 0 ? monitor.DpiScaleY : 1.0;

        double x = (region.X - monitor.PhysicalX) / scaleX;
        double y = (region.Y - monitor.PhysicalY) / scaleY;
        double width = region.Width / scaleX;
        double height = region.Height / scaleY;

        return new LogicalRect(x, y, width, height);
    }

    /// <summary>
    /// Validates a saved region against currently connected monitors, detecting
    /// monitor disconnection or display-resolution shrinkage.
    /// </summary>
    public static RegionValidationResult ValidateAgainstMonitors(
        ScreenshotRegion region,
        IReadOnlyList<MonitorInfo> monitors)
    {
        ArgumentNullException.ThrowIfNull(region);
        ArgumentNullException.ThrowIfNull(monitors);

        if (!region.IsValid(out string? basicError))
        {
            return new RegionValidationResult(false, basicError);
        }

        MonitorInfo? target = monitors.FirstOrDefault(
            m => string.Equals(m.MonitorId, region.MonitorId, StringComparison.OrdinalIgnoreCase));

        if (target is null)
        {
            return new RegionValidationResult(
                false,
                $"Monitor '{region.MonitorId}' is no longer connected. Please select a new screenshot area.");
        }

        bool fitsInsideMonitor =
            region.X >= target.PhysicalX &&
            region.Y >= target.PhysicalY &&
            (region.X + region.Width) <= target.PhysicalRight &&
            (region.Y + region.Height) <= target.PhysicalBottom;

        if (!fitsInsideMonitor)
        {
            int clampedX = Math.Clamp(region.X, target.PhysicalX, target.PhysicalRight);
            int clampedY = Math.Clamp(region.Y, target.PhysicalY, target.PhysicalBottom);
            int clampedRight = Math.Clamp(region.X + region.Width, clampedX, target.PhysicalRight);
            int clampedBottom = Math.Clamp(region.Y + region.Height, clampedY, target.PhysicalBottom);

            var clamped = new ScreenshotRegion(
                target.MonitorId,
                clampedX,
                clampedY,
                clampedRight - clampedX,
                clampedBottom - clampedY);

            return new RegionValidationResult(
                false,
                "Saved selection falls outside the current display resolution. Please re-select or clamp the region.",
                clamped.IsValid(out _) ? clamped : null);
        }

        return new RegionValidationResult(true, null, region);
    }
}
