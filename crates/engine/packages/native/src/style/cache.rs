//! Compiled base styles and pre-resolved background shaders for ordinary retained host elements.

use std::sync::{Arc, Weak};

use kgx::StyleRefinement;
use rustc_hash::FxHashMap;

use crate::compositor::{resolve_background_shaders, ResolvedBackgroundShader};

use super::StyleDesc;

const MAX_STYLES: usize = 4096;

pub(crate) struct CachedHostStyle {
    style: Weak<StyleDesc>,
    pub refinement: StyleRefinement,
    pub shaders: Option<Box<[ResolvedBackgroundShader]>>,
}

#[derive(Default)]
pub(crate) struct HostStyles {
    styles: FxHashMap<*const StyleDesc, CachedHostStyle>,
}

impl HostStyles {
    pub fn resolve_entry(&mut self, style: &Arc<StyleDesc>) -> &CachedHostStyle {
        let key = Arc::as_ptr(style);
        if self.styles.contains_key(&key) {
            return self.styles.get(&key).expect("just checked");
        }
        if self.styles.len() >= MAX_STYLES {
            self.styles
                .retain(|_, entry| entry.style.strong_count() > 0);
            if self.styles.len() >= MAX_STYLES {
                self.styles.clear();
            }
        }
        let refinement = crate::renderer::apply_styles(StyleRefinement::default(), style);
        let shaders = resolve_background_shaders(style);
        // The weak pointer prevents key reuse and does not retain the input style.
        self.styles.insert(
            key,
            CachedHostStyle {
                style: Arc::downgrade(style),
                refinement,
                shaders,
            },
        );
        self.styles.get(&key).expect("just inserted")
    }

    pub fn prune(&mut self) {
        if self.styles.len() >= MAX_STYLES {
            self.styles
                .retain(|_, entry| entry.style.strong_count() > 0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cached_glass_tracks_pixels_but_only_the_animated_shader_tracks_time() {
        let mut styles = HostStyles::default();
        let style = Arc::new(StyleDesc {
            liquid_glass: Some(serde_json::from_str(r#"{"blurRadius":12}"#).unwrap()),
            shader: Some(serde_json::from_str(r#"{
                "label":"test.time",
                "animated":true,
                "wgsl":"fn shade(input: ShaderInput) -> vec4<f32> { return vec4<f32>(sin(input.time)); }"
            }"#).unwrap()),
            ..Default::default()
        });
        let shaders = styles.resolve_entry(&style).shaders.as_deref().unwrap();
        assert_eq!(shaders.len(), 2);
        assert!(shaders[0].shader.samples_backdrop());
        assert_eq!(shaders[0].instance.backdrop_blur_radius, kgx::px(12.0));
        assert!(!shaders[0].uses_live_time);
        assert_eq!(shaders[0].instance.time, 0.0);
        assert!(shaders[1].uses_live_time);
    }
}
