using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media.Imaging;
using SnapCord.Core.Capture;
using SnapCord.Core.Models;

namespace SnapCord.Desktop.Services;

/// <summary>
/// Captures an exact physical-pixel region of the Windows desktop using Win32 GDI BitBlt
/// and encodes it to an uncompressed-artifact-free PNG byte buffer.
/// </summary>
public sealed class GdiScreenCaptureService : IScreenCaptureService
{
    private const uint SrcCopy = 0x00CC0020;

    public CaptureResult CaptureRegion(ScreenshotRegion region)
    {
        ArgumentNullException.ThrowIfNull(region);

        if (!region.IsValid(out string? error))
        {
            throw new ArgumentException(error ?? "Invalid screenshot region.", nameof(region));
        }

        IntPtr screenDc = IntPtr.Zero;
        IntPtr memoryDc = IntPtr.Zero;
        IntPtr hBitmap = IntPtr.Zero;
        IntPtr oldBitmap = IntPtr.Zero;

        try
        {
            screenDc = GetDC(IntPtr.Zero);
            if (screenDc == IntPtr.Zero)
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed to acquire desktop device context.");
            }

            memoryDc = CreateCompatibleDC(screenDc);
            if (memoryDc == IntPtr.Zero)
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed to create compatible device context.");
            }

            hBitmap = CreateCompatibleBitmap(screenDc, region.Width, region.Height);
            if (hBitmap == IntPtr.Zero)
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed to allocate capture bitmap.");
            }

            oldBitmap = SelectObject(memoryDc, hBitmap);
            if (oldBitmap == IntPtr.Zero)
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed to select capture bitmap into DC.");
            }

            bool blitted = BitBlt(
                memoryDc,
                0,
                0,
                region.Width,
                region.Height,
                screenDc,
                region.X,
                region.Y,
                SrcCopy);

            if (!blitted)
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "BitBlt screen capture failed.");
            }

            BitmapSource bitmapSource = Imaging.CreateBitmapSourceFromHBitmap(
                hBitmap,
                IntPtr.Zero,
                Int32Rect.Empty,
                BitmapSizeOptions.FromEmptyOptions());

            bitmapSource.Freeze();

            using var stream = new MemoryStream();
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(bitmapSource));
            encoder.Save(stream);

            byte[] pngBytes = stream.ToArray();
            return new CaptureResult(
                PngBytes: pngBytes,
                Width: bitmapSource.PixelWidth,
                Height: bitmapSource.PixelHeight,
                CapturedAtUtc: DateTimeOffset.UtcNow);
        }
        finally
        {
            if (oldBitmap != IntPtr.Zero && memoryDc != IntPtr.Zero)
            {
                SelectObject(memoryDc, oldBitmap);
            }

            if (hBitmap != IntPtr.Zero)
            {
                DeleteObject(hBitmap);
            }

            if (memoryDc != IntPtr.Zero)
            {
                DeleteDC(memoryDc);
            }

            if (screenDc != IntPtr.Zero)
            {
                ReleaseDC(IntPtr.Zero, screenDc);
            }
        }
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetDC(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern IntPtr CreateCompatibleDC(IntPtr hdc);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int nWidth, int nHeight);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern IntPtr SelectObject(IntPtr hdc, IntPtr hgdiobj);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern bool DeleteObject(IntPtr hObject);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern bool BitBlt(
        IntPtr hdcDest,
        int nXDest,
        int nYDest,
        int nWidth,
        int nHeight,
        IntPtr hdcSrc,
        int nXSrc,
        int nYSrc,
        uint dwRop);
}
