using System.Text.Json;
using SnapCord.Core.Models;

namespace SnapCord.Core.Storage;

/// <summary>
/// Persists the user's saved physical-pixel screenshot region locally as JSON.
/// Never stores credentials or sensitive tokens.
/// </summary>
public sealed class RegionStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true
    };

    public string FilePath { get; }

    public RegionStore(string? filePath = null)
    {
        FilePath = filePath ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SnapCord",
            "selection.json");
    }

    public ScreenshotRegion? Load()
    {
        if (!File.Exists(FilePath))
        {
            return null;
        }

        try
        {
            string json = File.ReadAllText(FilePath);
            var region = JsonSerializer.Deserialize<ScreenshotRegion>(json, JsonOptions);
            return region is not null && region.IsValid(out _) ? region : null;
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public void Save(ScreenshotRegion region)
    {
        ArgumentNullException.ThrowIfNull(region);

        if (!region.IsValid(out string? error))
        {
            throw new ArgumentException(error ?? "Invalid screenshot region.", nameof(region));
        }

        string? directory = Path.GetDirectoryName(FilePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        string tempPath = FilePath + ".tmp";
        string json = JsonSerializer.Serialize(region, JsonOptions);
        File.WriteAllText(tempPath, json);
        File.Move(tempPath, FilePath, overwrite: true);
    }

    public void Clear()
    {
        if (File.Exists(FilePath))
        {
            File.Delete(FilePath);
        }
    }
}
