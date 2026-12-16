namespace SnapCord.Core.Models;

/// <summary>
/// Describes a Windows display monitor in physical desktop pixel coordinates
/// together with its Per-Monitor DPI scaling factors.
/// </summary>
public sealed record MonitorInfo(
    string MonitorId,
    string FriendlyName,
    bool IsPrimary,
    int PhysicalX,
    int PhysicalY,
    int PhysicalWidth,
    int PhysicalHeight,
    double DpiScaleX,
    double DpiScaleY)
{
    public double LogicalWidth => DpiScaleX > 0 ? PhysicalWidth / DpiScaleX : PhysicalWidth;
    public double LogicalHeight => DpiScaleY > 0 ? PhysicalHeight / DpiScaleY : PhysicalHeight;

    public int PhysicalRight => PhysicalX + PhysicalWidth;
    public int PhysicalBottom => PhysicalY + PhysicalHeight;

    public ScreenshotRegion ToFullRegion() =>
        new(MonitorId, PhysicalX, PhysicalY, PhysicalWidth, PhysicalHeight);
}
