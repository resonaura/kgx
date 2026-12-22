
fn haus_grad_mix_stop(a: vec4<f32>, b: vec4<f32>, t: f32, use_oklab: bool) -> vec4<f32> {
    // As in CSS a colour counts by how much of it is seen, so nothing fades through grey.
    let alpha = mix(a.a, b.a, t);
    let seen = select(t, t * b.a / alpha, alpha > 1e-4);
    if use_oklab {
        return vec4<f32>(mix_oklab(a.rgb, b.rgb, seen), alpha);
    }
    return vec4<f32>(mix(a.rgb, b.rgb, seen), alpha);
}

fn shade(input: ShaderInput) -> vec4<f32> {
    let mode = input.params[1].x;
    let angle_rad = input.params[1].y;
    let stop_count = input.params[1].z;
    let use_oklab = input.params[1].w > 0.5;
    let center = input.params[2].xy;
    let radii = max(input.params[2].zw, vec2<f32>(1e-4));

    var t = 0.0;
    if mode < 0.5 {
        let dir = vec2<f32>(sin(angle_rad), -cos(angle_rad));
        // In pixels, not in parts of the box, or the angle would lean with the shape of the box.
        let denom = max(dot(abs(dir), input.size), 1e-4);
        t = clamp(dot(input.position - input.size * 0.5, dir) / denom + 0.5, 0.0, 1.0);
    } else if mode < 1.5 {
        t = clamp(length((input.uv - center) / radii), 0.0, 1.0);
    } else if mode > 2.5 {
        let corner = max(center, vec2<f32>(1.0) - center) * input.size;
        t = clamp(length((input.uv - center) * input.size) / max(length(corner), 1e-4), 0.0, 1.0);
    } else {
        let delta = input.uv - center;
        let angle = atan2(delta.x, -delta.y) - angle_rad;
        t = fract(angle / 6.28318530718);
    }

    // A gradient of more than four stops is drawn in parts. This one has the pixels from its first
    // stop to its last. One that says nothing of it has them all.
    let from_t = input.params[3].y;
    let to_t = input.params[3].z;
    if to_t > from_t && (t < from_t || t >= to_t) {
        return vec4<f32>(0.0);
    }

    let p0 = input.params[0].x;
    let p1 = input.params[0].y;
    let p2 = input.params[0].z;
    let p3 = input.params[0].w;

    var color = input.colors[0];
    if stop_count > 1.5 {
        if t <= p0 {
            color = input.colors[0];
        } else if t <= p1 {
            let local = clamp((t - p0) / max(p1 - p0, 1e-4), 0.0, 1.0);
            color = haus_grad_mix_stop(input.colors[0], input.colors[1], local, use_oklab);
        } else if stop_count > 2.5 && t <= p2 {
            let local = clamp((t - p1) / max(p2 - p1, 1e-4), 0.0, 1.0);
            color = haus_grad_mix_stop(input.colors[1], input.colors[2], local, use_oklab);
        } else if stop_count > 3.5 && t <= p3 {
            let local = clamp((t - p2) / max(p3 - p2, 1e-4), 0.0, 1.0);
            color = haus_grad_mix_stop(input.colors[2], input.colors[3], local, use_oklab);
        } else if stop_count > 3.5 {
            color = input.colors[3];
        } else if stop_count > 2.5 {
            color = input.colors[2];
        } else {
            color = input.colors[1];
        }
    }

    let rgb = clamp(dither(color.rgb, input.frag_coord), vec3<f32>(0.0), vec3<f32>(1.0));
    let aa_mask = coverage(input.distance, input.scale_factor);
    return vec4<f32>(rgb, saturate(color.a) * aa_mask);
}
