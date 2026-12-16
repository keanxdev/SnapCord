using System.Text.Json;
using System.Text.Json.Serialization;

namespace SnapCord.Core.Storage;

public sealed record LocalPreferences(
    [property: JsonPropertyName("allowRemoteScreenshots")] bool AllowRemoteScreenshots = false,
    [property: JsonPropertyName("minimizeToTray")] bool MinimizeToTray = true,
    [property: JsonPropertyName("startWithWindows")] bool StartWithWindows = false);

/// <summary>
/// Stores non-sensitive local application preferences.
/// AllowRemoteScreenshots ALWAYS defaults to false until explicitly enabled by the user.
/// </summary>
public sealed class PreferencesStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true
    };

    public string FilePath { get; }

    public PreferencesStore(string? filePath = null)
    {
        FilePath = filePath ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SnapCord",
            "preferences.json");
    }

    public LocalPreferences Load()
    {
        if (!File.Exists(FilePath))
        {
            return new LocalPreferences();
        }

        try
        {
            string json = File.ReadAllText(FilePath);
            return JsonSerializer.Deserialize<LocalPreferences>(json, JsonOptions)
                ?? new LocalPreferences();
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
        {
            return new LocalPreferences();
        }
    }

    public void Save(LocalPreferences preferences)
    {
        ArgumentNullException.ThrowIfNull(preferences);

        string? directory = Path.GetDirectoryName(FilePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        string tempPath = FilePath + ".tmp";
        string json = JsonSerializer.Serialize(preferences, JsonOptions);
        File.WriteAllText(tempPath, json);
        File.Move(tempPath, FilePath, overwrite: true);
    }
}
