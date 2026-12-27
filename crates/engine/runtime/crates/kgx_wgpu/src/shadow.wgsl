// SPDX-License-Identifier: Apache-2.0
// --- shadows --- //

struct Shadow {
    order: u32,
    blur_radius: f32,
    // The shadow rect for drop shadows; the "hole" rect for inset shadows.
    bounds: Bounds,
    corner_radii: Corners,
    content_mask: Bounds,
    color: Hsla,
    // Inset shadows draw inside the element and drop shadows outside it.
    element_bounds: Bounds,
    element_corner_radii: Corners,
    // 0 = drop shadow, 1 = inset shadow.
    inset: u32,
    element_corner_smoothing: f32,
}

struct ShadowVarying {
    @builtin(position) position: vec4<f32>,
    @location(0) @interpolate(flat) color: vec4<f32>,
    @location(1) @interpolate(flat) shadow_id: u32,
    //TODO: use `clip_distance` once Naga supports it
    @location(3) clip_distances: vec4<f32>,
}

@vertex
fn vs_shadow(@builtin(vertex_index) vertex_id: u32, @builtin(instance_index) instance_id: u32) -> ShadowVarying {
    let shadow = load_shadow(instance_id);
    let element = shadow.element_bounds;
    var position: vec2<f32>;
    if (shadow.inset != 0u) {
        // Cover the whole element with two triangles. The remaining vertices coincide.
        let i = min(vertex_id, 3u);
        position = element.origin + element.size * vec2<f32>(f32(i & 1u), f32(i >> 1u));
    } else {
        // One strip alternating outer and inner corners, closing at the top left.
        // The hole only removes fully transparent fragments. Keep a pixel of AA
        // and the entire rounded part of the longest edge, even with unequal radii.
        let side = (vertex_id >> 1u) & 3u;
        let unit = vec2<f32>(f32((side ^ (side >> 1u)) & 1u), f32(side >> 1u));
        let tail = vec2<f32>(3.0 * shadow.blur_radius);
        let start = shadow.bounds.origin - tail;
        let span = shadow.bounds.size + 2.0 * tail;
        position = start + span * unit;
        if ((vertex_id & 1u) != 0u) {
            let r = shadow.element_corner_radii;
            let radius = max(max(r.top_left, r.top_right), max(r.bottom_left, r.bottom_right));
            let reach = max(radius, radius * (1.0 + SQUIRCLE_REACH * shadow.element_corner_smoothing));
            let inset = vec2<f32>(1.0) + select(vec2<f32>(0.0, reach), vec2<f32>(reach, 0.0),
                element.size.x >= element.size.y);
            let low = max(start, element.origin + inset);
            let high = min(start + span, element.origin + element.size - inset);
            // Tiny elements and offset shadows may have no hole at all.
            position = select(start + span * 0.5, mix(low, high, unit), all(low < high));
        }
    }

    var out: ShadowVarying;
    out.position = to_device_position_impl(position);
    out.color = hsla_to_rgba(shadow.color);
    out.shadow_id = instance_id;
    out.clip_distances = distance_from_clip_rect_impl(position, shadow.content_mask);
    return out;
}

@fragment
fn fs_shadow(input: ShadowVarying) -> @location(0) vec4<f32> {
    // Alpha clip first, since we don't have `clip_distance`.
    if (any(input.clip_distances < vec4<f32>(0.0))) {
        return vec4<f32>(0.0);
    }

    let shadow = load_shadow(input.shadow_id);
    let distance_to_element = quad_sdf(input.position.xy, shadow.element_bounds,
        shadow.element_corner_radii, shadow.element_corner_smoothing);
    let coverage = saturate(0.5 + select(distance_to_element, -distance_to_element, shadow.inset != 0u));
    if (coverage == 0.0) {
        return vec4<f32>(0.0);
    }

    let half_size = shadow.bounds.size / 2.0;
    let center = shadow.bounds.origin + half_size;
    let center_to_point = input.position.xy - center;

    let corner_radius = pick_corner_radius(center_to_point, shadow.corner_radii);

    var alpha: f32;
    if (shadow.blur_radius == 0.0) {
        let distance = quad_sdf(input.position.xy, shadow.bounds, shadow.corner_radii, 0.0);
        alpha = saturate(0.5 - distance);
    } else {
        // The signal is only non-zero in a limited range, so don't waste samples
        let low = center_to_point.y - half_size.y;
        let high = center_to_point.y + half_size.y;
        let start = clamp(-3.0 * shadow.blur_radius, low, high);
        let end = clamp(3.0 * shadow.blur_radius, low, high);

        // Accumulate samples (we can get away with surprisingly few samples)
        let step = (end - start) / 4.0;
        var y = start + step * 0.5;
        alpha = 0.0;
        for (var i = 0; i < 4; i += 1) {
            let blur = blur_along_x(center_to_point.x, center_to_point.y - y,
                shadow.blur_radius, corner_radius, half_size);
            alpha +=  blur * gaussian(y, shadow.blur_radius) * step;
            y += step;
        }
    }

    let opacity = select(alpha, 1.0 - alpha, shadow.inset != 0u);
    return blend_color(input.color, opacity * coverage);
}
