using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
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

        var app = new System.Windows.Application();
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
            var userDataDir = System.IO.Path.Combine(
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
                            var dir = System.IO.Path.GetDirectoryName(_outPath);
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

public sealed class SnipOverlayWindow : Window
{
    private readonly Bitmap _fullBitmap;
    private readonly System.Windows.Shapes.Path _maskPath;
    private readonly RectangleGeometry _fullGeom;
    private readonly RectangleGeometry _holeGeom;
    private readonly System.Windows.Shapes.Rectangle _selRect;
    private readonly Border _sizeBadge;
    private readonly TextBlock _sizeText;

    private bool _dragging = false;
    private System.Windows.Point _startPt;

    public byte[]? CroppedPngBytes { get; private set; }
    public int CroppedWidth { get; private set; }
    public int CroppedHeight { get; private set; }

    public SnipOverlayWindow(Bitmap fullBitmap)
    {
        _fullBitmap = fullBitmap;

        Title = "DSH 框选截图";
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        ShowInTaskbar = false;
        Topmost = true;
        AllowsTransparency = false;
        Cursor = System.Windows.Input.Cursors.Cross;

        Left = SystemParameters.VirtualScreenLeft;
        Top = SystemParameters.VirtualScreenTop;
        Width = SystemParameters.VirtualScreenWidth;
        Height = SystemParameters.VirtualScreenHeight;

        var root = new Canvas
        {
            Width = Width,
            Height = Height,
            ClipToBounds = true,
        };

        var bgImage = new System.Windows.Controls.Image
        {
            Source = ToBitmapSource(fullBitmap),
            Width = Width,
            Height = Height,
            Stretch = Stretch.Fill,
            IsHitTestVisible = false,
        };
        root.Children.Add(bgImage);

        _fullGeom = new RectangleGeometry(new Rect(0, 0, Width, Height));
        _holeGeom = new RectangleGeometry(new Rect(0, 0, 0, 0));
        _maskPath = new System.Windows.Shapes.Path
        {
            Fill = new SolidColorBrush(System.Windows.Media.Color.FromArgb(115, 0, 0, 0)),
            Data = new CombinedGeometry(GeometryCombineMode.Exclude, _fullGeom, _holeGeom),
            IsHitTestVisible = false,
        };
        root.Children.Add(_maskPath);

        _selRect = new System.Windows.Shapes.Rectangle
        {
            Stroke = new SolidColorBrush(System.Windows.Media.Color.FromRgb(106, 167, 255)),
            StrokeThickness = 1.5,
            Fill = System.Windows.Media.Brushes.Transparent,
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        root.Children.Add(_selRect);

        _sizeText = new TextBlock
        {
            Foreground = System.Windows.Media.Brushes.White,
            FontSize = 11.5,
            FontFamily = new System.Windows.Media.FontFamily("Microsoft YaHei UI, Segoe UI"),
            FontWeight = FontWeights.SemiBold,
        };
        _sizeBadge = new Border
        {
            Background = new SolidColorBrush(System.Windows.Media.Color.FromArgb(224, 18, 22, 30)),
            BorderBrush = new SolidColorBrush(System.Windows.Media.Color.FromArgb(90, 255, 255, 255)),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(7, 2, 7, 2),
            Child = _sizeText,
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        root.Children.Add(_sizeBadge);

        var hintBadge = new Border
        {
            Background = new SolidColorBrush(System.Windows.Media.Color.FromArgb(220, 18, 22, 30)),
            BorderBrush = new SolidColorBrush(System.Windows.Media.Color.FromArgb(75, 255, 255, 255)),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(999),
            Padding = new Thickness(14, 5, 14, 5),
            IsHitTestVisible = false,
            Child = new TextBlock
            {
                Text = "拖动框选截图区域 · 松开完成 · 右键或 ESC 取消",
                Foreground = System.Windows.Media.Brushes.White,
                FontSize = 12,
                FontFamily = new System.Windows.Media.FontFamily("Microsoft YaHei UI, Segoe UI"),
            },
        };
        Canvas.SetTop(hintBadge, 18);
        Canvas.SetLeft(hintBadge, Math.Max(16, (SystemParameters.PrimaryScreenWidth - 310) / 2 - Left));
        root.Children.Add(hintBadge);

        Content = root;

        Loaded += (_, _) =>
        {
            Activate();
            Focus();
        };

        KeyDown += (_, e) =>
        {
            if (e.Key == Key.Escape)
            {
                DialogResult = false;
                Close();
            }
        };

        MouseRightButtonDown += (_, _) =>
        {
            DialogResult = false;
            Close();
        };

        MouseLeftButtonDown += (_, e) =>
        {
            _dragging = true;
            _startPt = e.GetPosition(root);
            CaptureMouse();
            UpdateSelection(_startPt, _startPt);
        };

        MouseMove += (_, e) =>
        {
            if (!_dragging) return;
            UpdateSelection(_startPt, e.GetPosition(root));
        };

        MouseLeftButtonUp += (_, e) =>
        {
            if (!_dragging) return;
            _dragging = false;
            ReleaseMouseCapture();

            var endPt = e.GetPosition(root);
            double x = Math.Min(_startPt.X, endPt.X);
            double y = Math.Min(_startPt.Y, endPt.Y);
            double w = Math.Abs(endPt.X - _startPt.X);
            double h = Math.Abs(endPt.Y - _startPt.Y);

            if (w < 6 || h < 6)
            {
                DialogResult = false;
                Close();
                return;
            }

            double scaleX = _fullBitmap.Width / Math.Max(1.0, ActualWidth);
            double scaleY = _fullBitmap.Height / Math.Max(1.0, ActualHeight);
            int px = Math.Clamp((int)Math.Round(x * scaleX), 0, _fullBitmap.Width - 1);
            int py = Math.Clamp((int)Math.Round(y * scaleY), 0, _fullBitmap.Height - 1);
            int pw = Math.Clamp((int)Math.Round(w * scaleX), 1, _fullBitmap.Width - px);
            int ph = Math.Clamp((int)Math.Round(h * scaleY), 1, _fullBitmap.Height - py);

            try
            {
                using var crop = new Bitmap(pw, ph, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(crop))
                {
                    g.DrawImage(_fullBitmap, new System.Drawing.Rectangle(0, 0, pw, ph),
                        new System.Drawing.Rectangle(px, py, pw, ph), GraphicsUnit.Pixel);
                }
                using var ms = new MemoryStream();
                crop.Save(ms, ImageFormat.Png);
                CroppedPngBytes = ms.ToArray();
                CroppedWidth = pw;
                CroppedHeight = ph;
                DialogResult = true;
            }
            catch
            {
                DialogResult = false;
            }
            Close();
        };
    }

    private void UpdateSelection(System.Windows.Point a, System.Windows.Point b)
    {
        double x = Math.Min(a.X, b.X);
        double y = Math.Min(a.Y, b.Y);
        double w = Math.Abs(b.X - a.X);
        double h = Math.Abs(b.Y - a.Y);

        _holeGeom.Rect = new Rect(x, y, w, h);
        _maskPath.Data = new CombinedGeometry(GeometryCombineMode.Exclude, _fullGeom, _holeGeom);

        if (w >= 2 && h >= 2)
        {
            Canvas.SetLeft(_selRect, x);
            Canvas.SetTop(_selRect, y);
            _selRect.Width = w;
            _selRect.Height = h;
            _selRect.Visibility = Visibility.Visible;

            double scaleX = _fullBitmap.Width / Math.Max(1.0, ActualWidth);
            double scaleY = _fullBitmap.Height / Math.Max(1.0, ActualHeight);
            int pw = Math.Max(1, (int)Math.Round(w * scaleX));
            int ph = Math.Max(1, (int)Math.Round(h * scaleY));
            _sizeText.Text = $"{pw} × {ph}";
            Canvas.SetLeft(_sizeBadge, Math.Clamp(x, 8, Math.Max(8, ActualWidth - 100)));
            Canvas.SetTop(_sizeBadge, y >= 30 ? y - 26 : y + 6);
            _sizeBadge.Visibility = Visibility.Visible;
        }
        else
        {
            _selRect.Visibility = Visibility.Collapsed;
            _sizeBadge.Visibility = Visibility.Collapsed;
        }
    }

    private static BitmapSource ToBitmapSource(Bitmap bmp)
    {
        using var ms = new MemoryStream();
        bmp.Save(ms, ImageFormat.Bmp);
        ms.Position = 0;
        var bi = new BitmapImage();
        bi.BeginInit();
        bi.CacheOption = BitmapCacheOption.OnLoad;
        bi.StreamSource = ms;
        bi.EndInit();
        bi.Freeze();
        return bi;
    }
}

public sealed class PetWindow : Window
{
    private const int WM_HOTKEY = 0x0312;
    private const uint MOD_ALT = 0x0001;
    private const uint MOD_CONTROL = 0x0002;
    private const uint MOD_SHIFT = 0x0004;
    private const uint MOD_WIN = 0x0008;
    private const uint MOD_NOREPEAT = 0x4000;
    private const int HOTKEY_ID_SNIP = 9001;
    private const int HOTKEY_ID_VOICE = 9002;
    private const int HOTKEY_ID_FULL = 9003;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    private readonly string _url;
    private readonly int _parentPid;
    private readonly WebView2 _webView;
    private readonly DispatcherTimer _parentWatchTimer;
    private HwndSource? _hwndSource;
    private bool _capturing = false;
    private string _snipCombo = "Alt+S";
    private string _voiceCombo = "Alt+V";
    private string _fullCombo = "Alt+Shift+S";
    private bool _snipHotkeyOk = true;
    private bool _voiceHotkeyOk = true;
    private bool _fullHotkeyOk = true;

    private const double CompactW = 200;
    private const double CompactH = 218;
    private const double ExpandedW = 688;
    private const double ExpandedH = 540;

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

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        var helper = new WindowInteropHelper(this);
        _hwndSource = HwndSource.FromHwnd(helper.Handle);
        if (_hwndSource != null)
        {
            _hwndSource.AddHook(WndProc);
            ApplyHotkeys(_snipCombo, _voiceCombo, _fullCombo, notifyUi: false);
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        try
        {
            var helper = new WindowInteropHelper(this);
            if (helper.Handle != IntPtr.Zero)
            {
                UnregisterHotKey(helper.Handle, HOTKEY_ID_SNIP);
                UnregisterHotKey(helper.Handle, HOTKEY_ID_VOICE);
                UnregisterHotKey(helper.Handle, HOTKEY_ID_FULL);
            }
            _hwndSource?.RemoveHook(WndProc);
        }
        catch { }
        base.OnClosed(e);
    }

    private static bool TryParseHotkey(string? combo, out uint mods, out uint vk)
    {
        mods = 0;
        vk = 0;
        if (string.IsNullOrWhiteSpace(combo)) return false;

        var parts = combo.Split('+', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0) return false;

        string? keyPart = null;
        foreach (var raw in parts)
        {
            var t = raw.Trim().ToUpperInvariant();
            if (t == "CTRL" || t == "CONTROL") mods |= MOD_CONTROL;
            else if (t == "ALT") mods |= MOD_ALT;
            else if (t == "SHIFT") mods |= MOD_SHIFT;
            else if (t == "WIN" || t == "META" || t == "SUPER" || t == "CMD") mods |= MOD_WIN;
            else keyPart = t;
        }
        if (string.IsNullOrEmpty(keyPart)) return false;

        bool isFuncKey = false;
        if (keyPart.Length == 1 && keyPart[0] >= 'A' && keyPart[0] <= 'Z')
        {
            vk = (uint)keyPart[0];
        }
        else if (keyPart.Length == 1 && keyPart[0] >= '0' && keyPart[0] <= '9')
        {
            vk = (uint)keyPart[0];
        }
        else if (keyPart.StartsWith("F") && int.TryParse(keyPart.Substring(1), out int fNum) && fNum >= 1 && fNum <= 12)
        {
            vk = (uint)(0x6F + fNum);
            isFuncKey = true;
        }
        else
        {
            vk = keyPart switch
            {
                "SPACE" => 0x20,
                "TAB" => 0x09,
                "INSERT" or "INS" => 0x2D,
                "DELETE" or "DEL" => 0x2E,
                "HOME" => 0x24,
                "END" => 0x23,
                "PAGEUP" or "PGUP" => 0x21,
                "PAGEDOWN" or "PGDN" => 0x22,
                "UP" or "ARROWUP" => 0x26,
                "DOWN" or "ARROWDOWN" => 0x28,
                "LEFT" or "ARROWLEFT" => 0x25,
                "RIGHT" or "ARROWRIGHT" => 0x27,
                "`" or "~" or "BACKQUOTE" => 0xC0,
                "-" or "MINUS" => 0xBD,
                "=" or "EQUAL" => 0xBB,
                "[" or "BRACKETLEFT" => 0xDB,
                "]" or "BRACKETRIGHT" => 0xDD,
                ";" or "SEMICOLON" => 0xBA,
                "'" or "QUOTE" => 0xDE,
                "," or "COMMA" => 0xBC,
                "." or "PERIOD" => 0xBE,
                "/" or "SLASH" => 0xBF,
                "\\" or "BACKSLASH" => 0xDC,
                _ => 0,
            };
        }

        if (vk == 0) return false;
        if (mods == 0 && !isFuncKey) return false;
        mods |= MOD_NOREPEAT;
        return true;
    }

    private void ApplyHotkeys(string? snip, string? voice, string? full, bool notifyUi)
    {
        _snipCombo = (snip ?? "").Trim();
        _voiceCombo = (voice ?? "").Trim();
        _fullCombo = (full ?? "").Trim();

        var helper = new WindowInteropHelper(this);
        var hwnd = helper.Handle;
        if (hwnd != IntPtr.Zero)
        {
            try { UnregisterHotKey(hwnd, HOTKEY_ID_SNIP); } catch { }
            try { UnregisterHotKey(hwnd, HOTKEY_ID_VOICE); } catch { }
            try { UnregisterHotKey(hwnd, HOTKEY_ID_FULL); } catch { }

            _snipHotkeyOk = string.IsNullOrEmpty(_snipCombo)
                || (TryParseHotkey(_snipCombo, out var m1, out var k1) && RegisterHotKey(hwnd, HOTKEY_ID_SNIP, m1, k1));
            _voiceHotkeyOk = string.IsNullOrEmpty(_voiceCombo)
                || (TryParseHotkey(_voiceCombo, out var m2, out var k2) && RegisterHotKey(hwnd, HOTKEY_ID_VOICE, m2, k2));
            _fullHotkeyOk = string.IsNullOrEmpty(_fullCombo)
                || (TryParseHotkey(_fullCombo, out var m3, out var k3) && RegisterHotKey(hwnd, HOTKEY_ID_FULL, m3, k3));
        }

        if (notifyUi)
        {
            PostWebMessage(new
            {
                type = "hotkey-status",
                snipOk = _snipHotkeyOk,
                voiceOk = _voiceHotkeyOk,
                fullOk = _fullHotkeyOk,
                hotkeys = new { snip = _snipCombo, voice = _voiceCombo, full = _fullCombo },
            });
        }
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WM_HOTKEY)
        {
            int id = wParam.ToInt32();
            if (id == HOTKEY_ID_SNIP)
            {
                handled = true;
                Dispatcher.BeginInvoke(() => _ = CaptureRegionAsync(openChat: true));
            }
            else if (id == HOTKEY_ID_VOICE)
            {
                handled = true;
                Dispatcher.BeginInvoke(() => PostWebMessage(new { type = "hotkey", action = "voice" }));
            }
            else if (id == HOTKEY_ID_FULL)
            {
                handled = true;
                Dispatcher.BeginInvoke(() => _ = CaptureFullScreenAsync(openChat: true));
            }
        }
        return IntPtr.Zero;
    }

    private void PostWebMessage(object payload)
    {
        try
        {
            if (_webView.CoreWebView2 != null)
            {
                _webView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
            }
        }
        catch { }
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

    private async Task CaptureFullScreenAsync(bool openChat)
    {
        if (_capturing) return;
        _capturing = true;
        try
        {
            Hide();
            await Task.Delay(170);

            var bounds = System.Windows.Forms.Screen.FromPoint(System.Windows.Forms.Cursor.Position).Bounds;
            byte[] pngBytes;
            using (var bmp = new Bitmap(bounds.Width, bounds.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(bmp))
                {
                    g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);
                }
                using var ms = new MemoryStream();
                bmp.Save(ms, ImageFormat.Png);
                pngBytes = ms.ToArray();
            }

            Show();
            Topmost = true;
            Activate();

            PostWebMessage(new
            {
                type = "capture-result",
                mode = "full",
                openChat,
                width = bounds.Width,
                height = bounds.Height,
                dataUrl = "data:image/png;base64," + Convert.ToBase64String(pngBytes),
            });
        }
        catch (Exception ex)
        {
            Show();
            Topmost = true;
            PostWebMessage(new { type = "capture-error", message = ex.Message });
        }
        finally
        {
            _capturing = false;
        }
    }

    private async Task CaptureRegionAsync(bool openChat)
    {
        if (_capturing) return;
        _capturing = true;
        try
        {
            Hide();
            await Task.Delay(170);

            var vs = System.Windows.Forms.SystemInformation.VirtualScreen;
            using var fullBmp = new Bitmap(vs.Width, vs.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(fullBmp))
            {
                g.CopyFromScreen(vs.Left, vs.Top, 0, 0, vs.Size, CopyPixelOperation.SourceCopy);
            }

            var snipWin = new SnipOverlayWindow(fullBmp);
            bool? ok = snipWin.ShowDialog();

            Show();
            Topmost = true;
            Activate();

            if (ok == true && snipWin.CroppedPngBytes != null && snipWin.CroppedPngBytes.Length > 0)
            {
                PostWebMessage(new
                {
                    type = "capture-result",
                    mode = "region",
                    openChat,
                    width = snipWin.CroppedWidth,
                    height = snipWin.CroppedHeight,
                    dataUrl = "data:image/png;base64," + Convert.ToBase64String(snipWin.CroppedPngBytes),
                });
            }
            else
            {
                PostWebMessage(new { type = "capture-cancelled" });
            }
        }
        catch (Exception ex)
        {
            Show();
            Topmost = true;
            PostWebMessage(new { type = "capture-error", message = ex.Message });
        }
        finally
        {
            _capturing = false;
        }
    }

    private async Task InitWebViewAsync()
    {
        try
        {
            var userDataDir = System.IO.Path.Combine(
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
                                if (root.TryGetProperty("width", out var wEl) && wEl.TryGetDouble(out var customW) && customW >= 160 && customW <= 900)
                                    targetW = customW;
                                if (root.TryGetProperty("height", out var hEl) && hEl.TryGetDouble(out var customH) && customH >= 150 && customH <= 760)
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
                            case "capture-full":
                                var ocFull = root.TryGetProperty("openChat", out var ocf) && ocf.GetBoolean();
                                await CaptureFullScreenAsync(ocFull);
                                break;
                            case "capture-region":
                                var ocReg = root.TryGetProperty("openChat", out var ocr) && ocr.GetBoolean();
                                await CaptureRegionAsync(ocReg);
                                break;
                            case "set-hotkeys":
                                var nextSnip = root.TryGetProperty("snip", out var sEl) ? (sEl.GetString() ?? "") : _snipCombo;
                                var nextVoice = root.TryGetProperty("voice", out var vEl) ? (vEl.GetString() ?? "") : _voiceCombo;
                                var nextFull = root.TryGetProperty("full", out var fEl) ? (fEl.GetString() ?? "") : _fullCombo;
                                ApplyHotkeys(nextSnip, nextVoice, nextFull, notifyUi: true);
                                break;
                            case "activate":
                                Show();
                                Topmost = true;
                                Activate();
                                break;
                            case "close":
                                Close();
                                break;
                        }
                    });
                }
                catch { }
            };

            core.NavigationCompleted += (_, _) =>
            {
                PostWebMessage(new
                {
                    type = "hotkey-status",
                    snipOk = _snipHotkeyOk,
                    voiceOk = _voiceHotkeyOk,
                    fullOk = _fullHotkeyOk,
                    hotkeys = new { snip = _snipCombo, voice = _voiceCombo, full = _fullCombo },
                });
            };

            core.Navigate(_url);
        }
        catch (Exception ex)
        {
            System.Windows.MessageBox.Show("悬浮宠物 WebView2 初始化失败：" + ex.Message, "DSH 悬浮宠物");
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
