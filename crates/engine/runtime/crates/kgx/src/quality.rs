// SPDX-License-Identifier: Apache-2.0

//! How much a window spends on effects. Machines that draw with the CPU get fewer of them, step
//! by step. Text, layout and accessibility are the same at every level.

use std::{
    hint::black_box,
    sync::{LazyLock, OnceLock},
    time::Duration,
};

use scheduler::Instant;

use crate::{
    Backdrop, Background, Hsla, Quad, Rgba, Scene, ShaderQuad, color::BackgroundTag, shader_program,
};

/// The effects a window draws, from all of them to the fewest.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum RenderQuality {
    /// No blur, no shadows, no glass, and motion that is not essential stands still.
    Basic,
    /// Glass is a solid surface, shadows are narrow, and decorative shaders stand still.
    Light,
    /// Glass is frosted but bends no light, and decorative shaders move ten times a second.
    Balanced,
    /// Everything as the app painted it.
    #[default]
    Full,
}

impl RenderQuality {
    const ALL: [Self; 4] = [Self::Full, Self::Balanced, Self::Light, Self::Basic];

    /// How often a frame of this level goes over its pixels, roughly: `Full` with glass, wide
    /// shadows and gradients, `Basic` with surfaces and text only.
    fn passes(self) -> f64 {
        match self {
            Self::Full => 40.,
            Self::Balanced => 20.,
            Self::Light => 8.,
            Self::Basic => 4.,
        }
    }

    fn lower(self) -> Option<Self> {
        Self::ALL.into_iter().find(|level| *level < self)
    }

    fn higher(self) -> Option<Self> {
        Self::ALL.into_iter().rev().find(|level| *level > self)
    }

    /// The level with this name, as `KGX_QUALITY` gives it.
    pub fn named(name: &str) -> Option<Self> {
        match name {
            "full" => Some(Self::Full),
            "balanced" => Some(Self::Balanced),
            "light" => Some(Self::Light),
            "basic" => Some(Self::Basic),
            _ => None,
        }
    }
}

/// A frame that takes longer than this is felt as a stutter.
const SLOW: Duration = Duration::from_millis(33);
/// A frame that takes less leaves room for the next level.
const FAST: Duration = Duration::from_millis(8);
/// So many frames of the last [`WATCHED`] have to be slow before a level is given up.
const SLOW_FRAMES: u32 = 8;
const WATCHED: u32 = 12;
/// So many frames in a row have to be fast before the next level is tried.
const PATIENCE: u32 = 240;

/// Finds the level a window can keep up with, from what its frames take.
#[derive(Clone, Debug)]
pub(crate) struct QualityGovernor {
    level: RenderQuality,
    /// The level the app asked for.
    pinned: Option<RenderQuality>,
    /// The level that stays when the app asks for none, from `KGX_QUALITY` or for a test.
    held: Option<RenderQuality>,
    /// Whether the CPU draws. A GPU draws after the call returns, so its frames say nothing.
    on_cpu: bool,
    watched: u32,
    slow: u32,
    fast: u32,
    patience: u32,
}

impl QualityGovernor {
    /// For a window of `pixels` pixels. In a test the pictures must not depend on the machine.
    pub(crate) fn new(on_cpu: bool, pixels: u64, in_test: bool) -> Self {
        static NAMED: LazyLock<Option<RenderQuality>> = LazyLock::new(|| {
            let name = std::env::var("KGX_QUALITY").ok()?;
            let level = RenderQuality::named(&name);
            if level.is_none() && name != "auto" {
                log::warn!("KGX_QUALITY is full, balanced, light, basic or auto, not {name}");
            }
            level
        });
        let held = match in_test {
            true => Some(RenderQuality::Full),
            false => *NAMED,
        };
        let level = match on_cpu && held.is_none() {
            true => affordable(pixels, pixels_per_second()),
            false => RenderQuality::Full,
        };
        Self {
            level,
            pinned: None,
            held,
            on_cpu,
            watched: 0,
            slow: 0,
            fast: 0,
            patience: PATIENCE,
        }
    }

    pub(crate) fn level(&self) -> RenderQuality {
        self.pinned.or(self.held).unwrap_or(self.level)
    }

    pub(crate) fn on_cpu(&self) -> bool {
        self.on_cpu
    }

    /// Holds one level, or goes back to finding it. Says whether the level is another one now.
    pub(crate) fn pin(&mut self, level: Option<RenderQuality>) -> bool {
        let before = self.level();
        self.pinned = level;
        self.level() != before
    }

    /// Takes in what a frame took to draw. Says whether the level is another one now.
    pub(crate) fn record(&mut self, frame: Duration) -> bool {
        if !self.on_cpu || self.pinned.or(self.held).is_some() {
            return false;
        }
        self.fast = if frame <= FAST { self.fast + 1 } else { 0 };
        self.slow += u32::from(frame > SLOW);
        self.watched += 1;
        if self.slow >= SLOW_FRAMES
            && let Some(lower) = self.level.lower()
        {
            // The level above was too much, so it is tried again later and later.
            self.patience = self.patience.saturating_mul(4);
            self.go(lower);
            return true;
        }
        if self.fast >= self.patience
            && let Some(higher) = self.level.higher()
        {
            self.go(higher);
            return true;
        }
        if self.watched >= WATCHED {
            self.watched = 0;
            self.slow = 0;
        }
        false
    }

    fn go(&mut self, level: RenderQuality) {
        self.level = level;
        self.watched = 0;
        self.slow = 0;
        self.fast = 0;
    }
}

/// The best level whose whole frames stay under [`SLOW`].
fn affordable(pixels: u64, pixels_per_second: f64) -> RenderQuality {
    RenderQuality::ALL
        .into_iter()
        .find(|level| pixels as f64 * level.passes() / pixels_per_second <= SLOW.as_secs_f64())
        .unwrap_or(RenderQuality::Basic)
}

/// How many pixels all cores together blend in a second, measured once in about a millisecond.
fn pixels_per_second() -> f64 {
    static MEASURED: OnceLock<f64> = OnceLock::new();
    *MEASURED.get_or_init(|| {
        const PIXELS: usize = 64 * 1024;
        let mut row = vec![0x40_u8; PIXELS * 4];
        let mut fastest = Duration::MAX;
        for round in 0..3_u32 {
            let start = Instant::now();
            for value in black_box(&mut row).iter_mut() {
                let mixed = u32::from(*value) * 200 + (round + 90) * 55 + 127;
                *value = (mixed / 255) as u8;
            }
            fastest = fastest.min(start.elapsed());
        }
        black_box(&row);
        let cores = std::thread::available_parallelism().map_or(1, usize::from);
        PIXELS as f64 * cores as f64 / fastest.as_secs_f64().max(1e-9)
    })
}

/// The widest shadow of [`RenderQuality::Light`], in device pixels.
const NARROW_SHADOW: f32 = 8.;
/// How solid a surface is that stands in for glass, so that what is under it disturbs no text.
const SOLID: f32 = 0.94;

impl Scene {
    /// Takes effects out of a finished scene, down to `quality`. What the app painted stays in
    /// the paint operations, so later frames replay it unchanged.
    /// Windows do this by themselves; it is for hosts that draw scenes of their own.
    pub fn simplify(&mut self, quality: RenderQuality) {
        if quality == RenderQuality::Full {
            return;
        }
        self.simplify_shaders(quality);
        if quality > RenderQuality::Light {
            return;
        }
        self.solidify_backdrops();
        if quality == RenderQuality::Basic {
            self.shadows.clear();
            for effect in &mut self.effects {
                effect.filter.blur = 0.;
            }
        }
        for shadow in &mut self.shadows {
            shadow.blur_radius.0 = shadow.blur_radius.0.min(NARROW_SHADOW);
        }
    }

    fn simplify_shaders(&mut self, quality: RenderQuality) {
        let mut added = false;
        let mut kept = Vec::with_capacity(self.shaders.len());
        for mut shader in std::mem::take(&mut self.shaders) {
            if !samples_backdrop(&shader) {
                shader.time = match quality {
                    RenderQuality::Balanced => (shader.time * 10.).floor() / 10.,
                    _ => 0.,
                };
                kept.push(shader);
                continue;
            }
            added = true;
            self.backdrops.push(Backdrop {
                order: shader.order,
                corner_smoothing: shader.corner_smoothing,
                blur: shader.backdrop_blur_radius,
                opacity: shader.opacity,
                bounds: shader.bounds,
                content_mask: shader.content_mask,
                corner_radii: shader.corner_radii,
                ..Backdrop::default()
            });
            if let Some(tint) = tint(&shader) {
                self.quads.push(Quad {
                    order: shader.order,
                    bounds: shader.bounds,
                    content_mask: shader.content_mask,
                    background: tint.into(),
                    corner_radii: shader.corner_radii,
                    corner_smoothing: shader.corner_smoothing,
                    ..Quad::default()
                });
            }
        }
        self.shaders = kept;
        if added {
            self.backdrops.sort_by_key(|backdrop| backdrop.order);
            self.quads.sort_by_key(|quad| quad.order);
        }
    }

    /// Replaces frosted glass by the surface under it, nearly opaque.
    fn solidify_backdrops(&mut self) {
        let mut surfaces = Vec::with_capacity(self.backdrops.len());
        self.backdrops.retain_mut(|backdrop| {
            let Some(color) = surface_under(&self.quads, backdrop) else {
                // Without a surface there is no color to take, so a cheap blur has to do.
                backdrop.blur = backdrop.blur.min(NARROW_SHADOW);
                return true;
            };
            surfaces.push(Quad {
                order: backdrop.order,
                bounds: backdrop.bounds,
                content_mask: backdrop.content_mask,
                background: color.opacity(SOLID * backdrop.opacity).into(),
                corner_radii: backdrop.corner_radii,
                corner_smoothing: backdrop.corner_smoothing,
                ..Quad::default()
            });
            false
        });
        if !surfaces.is_empty() {
            // The sort is stable: a surface comes before the tint of the same glass.
            surfaces.append(&mut self.quads);
            self.quads = surfaces;
            self.quads.sort_by_key(|quad| quad.order);
        }
    }
}

fn samples_backdrop(shader: &ShaderQuad) -> bool {
    shader.flags & crate::SHADER_FLAG_SAMPLES_BACKDROP != 0
        || shader_program(shader.shader).is_some_and(|program| program.samples_backdrop)
}

/// The color a glass shader lays over the ground.
fn tint(shader: &ShaderQuad) -> Option<Hsla> {
    let program = shader_program(shader.shader)?;
    if program.label.as_ref() != "haus.liquid-glass.v1" {
        return None;
    }
    let [r, g, b, _] = shader.colors[0];
    let a = shader.params[10].clamp(0., 1.) * shader.opacity;
    (a > 0.).then(|| Rgba { r, g, b, a }.into())
}

/// The color of the last opaque quad under the middle of `glass`.
fn surface_under(quads: &[Quad], glass: &Backdrop) -> Option<Hsla> {
    let middle = glass.bounds.center();
    let end = quads.partition_point(|quad| quad.order < glass.order);
    quads[..end]
        .iter()
        .rev()
        .filter(|quad| quad.bounds.contains(&middle) && quad.content_mask.bounds.contains(&middle))
        .find_map(|quad| opaque_color(&quad.background))
}

fn opaque_color(background: &Background) -> Option<Hsla> {
    let color = match background.tag {
        BackgroundTag::Solid => background.solid,
        BackgroundTag::LinearGradient => background.colors[0].color,
        _ => return None,
    };
    (color.a >= 0.99).then_some(color)
}

#[cfg(test)]
#[path = "quality/tests.rs"]
mod tests;
