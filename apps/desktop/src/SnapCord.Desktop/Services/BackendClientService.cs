using System.Net.Http;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using SnapCord.Desktop.Security;

namespace SnapCord.Desktop.Services;

public enum BackendConnectionState
{
    NotPaired,
    Connecting,
    Connected,
    Reconnecting,
    Revoked,
    Disconnected
}

public sealed class BackendClientService : IDisposable
{
    private const string ClientVersion = "0.1.0-m3";
    private static readonly TimeSpan HeartbeatInterval = TimeSpan.FromSeconds(20);

    private readonly DpapiCredentialStore _credentialStore;
    private readonly HttpClient _httpClient = new() { Timeout = TimeSpan.FromSeconds(15) };

    private CancellationTokenSource? _loopCts;
    private Task? _loopTask;

    public BackendConnectionState State { get; private set; } = BackendConnectionState.NotPaired;
    public DateTimeOffset? LastHeartbeatUtc { get; private set; }
    public string? LastStatusMessage { get; private set; }
    public PairedDeviceCredentials? Credentials { get; private set; }

    public event Action? StateChanged;

    public BackendClientService(DpapiCredentialStore credentialStore)
    {
        _credentialStore = credentialStore;
        Credentials = _credentialStore.Load();
        State = Credentials is not null ? BackendConnectionState.Disconnected : BackendConnectionState.NotPaired;
    }

    public async Task<PairedDeviceCredentials> PairAsync(
        string backendBaseUrl,
        string pairingCode,
        string deviceName,
        CancellationToken ct = default)
    {
        string normalizedBase = backendBaseUrl.Trim().TrimEnd('/');
        if (!Uri.TryCreate(normalizedBase, UriKind.Absolute, out Uri? baseUri) ||
            (baseUri.Scheme != Uri.UriSchemeHttp && baseUri.Scheme != Uri.UriSchemeHttps))
        {
            throw new ArgumentException("Enter a valid http:// or https:// backend URL.");
        }

        var payload = new
        {
            code = pairingCode.Trim(),
            deviceName = string.IsNullOrWhiteSpace(deviceName) ? Environment.MachineName : deviceName.Trim(),
            clientVersion = ClientVersion
        };

        using HttpResponseMessage response = await _httpClient.PostAsJsonAsync(
            $"{normalizedBase}/api/v1/devices/pair",
            payload,
            ct);

        if (!response.IsSuccessStatusCode)
        {
            string body = await response.Content.ReadAsStringAsync(ct);
            throw new InvalidOperationException(
                $"Pairing failed ({(int)response.StatusCode}). Verify the code is valid and not expired. {body}");
        }

        PairResponseDto? result = await response.Content.ReadFromJsonAsync<PairResponseDto>(cancellationToken: ct);
        if (result is null || string.IsNullOrWhiteSpace(result.DeviceId) || string.IsNullOrWhiteSpace(result.DeviceToken))
        {
            throw new InvalidOperationException("Backend returned an invalid pairing response.");
        }

        var credentials = new PairedDeviceCredentials(
            result.DeviceId,
            result.DeviceToken,
            result.DeviceName,
            normalizedBase);

        _credentialStore.Save(credentials);
        Credentials = credentials;
        UpdateState(BackendConnectionState.Disconnected, "Paired successfully. Connecting...");
        return credentials;
    }

    public void StartConnectionLoop(Func<bool> isRemoteEnabled, Func<bool> hasSavedRegion)
    {
        StopConnectionLoop();
        if (Credentials is null)
        {
            UpdateState(BackendConnectionState.NotPaired, "No paired account.");
            return;
        }

        _loopCts = new CancellationTokenSource();
        CancellationToken ct = _loopCts.Token;
        _loopTask = Task.Run(() => RunWebSocketLoopAsync(Credentials, isRemoteEnabled, hasSavedRegion, ct), ct);
    }

    public void StopConnectionLoop()
    {
        if (_loopCts is not null)
        {
            _loopCts.Cancel();
            _loopCts.Dispose();
            _loopCts = null;
        }
        _loopTask = null;
    }

    public void Unpair()
    {
        StopConnectionLoop();
        _credentialStore.Clear();
        Credentials = null;
        LastHeartbeatUtc = null;
        UpdateState(BackendConnectionState.NotPaired, "Unpaired locally.");
    }

    private async Task RunWebSocketLoopAsync(
        PairedDeviceCredentials creds,
        Func<bool> isRemoteEnabled,
        Func<bool> hasSavedRegion,
        CancellationToken ct)
    {
        int backoffSeconds = 2;
        Uri wsUri = BuildWebSocketUri(creds.BackendUrl);

        while (!ct.IsCancellationRequested)
        {
            using var ws = new ClientWebSocket();
            ws.Options.SetRequestHeader("Authorization", $"Bearer {creds.DeviceToken}");

            try
            {
                UpdateState(
                    backoffSeconds == 2 ? BackendConnectionState.Connecting : BackendConnectionState.Reconnecting,
                    $"Connecting to {wsUri.Host}...");

                await ws.ConnectAsync(wsUri, ct);
                backoffSeconds = 2;
                UpdateState(BackendConnectionState.Connected, "Connected via authenticated WebSocket.");

                await SendHeartbeatAsync(ws, isRemoteEnabled(), hasSavedRegion(), ct);

                using var hbCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                Task receiveTask = ReceiveLoopAsync(ws, hbCts.Token);
                Task heartbeatTask = HeartbeatLoopAsync(ws, isRemoteEnabled, hasSavedRegion, hbCts.Token);

                await Task.WhenAny(receiveTask, heartbeatTask);
                hbCts.Cancel();

                if (ws.CloseStatus == (WebSocketCloseStatus)4001 || ws.CloseStatus == (WebSocketCloseStatus)4003)
                {
                    UpdateState(BackendConnectionState.Revoked, "Device credential was revoked or rotated. Please pair again.");
                    return;
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                UpdateState(BackendConnectionState.Disconnected, "Disconnected.");
                return;
            }
            catch (WebSocketException ex) when (ex.Message.Contains("401", StringComparison.Ordinal))
            {
                UpdateState(BackendConnectionState.Revoked, "Device token rejected (401). Please pair this PC again.");
                return;
            }
            catch (Exception ex)
            {
                UpdateState(BackendConnectionState.Reconnecting, $"Connection lost ({ex.Message}). Retrying in {backoffSeconds}s...");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(backoffSeconds), ct);
                backoffSeconds = Math.Min(30, backoffSeconds * 2);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task HeartbeatLoopAsync(
        ClientWebSocket ws,
        Func<bool> isRemoteEnabled,
        Func<bool> hasSavedRegion,
        CancellationToken ct)
    {
        using var timer = new PeriodicTimer(HeartbeatInterval);
        while (await timer.WaitForNextTickAsync(ct))
        {
            if (ws.State != WebSocketState.Open) break;
            await SendHeartbeatAsync(ws, isRemoteEnabled(), hasSavedRegion(), ct);
        }
    }

    private async Task ReceiveLoopAsync(ClientWebSocket ws, CancellationToken ct)
    {
        byte[] buffer = new byte[4096];
        while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
        {
            WebSocketReceiveResult result = await ws.ReceiveAsync(buffer, ct);
            if (result.MessageType == WebSocketMessageType.Close)
            {
                break;
            }

            if (result.MessageType == WebSocketMessageType.Text)
            {
                string json = Encoding.UTF8.GetString(buffer, 0, result.Count);
                if (json.Contains("\"device.heartbeat.ack\"", StringComparison.Ordinal))
                {
                    LastHeartbeatUtc = DateTimeOffset.UtcNow;
                    StateChanged?.Invoke();
                }
            }
        }
    }

    private static async Task SendHeartbeatAsync(
        ClientWebSocket ws,
        bool remoteEnabled,
        bool hasSavedRegion,
        CancellationToken ct)
    {
        var msg = new
        {
            type = "device.heartbeat",
            version = 1,
            clientVersion = ClientVersion,
            remoteScreenshotsEnabled = remoteEnabled,
            hasSavedRegion,
            sentAt = DateTimeOffset.UtcNow.ToString("O")
        };

        byte[] bytes = JsonSerializer.SerializeToUtf8Bytes(msg);
        await ws.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, ct);
    }

    private static Uri BuildWebSocketUri(string backendBaseUrl)
    {
        var uri = new Uri(backendBaseUrl);
        string wsScheme = uri.Scheme == Uri.UriSchemeHttps ? "wss" : "ws";
        var builder = new UriBuilder(uri)
        {
            Scheme = wsScheme,
            Path = "/ws/device"
        };
        return builder.Uri;
    }

    private void UpdateState(BackendConnectionState state, string message)
    {
        State = state;
        LastStatusMessage = message;
        StateChanged?.Invoke();
    }

    public void Dispose()
    {
        StopConnectionLoop();
        _httpClient.Dispose();
    }

    private sealed class PairResponseDto
    {
        [JsonPropertyName("deviceId")]
        public string DeviceId { get; set; } = string.Empty;

        [JsonPropertyName("deviceToken")]
        public string DeviceToken { get; set; } = string.Empty;

        [JsonPropertyName("deviceName")]
        public string DeviceName { get; set; } = string.Empty;
    }
}
