using System;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace DshPetShell;

public static class Program
{
    public static int ExitCode { get; set; } = 0;

    [STAThread]
    public static int Main(string[] args)
    {
        string url = "about:blank";
        int parentPid = 0;
        bool thumbMode = false;
        string outPath = "";

        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--url" && i + 1 < args.Length)
            {
                url = args[++i];
            }
            else if (args[i] == "--parent-pid" && i + 1 < args.Length)
            {
                int.TryParse(args[++i], out parentPid);
            }
            else if (args[i] == "--thumb")
            {
                thumbMode = true;
            }
            else if (args[i] == "--out" && i + 1 < args.Length)
            {
                outPath = args[++i];
            }
        }

        var app = new Application();
        app.ShutdownMode = ShutdownMode.OnMainWindowClose;
        if (thumbMode && !string.IsNullOrWhiteSpace(outPath))
        {
            var thumbWin = new ThumbWindow(url, outPath);
            app.Run(thumbWin);
            return ExitCode;
        }

        var win = new PetWindow(url, parentPid);
        app.Run(win);
        return ExitCode;
    }
}

public sealed class ThumbWindow : Window
{
    private readonly string _url;
    private readonly string _outPath;
    private readonly WebView2 _webView;
    private readonly DispatcherTimer _timeoutTimer;
    private bool _done = false;

    public ThumbWindow(string url, string outPath)
    {
        _url = url;
        _outPath = outPath;

        Title = "DSH 3D Thumb";
        WindowStyle = WindowStyle.None;
        AllowsTransparency = true;
        Background = System.Windows.Media.Brushes.Transparent;
        ShowInTaskbar = false;
        Topmost = false;
        ResizeMode = ResizeMode.NoResize;
        Width = 420;
        Height = 420;
        Left = -32000;
        Top = -32000;

        _webView = new WebView2
        {
            DefaultBackgroundColor = System.Drawing.Color.Transparent,
        };
        Content = _webView;

        Loaded += async (_, _) => await InitAsync();

        _timeoutTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(30) };
        _timeoutTimer.Tick += (_, _) =>
        {
            if (!_done)
            {
                _done = true;
                Program.ExitCode = 1;
                Close();
            }
        };
        _timeoutTimer.Start();
    }

    private async Task InitAsync()
    {
        try
        {
            var userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "DSH-Doclib-Pet-Thumb-WebView2");
            Directory.CreateDirectory(userDataDir);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;

            core.WebMessageReceived += (_, e) =>
            {
                try
                {
                    var raw = e.TryGetWebMessageAsString();
                    if (string.IsNullOrWhiteSpace(raw)) return;
                    using var doc = JsonDocument.Parse(raw);
                    var root = doc.RootElement;
                    var type = root.TryGetProperty("type", out var t) ? t.GetString() : "";

                    if (type == "thumb-data")
                    {
                        var b64 = root.TryGetProperty("pngBase64", out var p) ? p.GetString() : "";
                        if (!string.IsNullOrWhiteSpace(b64))
                        {
                            var idx = b64.IndexOf(',');
                            if (idx >= 0) b64 = b64.Substring(idx + 1);
                            var bytes = Convert.FromBase64String(b64);
                            var dir = Path.GetDirectoryName(_outPath);
                            if (!string.IsNullOrWhiteSpace(dir)) Directory.CreateDirectory(dir);
                            File.WriteAllBytes(_outPath, bytes);
                            Dispatcher.Invoke(() =>
                            {
                                _done = true;
                                Program.ExitCode = 0;
                                Close();
                            });
                            return;
                        }
                    }
                    if (type == "thumb-error")
                    {
                        Dispatcher.Invoke(() =>
                        {
                            _done = true;
                            Program.ExitCode = 1;
                            Close();
                        });
                    }
                }
                catch
                {
                    Dispatcher.Invoke(() =>
                    {
                        _done = true;
                        Program.ExitCode = 1;
                        Close();
                    });
                }
            };

            core.Navigate(_url);
        }
        catch
        {
            _done = true;
            Program.ExitCode = 1;
            Close();
        }
    }
}

public sealed class PetWindow : Window
{
    private readonly string _url;
    private readonly int _parentPid;
    private readonly WebView2 _webView;
    private readonly DispatcherTimer _parentWatchTimer;

    private const double CompactW = 224;
    private const double CompactH = 204;
    private const double ExpandedW = 608;
    private const double ExpandedH = 500;

    public PetWindow(string url, int parentPid)
    {
        _url = url;
        _parentPid = parentPid;

        Title = "DSH 3D 悬浮宠物";
        WindowStyle = WindowStyle.None;
        AllowsTransparency = true;
        // Alpha=1/255 肉眼完全透明，同时确保 WPF 分层窗口 100% 接收鼠标悬停与点击事件
        Background = new SolidColorBrush(System.Windows.Media.Color.FromArgb(1, 0, 0, 0));
        Topmost = true;
        ShowInTaskbar = false;
        ResizeMode = ResizeMode.NoResize;
        Width = CompactW;
        Height = CompactH;

        var wa = SystemParameters.WorkArea;
        Left = Math.Max(wa.Left + 16, wa.Right - Width - 24);
        Top = Math.Max(wa.Top + 16, wa.Bottom - Height - 24);

        _webView = new WebView2
        {
            DefaultBackgroundColor = System.Drawing.Color.Transparent,
        };
        Content = _webView;

        Loaded += async (_, _) => await InitWebViewAsync();

        _parentWatchTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
        _parentWatchTimer.Tick += (_, _) => CheckParentAlive();
        if (_parentPid > 0) _parentWatchTimer.Start();
    }

    private void CheckParentAlive()
    {
        if (_parentPid <= 0) return;
        try
        {
            var proc = Process.GetProcessById(_parentPid);
            if (proc.HasExited) Close();
        }
        catch
        {
            Close();
        }
    }

    private async Task InitWebViewAsync()
    {
        try
        {
            var userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "DSH-Doclib-Pet-WebView2");
            Directory.CreateDirectory(userDataDir);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;

            core.PermissionRequested += (_, e) =>
            {
                if (e.PermissionKind == CoreWebView2PermissionKind.Microphone ||
                    e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead)
                {
                    e.State = CoreWebView2PermissionState.Allow;
                }
            };

            core.WebMessageReceived += (_, e) =>
            {
                try
                {
                    var raw = e.TryGetWebMessageAsString();
                    if (string.IsNullOrWhiteSpace(raw)) return;
                    using var doc = JsonDocument.Parse(raw);
                    var root = doc.RootElement;
                    var type = root.TryGetProperty("type", out var t) ? t.GetString() : "";

                    Dispatcher.Invoke(async () =>
                    {
                        switch (type)
                        {
                            case "drag-delta":
                                var dx = root.TryGetProperty("dx", out var xEl) ? xEl.GetDouble() : 0;
                                var dy = root.TryGetProperty("dy", out var yEl) ? yEl.GetDouble() : 0;
                                Left += dx;
                                Top += dy;
                                break;
                            case "drag":
                                try { DragMove(); } catch { }
                                break;
                            case "resize":
                                var expand = root.TryGetProperty("expanded", out var ex) && ex.GetBoolean();
                                double targetW = expand ? ExpandedW : CompactW;
                                double targetH = expand ? ExpandedH : CompactH;
                                if (root.TryGetProperty("width", out var wEl) && wEl.TryGetDouble(out var customW) && customW >= 200 && customW <= 900)
                                    targetW = customW;
                                if (root.TryGetProperty("height", out var hEl) && hEl.TryGetDouble(out var customH) && customH >= 180 && customH <= 760)
                                    targetH = customH;
                                ApplyWindowSize(targetW, targetH);
                                break;
                            case "hide-briefly":
                                var ms = root.TryGetProperty("ms", out var m) ? m.GetInt32() : 400;
                                Hide();
                                await Task.Delay(Math.Clamp(ms, 150, 2000));
                                Show();
                                Topmost = true;
                                break;
                            case "close":
                                Close();
                                break;
                        }
                    });
                }
                catch { }
            };

            core.Navigate(_url);
        }
        catch (Exception ex)
        {
            MessageBox.Show("悬浮宠物 WebView2 初始化失败：" + ex.Message, "DSH 悬浮宠物");
            Close();
        }
    }

    private void ApplyWindowSize(double targetW, double targetH)
    {
        if (Math.Abs(Width - targetW) < 1 && Math.Abs(Height - targetH) < 1) return;

        var wa = SystemParameters.WorkArea;
        double oldRight = Left + Width;
        double oldBottom = Top + Height;

        Width = targetW;
        Height = targetH;

        double nextLeft = oldRight - Width;
        double nextTop = oldBottom - Height;

        if (nextLeft < wa.Left + 8) nextLeft = wa.Left + 8;
        if (nextLeft + Width > wa.Right - 8) nextLeft = wa.Right - Width - 8;
        if (nextTop < wa.Top + 8) nextTop = wa.Top + 8;
        if (nextTop + Height > wa.Bottom - 8) nextTop = wa.Bottom - Height - 8;

        Left = nextLeft;
        Top = nextTop;
    }
}
