// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Audiophile gapless + crossfade audio playback engine coordinating `decode.rs`, `dsp.rs`,
//! offline cache (`~/.cache/yuzu-musicd/`), and live FFT / playback IPC broadcasts.

use std::collections::VecDeque;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};

use anyhow::Result;
use reqwest::Client;
use serde_json::json;
use sha2::{Digest, Sha256};
use tokio::sync::{RwLock, broadcast, mpsc};

use crate::decode::{AudioInput, DecodedStream, PipeWireSink, decode_input};
use crate::dsp::{AudioDsp, SPECTRUM_BANDS, crossfade_gains};
use crate::models::{EqConfig, MusicTrack, PlaybackSnapshot, RepeatMode};

#[derive(Debug)]
pub enum EngineCommand {
    PlayTrack {
        track: MusicTrack,
        resolved_source: AudioInput,
        queue: Option<Vec<MusicTrack>>,
        index: Option<usize>,
    },
    PreloadNext {
        track: MusicTrack,
        resolved_source: AudioInput,
    },
    TogglePlayPause,
    SetPlaying(bool),
    SeekMs(u64),
    SetVolume(f32),
    SetMuted(bool),
    SetEq(EqConfig),
    SetShuffle(bool),
    SetRepeat(RepeatMode),
    Stop,
}

pub struct AudioEngine {
    tx: mpsc::UnboundedSender<EngineCommand>,
    state: Arc<RwLock<PlaybackSnapshot>>,
    spectrum: Arc<StdMutex<[f32; SPECTRUM_BANDS]>>,
    cache_dir: PathBuf,
}

impl AudioEngine {
    pub fn spawn(
        initial_eq: EqConfig,
        cache_dir: PathBuf,
        events: broadcast::Sender<serde_json::Value>,
        on_track_finished: mpsc::UnboundedSender<()>,
    ) -> Self {
        let (tx, mut rx) = mpsc::unbounded_channel::<EngineCommand>();
        let state = Arc::new(RwLock::new(PlaybackSnapshot {
            playing: false,
            buffering: false,
            position_ms: 0,
            duration_ms: 0,
            volume: 0.85,
            muted: false,
            shuffle: false,
            repeat: RepeatMode::Off,
            current: None,
            queue_index: 0,
            queue: Vec::new(),
            eq: initial_eq.clone(),
            output_sample_rate_hz: 48_000,
            sink_backend: "pipewire".into(),
        }));
        let spectrum = Arc::new(StdMutex::new([0.0_f32; SPECTRUM_BANDS]));

        let state_bg = Arc::clone(&state);
        let spectrum_bg = Arc::clone(&spectrum);
        let events_bg = events.clone();

        std::thread::Builder::new()
            .name("yuzu-musicd-audio".into())
            .spawn(move || {
                audio_worker_loop(
                    &mut rx,
                    state_bg,
                    spectrum_bg,
                    events_bg,
                    on_track_finished,
                    initial_eq,
                );
            })
            .expect("spawn audio worker thread");

        Self {
            tx,
            state,
            spectrum,
            cache_dir,
        }
    }

    pub fn send(&self, cmd: EngineCommand) {
        let _ = self.tx.send(cmd);
    }

    pub async fn snapshot(&self) -> PlaybackSnapshot {
        self.state.read().await.clone()
    }

    pub fn latest_spectrum(&self) -> [f32; SPECTRUM_BANDS] {
        *self.spectrum.lock().unwrap()
    }

    /// Downloads & caches a remote track into `~/.cache/yuzu-musicd/` for offline/instant replay.
    pub async fn cache_remote_track(
        &self,
        http: &Client,
        track_id: &str,
        url: &str,
    ) -> Result<(PathBuf, u64)> {
        fs::create_dir_all(&self.cache_dir)?;
        let ext = url
            .split('?')
            .next()
            .and_then(|u| u.rsplit('.').next())
            .filter(|e| e.len() <= 5 && e.chars().all(|c| c.is_ascii_alphanumeric()))
            .unwrap_or("audio");
        let hash = hex::encode(&Sha256::digest(track_id.as_bytes())[..12]);
        let dest = self.cache_dir.join(format!("{hash}.{ext}"));
        if dest.exists() {
            let len = fs::metadata(&dest)?.len();
            return Ok((dest, len));
        }
        let bytes = http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .bytes()
            .await?;
        let len = bytes.len() as u64;
        fs::write(&dest, &bytes)?;
        Ok((dest, len))
    }
}

fn audio_worker_loop(
    rx: &mut mpsc::UnboundedReceiver<EngineCommand>,
    state: Arc<RwLock<PlaybackSnapshot>>,
    spectrum_out: Arc<StdMutex<[f32; SPECTRUM_BANDS]>>,
    events: broadcast::Sender<serde_json::Value>,
    on_finished: mpsc::UnboundedSender<()>,
    mut eq: EqConfig,
) {
    let mut dsp = AudioDsp::new(48_000, eq.clone());
    let mut sink: Option<PipeWireSink> = None;
    let mut active_pcm: Vec<f32> = Vec::new();
    let mut active_sr: u32 = 48_000;
    let mut cursor_frame: usize = 0;
    let mut playing = false;
    let mut volume: f32 = 0.85;
    let mut muted = false;
    let mut current_rg: Option<f32> = None;
    let mut preloaded: VecDeque<(MusicTrack, DecodedStream)> = VecDeque::new();
    let mut last_emit = Instant::now();
    let mut last_fft_emit = Instant::now();

    let chunk_frames: usize = 1024;
    let mut mix_buf = vec![0.0_f32; chunk_frames * 2];

    loop {
        let mut drained = false;
        while let Ok(cmd) = rx.try_recv() {
            drained = true;
            match cmd {
                EngineCommand::PlayTrack {
                    track,
                    resolved_source,
                    queue,
                    index,
                } => {
                    let cached_preload = preloaded
                        .iter()
                        .position(|(t, _)| t.id == track.id)
                        .and_then(|pos| preloaded.remove(pos))
                        .map(|(_, pcm)| pcm);
                    let decoded = match cached_preload {
                        Some(p) => Ok(p),
                        None => decode_input(&resolved_source),
                    };
                    match decoded {
                        Ok(stream) => {
                            active_sr = stream.sample_rate.max(8_000);
                            active_pcm = stream.samples;
                            cursor_frame = 0;
                            playing = true;
                            current_rg = track.replay_gain_db;
                            dsp.set_sample_rate(active_sr);
                            let need_reopen = sink.as_ref().is_none_or(|s| {
                                s.sample_rate != active_sr || s.exclusive != eq.exclusive_passthrough
                            });
                            if need_reopen {
                                sink = Some(PipeWireSink::open(active_sr, eq.exclusive_passthrough));
                            }
                            let backend_name = sink
                                .as_ref()
                                .map(|s| s.backend_name().to_owned())
                                .unwrap_or_else(|| "headless-clock".into());
                            let mut st = state.blocking_write();
                            st.playing = true;
                            st.buffering = false;
                            st.position_ms = 0;
                            st.duration_ms = if stream.duration_ms > 0 {
                                stream.duration_ms
                            } else {
                                track.duration_ms
                            };
                            st.current = Some(track);
                            if let Some(q) = queue {
                                st.queue = q;
                            }
                            if let Some(i) = index {
                                st.queue_index = i;
                            }
                            st.output_sample_rate_hz = active_sr;
                            st.sink_backend = backend_name;
                            let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                        }
                        Err(err) => {
                            log::warn!("decoding failed for {}: {err:#}", track.title);
                            let mut st = state.blocking_write();
                            st.playing = false;
                            st.buffering = false;
                            st.current = Some(track);
                            let _ = events.send(json!({
                                "event": "playback.error",
                                "message": format!("{err:#}"),
                            }));
                        }
                    }
                }
                EngineCommand::PreloadNext {
                    track,
                    resolved_source,
                } => {
                    if !preloaded.iter().any(|(t, _)| t.id == track.id)
                        && let Ok(stream) = decode_input(&resolved_source)
                    {
                        if preloaded.len() >= 2 {
                            preloaded.pop_front();
                        }
                        preloaded.push_back((track, stream));
                    }
                }
                EngineCommand::TogglePlayPause => {
                    playing = !playing && !active_pcm.is_empty();
                    let mut st = state.blocking_write();
                    st.playing = playing;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetPlaying(p) => {
                    playing = p && !active_pcm.is_empty();
                    let mut st = state.blocking_write();
                    st.playing = playing;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SeekMs(ms) => {
                    let total_frames = active_pcm.len() / 2;
                    let target = ((ms as u128 * active_sr as u128) / 1000) as usize;
                    cursor_frame = target.min(total_frames);
                    let mut st = state.blocking_write();
                    st.position_ms = ms;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetVolume(v) => {
                    volume = v.clamp(0.0, 1.0);
                    let mut st = state.blocking_write();
                    st.volume = volume;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetMuted(m) => {
                    muted = m;
                    let mut st = state.blocking_write();
                    st.muted = muted;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetEq(next_eq) => {
                    let exclusive_changed =
                        next_eq.exclusive_passthrough != eq.exclusive_passthrough;
                    eq = next_eq;
                    dsp.set_config(eq.clone());
                    if exclusive_changed && sink.is_some() {
                        sink = Some(PipeWireSink::open(active_sr, eq.exclusive_passthrough));
                    }
                    let mut st = state.blocking_write();
                    st.eq = eq.clone();
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetShuffle(s) => {
                    let mut st = state.blocking_write();
                    st.shuffle = s;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::SetRepeat(r) => {
                    let mut st = state.blocking_write();
                    st.repeat = r;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
                EngineCommand::Stop => {
                    playing = false;
                    active_pcm.clear();
                    cursor_frame = 0;
                    sink = None;
                    let mut st = state.blocking_write();
                    st.playing = false;
                    st.position_ms = 0;
                    let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                }
            }
        }

        if !playing || active_pcm.is_empty() {
            if !drained {
                std::thread::sleep(Duration::from_millis(20));
            }
            continue;
        }

        let total_frames = active_pcm.len() / 2;
        if cursor_frame >= total_frames {
            if let Some((next_track, next_stream)) = preloaded.pop_front() {
                active_sr = next_stream.sample_rate.max(8_000);
                active_pcm = next_stream.samples;
                cursor_frame = 0;
                current_rg = next_track.replay_gain_db;
                dsp.set_sample_rate(active_sr);
                let mut st = state.blocking_write();
                st.current = Some(next_track);
                st.position_ms = 0;
                st.duration_ms = next_stream.duration_ms;
                if st.queue_index + 1 < st.queue.len() {
                    st.queue_index += 1;
                }
                let _ = events.send(json!({ "event": "playback.state", "state": &*st }));
                continue;
            }
            playing = false;
            let _ = on_finished.send(());
            continue;
        }

        let take = chunk_frames.min(total_frames - cursor_frame);
        let src_slice = &active_pcm[cursor_frame * 2..(cursor_frame + take) * 2];
        mix_buf[..take * 2].copy_from_slice(src_slice);

        let xf_frames = (eq.crossfade_secs.clamp(0.0, 12.0) * active_sr as f32) as usize;
        if xf_frames > 0 && total_frames > xf_frames {
            let remaining = total_frames - cursor_frame;
            if remaining <= xf_frames
                && let Some((_, next_stream)) = preloaded.front()
                && next_stream.sample_rate == active_sr
            {
                let xf_offset = xf_frames - remaining;
                for f in 0..take {
                    let t = (xf_offset + f) as f32 / xf_frames as f32;
                    let (g_out, g_in) = crossfade_gains(t);
                    let ni = (xf_offset + f) * 2;
                    let (nl, nr) = if ni + 1 < next_stream.samples.len() {
                        (next_stream.samples[ni], next_stream.samples[ni + 1])
                    } else {
                        (0.0, 0.0)
                    };
                    mix_buf[f * 2] = mix_buf[f * 2] * g_out + nl * g_in;
                    mix_buf[f * 2 + 1] = mix_buf[f * 2 + 1] * g_out + nr * g_in;
                }
            }
        }

        dsp.process_interleaved(&mut mix_buf[..take * 2], volume, muted, current_rg);
        if let Some(ref mut s) = sink {
            s.write_interleaved(&mix_buf[..take * 2]);
        }
        cursor_frame += take;

        let pos_ms = ((cursor_frame as u128 * 1000) / active_sr as u128) as u64;
        if last_fft_emit.elapsed() >= Duration::from_millis(45) {
            let spec = dsp.compute_spectrum();
            *spectrum_out.lock().unwrap() = spec;
            let _ = events.send(json!({ "event": "playback.fft", "bands": spec }));
            last_fft_emit = Instant::now();
        }
        if last_emit.elapsed() >= Duration::from_millis(200) {
            let mut st = state.blocking_write();
            st.position_ms = pos_ms;
            let _ = events.send(json!({
                "event": "playback.position",
                "positionMs": pos_ms,
                "durationMs": st.duration_ms,
            }));
            last_emit = Instant::now();
        }
    }
}
