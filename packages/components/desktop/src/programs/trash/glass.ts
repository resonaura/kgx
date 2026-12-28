/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IconGlassShape } from '@kgx/shell';
import { TRASH_GLASS_MASK_SVG } from './assets.js';

/**
 * Analytical Liquid Glass shader clipped to the exact outer silhouette of `can.svg`
 * framed in 1024x1024 icon space (symmetric around x = 512, y in [51.22, 972.80],
 * matching `UNIFIED_ICON_SQUIRCLE_PATH`'s 0.9 tile height pixel-for-pixel).
 *
 * Uses the same Hermite bevel refraction, 8-Rooks subpixel supersampling, chromatic dispersion,
 * saturation, and tint compositing as `haus.liquid-glass.v1` so Trash shares identical glass
 * optics with neighboring Dock app icons while matching its exact tapered contour pixel-for-pixel.
 */
export const TRASH_GLASS_WGSL = `
fn yuzu_seg_scan(q: vec2<f32>, a: vec2<f32>, b: vec2<f32>, state: vec2<f32>) -> vec2<f32> {
    var d2 = state.x;
    var parity = state.y;
    let pa = q - a;
    let ba = b - a;
    let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    let diff = pa - ba * h;
    d2 = min(d2, dot(diff, diff));
    if (a.y <= q.y && b.y > q.y) || (b.y <= q.y && a.y > q.y) {
        let x_int = a.x + (b.x - a.x) * (q.y - a.y) / (b.y - a.y);
        if q.x < x_int {
            parity = 1.0 - parity;
        }
    }
    return vec2<f32>(d2, parity);
}

fn yuzu_cubic_point(
    p0: vec2<f32>,
    p1: vec2<f32>,
    p2: vec2<f32>,
    p3: vec2<f32>,
    t: f32,
) -> vec2<f32> {
    let u = 1.0 - t;
    let uu = u * u;
    let tt = t * t;
    return p0 * (uu * u)
        + p1 * (3.0 * uu * t)
        + p2 * (3.0 * u * tt)
        + p3 * (tt * t);
}

fn yuzu_cubic_scan(
    q: vec2<f32>,
    p0: vec2<f32>,
    p1: vec2<f32>,
    p2: vec2<f32>,
    p3: vec2<f32>,
    steps: i32,
    state: vec2<f32>,
) -> vec2<f32> {
    var acc = state;
    var prev = p0;
    let inv = 1.0 / f32(steps);
    for (var i: i32 = 1; i <= steps; i = i + 1) {
        let cur = yuzu_cubic_point(p0, p1, p2, p3, f32(i) * inv);
        acc = yuzu_seg_scan(q, prev, cur, acc);
        prev = cur;
    }
    return acc;
}

fn yuzu_trash_sdf(q: vec2<f32>) -> f32 {
    var s = vec2<f32>(1e12, 0.0);
    // Exact right-half outer contour of can.svg in 1024x1024 icon space (y in [51.22, 972.80], monotone in y).
    s = yuzu_seg_scan(q, vec2<f32>(0.0, 51.22), vec2<f32>(293.44, 51.22), s);
    s = yuzu_cubic_scan(
        q,
        vec2<f32>(293.44, 51.22),
        vec2<f32>(344.91, 51.22),
        vec2<f32>(393.16, 73.37),
        vec2<f32>(410.72, 118.72),
        6,
        s,
    );
    s = yuzu_seg_scan(q, vec2<f32>(410.72, 118.72), vec2<f32>(438.82, 193.69), s);
    s = yuzu_cubic_scan(
        q,
        vec2<f32>(438.82, 193.69),
        vec2<f32>(442.62, 204.79),
        vec2<f32>(442.9, 214.95),
        vec2<f32>(440.32, 224.02),
        4,
        s,
    );
    s = yuzu_seg_scan(q, vec2<f32>(440.32, 224.02), vec2<f32>(363.69, 867.58), s);
    s = yuzu_cubic_scan(
        q,
        vec2<f32>(363.69, 867.58),
        vec2<f32>(357.75, 929.9),
        vec2<f32>(306.73, 972.8),
        vec2<f32>(248.25, 972.8),
        6,
        s,
    );
    s = yuzu_seg_scan(q, vec2<f32>(248.25, 972.8), vec2<f32>(0.0, 972.8), s);
    let dist = sqrt(max(s.x, 0.0));
    return select(dist, -dist, s.y > 0.5);
}

fn yuzu_apply_saturation(col: vec3<f32>, sat: f32) -> vec3<f32> {
    let luma = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
    return mix(vec3<f32>(luma), col, sat);
}

fn yuzu_bevel_disp(inside_px: f32, z_r: f32, ior: f32) -> f32 {
    let u = clamp(1.0 - (inside_px / z_r), 0.0, 1.0);
    let u_smooth = u * u * (3.0 - 2.0 * u);
    let meniscus = smoothstep(0.0, 2.8, inside_px);
    let sin_i = u_smooth * 0.86;
    let theta_i = asin(sin_i);
    let theta_t = asin(clamp(sin_i / ior, -0.999, 0.999));
    return tan(theta_i - theta_t) * 1.32 * meniscus;
}

fn shade(input: ShaderInput) -> vec4<f32> {
    let sz = max(input.size, vec2<f32>(1.0));
    let half_size = sz * 0.5;
    let p = (input.uv - vec2<f32>(0.5)) * sz;
    let fit_span = min(sz.x, sz.y);
    let fit_origin = (sz - vec2<f32>(fit_span)) * 0.5;
    let u = (input.position - fit_origin) / max(fit_span, 1.0);
    let ux = (u.x - 0.5) * 1024.0;
    let uy = u.y * 1024.0;

    let sdf_1024 = yuzu_trash_sdf(vec2<f32>(abs(ux), uy));
    let px_per_unit = fit_span / 1024.0;
    let sdf = sdf_1024 * px_per_unit;
    let inside = -sdf;
    let aa = 1.0 / max(input.scale_factor, 1.0);
    let aa_mask = 1.0 - smoothstep(-aa * 0.8, aa * 0.8, sdf);
    if aa_mask <= 0.001 {
        return vec4<f32>(0.0);
    }

    let bevel_width = max(input.params[0].x, 4.0);
    let ior = max(input.params[0].y, 1.05);
    let refraction_dial = input.params[0].z;
    let dispersion = input.params[0].w;
    let saturation = input.params[1].x;
    let tint_opacity = clamp(input.params[1].y, 0.0, 1.0);
    let adaptive_chroma = clamp(input.params[1].z, 0.0, 1.0);

    let grad_eps = 0.75 / max(px_per_unit, 0.0001);
    let sdf_dx = yuzu_trash_sdf(vec2<f32>(abs(ux + grad_eps), uy))
        - yuzu_trash_sdf(vec2<f32>(abs(ux - grad_eps), uy));
    let sdf_dy = yuzu_trash_sdf(vec2<f32>(abs(ux), uy + grad_eps))
        - yuzu_trash_sdf(vec2<f32>(abs(ux), uy - grad_eps));
    let grad_raw = vec2<f32>(sdf_dx, sdf_dy);
    let grad_len = length(grad_raw);
    let n_edge = select(
        vec2<f32>(0.0, 1.0),
        grad_raw / max(grad_len, 0.0001),
        grad_len > 0.0001,
    );
    let norm_p = clamp(p / max(half_size, vec2<f32>(1.0)), vec2<f32>(-1.0), vec2<f32>(1.0));
    let n_corner = normalize(norm_p + vec2<f32>(0.0001));
    let n_out = normalize(n_edge * 0.88 + n_corner * 0.12);

    let edge_amount = min(bevel_width * 1.25, 20.0) * refraction_dial;
    let refr_sign = select(-1.0, 1.0, refraction_dial >= 0.0);

    var frosted = vec3<f32>(0.0);
    var bg_a = 1.0;
    if inside < bevel_width + 1.0 && abs(refraction_dial) > 0.001 {
        var rook_offsets = array<vec2<f32>, 8>(
            vec2<f32>(-0.4375, -0.1875),
            vec2<f32>(-0.3125,  0.3125),
            vec2<f32>(-0.1875, -0.4375),
            vec2<f32>(-0.0625,  0.0625),
            vec2<f32>( 0.0625, -0.3125),
            vec2<f32>( 0.1875,  0.4375),
            vec2<f32>( 0.3125, -0.0625),
            vec2<f32>( 0.4375,  0.1875),
        );
        var acc = vec4<f32>(0.0);
        for (var i: i32 = 0; i < 8; i = i + 1) {
            let sub_delta = rook_offsets[i];
            let p_sub = p + sub_delta;
            let inside_sub = max(inside - dot(sub_delta, n_edge), 0.0);
            let disp_sub = yuzu_bevel_disp(inside_sub, bevel_width, ior);
            let refr_sub = -n_out * (disp_sub * edge_amount);
            let chroma_sub = -n_out * (refr_sign * disp_sub * 3.8 * dispersion);
            let base_sub = p_sub + half_size + refr_sub;
            let uv_r = clamp((base_sub + chroma_sub) / sz, vec2<f32>(0.0), vec2<f32>(1.0));
            let uv_g = clamp(base_sub / sz, vec2<f32>(0.0), vec2<f32>(1.0));
            let uv_b = clamp((base_sub - chroma_sub) / sz, vec2<f32>(0.0), vec2<f32>(1.0));
            let sr = sample_backdrop(uv_r);
            let sg = sample_backdrop(uv_g);
            let sb = sample_backdrop(uv_b);
            acc += vec4<f32>(sr.r, sg.g, sb.b, sg.a);
        }
        bg_a = clamp(acc.a * 0.125, 0.0, 1.0);
        frosted = select(
            vec3<f32>(0.0),
            min(acc.rgb / max(acc.a, 0.001), vec3<f32>(1.0)),
            acc.a > 0.001,
        );
    } else {
        let disp_edge = yuzu_bevel_disp(inside, bevel_width, ior);
        let refr = -n_out * (disp_edge * edge_amount);
        let chroma = -n_out * (refr_sign * disp_edge * 3.8 * dispersion);
        let uv_r = clamp((p + half_size + refr + chroma) / sz, vec2<f32>(0.0), vec2<f32>(1.0));
        let uv_g = clamp((p + half_size + refr) / sz, vec2<f32>(0.0), vec2<f32>(1.0));
        let uv_b = clamp((p + half_size + refr - chroma) / sz, vec2<f32>(0.0), vec2<f32>(1.0));
        let sr = sample_backdrop(uv_r);
        let sg = sample_backdrop(uv_g);
        let sb = sample_backdrop(uv_b);
        bg_a = clamp(sg.a, 0.0, 1.0);
        frosted = select(
            vec3<f32>(0.0),
            min(vec3<f32>(sr.r, sg.g, sb.b) / max(bg_a, 0.001), vec3<f32>(1.0)),
            bg_a > 0.001,
        );
    }

    let sat_bg = yuzu_apply_saturation(frosted, saturation);

    // Content-aware per-pixel glass tinting: over neutral/dark windows (including subtly
    // wallpaper-tinted chrome) chroma stays below the floor and the bin settles into crisp
    // monochrome smoked glass; over colorful wallpaper or vivid window content, each pixel
    // lifts its own local hue organically across even half-overlapped window boundaries.
    let raw_max = max(frosted.r, max(frosted.g, frosted.b));
    let raw_min = min(frosted.r, min(frosted.g, frosted.b));
    let raw_chroma = raw_max - raw_min;
    let rel_chroma = raw_chroma / max(raw_max, 0.12);
    let chroma_signal =
        smoothstep(0.055, 0.18, raw_chroma) * smoothstep(0.18, 0.45, rel_chroma);
    let sat_max = max(sat_bg.r, max(sat_bg.g, sat_bg.b));
    let live_vivid = sat_bg / max(sat_max, 0.05);
    let live_tint = mix(sat_bg, live_vivid, 0.50);
    let neutral_smoke = vec3<f32>(0.08, 0.085, 0.10);
    let adaptive_tint = mix(neutral_smoke, live_tint, chroma_signal);
    let adaptive_opacity = mix(0.08, tint_opacity, chroma_signal);
    let eff_tint = mix(input.colors[0].rgb, adaptive_tint, adaptive_chroma);
    let eff_opacity = mix(tint_opacity, adaptive_opacity, adaptive_chroma);

    let glass_a = clamp(eff_opacity + bg_a * (1.0 - eff_opacity), 0.0, 1.0);
    var fin = select(
        vec3<f32>(0.0),
        (eff_tint * eff_opacity + sat_bg * (bg_a * (1.0 - eff_opacity))) / max(glass_a, 0.001),
        glass_a > 0.001,
    );

    let final_a = aa_mask * glass_a;
    if final_a <= 0.001 {
        return vec4<f32>(0.0);
    }
    fin += vec3<f32>((interleaved_noise(input.frag_coord) - 0.5) / 255.0);
    return vec4<f32>(clamp(fin, vec3<f32>(0.0), vec3<f32>(1.0)), final_a);
}
`.trim();

export const TRASH_GLASS_SHAPE: IconGlassShape = {
  id: 'yuzu.trash-glass.v1',
  wgsl: TRASH_GLASS_WGSL,
  maskSrc: `data:image/svg+xml,${encodeURIComponent(TRASH_GLASS_MASK_SVG)}`,
};
