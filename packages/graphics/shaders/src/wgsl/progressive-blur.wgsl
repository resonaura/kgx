// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

fn shade(input: ShaderInput) -> vec4<f32> {
  let coord = select(input.uv.y, 1.0 - input.uv.y, input.params[0].y > 0.5);
  let plateau = select(1.0, input.params[0].z, input.params[0].z > 0.001);
  let strength = smoothstep(input.params[0].x, max(plateau, input.params[0].x + 0.001), coord);
  if (strength <= 0.0) { return vec4<f32>(0.0); }
  let blurred = sample_backdrop(input.uv);
  if (blurred.a <= 0.001) { return vec4<f32>(0.0); }
  let rgb = min(blurred.rgb / blurred.a, vec3<f32>(1.0));
  return vec4<f32>(rgb, strength * blurred.a);
}
