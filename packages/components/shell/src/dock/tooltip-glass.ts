/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { LIQUID_GLASS_RECIPES, rgba, ShaderMaterial, type UiTheme } from '@kgx/ir';
import type { DockSide } from './geometry.js';

export const TOOLTIP_PILL_H = 30;
export const TOOLTIP_TAIL_H = 7;
export const TOOLTIP_TOTAL_H = TOOLTIP_PILL_H + TOOLTIP_TAIL_H;

/**
 * Single unified Liquid Glass speech-bubble SDF shader (capsule + smooth concave downward tail).
 * Reuses the exact Hermite Snell bevel refraction, 8-Rooks subpixel supersampling, dispersion,
 * saturation, and QuartzCore analytical rim (`haus_glass_rim`) from `haus.liquid-glass.v1` so the
 * entire pill and tail refract and gleam as one seamless piece of glass with zero borders or seams.
 */
export const TOOLTIP_GLASS_WGSL = `
fn yuzu_smin(a: f32, b: f32, k: f32) -> f32 {
    let h = clamp(0.5 + 0.5 * (b - a) / max(k, 1e-4), 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

fn yuzu_sd_triangle_down(p: vec2<f32>, half_base: f32, height: f32) -> f32 {
    let q = vec2<f32>(abs(p.x), p.y);
    let a = vec2<f32>(half_base, 0.0);
    let b = vec2<f32>(0.0, height);
    let e = b - a;
    let w = q - a;
    let d1 = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0);
    let d2 = vec2<f32>(q.x - clamp(q.x, 0.0, half_base), q.y);
    let dist = min(length(d1), length(d2));
    let inside = q.y >= 0.0 && (e.x * w.y - e.y * w.x) >= 0.0;
    return select(dist, -dist, inside);
}

fn yuzu_bubble_sdf(p: vec2<f32>, sz: vec2<f32>, tail_h: f32, side: f32) -> f32 {
    let pad = 1.0;
    if abs(side) > 0.5 {
        // The tail is at an end of the pill; s counts towards it.
        let s = p.x * side;
        let end_r = max(sz.y * 0.5 - pad, 1.0);
        let pill_cs = -tail_h * 0.5;
        let half_line = max((sz.x - tail_h) * 0.5 - end_r - pad, 0.0);
        let d_side = length(vec2<f32>(max(abs(s - pill_cs) - half_line, 0.0), p.y)) - end_r;
        let tail_from = pill_cs + half_line + end_r - 2.0;
        let d_end = yuzu_sd_triangle_down(vec2<f32>(p.y, s - tail_from), 5.6, max(tail_h - 1.0, 1.0)) - 1.5;
        return yuzu_smin(d_side, d_end, 4.4);
    }
    let pill_h = max(sz.y - tail_h - pad * 2.0, 2.0);
    let r = pill_h * 0.5;
    let pill_cy = -tail_h * 0.5;
    let half_straight = max(sz.x * 0.5 - r - pad, 0.0);
    let q = vec2<f32>(max(abs(p.x) - half_straight, 0.0), p.y - pill_cy);
    let d_pill = length(q) - r;

    let tip_r = 1.5;
    let tail_top = pill_cy + r - 2.0;
    let tail_body_h = max(tail_h + 0.5 - tip_r, 1.0);
    let d_tail = yuzu_sd_triangle_down(vec2<f32>(p.x, p.y - tail_top), 5.6, tail_body_h) - tip_r;

    return yuzu_smin(d_pill, d_tail, 4.4);
}

fn yuzu_apply_sat(col: vec3<f32>, sat: f32) -> vec3<f32> {
    let luma = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
    return mix(vec3<f32>(luma), col, sat);
}

fn yuzu_rim_band(
    distance_inside: f32,
    height: f32,
    curvature: f32,
    angular: f32,
    amount: f32,
    aa_width: f32,
) -> f32 {
    let x = clamp(distance_inside / height, 0.0, 1.0);
    let step_falloff = select(0.0, 1.0, x < 1.0);
    let falloff = mix(step_falloff, 1.0 - x, curvature);
    let band_cov = clamp(distance_inside / aa_width + 0.5, 0.0, 1.0)
        * clamp((height - distance_inside) / aa_width + 0.5, 0.0, 1.0);
    let a = falloff * band_cov * angular;
    let bias = 1.0 / max(amount, 0.001) - 2.0;
    return a / max(1.0 + bias * (1.0 - a), 0.0001);
}

fn yuzu_glass_rim(distance_inside: f32, outward_normal: vec2<f32>, aa_width: f32) -> f32 {
    let facing = abs(outward_normal.y);
    let spread = cos(1.523526992886717);
    let diffuse_spread = cos(0.9902925090802006);
    let angular = clamp((facing - spread) / (1.0 - spread), 0.0, 1.0);
    let diffuse_angular = clamp((facing - diffuse_spread) / (1.0 - diffuse_spread), 0.0, 1.0);
    let aa = max(aa_width, 0.0001);
    return (yuzu_rim_band(distance_inside, 1.0, 0.75, angular, 0.5, aa)
        + yuzu_rim_band(distance_inside, 8.0, 1.0, diffuse_angular, 0.07500000298023224, aa)) * 0.85;
}

fn yuzu_glass_rim_composite(material: vec3<f32>, intensity: f32, is_dark: f32) -> vec3<f32> {
    let dark_light = vec3<f32>(
        dot(material, vec3<f32>(1.09375, -0.357666015625, -0.0360107421875)),
        dot(material, vec3<f32>(-0.1063232421875, 0.84228515625, -0.036102294921875)),
        dot(material, vec3<f32>(-0.10638427734375, -0.357421875, 1.1640625)),
    ) + vec3<f32>(0.25);
    let light_light = vec3<f32>(
        dot(material, vec3<f32>(1.2626953125, -0.238525390625, -0.0240020751953125)),
        dot(material, vec3<f32>(-0.07080078125, 1.0947265625, -0.0240936279296875)),
        dot(material, vec3<f32>(-0.0709228515625, -0.23828125, 1.3095703125)),
    ) + vec3<f32>(0.199951171875);
    let light = clamp(mix(light_light, dark_light, is_dark), vec3<f32>(-0.75), vec3<f32>(1.0));
    return mix(material, light, intensity);
}

fn yuzu_bevel_disp(inside_px: f32, z_r: f32, ior: f32) -> f32 {
    let u = clamp(1.0 - (inside_px / z_r), 0.0, 1.0);
    let u_smooth = u * u * (3.0 - 2.0 * u);
    let meniscus = smoothstep(0.0, 2.4, inside_px);
    let sin_i = u_smooth * 0.84;
    let theta_i = asin(sin_i);
    let theta_t = asin(clamp(sin_i / ior, -0.999, 0.999));
    return tan(theta_i - theta_t) * 1.28 * meniscus;
}

fn shade(input: ShaderInput) -> vec4<f32> {
    let sz = max(input.size, vec2<f32>(1.0));
    let half_size = sz * 0.5;
    let p = (input.uv - vec2<f32>(0.5)) * sz;

    let bevel_width = max(input.params[0].x, 4.0);
    let ior = max(input.params[0].y, 1.05);
    let refraction_dial = input.params[0].z;
    let dispersion = input.params[0].w;
    let saturation = input.params[1].x;
    let tint_opacity = clamp(input.params[1].y, 0.0, 1.0);
    let is_dark = clamp(input.params[1].z, 0.0, 1.0);
    let tail_h = max(input.params[1].w, 4.0);

    let side = input.params[2].x;

    let sdf = yuzu_bubble_sdf(p, sz, tail_h, side);
    let inside = -sdf;
    let aa = 1.0 / max(input.scale_factor, 1.0);
    let aa_mask = 1.0 - smoothstep(-aa * 0.8, aa * 0.8, sdf);
    if aa_mask <= 0.001 {
        return vec4<f32>(0.0);
    }

    let eps = 0.65;
    let dx = yuzu_bubble_sdf(p + vec2<f32>(eps, 0.0), sz, tail_h, side)
        - yuzu_bubble_sdf(p - vec2<f32>(eps, 0.0), sz, tail_h, side);
    let dy = yuzu_bubble_sdf(p + vec2<f32>(0.0, eps), sz, tail_h, side)
        - yuzu_bubble_sdf(p - vec2<f32>(0.0, eps), sz, tail_h, side);
    let grad = vec2<f32>(dx, dy);
    let n_edge = select(vec2<f32>(0.0, 1.0), grad / max(length(grad), 1e-4), length(grad) > 1e-4);
    let edge_amount = min(bevel_width * 1.2, 16.0) * refraction_dial;
    let refr_sign = select(-1.0, 1.0, refraction_dial >= 0.0);

    var frosted = vec3<f32>(0.0);
    var bg_a = 1.0;
    if inside < bevel_width + 1.0 && abs(refraction_dial) > 0.001 {
        var rook = array<vec2<f32>, 8>(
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
            let sub_delta = rook[i];
            let p_sub = p + sub_delta;
            let inside_sub = max(inside - dot(sub_delta, n_edge), 0.0);
            let disp_sub = yuzu_bevel_disp(inside_sub, bevel_width, ior);
            let refr_sub = -n_edge * (disp_sub * edge_amount);
            let chroma_sub = -n_edge * (refr_sign * disp_sub * 3.2 * dispersion);
            let base_sub = p_sub + half_size + refr_sub;
            let sr = sample_backdrop(clamp((base_sub + chroma_sub) / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
            let sg = sample_backdrop(clamp(base_sub / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
            let sb = sample_backdrop(clamp((base_sub - chroma_sub) / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
            acc += vec4<f32>(sr.r, sg.g, sb.b, sg.a);
        }
        bg_a = clamp(acc.a * 0.125, 0.0, 1.0);
        frosted = select(vec3<f32>(0.0), min(acc.rgb / max(acc.a, 0.001), vec3<f32>(1.0)), acc.a > 0.001);
    } else {
        let disp_edge = yuzu_bevel_disp(inside, bevel_width, ior);
        let refr = -n_edge * (disp_edge * edge_amount);
        let chroma = -n_edge * (refr_sign * disp_edge * 3.2 * dispersion);
        let sr = sample_backdrop(clamp((p + half_size + refr + chroma) / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
        let sg = sample_backdrop(clamp((p + half_size + refr) / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
        let sb = sample_backdrop(clamp((p + half_size + refr - chroma) / sz, vec2<f32>(0.0), vec2<f32>(1.0)));
        bg_a = clamp(sg.a, 0.0, 1.0);
        frosted = select(vec3<f32>(0.0), min(vec3<f32>(sr.r, sg.g, sb.b) / max(bg_a, 0.001), vec3<f32>(1.0)), bg_a > 0.001);
    }

    let sat_bg = yuzu_apply_sat(frosted, saturation);
    let glass_a = clamp(tint_opacity + bg_a * (1.0 - tint_opacity), 0.0, 1.0);
    let base_col = select(
        vec3<f32>(0.0),
        (input.colors[0].rgb * tint_opacity + sat_bg * (bg_a * (1.0 - tint_opacity))) / max(glass_a, 0.001),
        glass_a > 0.001,
    );

    let rim_light = yuzu_glass_rim(max(inside, 0.0), n_edge, aa);
    let body_rgb = yuzu_glass_rim_composite(base_col, rim_light, is_dark);
    let rim_a = clamp(rim_light * mix(0.20, 0.25, is_dark), 0.0, 1.0);
    let out_a = glass_a + rim_a * (1.0 - glass_a);
    var fin = select(
        vec3<f32>(0.0),
        (body_rgb * glass_a + vec3<f32>(1.0) * (rim_a * (1.0 - glass_a))) / max(out_a, 0.001),
        out_a > 0.001,
    );

    let final_a = aa_mask * out_a;
    if final_a <= 0.001 {
        return vec4<f32>(0.0);
    }
    fin += vec3<f32>((interleaved_noise(input.frag_coord) - 0.5) / 255.0);
    return vec4<f32>(clamp(fin, vec3<f32>(0.0), vec3<f32>(1.0)), final_a);
}
`.trim();

/** Builds the unified Liquid Glass + analytical rim material for a Dock tooltip speech bubble. */
export function createTooltipGlassMaterial(
  theme: UiTheme,
  side: DockSide = 'bottom',
): ShaderMaterial {
  const dark = theme.mode === 'dark';
  const recipe = LIQUID_GLASS_RECIPES.dockTooltip;
  const rawTint = dark ? recipe.tintDark : recipe.tintLight;
  const tintColor = rgba(
    Math.round(rawTint.r * 255),
    Math.round(rawTint.g * 255),
    Math.round(rawTint.b * 255),
    1,
  );
  const tintOpacity = rawTint.a;
  const backdrop = {
    blurRadius: recipe.blurRadius,
    saturation: recipe.saturation,
    vibrancy: 'regular' as const,
    tintColor,
    tintOpacity,
  };
  return new ShaderMaterial(
    [
      {
        id: 'yuzu.tooltip-glass.v1',
        stage: 'backdrop',
        samplesBackdrop: true,
        customShapeAlpha: true,
        uniforms: {
          bevelWidth: { type: 'f32', value: recipe.edgeWidth },
          ior: { type: 'f32', value: recipe.ior },
          refractionStrength: { type: 'f32', value: recipe.refractionStrength },
          dispersion: { type: 'f32', value: recipe.dispersion },
          saturation: { type: 'f32', value: recipe.saturation },
          tintOpacity: { type: 'f32', value: tintOpacity },
          isDark: { type: 'f32', value: dark ? 1 : 0 },
          tailH: { type: 'f32', value: TOOLTIP_TAIL_H },
          // Which end of the pill has the tail: 1 the right one, -1 the left one, 0 its lower side.
          tailSide: { type: 'f32', value: side === 'bottom' ? 0 : side === 'right' ? 1 : -1 },
          tintColor: { type: 'color', value: tintColor },
        },
        targets: { wgsl: TOOLTIP_GLASS_WGSL },
        fallbackBackdrop: backdrop,
      },
    ],
    { backdrop },
  );
}
