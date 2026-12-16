using System.IO;
using System.Text;
using SnapCord.Desktop.Security;

namespace SnapCord.Core.Tests;

public sealed class DpapiCredentialStoreTests : IDisposable
{
    private readonly string _tempDir;

    public DpapiCredentialStoreTests()
    {
        _tempDir = Path.Combine(Path.GetTempPath(), "SnapCordDpapiTests_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_tempDir);
    }

    [Fact]
    public void Save_EncryptsDeviceTokenWithWindowsDpapiAndRoundTripsCleanly()
    {
        string path = Path.Combine(_tempDir, "device.dpapi");
        var store = new DpapiCredentialStore(path);

        var creds = new PairedDeviceCredentials(
            DeviceId: "dev-123",
            DeviceToken: "sc_dev_super_secret_token_never_plaintext",
            DeviceName: "TEST-PC",
            BackendUrl: "https://api.snapcord.example");

        store.Save(creds);

        // Raw file on disk must NOT contain the plaintext token
        byte[] rawBytes = File.ReadAllBytes(path);
        string rawText = Encoding.UTF8.GetString(rawBytes);
        Assert.DoesNotContain(creds.DeviceToken, rawText, StringComparison.Ordinal);

        // Round-trip decryption returns exact credentials
        PairedDeviceCredentials? loaded = store.Load();
        Assert.Equal(creds, loaded);

        store.Clear();
        Assert.False(File.Exists(path));
        Assert.Null(store.Load());
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
