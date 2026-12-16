using System.IO;
using System.Windows.Media.Imaging;
using SnapCord.Core.Capture;
using SnapCord.Core.Models;
using SnapCord.Desktop.Services;

namespace SnapCord.Core.Tests;

public sealed class ScreenCaptureIntegrationTests
{
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    [Fact]
    public void GdiScreenCaptureService_CapturesExactPhysicalDimensionsAsValidPng()
    {
        var monitorService = new Win32MonitorService();
        var captureService = new GdiScreenCaptureService();

        MonitorInfo primary = monitorService.GetPrimaryMonitor();
        Assert.True(primary.PhysicalWidth >= 320);
        Assert.True(primary.PhysicalHeight >= 200);

        var testRegions = new[]
        {
            // Small selection
            new ScreenshotRegion(primary.MonitorId, primary.PhysicalX, primary.PhysicalY, 64, 48),
            // Medium selection
            new ScreenshotRegion(primary.MonitorId, primary.PhysicalX + 20, primary.PhysicalY + 20, 320, 200),
            // Bottom-right boundary selection
            new ScreenshotRegion(
                primary.MonitorId,
                primary.PhysicalRight - 120,
                primary.PhysicalBottom - 90,
                120,
                90)
        };

        foreach (ScreenshotRegion region in testRegions)
        {
            CaptureResult result = captureService.CaptureRegion(region);

            Assert.Equal(region.Width, result.Width);
            Assert.Equal(region.Height, result.Height);
            Assert.True(result.PngBytes.Length > PngSignature.Length);
            Assert.Equal(PngSignature, result.PngBytes.Take(PngSignature.Length).ToArray());

            using var ms = new MemoryStream(result.PngBytes);
            var decoder = new PngBitmapDecoder(ms, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
            BitmapFrame frame = decoder.Frames[0];

            Assert.Equal(region.Width, frame.PixelWidth);
            Assert.Equal(region.Height, frame.PixelHeight);
        }
    }
}
