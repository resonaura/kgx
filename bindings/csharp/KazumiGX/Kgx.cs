// SPDX-License-Identifier: Apache-2.0
using System.Runtime.InteropServices;

namespace KazumiGX;

public sealed class KgxException : Exception
{
    public KgxException(string message) : base(message) { }
}

public readonly record struct ColorRgba(byte R, byte G, byte B, double A);

public readonly record struct RgbaImage(uint Width, uint Height, byte[] Pixels);

public readonly record struct WindowSize(double Width, double Height);

public static class KgxRuntime
{
    public static uint AbiVersion => NativeMethods.kgx_abi_version();

    public static string Version =>
        Marshal.PtrToStringUTF8(NativeMethods.kgx_version_string()) ?? "unknown";
}

public sealed class KgxTheme : SafeHandle
{
    private KgxTheme(nint handle) : base(nint.Zero, ownsHandle: true)
    {
        SetHandle(handle);
    }

    public override bool IsInvalid => handle == nint.Zero;

    protected override bool ReleaseHandle()
    {
        NativeMethods.kgx_theme_free(handle);
        return true;
    }

    public static string ListJson() =>
        NativeMethods.TakeString(NativeMethods.kgx_theme_list_json(), "failed to list themes");

    public static KgxTheme Load(string name = "mizu", string? appearance = null)
    {
        var ptr = NativeMethods.kgx_theme_load(name, appearance);
        if (ptr == nint.Zero) throw new KgxException(NativeMethods.LastErrorOr("failed to load theme"));
        return new KgxTheme(ptr);
    }

    public static KgxTheme FromJson(string json)
    {
        var ptr = NativeMethods.kgx_theme_from_json(json);
        if (ptr == nint.Zero) throw new KgxException(NativeMethods.LastErrorOr("failed to parse theme JSON"));
        return new KgxTheme(ptr);
    }

    public string ToJson() =>
        NativeMethods.TakeString(NativeMethods.kgx_theme_to_json(handle), "failed to serialize theme");

    public ColorRgba ColorRgba(string token)
    {
        NativeMethods.Check(
            NativeMethods.kgx_theme_color_rgba(handle, token, out var r, out var g, out var b, out var a),
            $"failed to resolve color token '{token}'");
        return new ColorRgba(r, g, b, a);
    }

    internal nint RawHandle => handle;
}

public sealed class KgxChart : SafeHandle
{
    private KgxChart(nint handle) : base(nint.Zero, ownsHandle: true)
    {
        SetHandle(handle);
    }

    public override bool IsInvalid => handle == nint.Zero;

    protected override bool ReleaseHandle()
    {
        NativeMethods.kgx_chart_free(handle);
        return true;
    }

    public static KgxChart FromJson(string specJson, KgxTheme? theme = null)
    {
        var ptr = NativeMethods.kgx_chart_from_json(specJson, theme?.RawHandle ?? nint.Zero);
        if (ptr == nint.Zero) throw new KgxException(NativeMethods.LastErrorOr("failed to build chart"));
        return new KgxChart(ptr);
    }

    public string ToSvg() =>
        NativeMethods.TakeString(NativeMethods.kgx_chart_render_svg(handle), "failed to render SVG");

    public byte[] ToPng(float scale = 2.0f) =>
        NativeMethods.TakeBytes(NativeMethods.kgx_chart_render_png(handle, scale), "failed to render PNG");

    public RgbaImage ToRgba(float scale = 2.0f) =>
        NativeMethods.TakeRgba(NativeMethods.kgx_chart_render_rgba(handle, scale), "failed to render RGBA");

    public byte[] ToPdf() =>
        NativeMethods.TakeBytes(NativeMethods.kgx_chart_render_pdf(handle), "failed to render PDF");
}

public sealed class KgxStream : SafeHandle
{
    private KgxStream(nint handle) : base(nint.Zero, ownsHandle: true)
    {
        SetHandle(handle);
    }

    public override bool IsInvalid => handle == nint.Zero;

    protected override bool ReleaseHandle()
    {
        NativeMethods.kgx_stream_free(handle);
        return true;
    }

    public static KgxStream Create(string? configJson = null, KgxTheme? theme = null)
    {
        var ptr = NativeMethods.kgx_stream_new(configJson, theme?.RawHandle ?? nint.Zero);
        if (ptr == nint.Zero) throw new KgxException(NativeMethods.LastErrorOr("failed to create stream"));
        return new KgxStream(ptr);
    }

    public void Push(int seriesIdx, double[] ys, double[]? xs = null)
    {
        if (xs is not null && xs.Length != ys.Length)
        {
            throw new ArgumentException("xs and ys must have identical length");
        }
        NativeMethods.Check(
            NativeMethods.kgx_stream_push(handle, (nuint)seriesIdx, xs, ys, (nuint)ys.Length),
            "failed to push stream values");
    }

    public int Length(int seriesIdx = 0) =>
        checked((int)NativeMethods.kgx_stream_len(handle, (nuint)seriesIdx));

    public void Clear() =>
        NativeMethods.Check(NativeMethods.kgx_stream_clear(handle), "failed to clear stream");

    public string ToSvg() =>
        NativeMethods.TakeString(NativeMethods.kgx_stream_render_svg(handle), "failed to render stream SVG");

    public byte[] ToPng(float scale = 2.0f) =>
        NativeMethods.TakeBytes(NativeMethods.kgx_stream_render_png(handle, scale), "failed to render stream PNG");

    public RgbaImage ToRgba(float scale = 2.0f) =>
        NativeMethods.TakeRgba(NativeMethods.kgx_stream_render_rgba(handle, scale), "failed to render stream RGBA");

    public byte[] ToPdf() =>
        NativeMethods.TakeBytes(NativeMethods.kgx_stream_render_pdf(handle), "failed to render stream PDF");
}

public sealed class KgxWindow : SafeHandle
{
    private KgxWindow(nint handle) : base(nint.Zero, ownsHandle: true)
    {
        SetHandle(handle);
    }

    public override bool IsInvalid => handle == nint.Zero;

    protected override bool ReleaseHandle()
    {
        NativeMethods.kgx_window_free(handle);
        return true;
    }

    public static KgxWindow Open(string? optionsJson = null, bool headless = false)
    {
        var ptr = NativeMethods.kgx_window_new(optionsJson, headless);
        if (ptr == nint.Zero) throw new KgxException(NativeMethods.LastErrorOr("failed to open window"));
        return new KgxWindow(ptr);
    }

    public void ApplyBatch(string batchJson) =>
        NativeMethods.Check(NativeMethods.kgx_window_apply_batch(handle, batchJson), "failed to apply batch");

    public void SetImageRgba(ulong elementId, RgbaImage image) =>
        NativeMethods.Check(
            NativeMethods.kgx_window_set_image_rgba(
                handle, elementId, image.Width, image.Height, image.Pixels, (nuint)image.Pixels.Length),
            "failed to upload RGBA image");

    public string ListFontsJson() =>
        NativeMethods.TakeString(NativeMethods.kgx_window_list_fonts_json(handle), "failed to list fonts");

    public string GetTextJson() =>
        NativeMethods.TakeString(NativeMethods.kgx_window_get_text_json(handle), "failed to read window text");

    public bool Tick()
    {
        var rc = NativeMethods.kgx_window_tick(handle);
        if (rc < 0) throw new KgxException(NativeMethods.LastErrorOr("window tick failed"));
        return rc != 0;
    }

    public WindowSize Size()
    {
        NativeMethods.Check(NativeMethods.kgx_window_get_size(handle, out var w, out var h), "failed to read size");
        return new WindowSize(w, h);
    }

    public void SetTitle(string title) =>
        NativeMethods.Check(NativeMethods.kgx_window_set_title(handle, title), "failed to set title");

    public void StopHeadless() => NativeMethods.kgx_window_stop_headless(handle);
}
