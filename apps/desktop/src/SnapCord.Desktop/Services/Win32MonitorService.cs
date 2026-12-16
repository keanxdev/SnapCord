using System.Runtime.InteropServices;
using SnapCord.Core.Models;

namespace SnapCord.Desktop.Services;

public interface IMonitorService
{
    IReadOnlyList<MonitorInfo> GetMonitors();
    MonitorInfo GetPrimaryMonitor();
}

/// <summary>
/// Enumerates connected Windows displays in physical desktop pixels with Per-Monitor DPI scaling.
/// </summary>
public sealed class Win32MonitorService : IMonitorService
{
    private const int MonitorInfoPrimaryFlag = 0x00000001;
    private const int MdtEffectiveDpi = 0;

    public IReadOnlyList<MonitorInfo> GetMonitors()
    {
        var monitors = new List<MonitorInfo>();
        int index = 1;

        MonitorEnumProc callback = (IntPtr hMonitor, IntPtr _, ref Rect _, IntPtr _) =>
        {
            var info = new MonitorInfoEx { cbSize = Marshal.SizeOf<MonitorInfoEx>() };
            if (GetMonitorInfo(hMonitor, ref info))
            {
                bool isPrimary = (info.dwFlags & MonitorInfoPrimaryFlag) != 0;
                double scaleX = 1.0;
                double scaleY = 1.0;

                try
                {
                    if (GetDpiForMonitor(hMonitor, MdtEffectiveDpi, out uint dpiX, out uint dpiY) == 0 && dpiX > 0 && dpiY > 0)
                    {
                        scaleX = dpiX / 96.0;
                        scaleY = dpiY / 96.0;
                    }
                }
                catch (DllNotFoundException)
                {
                    // Fallback to 1.0 scale on legacy environments without shcore.dll
                }

                string monitorId = string.IsNullOrWhiteSpace(info.szDevice)
                    ? $"DISPLAY{index}"
                    : info.szDevice;

                string friendlyName = isPrimary
                    ? $"Display {index} (Primary)"
                    : $"Display {index}";

                monitors.Add(new MonitorInfo(
                    MonitorId: monitorId,
                    FriendlyName: friendlyName,
                    IsPrimary: isPrimary,
                    PhysicalX: info.rcMonitor.Left,
                    PhysicalY: info.rcMonitor.Top,
                    PhysicalWidth: info.rcMonitor.Right - info.rcMonitor.Left,
                    PhysicalHeight: info.rcMonitor.Bottom - info.rcMonitor.Top,
                    DpiScaleX: scaleX,
                    DpiScaleY: scaleY));

                index++;
            }

            return true;
        };

        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, callback, IntPtr.Zero);
        return monitors;
    }

    public MonitorInfo GetPrimaryMonitor()
    {
        IReadOnlyList<MonitorInfo> monitors = GetMonitors();
        return monitors.FirstOrDefault(m => m.IsPrimary)
            ?? monitors.FirstOrDefault()
            ?? throw new InvalidOperationException("No active Windows display monitors were detected.");
    }

    private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref Rect lprcMonitor, IntPtr dwData);

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct MonitorInfoEx
    {
        public int cbSize;
        public Rect rcMonitor;
        public Rect rcWork;
        public int dwFlags;

        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string szDevice;
    }

    [DllImport("user32.dll")]
    private static extern bool EnumDisplayMonitors(
        IntPtr hdc,
        IntPtr lprcClip,
        MonitorEnumProc lpfnEnum,
        IntPtr dwData);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MonitorInfoEx lpmi);

    [DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr hMonitor, int dpiType, out uint dpiX, out uint dpiY);
}
