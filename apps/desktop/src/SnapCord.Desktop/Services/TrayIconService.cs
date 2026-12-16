using System.Drawing;
using System.IO;
using Forms = System.Windows.Forms;

namespace SnapCord.Desktop.Services;

/// <summary>
/// Manages the Windows system tray icon and explicit context menu
/// (Open Window, Allow Remote Screenshots toggle, Exit).
/// </summary>
public sealed class TrayIconService : IDisposable
{
    private readonly Forms.NotifyIcon _notifyIcon;
    private readonly Forms.ToolStripMenuItem _remoteToggleItem;

    public event Action? OpenRequested;
    public event Action<bool>? RemotePermissionToggled;
    public event Action? ExitRequested;

    public TrayIconService(bool initialRemoteEnabled)
    {
        var menu = new Forms.ContextMenuStrip();

        var openItem = new Forms.ToolStripMenuItem("Open SnapCord");
        openItem.Click += (_, _) => OpenRequested?.Invoke();

        _remoteToggleItem = new Forms.ToolStripMenuItem("Allow Remote Screenshots")
        {
            CheckOnClick = true,
            Checked = initialRemoteEnabled
        };
        _remoteToggleItem.Click += (_, _) => RemotePermissionToggled?.Invoke(_remoteToggleItem.Checked);

        var exitItem = new Forms.ToolStripMenuItem("Exit SnapCord");
        exitItem.Click += (_, _) => ExitRequested?.Invoke();

        menu.Items.Add(openItem);
        menu.Items.Add(_remoteToggleItem);
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add(exitItem);

        _notifyIcon = new Forms.NotifyIcon
        {
            Icon = LoadAppIcon(),
            Text = "SnapCord — Screenshot Utility",
            Visible = true,
            ContextMenuStrip = menu
        };

        _notifyIcon.DoubleClick += (_, _) => OpenRequested?.Invoke();
    }

    public void UpdateRemotePermissionState(bool enabled)
    {
        _remoteToggleItem.Checked = enabled;
        _notifyIcon.Text = enabled
            ? "SnapCord — Remote Screenshots ON"
            : "SnapCord — Remote Screenshots OFF";
    }

    public void Dispose()
    {
        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
    }

    private static Icon LoadAppIcon()
    {
        try
        {
            var resourceInfo = System.Windows.Application.GetResourceStream(
                new Uri("pack://application:,,,/Assets/SnapCord.ico"));
            if (resourceInfo?.Stream is not null)
            {
                using Stream stream = resourceInfo.Stream;
                return new Icon(stream);
            }
        }
        catch
        {
            // Fallback to default application icon
        }
        return SystemIcons.Application;
    }
}
