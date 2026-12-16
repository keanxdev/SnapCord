using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace SnapCord.Desktop.Security;

public sealed record PairedDeviceCredentials(
    string DeviceId,
    string DeviceToken,
    string DeviceName,
    string BackendUrl);

/// <summary>
/// Encrypts and stores the paired device bearer credential locally using Windows DPAPI
/// (DataProtectionScope.CurrentUser). Never stores device tokens in plaintext.
/// </summary>
public sealed class DpapiCredentialStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("SnapCord.Desktop.DeviceCredential.v1");

    public string FilePath { get; }

    public DpapiCredentialStore(string? filePath = null)
    {
        FilePath = filePath ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SnapCord",
            "device.dpapi");
    }

    public PairedDeviceCredentials? Load()
    {
        if (!File.Exists(FilePath))
        {
            return null;
        }

        try
        {
            byte[] encrypted = File.ReadAllBytes(FilePath);
            byte[] plain = ProtectedData.Unprotect(encrypted, Entropy, DataProtectionScope.CurrentUser);
            return JsonSerializer.Deserialize<PairedDeviceCredentials>(plain);
        }
        catch (Exception ex) when (ex is IOException or CryptographicException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public void Save(PairedDeviceCredentials credentials)
    {
        ArgumentNullException.ThrowIfNull(credentials);

        string? directory = Path.GetDirectoryName(FilePath);
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }

        byte[] plain = JsonSerializer.SerializeToUtf8Bytes(credentials);
        byte[] encrypted = ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser);

        string tempPath = FilePath + ".tmp";
        File.WriteAllBytes(tempPath, encrypted);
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
