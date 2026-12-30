// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
// macOS-style variable backdrop blur (CAFilter variableBlur / feathered halo).
// Uses per-side normalized elliptical falloff so every non-flush edge starts seamlessly at 0.0
// blur well outside the container and ramps smoothly across multi-tier radii with zero edge cliff.

fn vb_dither(pos: vec2<f32>) -> f32 {
  return fract(52.9829189 * fract(dot(pos, vec2<f32>(0.06711056, 0.00583715))));
}

fn vb_smootherstep(x: f32) -> f32 {
  let t = clamp(x, 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

fn shade(input: ShaderInput) -> vec4<f32> {
  let sz = max(input.size, vec2<f32>(1.0));
  let px_pos = input.uv * sz;

  // params[0]: inset_left, inset_top, inset_right, inset_bottom (px from halo outer edge to core)
  // params[1]: spread_px, corner_radius_px, tier_start (0..1), tier_end (0..1)
  // params[2]: scrim_opacity (0..1), saturation (default 1.0), reserved, reserved
  let inset_l = max(input.params[0].x, 0.0);
  let inset_t = max(input.params[0].y, 0.0);
  let inset_r = max(input.params[0].z, 0.0);
  let inset_b = max(input.params[0].w, 0.0);

  let corner_r = max(input.params[1].y, 0.0);
  let tier_start = clamp(input.params[1].z, 0.0, 0.99);
  let tier_end = max(clamp(input.params[1].w, 0.01, 1.0), tier_start + 0.01);

  let scrim_a = clamp(input.params[2].x, 0.0, 0.85);
  let sat = select(1.0, input.params[2].y, input.params[2].y > 0.01);

  let inner_min = vec2<f32>(inset_l, inset_t);
  let inner_max = max(inner_min + vec2<f32>(2.0), sz - vec2<f32>(inset_r, inset_b));
  let inner_half = (inner_max - inner_min) * 0.5;

  // Pull the inner full-blur core inward by corner_r on feathered sides so the outer halo
  // traces a smooth, organic rounded pillow silhouette instead of a sharp-cornered rectangle.
  let max_pull = min(inner_half.x, inner_half.y) * 0.72;
  let pull_l = select(0.0, min(corner_r, max_pull), inset_l > 0.5);
  let pull_r = select(0.0, min(corner_r, max_pull), inset_r > 0.5);
  let pull_t = select(0.0, min(corner_r, max_pull), inset_t > 0.5);
  let pull_b = select(0.0, min(corner_r, max_pull), inset_b > 0.5);

  let c_min = vec2<f32>(inner_min.x + pull_l, inner_min.y + pull_t);
  let c_max = vec2<f32>(inner_max.x - pull_r, inner_max.y - pull_b);

  // Per-side normalized distance outside the rounded core: 0.0 inside core, >= 1.0 at outer edge.
  let span_l = max(inset_l + pull_l, 1.0);
  let span_r = max(inset_r + pull_r, 1.0);
  let span_t = max(inset_t + pull_t, 1.0);
  let span_b = max(inset_b + pull_b, 1.0);

  let dl = select(0.0, max(c_min.x - px_pos.x, 0.0) / span_l, inset_l > 0.5);
  let dr = select(0.0, max(px_pos.x - c_max.x, 0.0) / span_r, inset_r > 0.5);
  let dt = select(0.0, max(c_min.y - px_pos.y, 0.0) / span_t, inset_t > 0.5);
  let db = select(0.0, max(px_pos.y - c_max.y, 0.0) / span_b, inset_b > 0.5);

  let dx = max(dl, dr);
  let dy = max(dt, db);
  // Elliptical rounded-corner distance guarantees organic curved corners with zero outer clipping.
  let edge_d = clamp(length(vec2<f32>(dx, dy)), 0.0, 1.0);

  // 0.0 at outer edge of halo -> 1.0 at container interior, using full smootherstep range.
  let norm = 1.0 - edge_d;
  let strength = vb_smootherstep((norm - tier_start) / (tier_end - tier_start));
  if (strength <= 0.001) {
    return vec4<f32>(0.0);
  }

  let blurred = sample_backdrop(input.uv);
  if (blurred.a <= 0.001) {
    if (scrim_a <= 0.001) {
      return vec4<f32>(0.0);
    }
    return vec4<f32>(input.colors[0].rgb, strength * strength * scrim_a);
  }

  var rgb = min(blurred.rgb / blurred.a, vec3<f32>(1.0));
  if (abs(sat - 1.0) > 0.005) {
    let luma = dot(rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
    rgb = clamp(mix(vec3<f32>(luma), rgb, sat), vec3<f32>(0.0), vec3<f32>(1.0));
  }
  if (scrim_a > 0.001) {
    rgb = mix(rgb, input.colors[0].rgb, scrim_a * strength);
  }
  rgb += vec3<f32>((vb_dither(input.frag_coord) - 0.5) / 255.0);
  return vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)), strength * blurred.a);
}
