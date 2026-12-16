using System.Text.Json.Serialization;

namespace SnapCord.Core.Models;

public static class ScreenshotLimits
{
    public const int MinWidthPx = 16;
    public const int MinHeightPx = 16;
    public const int MaxWidthPx = 7680;
    public const int MaxHeightPx = 4320;
    public const int MaxUploadBytes = 8 * 1024 * 1024;
}

/// <summary>
/// Physical desktop pixel coordinates for a saved screenshot capture region.
/// Matches packages/contracts/src/region.ts.
/// </summary>
public sealed record ScreenshotRegion(
    [property: JsonPropertyName("monitorId")] string MonitorId,
    [property: JsonPropertyName("x")] int X,
    [property: JsonPropertyName("y")] int Y,
    [property: JsonPropertyName("width")] int Width,
    [property: JsonPropertyName("height")] int Height)
{
    public bool IsValid(out string? error)
    {
        if (string.IsNullOrWhiteSpace(MonitorId))
        {
            error = "Monitor identifier is required.";
            return false;
        }

        if (Width < ScreenshotLimits.MinWidthPx || Height < ScreenshotLimits.MinHeightPx)
        {
            error = $"Selection must be at least {ScreenshotLimits.MinWidthPx}x{ScreenshotLimits.MinHeightPx} pixels.";
            return false;
        }

        if (Width > ScreenshotLimits.MaxWidthPx || Height > ScreenshotLimits.MaxHeightPx)
        {
            error = $"Selection exceeds maximum supported dimensions ({ScreenshotLimits.MaxWidthPx}x{ScreenshotLimits.MaxHeightPx}).";
            return false;
        }

        error = null;
        return true;
    }
}
