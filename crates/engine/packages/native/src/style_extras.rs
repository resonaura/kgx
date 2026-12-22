//! Style properties lowered onto the runtime outside the main `apply_styles` table: per-side
//! border colours and inherited text shadows.

use crate::color::parse_color_rgba;
use crate::compositor::shadow_deviation;
use crate::style::StyleDesc;

/// Per-side colours when any `border*Color` longhand is set. A side left out takes
/// `borderColor`, and transparent when that is missing too.
pub(crate) fn border_side_colors(style: &StyleDesc) -> Option<kgx::BorderColors> {
    let sides = [
        &style.border_top_color,
        &style.border_right_color,
        &style.border_bottom_color,
        &style.border_left_color,
    ];
    if sides.iter().all(|side| side.is_none()) {
        return None;
    }
    let fallback: kgx::Hsla = style
        .border_color
        .as_deref()
        .and_then(parse_color_rgba)
        .map_or_else(kgx::transparent_black, Into::into);
    let pick = |side: &Option<String>| -> kgx::Hsla {
        side.as_deref().and_then(parse_color_rgba).map_or(fallback, Into::into)
    };
    Some(kgx::BorderColors {
        top: pick(sides[0]),
        right: pick(sides[1]),
        bottom: pick(sides[2]),
        left: pick(sides[3]),
    })
}

/// `textShadow` as runtime shadows; entries with an unreadable colour are dropped.
pub(crate) fn text_shadows(style: &StyleDesc) -> Option<Vec<kgx::TextShadow>> {
    let list = style.text_shadow.as_ref()?;
    Some(
        list.iter()
            .filter_map(|shadow| {
                let color = parse_color_rgba(&shadow.color)?;
                Some(kgx::TextShadow {
                    color: color.into(),
                    offset: kgx::point(
                        kgx::px(shadow.offset_x as f32),
                        kgx::px(shadow.offset_y as f32),
                    ),
                    blur_radius: shadow_deviation(shadow.blur_radius),
                })
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::style::TextShadowValue;

    #[test]
    fn unset_sides_take_the_border_colour() {
        let style = StyleDesc {
            border_color: Some("#000000".into()),
            border_top_color: Some("#ff0000".into()),
            ..Default::default()
        };
        let colors = border_side_colors(&style).expect("a side is set");
        assert_eq!(colors.top, kgx::Hsla::from(kgx::rgb(0xff0000)));
        assert_eq!(colors.bottom, kgx::Hsla::from(kgx::rgb(0x000000)));
        assert!(border_side_colors(&StyleDesc::default()).is_none());
    }

    #[test]
    fn text_shadows_keep_order_and_drop_bad_colours() {
        let shadow = |color: &str| TextShadowValue {
            offset_x: 1.0,
            offset_y: 1.0,
            blur_radius: 0.0,
            color: color.into(),
        };
        let style = StyleDesc {
            text_shadow: Some(vec![shadow("#0f1089"), shadow("not a colour"), shadow("#ffffff")]),
            ..Default::default()
        };
        let shadows = text_shadows(&style).expect("set");
        assert_eq!(shadows.len(), 2);
        assert_eq!(shadows[0].color, kgx::Hsla::from(kgx::rgb(0x0f1089)));
    }
}
