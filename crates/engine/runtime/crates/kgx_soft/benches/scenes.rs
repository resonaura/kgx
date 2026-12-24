// SPDX-License-Identifier: Apache-2.0

//! Screens a smart-home app shows, as scenes: cards with shadows and text, a list that scrolls,
//! frosted and liquid glass. The same scenes go through the CPU rasterizer and through a GPU
//! renderer on a software driver.

use std::{borrow::Cow, path::PathBuf, sync::Arc};

use kgx::{
    AtlasKey, Backdrop, BackdropTone, Bounds, ContentMask, Corners, DevicePixels, Edges, Filter,
    FontRun, Hsla, MonochromeSprite, PlatformAtlas, PlatformTextSystem, Quad, RenderGlyphParams,
    ScaledPixels, Scene, Shader, ShaderQuad, ShaderSource, Shadow, Size, TransformationMatrix,
    hsla, linear_color_stop, linear_gradient, point, px, size,
};
use kgx_cosmic_text::{CosmicTextSystem, LegacyFontOptions};

const LIQUID_GLASS: &str =
    include_str!("../../../../../../packages/graphics/shaders/src/wgsl/liquid-glass.wgsl");

/// What differs between two frames of a screen.
#[derive(Clone, Copy, Default)]
pub struct Moment {
    /// How far the list is scrolled, in logical pixels.
    pub scroll: f32,
    /// The card under the pointer.
    pub hovered: Option<usize>,
    /// Whether the caret of the search field shows.
    pub caret: bool,
    /// How frosted the bar over the list is.
    pub glass: Glass,
    /// A dialog on frosted glass over everything.
    pub dialog: bool,
}

#[derive(Clone, Copy, Default, PartialEq)]
pub enum Glass {
    #[default]
    None,
    Frosted,
    Liquid,
}

pub struct Screen {
    text: CosmicTextSystem,
    atlas: Arc<dyn PlatformAtlas>,
    glass: Shader,
    size: Size<DevicePixels>,
    scale: f32,
}

impl Screen {
    pub fn new(atlas: Arc<dyn PlatformAtlas>, size: Size<DevicePixels>, scale: f32) -> Self {
        let fonts = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../assets/fonts");
        Self {
            text: CosmicTextSystem::new_legacy_windows(&LegacyFontOptions {
                system_font_fallback: "IBM Plex Sans".to_string(),
                extra_font_dirs: vec![fonts],
                include_windows_fonts_dir: false,
                locale: "en-US".to_string(),
            }),
            atlas,
            glass: Shader::new(
                ShaderSource::new("haus.liquid-glass.v1", LIQUID_GLASS)
                    .samples_backdrop(true)
                    .custom_shape_alpha(true),
            )
            .expect("the shader of the glass"),
            size,
            scale,
        }
    }

    /// The scene of the screen at `moment`.
    pub fn at(&self, moment: Moment) -> Scene {
        let mut scene = Scene::default();
        let width = self.size.width.0 as f32 / self.scale;
        let height = self.size.height.0 as f32 / self.scale;
        let whole = self.rect(0., 0., width, height);
        scene.insert_primitive(Quad {
            bounds: whole,
            content_mask: ContentMask { bounds: whole },
            background: linear_gradient(
                160.,
                linear_color_stop(hsla(0.62, 0.35, 0.16, 1.), 0.),
                linear_color_stop(hsla(0.75, 0.30, 0.10, 1.), 1.),
            ),
            ..Default::default()
        });

        // The list, with rounded corners of its own as a scroll view has them.
        let list = self.rect(240., 0., width - 240., height);
        scene.push_filter(
            list,
            list,
            list.center(),
            list,
            Filter {
                fade_bottom: 24. * self.scale,
                ..Default::default()
            },
        );
        let columns = (((width - 280.) / 220.) as usize).max(1);
        for index in 0..60 {
            let x = 260. + (index % columns) as f32 * 220.;
            let y = 80. + (index / columns) as f32 * 132. - moment.scroll;
            if y < -140. || y > height + 20. {
                continue;
            }
            self.card(&mut scene, list, index, x, y, moment.hovered == Some(index));
        }
        scene.pop_filter();

        // The sidebar.
        let sidebar = self.rect(0., 0., 240., height);
        self.fill(&mut scene, sidebar, whole, 0., hsla(0.62, 0.2, 0.13, 1.));
        self.fill(
            &mut scene,
            self.rect(12., 16., 216., 32.),
            whole,
            8.,
            hsla(0., 0., 1., 0.08),
        );
        self.line(
            &mut scene,
            whole,
            "Search rooms",
            24.,
            37.,
            14.,
            hsla(0., 0., 1., 0.6),
        );
        if moment.caret {
            self.fill(
                &mut scene,
                self.rect(120., 23., 1.5, 18.),
                whole,
                0.,
                hsla(0.6, 0.9, 0.6, 1.),
            );
        }
        for (row, name) in [
            "Home",
            "Living room",
            "Kitchen",
            "Bedroom",
            "Garage",
            "Garden",
            "Energy",
        ]
        .iter()
        .enumerate()
        {
            let y = 64. + row as f32 * 36.;
            if row == 1 {
                self.fill(
                    &mut scene,
                    self.rect(12., y, 216., 32.),
                    whole,
                    8.,
                    hsla(0.6, 0.7, 0.5, 0.35),
                );
            }
            self.line(
                &mut scene,
                whole,
                name,
                24.,
                y + 21.,
                14.,
                hsla(0., 0., 0.95, 1.),
            );
        }

        match moment.glass {
            Glass::None => {}
            Glass::Frosted => {
                self.frosted(&mut scene, self.rect(256., 12., width - 272., 52.), 24.)
            }
            Glass::Liquid => self.liquid(&mut scene, self.rect(256., 12., width - 272., 52.)),
        }
        if moment.dialog {
            self.fill(&mut scene, whole, whole, 0., hsla(0., 0., 0., 0.35));
            self.frosted(
                &mut scene,
                self.rect(width / 2. - 240., height / 2. - 180., 480., 360.),
                30.,
            );
            self.line(
                &mut scene,
                whole,
                "Turn everything off?",
                width / 2. - 210.,
                height / 2. - 130.,
                20.,
                hsla(0., 0., 1., 1.),
            );
        }
        scene.finish();
        scene
    }

    fn card(
        &self,
        scene: &mut Scene,
        list: Bounds<ScaledPixels>,
        index: usize,
        x: f32,
        y: f32,
        hovered: bool,
    ) {
        let bounds = self.rect(x, y, 204., 116.);
        let corner_radii = Corners::all(ScaledPixels(18. * self.scale));
        scene.insert_primitive(Shadow {
            order: 0,
            blur_radius: ScaledPixels(12. * self.scale),
            bounds,
            corner_radii,
            content_mask: ContentMask { bounds: list },
            color: hsla(0., 0., 0., 0.4),
            element_bounds: bounds,
            element_corner_radii: corner_radii,
            inset: 0,
            element_corner_smoothing: 0.6,
        });
        scene.insert_primitive(Quad {
            bounds,
            content_mask: ContentMask { bounds: list },
            background: hsla(0.62, 0.15, if hovered { 0.32 } else { 0.24 }, 1.).into(),
            border_color: hsla(0., 0., 1., 0.12),
            border_widths: Edges::all(ScaledPixels(self.scale)),
            corner_radii,
            corner_smoothing: 0.6,
            ..Default::default()
        });
        let hue = (index as f32 * 0.13).fract();
        self.fill(
            scene,
            self.rect(x + 16., y + 16., 36., 36.),
            list,
            18.,
            hsla(hue, 0.7, 0.55, 1.),
        );
        self.line(
            scene,
            list,
            "Ceiling light",
            x + 16.,
            y + 74.,
            14.,
            hsla(0., 0., 1., 1.),
        );
        self.line(
            scene,
            list,
            "On, 72% brightness",
            x + 16.,
            y + 94.,
            12.,
            hsla(0., 0., 1., 0.6),
        );
    }

    fn frosted(&self, scene: &mut Scene, bounds: Bounds<ScaledPixels>, blur: f32) {
        let corner_radii = Corners::all(ScaledPixels(20. * self.scale));
        scene.insert_primitive(Backdrop {
            order: 0,
            corner_smoothing: 0.6,
            blur: blur * self.scale,
            opacity: 1.,
            bounds,
            content_mask: ContentMask { bounds },
            corner_radii,
            tone: BackdropTone {
                saturation: 1.4,
                ..Default::default()
            },
        });
        scene.insert_primitive(Quad {
            bounds,
            content_mask: ContentMask { bounds },
            background: hsla(0.62, 0.2, 0.2, 0.55).into(),
            border_color: hsla(0., 0., 1., 0.18),
            border_widths: Edges::all(ScaledPixels(self.scale)),
            corner_radii,
            corner_smoothing: 0.6,
            ..Default::default()
        });
    }

    fn liquid(&self, scene: &mut Scene, bounds: Bounds<ScaledPixels>) {
        let mut params = [0.; kgx::SHADER_PARAM_COUNT];
        let dials = [
            20., 14., 1.5, 0.9, 0.3, 1.25, 0.65, 0.35, 0., 1., 0.2, 1., 1.,
        ];
        params[..dials.len()].copy_from_slice(&dials);
        let mut colors = [[0.; 4]; kgx::SHADER_COLOR_COUNT];
        colors[0] = [0.1, 0.12, 0.16, 1.];
        scene.insert_primitive(ShaderQuad {
            order: 0,
            shader: self.glass.id(),
            opacity: 1.,
            time: 0.,
            bounds,
            content_mask: ContentMask { bounds },
            corner_radii: Corners::all(ScaledPixels(20. * self.scale)),
            scale_factor: self.scale,
            corner_smoothing: 1.,
            flags: kgx::SHADER_FLAG_SAMPLES_BACKDROP | kgx::SHADER_FLAG_CUSTOM_SHAPE_ALPHA,
            backdrop_blur_radius: 8. * self.scale,
            params,
            colors,
        });
    }

    fn fill(
        &self,
        scene: &mut Scene,
        bounds: Bounds<ScaledPixels>,
        mask: Bounds<ScaledPixels>,
        radius: f32,
        color: Hsla,
    ) {
        scene.insert_primitive(Quad {
            bounds,
            content_mask: ContentMask { bounds: mask },
            background: color.into(),
            corner_radii: Corners::all(ScaledPixels(radius * self.scale)),
            ..Default::default()
        });
    }

    #[allow(clippy::too_many_arguments)]
    fn line(
        &self,
        scene: &mut Scene,
        mask: Bounds<ScaledPixels>,
        text: &str,
        x: f32,
        baseline: f32,
        font_size: f32,
        color: Hsla,
    ) {
        let font_id = self
            .text
            .font_id(&kgx::font("IBM Plex Sans"))
            .expect("the font of the engine");
        let runs = [FontRun {
            len: text.len(),
            font_id,
            letter_spacing: px(0.),
        }];
        for run in &self.text.layout_line(text, px(font_size), &runs).runs {
            for glyph in &run.glyphs {
                let params = RenderGlyphParams {
                    font_id: run.font_id,
                    glyph_id: glyph.id,
                    font_size: px(font_size),
                    subpixel_variant: point(0, 0),
                    scale_factor: self.scale,
                    is_emoji: glyph.is_emoji,
                    subpixel_rendering: false,
                    dilation: 0,
                };
                let Ok(raster) = self.text.glyph_raster_bounds(&params) else {
                    continue;
                };
                if raster.size.width.0 <= 0 || raster.size.height.0 <= 0 {
                    continue;
                }
                let tile = self
                    .atlas
                    .get_or_insert_with(&AtlasKey::Glyph(params.clone()), &mut || {
                        let (size, bytes) = self.text.rasterize_glyph(&params, raster)?;
                        Ok(Some((size, Cow::Owned(bytes))))
                    })
                    .expect("room in the atlas")
                    .expect("a glyph with an outline");
                let left = ((x + glyph.position.x.as_f32()) * self.scale).floor();
                let top = ((baseline + glyph.position.y.as_f32()) * self.scale).floor();
                scene.insert_primitive(MonochromeSprite {
                    order: 0,
                    pad: 0,
                    bounds: Bounds {
                        origin: point(
                            ScaledPixels(left + raster.origin.x.0 as f32),
                            ScaledPixels(top + raster.origin.y.0 as f32),
                        ),
                        size: raster.size.map(|side| ScaledPixels(side.0 as f32)),
                    },
                    content_mask: ContentMask { bounds: mask },
                    color,
                    tile,
                    transformation: TransformationMatrix::unit(),
                });
            }
        }
    }

    fn rect(&self, x: f32, y: f32, width: f32, height: f32) -> Bounds<ScaledPixels> {
        let at = |value: f32| ScaledPixels((value * self.scale).round());
        Bounds {
            origin: point(at(x), at(y)),
            size: size(at(width), at(height)),
        }
    }
}

/// The frames of a benchmark: what it is called and what the screen shows at a step.
pub const CASES: [(&str, fn(usize) -> Moment); 7] = [
    ("idle", |_| Moment {
        glass: Glass::Frosted,
        ..Default::default()
    }),
    ("caret", |step| Moment {
        caret: step % 2 == 0,
        glass: Glass::Frosted,
        ..Default::default()
    }),
    ("hover", |step| Moment {
        hovered: Some(step % 6),
        ..Default::default()
    }),
    ("scroll", |step| Moment {
        scroll: (step * 7) as f32,
        ..Default::default()
    }),
    ("scroll under frosted", |step| Moment {
        scroll: (step * 7) as f32,
        glass: Glass::Frosted,
        ..Default::default()
    }),
    ("scroll under liquid", |step| Moment {
        scroll: (step * 7) as f32,
        glass: Glass::Liquid,
        ..Default::default()
    }),
    ("hover over dialog", |step| Moment {
        hovered: Some(step % 6),
        glass: Glass::Frosted,
        dialog: true,
        ..Default::default()
    }),
];
