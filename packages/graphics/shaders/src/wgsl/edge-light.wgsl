// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
// macOS 26 style compositor Edge Light rim shader with smooth pointer-proximity recession.

struct EdgeLightUniforms {
  resolution: vec2<f32>,
  cursor: vec2<f32>,      // normalized cursor position [0..1]
  brightness: f32,        // 0.1..1.0
  temperature: f32,       // 0.0 (warm 2700K) .. 1.0 (cool 6500K)
  recede_radius_px: f32,  // pointer proximity fade radius (~170px)
  thickness_px: f32,      // rim thickness (~44px)
};

@group(0) @binding(0) var<uniform> u: EdgeLightUniforms;

fn color_temperature(t: f32) -> vec3<f32> {
  let warm = vec3<f32>(1.0, 0.84, 0.64);
  let neutral = vec3<f32>(1.0, 0.97, 0.93);
  let cool = vec3<f32>(0.84, 0.92, 1.0);
  if (t < 0.5) {
    return mix(warm, neutral, t * 2.0);
  }
  return mix(neutral, cool, (t - 0.5) * 2.0);
}

@fragment
fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let px = uv * u.resolution;
  let dist_edge = min(
    min(px.x, u.resolution.x - px.x),
    min(px.y, u.resolution.y - px.y)
  );
  let band = 1.0 - smoothstep(0.0, max(12.0, u.thickness_px), dist_edge);
  let soft_halo = pow(band, 1.65);

  // Smoothly recede light locally near the pointer so edge UI stays 100% readable/clickable.
  let cursor_px = u.cursor * u.resolution;
  let pointer_dist = distance(px, cursor_px);
  let pointer_fade = smoothstep(u.recede_radius_px * 0.28, u.recede_radius_px, pointer_dist);

  let rgb = color_temperature(clamp(u.temperature, 0.0, 1.0));
  let alpha = clamp(soft_halo * u.brightness * 0.88 * mix(0.06, 1.0, pointer_fade), 0.0, 0.92);
  return vec4<f32>(rgb * alpha, alpha);
}
