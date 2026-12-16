using SnapCord.Core.Geometry;
using SnapCord.Core.Models;

namespace SnapCord.Core.Tests;

public sealed class CoordinateConverterTests
{
    [Theory]
    [InlineData(1.0, 100, 50, 400, 300, 100, 50, 400, 300)]
    [InlineData(1.25, 80, 40, 400, 240, 100, 50, 500, 300)]
    [InlineData(1.5, 100, 100, 400, 200, 150, 150, 600, 300)]
    [InlineData(2.0, 50, 25, 300, 150, 100, 50, 600, 300)]
    public void LogicalToPhysical_AppliesDpiScalingAccurately(
        double scale,
        double lx, double ly, double lw, double lh,
        int expectedX, int expectedY, int expectedW, int expectedH)
    {
        var monitor = new MonitorInfo(
            @"\\.\DISPLAY1", "Primary", true,
            0, 0, 3840, 2160,
            scale, scale);

        ScreenshotRegion region = CoordinateConverter.LogicalToPhysical(
            new LogicalRect(lx, ly, lw, lh), monitor);

        Assert.Equal(@"\\.\DISPLAY1", region.MonitorId);
        Assert.Equal(expectedX, region.X);
        Assert.Equal(expectedY, region.Y);
        Assert.Equal(expectedW, region.Width);
        Assert.Equal(expectedH, region.Height);

        LogicalRect roundTrip = CoordinateConverter.PhysicalToLogical(region, monitor);
        Assert.Equal(lx, roundTrip.X, precision: 4);
        Assert.Equal(ly, roundTrip.Y, precision: 4);
        Assert.Equal(lw, roundTrip.Width, precision: 4);
        Assert.Equal(lh, roundTrip.Height, precision: 4);
    }

    [Fact]
    public void LogicalToPhysical_PreservesNegativeMultiMonitorOffsets()
    {
        var leftMonitor = new MonitorInfo(
            @"\\.\DISPLAY2", "Left Display", false,
            -1920, -120, 1920, 1080,
            1.25, 1.25);

        ScreenshotRegion region = CoordinateConverter.LogicalToPhysical(
            new LogicalRect(80, 80, 320, 160), leftMonitor);

        Assert.Equal(-1820, region.X);
        Assert.Equal(-20, region.Y);
        Assert.Equal(400, region.Width);
        Assert.Equal(200, region.Height);
    }

    [Fact]
    public void LogicalToPhysical_ClampsToMonitorBoundaries()
    {
        var monitor = new MonitorInfo(
            @"\\.\DISPLAY1", "Primary", true,
            0, 0, 1920, 1080,
            1.0, 1.0);

        ScreenshotRegion region = CoordinateConverter.LogicalToPhysical(
            new LogicalRect(-50, 900, 2500, 400), monitor);

        Assert.Equal(0, region.X);
        Assert.Equal(900, region.Y);
        Assert.Equal(1920, region.Width);
        Assert.Equal(180, region.Height);
    }

    [Fact]
    public void ValidateAgainstMonitors_DetectsDisconnectedMonitor()
    {
        var region = new ScreenshotRegion(@"\\.\DISPLAY2", 0, 0, 400, 300);
        var active = new[]
        {
            new MonitorInfo(@"\\.\DISPLAY1", "Primary", true, 0, 0, 1920, 1080, 1.0, 1.0)
        };

        RegionValidationResult result = CoordinateConverter.ValidateAgainstMonitors(region, active);

        Assert.False(result.IsValid);
        Assert.Contains("no longer connected", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ValidateAgainstMonitors_DetectsResolutionChangeAndProvidesClampedCandidate()
    {
        var region = new ScreenshotRegion(@"\\.\DISPLAY1", 1000, 600, 800, 400);
        var active = new[]
        {
            new MonitorInfo(@"\\.\DISPLAY1", "Primary", true, 0, 0, 1280, 720, 1.0, 1.0)
        };

        RegionValidationResult result = CoordinateConverter.ValidateAgainstMonitors(region, active);

        Assert.False(result.IsValid);
        Assert.NotNull(result.ClampedRegion);
        Assert.Equal(280, result.ClampedRegion!.Width);
        Assert.Equal(120, result.ClampedRegion.Height);
    }
}
