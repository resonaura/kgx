// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Multi-format audio decoder (Symphonia FLAC/ALAC/WAV/AIFF/MP3/AAC/OGG + FFmpeg fallback for
//! live HLS/Icecast streams) and native PipeWire raw f32 PCM output sink.

use std::fs::File;
use std::io::{Cursor, Write as _};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[derive(Clone, Debug)]
#[allow(dead_code)]
pub enum AudioInput {
    LocalFile(PathBuf),
    HttpUrl(String),
    MemoryBytes {
        bytes: Vec<u8>,
        ext_hint: Option<String>,
    },
}

/// Decoded stereo f32 PCM stream ready for DSP + PipeWire playback.
pub struct DecodedStream {
    pub sample_rate: u32,
    pub duration_ms: u64,
    /// Interleaved stereo f32 frames (`[L0, R0, L1, R1, ...]`).
    pub samples: Vec<f32>,
}

/// Native PipeWire playback sink via `pw-cat --playback --raw --format f32` with `media.role=Music`
/// and optional bit-perfect exclusive sample-rate passthrough (`node.force-rate=<sr>`). Falls back
/// cleanly to real-time clock pacing in headless CI without a PipeWire daemon.
pub struct PipeWireSink {
    pub sample_rate: u32,
    pub exclusive: bool,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    backend_name: String,
}

impl PipeWireSink {
    pub fn open(sample_rate: u32, exclusive: bool) -> Self {
        let mut props = String::from(
            "media.type=Audio media.category=Playback media.role=Music application.name=\"YuzuOS Music\" node.name=\"yuzu-musicd\"",
        );
        if exclusive {
            props.push_str(&format!(" node.force-rate={sample_rate}"));
        }
        let spawned = Command::new("pw-cat")
            .args([
                "--playback",
                "--raw",
                "--format",
                "f32",
                "--rate",
                &sample_rate.to_string(),
                "--channels",
                "2",
                "--latency",
                "40ms",
                "--properties",
                &props,
                "-",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        match spawned {
            Ok(mut child) => {
                let stdin = child.stdin.take();
                Self {
                    sample_rate,
                    exclusive,
                    child: Some(child),
                    stdin,
                    backend_name: if exclusive {
                        format!("pipewire-exclusive ({sample_rate}Hz)")
                    } else {
                        format!("pipewire ({sample_rate}Hz)")
                    },
                }
            }
            Err(_) => Self {
                sample_rate,
                exclusive,
                child: None,
                stdin: None,
                backend_name: "headless-clock".into(),
            },
        }
    }

    pub fn write_interleaved(&mut self, samples: &[f32]) {
        if let Some(ref mut stdin) = self.stdin {
            let bytes = unsafe {
                std::slice::from_raw_parts(
                    samples.as_ptr() as *const u8,
                    std::mem::size_of_val(samples),
                )
            };
            if stdin.write_all(bytes).is_err() {
                self.stdin = None;
            }
        } else {
            let frames = samples.len() / 2;
            let sleep_us = (frames as u64 * 1_000_000) / u64::from(self.sample_rate.max(8_000));
            std::thread::sleep(Duration::from_micros(sleep_us));
        }
    }

    pub fn backend_name(&self) -> &str {
        &self.backend_name
    }
}

impl Drop for PipeWireSink {
    fn drop(&mut self) {
        self.stdin.take();
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

/// Decodes a local file, HTTP URL, or in-memory audio blob via Symphonia (falling back to FFmpeg
/// for live HLS/Icecast or exotic codecs).
pub fn decode_input(input: &AudioInput) -> Result<DecodedStream> {
    match input {
        AudioInput::LocalFile(path) => {
            let file = File::open(path).with_context(|| format!("opening {}", path.display()))?;
            let ext = path.extension().and_then(|e| e.to_str()).map(ToOwned::to_owned);
            decode_symphonia(
                MediaSourceStream::new(Box::new(file), Default::default()),
                ext.as_deref(),
            )
            .or_else(|_| decode_via_ffmpeg(&path.to_string_lossy()))
        }
        AudioInput::MemoryBytes { bytes, ext_hint } => {
            let cursor = Cursor::new(bytes.clone());
            decode_symphonia(
                MediaSourceStream::new(Box::new(cursor), Default::default()),
                ext_hint.as_deref(),
            )
        }
        AudioInput::HttpUrl(url) => decode_via_ffmpeg(url),
    }
}

fn decode_symphonia(mss: MediaSourceStream, ext_hint: Option<&str>) -> Result<DecodedStream> {
    let mut hint = Hint::new();
    if let Some(ext) = ext_hint {
        hint.with_extension(ext);
    }
    let probed = symphonia::default::get_probe().format(
        &hint,
        mss,
        &FormatOptions::default(),
        &MetadataOptions::default(),
    )?;
    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| anyhow!("no audio track found"))?;
    let track_id = track.id;
    let codec_params = track.codec_params.clone();
    let sample_rate = codec_params.sample_rate.unwrap_or(44_100);
    let mut decoder =
        symphonia::default::get_codecs().make(&codec_params, &DecoderOptions::default())?;
    let mut out_samples = Vec::new();
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err)) if err.kind() == std::io::ErrorKind::UnexpectedEof => {
                break;
            }
            Err(SymphoniaError::ResetRequired) => break,
            Err(err) => return Err(anyhow!("symphonia demux error: {err}")),
        };
        if packet.track_id() != track_id {
            continue;
        }
        match decoder.decode(&packet) {
            Ok(decoded) => {
                let spec = *decoded.spec();
                let ch = spec.channels.count().max(1);
                let buf = sample_buf.get_or_insert_with(|| {
                    SampleBuffer::<f32>::new(decoded.capacity() as u64, spec)
                });
                buf.copy_interleaved_ref(decoded);
                let slice = buf.samples();
                if ch == 2 {
                    out_samples.extend_from_slice(slice);
                } else if ch == 1 {
                    for &s in slice {
                        out_samples.push(s);
                        out_samples.push(s);
                    }
                } else {
                    for frame in slice.chunks_exact(ch) {
                        out_samples.push(frame[0]);
                        out_samples.push(frame[1]);
                    }
                }
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    let duration_ms = ((out_samples.len() / 2) as u128 * 1000 / sample_rate.max(1) as u128) as u64;
    Ok(DecodedStream {
        sample_rate,
        duration_ms,
        samples: out_samples,
    })
}

fn decode_via_ffmpeg(source: &str) -> Result<DecodedStream> {
    let output = Command::new("ffmpeg")
        .args([
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            source,
            "-t",
            "900",
            "-f",
            "f32le",
            "-ac",
            "2",
            "-ar",
            "48000",
            "pipe:1",
        ])
        .output()
        .context("invoking ffmpeg fallback decoder")?;
    if !output.status.success() || output.stdout.is_empty() {
        return Err(anyhow!(
            "ffmpeg failed to decode {source}: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    let samples: Vec<f32> = output
        .stdout
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect();
    let duration_ms = ((samples.len() / 2) as u128 * 1000 / 48_000) as u64;
    Ok(DecodedStream {
        sample_rate: 48_000,
        duration_ms,
        samples,
    })
}
