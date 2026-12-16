using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using SnapCord.Core.Capture;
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

public sealed record DesktopCaptureOutcome(
    bool Success,
    CaptureResult? Result = null,
    string? FailureCode = null,
    string? FailureMessage = null);

public sealed class BackendClientService : IDisposable
{
    public const string DefaultProductionUrl = "https://snapcord-five.vercel.app";
    private const string ClientVersion = "1.0.0";
    private const int DefaultPollIntervalMs = 4000;
    private const int MinPollIntervalMs = 3000;
    private const int MaxPollIntervalMs = 10000;
    private const int MaxBackoffSeconds = 30;

    private readonly DpapiCredentialStore _credentialStore;
    private readonly HttpClient _httpClient = new() { Timeout = TimeSpan.FromSeconds(20) };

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

    public static string NormalizeBackendOrigin(string? rawUrl)
    {
        string candidate = string.IsNullOrWhiteSpace(rawUrl) ? DefaultProductionUrl : rawUrl.Trim();
        if (!candidate.Contains("://", StringComparison.Ordinal))
        {
            candidate = $"https://{candidate}";
        }

        if (!Uri.TryCreate(candidate, UriKind.Absolute, out Uri? baseUri) ||
            (baseUri.Scheme != Uri.UriSchemeHttp && baseUri.Scheme != Uri.UriSchemeHttps))
        {
            throw new ArgumentException("Enter a valid https:// SnapCord server URL.");
        }

        // Always strip accidental paths like /dashboard or /download so API routes never 405.
        return baseUri.GetLeftPart(UriPartial.Authority).TrimEnd('/');
    }

    public async Task<PairedDeviceCredentials> PairAsync(
        string backendBaseUrl,
        string pairingCode,
        string deviceName,
        CancellationToken ct = default)
    {
        string normalizedBase = NormalizeBackendOrigin(backendBaseUrl);

        var payload = new
        {
            code = pairingCode.Trim().ToUpperInvariant(),
            deviceName = string.IsNullOrWhiteSpace(deviceName) ? Environment.MachineName : deviceName.Trim(),
            clientVersion = ClientVersion
        };

        using HttpResponseMessage response = await _httpClient.PostAsJsonAsync(
            $"{normalizedBase}/api/v1/devices/pair",
            payload,
            ct);

        if (!response.IsSuccessStatusCode)
        {
            string friendly = $"Pairing failed (HTTP {(int)response.StatusCode}). Verify the code is valid and not expired.";
            try
            {
                ApiErrorEnvelope? err = await response.Content.ReadFromJsonAsync<ApiErrorEnvelope>(cancellationToken: ct);
                if (!string.IsNullOrWhiteSpace(err?.Error?.Message))
                {
                    friendly = err.Error.Message;
                }
            }
            catch
            {
                // Keep default friendly error message.
            }
            throw new InvalidOperationException(friendly);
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
        UpdateState(BackendConnectionState.Disconnected, "Paired successfully. Starting HTTPS polling...");
        return credentials;
    }

    public void StartConnectionLoop(
        Func<bool> isRemoteEnabled,
        Func<bool> hasSavedRegion,
        Func<Task<DesktopCaptureOutcome>> onCaptureRequested)
    {
        StopConnectionLoop();
        if (Credentials is null)
        {
            UpdateState(BackendConnectionState.NotPaired, "No paired account.");
            return;
        }

        _loopCts = new CancellationTokenSource();
        CancellationToken ct = _loopCts.Token;
        _loopTask = Task.Run(
            () => RunHttpsPollingLoopAsync(Credentials, isRemoteEnabled, hasSavedRegion, onCaptureRequested, ct),
            ct);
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

    private async Task RunHttpsPollingLoopAsync(
        PairedDeviceCredentials creds,
        Func<bool> isRemoteEnabled,
        Func<bool> hasSavedRegion,
        Func<Task<DesktopCaptureOutcome>> onCaptureRequested,
        CancellationToken ct)
    {
        int backoffSeconds = 2;
        bool hasConnectedOnce = false;

        UpdateState(BackendConnectionState.Connecting, "Connecting via authenticated HTTPS polling...");

        while (!ct.IsCancellationRequested)
        {
            int nextDelayMs = DefaultPollIntervalMs;
            try
            {
                using var pollRequest = new HttpRequestMessage(
                    HttpMethod.Get,
                    $"{creds.BackendUrl}/api/v1/devices/poll");
                pollRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", creds.DeviceToken);
                pollRequest.Headers.TryAddWithoutValidation("X-SnapCord-Client-Version", ClientVersion);
                pollRequest.Headers.TryAddWithoutValidation(
                    "X-SnapCord-Remote-Enabled",
                    isRemoteEnabled() ? "true" : "false");
                pollRequest.Headers.TryAddWithoutValidation(
                    "X-SnapCord-Has-Region",
                    hasSavedRegion() ? "true" : "false");

                using HttpResponseMessage response = await _httpClient.SendAsync(pollRequest, ct);

                if (response.StatusCode == HttpStatusCode.Unauthorized ||
                    response.StatusCode == HttpStatusCode.Forbidden)
                {
                    UpdateState(
                        BackendConnectionState.Revoked,
                        $"Device credential rejected ({(int)response.StatusCode}). Please pair this PC again.");
                    return;
                }

                if (!response.IsSuccessStatusCode)
                {
                    throw new HttpRequestException($"Poll returned HTTP {(int)response.StatusCode}.");
                }

                PollResponseDto? pollData = await response.Content.ReadFromJsonAsync<PollResponseDto>(cancellationToken: ct);
                backoffSeconds = 2;
                hasConnectedOnce = true;
                LastHeartbeatUtc = DateTimeOffset.UtcNow;

                if (pollData?.NextPollMs is int serverPollMs)
                {
                    nextDelayMs = Math.Clamp(serverPollMs, MinPollIntervalMs, MaxPollIntervalMs);
                }

                UpdateState(BackendConnectionState.Connected, "Connected via authenticated HTTPS polling.");

                if (pollData?.PendingRequest is { } pending &&
                    !string.IsNullOrWhiteSpace(pending.RequestId))
                {
                    await HandleCaptureRequestAsync(
                        creds,
                        pending,
                        isRemoteEnabled,
                        hasSavedRegion,
                        onCaptureRequested,
                        ct);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                UpdateState(BackendConnectionState.Disconnected, "Disconnected.");
                return;
            }
            catch (Exception ex)
            {
                int jitterMs = Random.Shared.Next(0, 750);
                nextDelayMs = backoffSeconds * 1000 + jitterMs;
                UpdateState(
                    hasConnectedOnce ? BackendConnectionState.Reconnecting : BackendConnectionState.Connecting,
                    $"Polling retry in {backoffSeconds}s ({ex.Message})");
                backoffSeconds = Math.Min(MaxBackoffSeconds, backoffSeconds * 2);
            }

            try
            {
                await Task.Delay(nextDelayMs, ct);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task HandleCaptureRequestAsync(
        PairedDeviceCredentials creds,
        PendingCaptureRequestDto pending,
        Func<bool> isRemoteEnabled,
        Func<bool> hasSavedRegion,
        Func<Task<DesktopCaptureOutcome>> onCaptureRequested,
        CancellationToken ct)
    {
        string requestId = pending.RequestId.Trim();

        // Only accept typed saved-region screenshot requests; reject any unexpected command shape.
        if (!string.Equals(pending.Region, "saved", StringComparison.Ordinal))
        {
            await ReportFailureAsync(
                creds,
                requestId,
                "INVALID_REQUEST",
                "Only saved-region screenshot requests are supported.",
                ct);
            return;
        }

        if (DateTimeOffset.TryParse(pending.ExpiresAt, out DateTimeOffset expiresAt) &&
            expiresAt <= DateTimeOffset.UtcNow)
        {
            await ReportFailureAsync(
                creds,
                requestId,
                "REQUEST_EXPIRED",
                "Screenshot request expired before capture began.",
                ct);
            return;
        }

        // Strict local consent check — never capture when Allow Remote Screenshots is OFF.
        if (!isRemoteEnabled())
        {
            await ReportFailureAsync(
                creds,
                requestId,
                "PERMISSION_DISABLED",
                "Remote screenshots are disabled on this PC.",
                ct);
            return;
        }

        if (!hasSavedRegion())
        {
            await ReportFailureAsync(
                creds,
                requestId,
                "NO_REGION_SELECTED",
                "No screenshot region is saved on this PC.",
                ct);
            return;
        }

        DesktopCaptureOutcome outcome = await onCaptureRequested();
        if (!outcome.Success || outcome.Result is null)
        {
            await ReportFailureAsync(
                creds,
                requestId,
                outcome.FailureCode ?? "CAPTURE_FAILED",
                outcome.FailureMessage ?? "Desktop capture failed.",
                ct);
            return;
        }

        try
        {
            // Step 1: Obtain short-lived upload authorization for private Supabase Storage.
            using var urlReq = new HttpRequestMessage(
                HttpMethod.Post,
                $"{creds.BackendUrl}/api/v1/captures/{Uri.EscapeDataString(requestId)}/upload-url");
            urlReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", creds.DeviceToken);

            using HttpResponseMessage urlRes = await _httpClient.SendAsync(urlReq, ct);
            if (!urlRes.IsSuccessStatusCode)
            {
                await ReportFailureAsync(
                    creds,
                    requestId,
                    "UPLOAD_FAILED",
                    $"Could not obtain signed upload URL ({(int)urlRes.StatusCode}).",
                    ct);
                return;
            }

            UploadUrlResponseDto? uploadAuth =
                await urlRes.Content.ReadFromJsonAsync<UploadUrlResponseDto>(cancellationToken: ct);
            if (uploadAuth is null ||
                string.IsNullOrWhiteSpace(uploadAuth.UploadUrl) ||
                !Uri.TryCreate(uploadAuth.UploadUrl, UriKind.Absolute, out Uri? signedUri) ||
                (signedUri.Scheme != Uri.UriSchemeHttps && signedUri.Scheme != Uri.UriSchemeHttp))
            {
                await ReportFailureAsync(
                    creds,
                    requestId,
                    "UPLOAD_FAILED",
                    "Server returned an invalid signed upload URL.",
                    ct);
                return;
            }

            if (uploadAuth.MaxBytes > 0 && outcome.Result.PngBytes.Length > uploadAuth.MaxBytes)
            {
                await ReportFailureAsync(
                    creds,
                    requestId,
                    "UPLOAD_FAILED",
                    "Captured PNG exceeds the maximum allowed upload size.",
                    ct);
                return;
            }

            // Step 2: Upload PNG bytes directly to private Supabase Storage via the short-lived signed URL.
            using var storageContent = new ByteArrayContent(outcome.Result.PngBytes);
            storageContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            using var storageReq = new HttpRequestMessage(HttpMethod.Put, signedUri)
            {
                Content = storageContent
            };

            using HttpResponseMessage storageRes = await _httpClient.SendAsync(storageReq, ct);
            if (!storageRes.IsSuccessStatusCode)
            {
                await ReportFailureAsync(
                    creds,
                    requestId,
                    "UPLOAD_FAILED",
                    $"Private storage upload failed ({(int)storageRes.StatusCode}).",
                    ct);
                return;
            }

            // Step 3: Notify Vercel API that upload is complete so it validates PNG, delivers to Discord, and cleans up Storage.
            using var completeReq = new HttpRequestMessage(
                HttpMethod.Post,
                $"{creds.BackendUrl}/api/v1/captures/{Uri.EscapeDataString(requestId)}/complete")
            {
                Content = JsonContent.Create(new
                {
                    width = outcome.Result.Width,
                    height = outcome.Result.Height,
                    mimeType = "image/png"
                })
            };
            completeReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", creds.DeviceToken);

            using HttpResponseMessage completeRes = await _httpClient.SendAsync(completeReq, ct);
            if (!completeRes.IsSuccessStatusCode)
            {
                await ReportFailureAsync(
                    creds,
                    requestId,
                    "UPLOAD_FAILED",
                    $"Screenshot completion failed ({(int)completeRes.StatusCode}).",
                    ct);
            }
        }
        catch (Exception ex)
        {
            await ReportFailureAsync(creds, requestId, "UPLOAD_FAILED", ex.Message, ct);
        }
    }

    private async Task ReportFailureAsync(
        PairedDeviceCredentials creds,
        string requestId,
        string code,
        string message,
        CancellationToken ct)
    {
        try
        {
            using var failReq = new HttpRequestMessage(
                HttpMethod.Post,
                $"{creds.BackendUrl}/api/v1/captures/{Uri.EscapeDataString(requestId)}/fail")
            {
                Content = JsonContent.Create(new
                {
                    code,
                    message
                })
            };
            failReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", creds.DeviceToken);
            using HttpResponseMessage _ = await _httpClient.SendAsync(failReq, ct);
        }
        catch
        {
            // Best-effort failure notification; request will expire server-side if unreachable.
        }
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

    private sealed class PollResponseDto
    {
        [JsonPropertyName("serverTime")]
        public string? ServerTime { get; set; }

        [JsonPropertyName("nextPollMs")]
        public int? NextPollMs { get; set; }

        [JsonPropertyName("pendingRequest")]
        public PendingCaptureRequestDto? PendingRequest { get; set; }
    }

    private sealed class PendingCaptureRequestDto
    {
        [JsonPropertyName("requestId")]
        public string RequestId { get; set; } = string.Empty;

        [JsonPropertyName("region")]
        public string Region { get; set; } = string.Empty;

        [JsonPropertyName("expiresAt")]
        public string ExpiresAt { get; set; } = string.Empty;
    }

    private sealed class UploadUrlResponseDto
    {
        [JsonPropertyName("requestId")]
        public string RequestId { get; set; } = string.Empty;

        [JsonPropertyName("uploadUrl")]
        public string UploadUrl { get; set; } = string.Empty;

        [JsonPropertyName("storagePath")]
        public string StoragePath { get; set; } = string.Empty;

        [JsonPropertyName("maxBytes")]
        public int MaxBytes { get; set; }
    }

    private sealed class ApiErrorEnvelope
    {
        [JsonPropertyName("error")]
        public ApiErrorDetail? Error { get; set; }
    }

    private sealed class ApiErrorDetail
    {
        [JsonPropertyName("code")]
        public string? Code { get; set; }

        [JsonPropertyName("message")]
        public string? Message { get; set; }
    }
}
