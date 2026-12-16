using System.IO;
using SnapCord.Core.Models;
using SnapCord.Core.Storage;

namespace SnapCord.Core.Tests;

public sealed class StorageTests : IDisposable
{
    private readonly string _tempDir;

    public StorageTests()
    {
        _tempDir = Path.Combine(Path.GetTempPath(), "SnapCordTests_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_tempDir);
    }

    [Fact]
    public void RegionStore_SavesLoadsAndClearsProperly()
    {
        string path = Path.Combine(_tempDir, "selection.json");
        var store = new RegionStore(path);
        var region = new ScreenshotRegion(@"\\.\DISPLAY1", 120, 240, 800, 600);

        Assert.Null(store.Load());

        store.Save(region);
        string rawJson = File.ReadAllText(path);
        Assert.Contains("\"monitorId\"", rawJson);
        Assert.Contains("\"width\": 800", rawJson);

        ScreenshotRegion? loaded = store.Load();
        Assert.Equal(region, loaded);

        store.Clear();
        Assert.False(File.Exists(path));
        Assert.Null(store.Load());
    }

    [Fact]
    public void RegionStore_RejectsTooSmallRegion()
    {
        string path = Path.Combine(_tempDir, "selection.json");
        var store = new RegionStore(path);
        var tiny = new ScreenshotRegion(@"\\.\DISPLAY1", 0, 0, 4, 4);

        Assert.Throws<ArgumentException>(() => store.Save(tiny));
    }

    [Fact]
    public void PreferencesStore_DefaultsRemoteScreenshotsToOff()
    {
        string path = Path.Combine(_tempDir, "preferences.json");
        var store = new PreferencesStore(path);

        LocalPreferences initial = store.Load();
        Assert.False(initial.AllowRemoteScreenshots);

        store.Save(new LocalPreferences(AllowRemoteScreenshots: true));
        Assert.True(store.Load().AllowRemoteScreenshots);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
