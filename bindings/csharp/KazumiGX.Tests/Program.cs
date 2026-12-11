// SPDX-License-Identifier: Apache-2.0
using KazumiGX;

static void Assert(bool cond, string message)
{
    if (!cond) throw new InvalidOperationException($"Assertion failed: {message}");
}

Assert(KgxRuntime.AbiVersion == 1, "ABI version must be 1");
Assert(!string.IsNullOrEmpty(KgxRuntime.Version), "version must be non-empty");

using var theme = KgxTheme.Load("mizu", "dark");
var bg = theme.ColorRgba("background");
Assert(bg.R == 0 && bg.G == 0 && bg.B == 0, "mizu dark background must be black");
Assert(KgxTheme.ListJson().Contains("mizu-dark"), "catalog must list mizu-dark");

using var chart = KgxChart.FromJson(
    """{"kind":"line","width":360,"height":220,"title":"C# Mizu Chart","series":[{"name":"loss","y":[1.5,0.8,0.4,0.2]}]}""",
    theme);

var svg = chart.ToSvg();
Assert(svg.Contains("C# Mizu Chart"), "SVG must contain title");
var png = chart.ToPng(1.0f);
Assert(png.Length > 64 && png[0] == 0x89 && png[1] == (byte)'P', "PNG signature mismatch");
var pdf = chart.ToPdf();
Assert(pdf.Length > 64 && pdf[0] == (byte)'%' && pdf[1] == (byte)'P', "PDF signature mismatch");
var rgba = chart.ToRgba(1.0f);
Assert(rgba.Width == 360 && rgba.Height == 220 && rgba.Pixels.Length == 360 * 220 * 4, "RGBA size mismatch");

using var stream = KgxStream.Create("""{"capacity":16,"title":"C# Stream"}""", theme);
stream.Push(0, [1.0, 2.0, 3.0, 4.0]);
Assert(stream.Length(0) == 4, "stream length must be 4");
Assert(stream.ToSvg().Contains("C# Stream"), "stream SVG must contain title");

using var win = KgxWindow.Open("""{"title":"C# Window","width":640,"height":400}""", headless: true);
var sz = win.Size();
Assert(sz.Width == 640 && sz.Height == 400, "window size mismatch");
win.ApplyBatch("""[["createElement",1,"div"],["createElement",2,"text"],["setText",2,"Hello C#"],["createElement",3,"img"],["appendChild",1,2],["appendChild",1,3],["setRoot",1]]""");
win.SetImageRgba(3, rgba);
Assert(win.GetTextJson().Contains("Hello C#"), "window text mismatch");
Assert(win.Tick(), "headless window should tick true");
win.StopHeadless();
Assert(!win.Tick(), "stopped headless window should tick false");

bool threw = false;
try
{
    using var _ = KgxTheme.Load("does-not-exist");
}
catch (KgxException)
{
    threw = true;
}
Assert(threw, "unknown theme must throw KgxException");

Console.WriteLine($"KazumiGX C# tests passed (abi v{KgxRuntime.AbiVersion}, v{KgxRuntime.Version})");
