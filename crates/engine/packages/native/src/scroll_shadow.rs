use crate::style::ScrollShadowDesc;

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub(crate) struct ScrollShadowEdges {
    pub top: bool,
    pub bottom: bool,
    pub left: bool,
    pub right: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub(crate) struct ScrollEdgeOpacities {
    pub top: f32,
    pub bottom: f32,
    pub left: f32,
    pub right: f32,
}

pub(crate) fn resolve_edges(
    edges: Option<&[String]>,
    has_x: bool,
    has_y: bool,
) -> ScrollShadowEdges {
    let Some(list) = edges else {
        return ScrollShadowEdges {
            top: has_y,
            bottom: has_y,
            left: has_x,
            right: has_x,
        };
    };
    let mut resolved = ScrollShadowEdges::default();
    for edge in list {
        match edge.as_str() {
            "top" => resolved.top = true,
            "bottom" => resolved.bottom = true,
            "left" => resolved.left = true,
            "right" => resolved.right = true,
            _ => {}
        }
    }
    resolved
}

pub(crate) fn compute_edge_opacities(
    offset: kgx::Point<kgx::Pixels>,
    max_offset: kgx::Point<kgx::Pixels>,
    ramp_px: f32,
    max_opacity: f32,
    edges: ScrollShadowEdges,
) -> ScrollEdgeOpacities {
    let max_x = f32::from(max_offset.x).max(0.0);
    let max_y = f32::from(max_offset.y).max(0.0);
    let scrolled_x = (-f32::from(offset.x)).clamp(0.0, max_x);
    let scrolled_y = (-f32::from(offset.y)).clamp(0.0, max_y);
    let ramp = ramp_px.max(1.0);
    let peak = max_opacity.clamp(0.0, 1.0);

    ScrollEdgeOpacities {
        top: if edges.top && max_y > 1.0 {
            (scrolled_y / ramp).clamp(0.0, 1.0) * peak
        } else {
            0.0
        },
        bottom: if edges.bottom && max_y > 1.0 {
            ((max_y - scrolled_y) / ramp).clamp(0.0, 1.0) * peak
        } else {
            0.0
        },
        left: if edges.left && max_x > 1.0 {
            (scrolled_x / ramp).clamp(0.0, 1.0) * peak
        } else {
            0.0
        },
        right: if edges.right && max_x > 1.0 {
            ((max_x - scrolled_x) / ramp).clamp(0.0, 1.0) * peak
        } else {
            0.0
        },
    }
}

pub(crate) const DEFAULT_SCROLL_SHADOW_SIZE: f32 = 24.0;
pub(crate) const DEFAULT_SCROLL_SHADOW_TRANSITION_MS: u32 = 180;

#[derive(Debug, Clone, Copy)]
pub(crate) struct ResolvedScrollShadow {
    pub enabled: bool,
    pub is_fade: bool,
    pub size: f32,
    pub opacity: f32,
    pub color: kgx::Rgba,
    pub edges: ScrollShadowEdges,
    pub transition_ms: u32,
}

impl ResolvedScrollShadow {
    pub(crate) fn from_desc(desc: Option<&ScrollShadowDesc>, has_x: bool, has_y: bool) -> Self {
        let enabled = desc.and_then(|d| d.enabled).unwrap_or(desc.is_some());
        let is_fade = desc.and_then(|d| d.mode.as_deref()) != Some("overlay");
        let size = desc
            .and_then(|d| d.size)
            .unwrap_or(f64::from(DEFAULT_SCROLL_SHADOW_SIZE))
            .max(1.0) as f32;
        let opacity = desc
            .and_then(|d| d.opacity)
            .unwrap_or(0.32)
            .clamp(0.0, 1.0) as f32;
        let color = desc
            .and_then(|d| d.color.as_deref())
            .and_then(crate::color::parse_color_rgba)
            .unwrap_or(kgx::Rgba {
                r: 0.0,
                g: 0.0,
                b: 0.0,
                a: 1.0,
            });
        let edges = resolve_edges(
            desc.and_then(|d| d.edges.as_deref()),
            has_x,
            has_y,
        );
        let transition_ms = desc
            .and_then(|d| d.transition_ms)
            .unwrap_or(DEFAULT_SCROLL_SHADOW_TRANSITION_MS);
        Self {
            enabled,
            is_fade,
            size,
            opacity,
            color,
            edges,
            transition_ms,
        }
    }

    pub(crate) fn ramp_px(&self) -> f32 {
        (self.size * 0.5).clamp(8.0, 20.0)
    }
}

pub(crate) fn apply_scroll_fade_mask<E: kgx::Styled>(
    el: E,
    spec: ResolvedScrollShadow,
) -> E {
    if !spec.enabled || !spec.is_fade {
        return el;
    }
    el.scroll_fade(kgx::ScrollFadeStyle {
        size: kgx::px(spec.size),
        top: spec.edges.top,
        right: spec.edges.right,
        bottom: spec.edges.bottom,
        left: spec.edges.left,
        transition_ms: spec.transition_ms,
    })
}

pub(crate) fn paint_scroll_shadows(
    window: &mut kgx::Window,
    origin: kgx::Point<kgx::Pixels>,
    size: kgx::Size<kgx::Pixels>,
    spec: ResolvedScrollShadow,
    opacities: ScrollEdgeOpacities,
) {
    if !spec.enabled || spec.is_fade {
        return;
    }
    let width = f32::from(size.width);
    let height = f32::from(size.height);
    if width <= 0.5 || height <= 0.5 {
        return;
    }

    let paint_edge = |window: &mut kgx::Window,
                      bounds: kgx::Bounds<kgx::Pixels>,
                      angle: f32,
                      alpha_scale: f32| {
        if alpha_scale <= 0.002 {
            return;
        }
        let mut edge_color = spec.color;
        edge_color.a *= alpha_scale;
        let mut clear_color = spec.color;
        clear_color.a = 0.0;
        window.paint_quad(kgx::fill(
            bounds,
            kgx::linear_gradient(
                angle,
                kgx::linear_color_stop(edge_color, 0.0),
                kgx::linear_color_stop(clear_color, 1.0),
            ),
        ));
    };

    let vert_h = spec.size.min(height * 0.5);
    let horiz_w = spec.size.min(width * 0.5);

    if vert_h > 0.5 {
        paint_edge(
            window,
            kgx::Bounds::new(origin, kgx::size(size.width, kgx::px(vert_h))),
            180.0,
            opacities.top,
        );
        paint_edge(
            window,
            kgx::Bounds::new(
                kgx::point(origin.x, origin.y + kgx::px(height - vert_h)),
                kgx::size(size.width, kgx::px(vert_h)),
            ),
            0.0,
            opacities.bottom,
        );
    }

    if horiz_w > 0.5 {
        paint_edge(
            window,
            kgx::Bounds::new(origin, kgx::size(kgx::px(horiz_w), size.height)),
            90.0,
            opacities.left,
        );
        paint_edge(
            window,
            kgx::Bounds::new(
                kgx::point(origin.x + kgx::px(width - horiz_w), origin.y),
                kgx::size(kgx::px(horiz_w), size.height),
            ),
            270.0,
            opacities.right,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn non_scrollable_container_has_zero_shadows() {
        let op = compute_edge_opacities(
            kgx::point(kgx::px(0.0), kgx::px(0.0)),
            kgx::point(kgx::px(0.0), kgx::px(0.0)),
            24.0,
            0.4,
            ScrollShadowEdges {
                top: true,
                bottom: true,
                left: false,
                right: false,
            },
        );
        assert_eq!(op, ScrollEdgeOpacities::default());
    }

    #[test]
    fn vertical_shadows_interpolate_at_top_mid_and_bottom() {
        let edges = ScrollShadowEdges {
            top: true,
            bottom: true,
            left: false,
            right: false,
        };
        let max = kgx::point(kgx::px(0.0), kgx::px(200.0));

        let at_top = compute_edge_opacities(kgx::Point::default(), max, 20.0, 0.5, edges);
        assert_eq!(at_top.top, 0.0);
        assert!((at_top.bottom - 0.5).abs() < 0.001);

        let mid = compute_edge_opacities(kgx::point(kgx::px(0.0), kgx::px(-10.0)), max, 20.0, 0.5, edges);
        assert!((mid.top - 0.25).abs() < 0.001);
        assert!((mid.bottom - 0.5).abs() < 0.001);

        let near_bottom = compute_edge_opacities(kgx::point(kgx::px(0.0), kgx::px(-190.0)), max, 20.0, 0.5, edges);
        assert!((near_bottom.top - 0.5).abs() < 0.001);
        assert!((near_bottom.bottom - 0.25).abs() < 0.001);

        let at_bottom = compute_edge_opacities(kgx::point(kgx::px(0.0), kgx::px(-200.0)), max, 20.0, 0.5, edges);
        assert!((at_bottom.top - 0.5).abs() < 0.001);
        assert_eq!(at_bottom.bottom, 0.0);
    }
}
