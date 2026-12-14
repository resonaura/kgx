// SPDX-License-Identifier: Apache-2.0
using KazumiGX;

using var mizuDark = KgxTheme.Load("mizu", "dark");
using var aeroLight = KgxTheme.Load("aero", "light");
var accent = aeroLight.ColorRgba("accent");

const string spec =
    """{"kind":"bar","width":360,"height":200,"title":"C# Composition Chart","categories":["Mon","Tue","Wed"],"series":[{"name":"jobs","y":[30,54,48]}]}""";

using var chart = KgxChart.FromJson(spec, mizuDark);
var initialRgba = chart.ToRgba(1.0f);

using var win = KgxWindow.Open("""{"title":"C# Composition","width":680,"height":440}""", headless: true);
win.ApplyBatch("""
[
  ["createElement",1,"div"],
  ["setStyle",1,{"display":"flex","flexDirection":"column","gap":12,"padding":16}],
  ["createElement",2,"text"],
  ["setText",2,"Dashboard State: Active (mizu/dark)"],
  ["createElement",3,"img"],
  ["setStyle",3,{"width":360,"height":200}],
  ["appendChild",1,2],
  ["appendChild",1,3],
  ["setRoot",1]
]
""");
win.SetImageRgba(3, initialRgba);
win.Tick();

// Switch theme and update retained scene state cleanly via SafeHandle-managed resources.
using var themedChart = KgxChart.FromJson(spec, aeroLight);
win.SetImageRgba(3, themedChart.ToRgba(1.0f));
win.ApplyBatch("""[["setText",2,"Dashboard State: Active (aero/light)"]]""");
win.Tick();

var textSnapshot = win.GetTextJson();
if (!textSnapshot.Contains("aero/light"))
{
    throw new InvalidOperationException($"Unexpected C# text snapshot: {textSnapshot}");
}
Console.WriteLine($"C# composition verified (accent=#{accent.R:X2}{accent.G:X2}{accent.B:X2}): {textSnapshot}");
win.StopHeadless();
