// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Zero-copy-friendly hardware H.264/HEVC video decoding (Intel VA-API / Quick Sync via FFmpeg or
//! GStreamer with automatic software fallback and full-range BT.709 accuracy) and named PipeWire
//! audio playback stream (`Phone Mirror`).

use std::path::Path;
use std::process::Command;

use tokio::io::AsyncWriteExt;
use tokio::process::{Child, ChildStdin};

pub const PIPEWIRE_STREAM_NAME: &str = "Phone Mirror";

#[derive(Clone, Debug)]
pub struct RawVideoChunk {
    pub codec: String,
    pub pts_ms: u64,
    pub is_sps_pps: bool,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HwDecoderKind {
    VaapiFfmpeg,
    VaapiGstreamer,
    SoftwareFfmpeg,
    Passthrough,
}

impl HwDecoderKind {
    pub fn label(&self) -> &'static str {
        match self {
            Self::VaapiFfmpeg => "vaapi (ffmpeg)",
            Self::VaapiGstreamer => "vaapi (gstreamer)",
            Self::SoftwareFfmpeg => "software (ffmpeg)",
            Self::Passthrough => "direct",
        }
    }
}

/// Probes Intel/AMD VA-API render node (`/dev/dri/renderD128`) and installed decoder pipelines.
pub fn probe_hw_decoder() -> HwDecoderKind {
    let has_render_node = Path::new("/dev/dri/renderD128").exists();
    let has_ffmpeg = command_exists("ffmpeg");
    let has_gst = command_exists("gst-launch-1.0");
    if has_render_node && has_ffmpeg {
        HwDecoderKind::VaapiFfmpeg
    } else if has_render_node && has_gst {
        HwDecoderKind::VaapiGstreamer
    } else if has_ffmpeg {
        HwDecoderKind::SoftwareFfmpeg
    } else {
        HwDecoderKind::Passthrough
    }
}

/// Builds the low-latency FFmpeg decode argument list preserving full-range BT.709 color accuracy.
pub fn build_ffmpeg_decode_args(kind: &HwDecoderKind, codec: &str) -> Vec<String> {
    let mut args = vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-fflags".into(),
        "nobuffer".into(),
        "-flags".into(),
        "low_delay".into(),
    ];
    if *kind == HwDecoderKind::VaapiFfmpeg {
        args.extend([
            "-hwaccel".into(),
            "vaapi".into(),
            "-hwaccel_device".into(),
            "/dev/dri/renderD128".into(),
        ]);
    }
    args.extend([
        "-f".into(),
        if codec == "hevc" { "hevc" } else { "h264" }.into(),
        "-i".into(),
        "pipe:0".into(),
        "-vf".into(),
        "scale=in_color_matrix=bt709:in_range=full:out_color_matrix=bt709:out_range=full".into(),
        "-pix_fmt".into(),
        "rgba".into(),
        "-f".into(),
        "rawvideo".into(),
        "pipe:1".into(),
    ]);
    args
}

/// Builds the named PipeWire playback command (`Phone Mirror`) so the audio stream appears in
/// the YuzuOS Control Center volume mixer.
pub fn build_pipewire_audio_args(sample_rate: u32, channels: u8, volume: f32) -> Vec<String> {
    vec![
        "--playback".into(),
        "--rate".into(),
        sample_rate.to_string(),
        "--channels".into(),
        channels.to_string(),
        "--format".into(),
        "s16".into(),
        "--volume".into(),
        format!("{:.2}", volume.clamp(0.0, 1.0)),
        "--media-name".into(),
        PIPEWIRE_STREAM_NAME.into(),
        "--properties".into(),
        format!("application.name=\"{PIPEWIRE_STREAM_NAME}\" media.role=Phone"),
        "-".into(),
    ]
}

/// Live named PipeWire audio sink for mirrored phone audio.
pub struct PipeWireAudioSink {
    muted: bool,
    volume: f32,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
}

impl PipeWireAudioSink {
    pub fn new() -> Self {
        Self {
            muted: false,
            volume: 0.85,
            child: None,
            stdin: None,
        }
    }

    pub fn start(&mut self) {
        if self.child.is_some() || !command_exists("pw-cat") {
            return;
        }
        let args = build_pipewire_audio_args(48_000, 2, if self.muted { 0.0 } else { self.volume });
        let mut cmd = tokio::process::Command::new("pw-cat");
        cmd.args(args)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        if let Ok(mut child) = cmd.spawn() {
            self.stdin = child.stdin.take();
            self.child = Some(child);
        }
    }

    pub async fn write_pcm(&mut self, pcm_s16le: &[u8]) {
        if self.muted || pcm_s16le.is_empty() {
            return;
        }
        if let Some(stdin) = &mut self.stdin {
            let _ = stdin.write_all(pcm_s16le).await;
        }
    }

    pub fn set_audio(&mut self, muted: bool, volume: f32) {
        let changed = self.muted != muted || (self.volume - volume).abs() > 0.02;
        self.muted = muted;
        self.volume = volume.clamp(0.0, 1.0);
        if changed && self.child.is_some() {
            self.stop();
            if !self.muted {
                self.start();
            }
        }
    }

    pub fn stop(&mut self) {
        self.stdin = None;
        if let Some(mut child) = self.child.take() {
            let _ = child.start_kill();
        }
    }
}

impl Drop for PipeWireAudioSink {
    fn drop(&mut self) {
        self.stop();
    }
}

fn command_exists(name: &str) -> bool {
    Command::new("which")
        .arg(name)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ffmpeg_vaapi_and_pipewire_commands_include_bt709_and_named_stream() {
        let vaapi = build_ffmpeg_decode_args(&HwDecoderKind::VaapiFfmpeg, "h264");
        assert!(vaapi.contains(&"vaapi".to_string()));
        assert!(vaapi.iter().any(|a| a.contains("bt709")));

        let pw = build_pipewire_audio_args(48_000, 2, 0.75);
        assert!(pw.contains(&PIPEWIRE_STREAM_NAME.to_string()));
        assert!(pw.iter().any(|a| a.contains("application.name=\"Phone Mirror\"")));
    }
}
