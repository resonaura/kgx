// SPDX-License-Identifier: Apache-2.0
using System.Reflection;
using System.Runtime.InteropServices;

namespace KazumiGX;

[StructLayout(LayoutKind.Sequential)]
internal struct KgxBytes
{
    public nint Data;
    public nuint Len;
}

[StructLayout(LayoutKind.Sequential)]
internal struct KgxRgba
{
    public nint Data;
    public nuint Len;
    public uint Width;
    public uint Height;
}

internal static class NativeMethods
{
    private const string LibName = "kgx_c";
    private static int _resolverRegistered;

    static NativeMethods()
    {
        EnsureResolver();
    }

    internal static void EnsureResolver()
    {
        if (Interlocked.Exchange(ref _resolverRegistered, 1) != 0) return;
        NativeLibrary.SetDllImportResolver(typeof(NativeMethods).Assembly, ResolveLibrary);
    }

    private static nint ResolveLibrary(string libraryName, Assembly assembly, DllImportSearchPath? searchPath)
    {
        if (libraryName != LibName) return nint.Zero;

        var explicitPath = Environment.GetEnvironmentVariable("KGX_LIB_PATH");
        if (!string.IsNullOrWhiteSpace(explicitPath) && NativeLibrary.TryLoad(explicitPath, out var explicitHandle))
        {
            return explicitHandle;
        }

        string fileName = OperatingSystem.IsMacOS() ? "libkgx_c.dylib"
            : OperatingSystem.IsWindows() ? "kgx_c.dll"
            : "libkgx_c.so";

        if (!string.IsNullOrWhiteSpace(explicitPath))
        {
            var joined = Path.Combine(explicitPath, fileName);
            if (NativeLibrary.TryLoad(joined, out var dirHandle)) return dirHandle;
        }

        if (NativeLibrary.TryLoad(libraryName, assembly, searchPath, out var defaultHandle))
        {
            return defaultHandle;
        }

        return nint.Zero;
    }

    internal const int KgxOk = 0;

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern uint kgx_abi_version();

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_version_string();

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_last_error();

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_string_free(nint ptr);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_bytes_free(KgxBytes bytes);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_rgba_free(KgxRgba rgba);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_theme_list_json();

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_theme_load(
        [MarshalAs(UnmanagedType.LPUTF8Str)] string? name,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string? appearance);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_theme_from_json([MarshalAs(UnmanagedType.LPUTF8Str)] string json);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_theme_to_json(nint theme);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_theme_color_rgba(
        nint theme,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string token,
        out byte r,
        out byte g,
        out byte b,
        out double a);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_theme_free(nint theme);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_chart_from_json(
        [MarshalAs(UnmanagedType.LPUTF8Str)] string specJson,
        nint theme);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_chart_render_svg(nint chart);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxBytes kgx_chart_render_png(nint chart, float scale);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxRgba kgx_chart_render_rgba(nint chart, float scale);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxBytes kgx_chart_render_pdf(nint chart);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_chart_free(nint chart);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_stream_new(
        [MarshalAs(UnmanagedType.LPUTF8Str)] string? configJson,
        nint theme);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_stream_push(
        nint stream,
        nuint seriesIdx,
        double[]? xs,
        double[] ys,
        nuint len);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nuint kgx_stream_len(nint stream, nuint seriesIdx);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_stream_clear(nint stream);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_stream_render_svg(nint stream);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxBytes kgx_stream_render_png(nint stream, float scale);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxRgba kgx_stream_render_rgba(nint stream, float scale);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern KgxBytes kgx_stream_render_pdf(nint stream);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_stream_free(nint stream);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_window_new(
        [MarshalAs(UnmanagedType.LPUTF8Str)] string? optionsJson,
        [MarshalAs(UnmanagedType.I1)] bool headless);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_window_apply_batch(
        nint win,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string batchJson);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_window_set_image_rgba(
        nint win,
        ulong elementId,
        uint width,
        uint height,
        byte[] rgba,
        nuint len);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_window_list_fonts_json(nint win);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern nint kgx_window_get_text_json(nint win);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_window_tick(nint win);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_window_get_size(nint win, out double width, out double height);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern int kgx_window_set_title(
        nint win,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string title);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_window_stop_headless(nint win);

    [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
    internal static extern void kgx_window_free(nint win);

    internal static string LastErrorOr(string fallback)
    {
        var ptr = kgx_last_error();
        if (ptr == nint.Zero) return fallback;
        return Marshal.PtrToStringUTF8(ptr) ?? fallback;
    }

    internal static string TakeString(nint ptr, string fallback)
    {
        if (ptr == nint.Zero) throw new KgxException(LastErrorOr(fallback));
        try
        {
            return Marshal.PtrToStringUTF8(ptr) ?? string.Empty;
        }
        finally
        {
            kgx_string_free(ptr);
        }
    }

    internal static byte[] TakeBytes(KgxBytes buf, string fallback)
    {
        if (buf.Data == nint.Zero || buf.Len == 0)
        {
            kgx_bytes_free(buf);
            throw new KgxException(LastErrorOr(fallback));
        }
        try
        {
            var result = new byte[checked((int)buf.Len)];
            Marshal.Copy(buf.Data, result, 0, result.Length);
            return result;
        }
        finally
        {
            kgx_bytes_free(buf);
        }
    }

    internal static RgbaImage TakeRgba(KgxRgba img, string fallback)
    {
        if (img.Data == nint.Zero || img.Len == 0)
        {
            kgx_rgba_free(img);
            throw new KgxException(LastErrorOr(fallback));
        }
        try
        {
            var pixels = new byte[checked((int)img.Len)];
            Marshal.Copy(img.Data, pixels, 0, pixels.Length);
            return new RgbaImage(img.Width, img.Height, pixels);
        }
        finally
        {
            kgx_rgba_free(img);
        }
    }

    internal static void Check(int status, string fallback)
    {
        if (status != KgxOk) throw new KgxException(LastErrorOr(fallback));
    }
}
