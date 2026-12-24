// SPDX-License-Identifier: Apache-2.0

//! The order a scene is drawn in: batches, and the layers that open and close around them.

use kgx::{Bounds, PrimitiveBatch, ScaledPixels, Scene};

use super::program::{ClassifiedShader, classify_shader};

const MAX_LAYER_DEPTH: usize = 4;

pub(crate) enum Step {
    /// Everything up to the matching [`Step::Close`] goes into a buffer of its own.
    Open(Layer),
    /// The innermost layer goes on as this effect of the scene, a neighbour with the same filter.
    Merge(usize),
    Close(Layer),
    Draw(PrimitiveBatch),
}

/// A layer from its first batch to its last.
#[derive(Clone, Copy)]
pub(crate) struct Layer {
    /// Its effect in the scene, the last one when neighbours were merged.
    pub(crate) effect: usize,
    /// Where it comes back into the frame.
    pub(crate) clip: Bounds<ScaledPixels>,
    /// Whether something in it reads what lies under it.
    pub(crate) reads_backdrop: bool,
}

/// Walks through `scene` once.
pub(crate) fn steps(scene: &Scene) -> Vec<Step> {
    let mut walk = Walk::default();
    for batch in scene.batches() {
        if !scene.effects.is_empty() {
            let wanted = scene
                .filtered(scene.batch_order(&batch))
                .map(|index| scene.filter_chain(index))
                .unwrap_or_default();
            walk.enter(scene, &wanted);
        }
        if reads_backdrop(scene, &batch) {
            for (_, layer) in &mut walk.open {
                layer.reads_backdrop = true;
            }
        }
        walk.steps.push(Step::Draw(batch));
    }
    while !walk.open.is_empty() {
        walk.close();
    }
    walk.steps
}

/// The shader of a batch, if it reads what lies under it.
pub(crate) fn sampling_shader(scene: &Scene, batch: &PrimitiveBatch) -> Option<ClassifiedShader> {
    let PrimitiveBatch::Shaders { shader, range } = batch else {
        return None;
    };
    let first = scene.shaders.get(range.start)?;
    let classified = classify_shader(*shader, first.flags);
    classified.samples_backdrop.then_some(classified)
}

fn reads_backdrop(scene: &Scene, batch: &PrimitiveBatch) -> bool {
    matches!(batch, PrimitiveBatch::Backdrops(_)) || sampling_shader(scene, batch).is_some()
}

#[derive(Default)]
struct Walk {
    steps: Vec<Step>,
    /// The open layers with the steps that opened them.
    open: Vec<(usize, Layer)>,
}

impl Walk {
    /// Closes and opens layers until those of `wanted` are open, from the outermost in.
    fn enter(&mut self, scene: &Scene, wanted: &[usize]) {
        let shared = self
            .open
            .iter()
            .zip(wanted)
            .take_while(|((_, layer), next)| layer.effect == **next)
            .count();
        let mut merged = false;
        while self.open.len() > shared {
            if self.open.len() == shared + 1
                && wanted.len() == self.open.len()
                && let Some((_, layer)) = self.open.last_mut()
            {
                let next = scene.effects[wanted[shared]];
                if scene.effects[layer.effect].can_merge_with(&next) {
                    layer.effect = wanted[shared];
                    layer.clip = layer.clip.union(&next.destination_clip());
                    self.steps.push(Step::Merge(layer.effect));
                    merged = true;
                    break;
                }
            }
            self.close();
        }
        for effect in wanted.iter().skip(shared + usize::from(merged)) {
            if self.open.len() >= MAX_LAYER_DEPTH {
                break;
            }
            let layer = Layer {
                effect: *effect,
                clip: scene.effects[*effect].destination_clip(),
                reads_backdrop: false,
            };
            self.open.push((self.steps.len(), layer));
            self.steps.push(Step::Open(layer));
        }
    }

    fn close(&mut self) {
        let Some((opened_at, layer)) = self.open.pop() else {
            return;
        };
        // Whoever opens the layer already has to know how far it reaches.
        if let Some(Step::Open(opened)) = self.steps.get_mut(opened_at) {
            opened.clip = layer.clip;
            opened.reads_backdrop = layer.reads_backdrop;
        }
        self.steps.push(Step::Close(layer));
    }
}
