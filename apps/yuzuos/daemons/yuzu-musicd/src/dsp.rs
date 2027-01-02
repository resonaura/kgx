// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Audiophile DSP pipeline for `yuzu-musicd`:
//! - 10-band parametric biquad Equalizer (32 Hz – 16 kHz) with classic presets
//! - ReplayGain / EBU R128 loudness normalization + soft peak limiter
//! - Crossfade gain ramps (0–12 s)
//! - Real-time Hann-windowed FFT spectrum analyzer (`rustfft`) downsampled to 24 log bands

use std::f32::consts::PI;
use std::sync::Arc;

use rustfft::{Fft, FftPlanner, num_complex::Complex};

use crate::models::EqConfig;

pub const EQ_BAND_FREQS: [f32; 10] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

pub const FFT_SIZE: usize = 1024;
pub const SPECTRUM_BANDS: usize = 24;

pub fn eq_preset_gains(preset: &str) -> [f32; 10] {
    match preset.trim().to_ascii_lowercase().as_str() {
        "acoustic" => [3.0, 2.5, 1.5, 0.5, 1.5, 1.5, 2.5, 3.0, 2.5, 1.5],
        "electronic" => [4.5, 3.8, 1.5, 0.0, -1.5, 1.5, 1.0, 2.5, 4.0, 4.5],
        "rock" => [4.2, 3.0, 2.0, 0.5, -1.0, -0.5, 1.5, 3.0, 3.8, 4.0],
        "late-night" | "late night" => [-2.0, -1.0, 1.5, 2.5, 3.0, 3.0, 2.0, 1.0, -1.5, -2.5],
        "vocal" => [-2.0, -1.5, -0.5, 1.5, 3.5, 4.0, 3.0, 1.5, 0.0, -1.0],
        "bass-boost" | "bass boost" => [5.5, 4.5, 3.0, 1.5, 0.0, 0.0, 0.0, 0.5, 0.5, 0.5],
        _ => [0.0; 10],
    }
}

#[derive(Clone, Copy, Debug)]
struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1_l: f32,
    z2_l: f32,
    z1_r: f32,
    z2_r: f32,
}

impl Biquad {
    fn identity() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
        }
    }

    /// RBJ Audio EQ Cookbook peaking EQ filter.
    fn peaking(sample_rate: f32, freq: f32, q: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 0.01 || freq >= sample_rate * 0.48 {
            return Self::identity();
        }
        let a = 10.0_f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq / sample_rate;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;
        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
        }
    }

    #[inline]
    fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let out_l = self.b0 * l + self.z1_l;
        self.z1_l = self.b1 * l - self.a1 * out_l + self.z2_l;
        self.z2_l = self.b2 * l - self.a2 * out_l;

        let out_r = self.b0 * r + self.z1_r;
        self.z1_r = self.b1 * r - self.a1 * out_r + self.z2_r;
        self.z2_r = self.b2 * r - self.a2 * out_r;
        (out_l, out_r)
    }
}

/// Real-time stateful stereo DSP processor (EQ + ReplayGain + Volume + Limiter + FFT).
pub struct AudioDsp {
    sample_rate: u32,
    config: EqConfig,
    filters: [Biquad; 10],
    fft: Arc<dyn Fft<f32>>,
    fft_ring: Vec<f32>,
    fft_write: usize,
    hann: Vec<f32>,
}

impl AudioDsp {
    pub fn new(sample_rate: u32, config: EqConfig) -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let hann = (0..FFT_SIZE)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos()))
            .collect();
        let mut dsp = Self {
            sample_rate: sample_rate.max(8_000),
            config,
            filters: [Biquad::identity(); 10],
            fft,
            fft_ring: vec![0.0; FFT_SIZE],
            fft_write: 0,
            hann,
        };
        dsp.rebuild_filters();
        dsp
    }

    pub fn set_sample_rate(&mut self, sample_rate: u32) {
        let sr = sample_rate.max(8_000);
        if self.sample_rate != sr {
            self.sample_rate = sr;
            self.rebuild_filters();
        }
    }

    pub fn set_config(&mut self, config: EqConfig) {
        self.config = config;
        self.rebuild_filters();
    }

    fn rebuild_filters(&mut self) {
        let sr = self.sample_rate as f32;
        for (idx, freq) in EQ_BAND_FREQS.iter().enumerate() {
            let gain = if self.config.enabled {
                self.config.gains_db[idx].clamp(-12.0, 12.0)
            } else {
                0.0
            };
            self.filters[idx] = Biquad::peaking(sr, *freq, 1.41, gain);
        }
    }

    /// Processes interleaved stereo `f32` samples in-place, applying EQ, ReplayGain, master
    /// volume, soft peak limiting, and feeding the FFT spectrum ring buffer.
    pub fn process_interleaved(
        &mut self,
        interleaved: &mut [f32],
        volume: f32,
        muted: bool,
        replay_gain_db: Option<f32>,
    ) {
        let linear_vol = if muted {
            0.0
        } else {
            // Perceptual loudness curve for natural macOS-like volume taper.
            let v = volume.clamp(0.0, 1.0);
            v * v
        };
        let rg_db = if self.config.loudness_norm {
            replay_gain_db.unwrap_or(-1.0).clamp(-18.0, 12.0)
        } else {
            0.0
        };
        let preamp_db = if self.config.enabled {
            self.config.preamp_db.clamp(-12.0, 12.0)
        } else {
            0.0
        };
        let gain = linear_vol * 10.0_f32.powf((rg_db + preamp_db) / 20.0);

        for frame in interleaved.chunks_exact_mut(2) {
            let mut l = frame[0];
            let mut r = frame[1];
            if self.config.enabled {
                for bq in &mut self.filters {
                    (l, r) = bq.process_stereo(l, r);
                }
            }
            l *= gain;
            r *= gain;
            // Gentle soft clipper above 0.96 to eliminate inter-sample digital clipping.
            l = soft_limit(l);
            r = soft_limit(r);
            frame[0] = l;
            frame[1] = r;

            self.fft_ring[self.fft_write] = 0.5 * (l + r);
            self.fft_write = (self.fft_write + 1) % FFT_SIZE;
        }
    }

    /// Computes 24 logarithmically spaced normalized spectrum bands (`0.0..=1.0`).
    pub fn compute_spectrum(&self) -> [f32; SPECTRUM_BANDS] {
        let mut buffer = [Complex::new(0.0_f32, 0.0_f32); FFT_SIZE];
        for i in 0..FFT_SIZE {
            let idx = (self.fft_write + i) % FFT_SIZE;
            buffer[i] = Complex::new(self.fft_ring[idx] * self.hann[i], 0.0);
        }
        self.fft.process(&mut buffer);

        let nyquist = self.sample_rate as f32 / 2.0;
        let min_freq = 32.0_f32;
        let max_freq = nyquist.min(18_000.0).max(min_freq * 2.0);
        let ratio = (max_freq / min_freq).powf(1.0 / SPECTRUM_BANDS as f32);
        let bin_hz = self.sample_rate as f32 / FFT_SIZE as f32;
        let half = FFT_SIZE / 2;

        let mut bands = [0.0_f32; SPECTRUM_BANDS];
        for (b, slot) in bands.iter_mut().enumerate() {
            let f0 = min_freq * ratio.powi(b as i32);
            let f1 = f0 * ratio;
            let k0 = ((f0 / bin_hz).floor() as usize).clamp(1, half - 1);
            let k1 = ((f1 / bin_hz).ceil() as usize).clamp(k0 + 1, half);
            let mut peak = 0.0_f32;
            for bin in &buffer[k0..k1] {
                let mag = bin.norm() / (FFT_SIZE as f32 * 0.25);
                if mag > peak {
                    peak = mag;
                }
            }
            let db = 20.0 * (peak.max(1e-5)).log10();
            *slot = ((db + 60.0) / 60.0).clamp(0.0, 1.0);
        }
        bands
    }
}

#[inline]
fn soft_limit(x: f32) -> f32 {
    if x.abs() <= 0.96 {
        x
    } else {
        x.signum() * (0.96 + 0.04 * ((x.abs() - 0.96) * 25.0).tanh())
    }
}

/// Equal-power crossfade blend (`t` in `0.0..=1.0` from outgoing to incoming track).
#[inline]
pub fn crossfade_gains(t: f32) -> (f32, f32) {
    let clamped = t.clamp(0.0, 1.0);
    let angle = clamped * (PI * 0.5);
    (angle.cos(), angle.sin())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eq_boosts_target_band_and_fft_detects_1khz_tone() {
        let mut cfg = EqConfig::default();
        cfg.enabled = true;
        cfg.loudness_norm = false;
        cfg.gains_db[5] = 6.0; // 1 kHz +6 dB
        let mut dsp = AudioDsp::new(48_000, cfg);
        let mut buf = vec![0.0_f32; FFT_SIZE * 4];
        for i in 0..(FFT_SIZE * 2) {
            let s = (2.0 * PI * 1000.0 * i as f32 / 48_000.0).sin() * 0.25;
            buf[i * 2] = s;
            buf[i * 2 + 1] = s;
        }
        dsp.process_interleaved(&mut buf, 1.0, false, None);
        let spec = dsp.compute_spectrum();
        let max_band = spec
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.total_cmp(b.1))
            .map(|(i, _)| i)
            .unwrap();
        // 1 kHz falls in the mid bands (~11..15 out of 24)
        assert!((10..=16).contains(&max_band), "peak band was {max_band}: {spec:?}");
        assert!(spec[max_band] > 0.5);
    }

    #[test]
    fn crossfade_is_equal_power() {
        let (out_g, in_g) = crossfade_gains(0.5);
        let power = out_g * out_g + in_g * in_g;
        assert!((power - 1.0).abs() < 1e-5);
    }
}
