using SnapCord.Core.Models;

namespace SnapCord.Core.Capture;

public sealed record CaptureResult(
    byte[] PngBytes,
    int Width,
    int Height,
    DateTimeOffset CapturedAtUtc);

public interface IScreenCaptureService
{
    CaptureResult CaptureRegion(ScreenshotRegion region);
}
