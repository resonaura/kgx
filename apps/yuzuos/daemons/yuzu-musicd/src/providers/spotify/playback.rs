// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Embedded `librespot-playback` + `librespot-connect` (Spirc) PipeWire audio player for Tier 1
//! legal Spotify Premium playback without a commercial Web API license.

#[cfg(feature = "spotify-librespot")]
mod inner {
    use std::sync::Arc;

    use anyhow::{Result, anyhow};
    use librespot_connect::{ConnectConfig, Spirc};
    use librespot_core::authentication::Credentials;
    use librespot_core::config::DeviceType;
    use librespot_core::session::Session;
    use librespot_core::spotify_uri::SpotifyUri;
    use librespot_playback::audio_backend::{Sink, SinkResult};
    use librespot_playback::config::{Bitrate, NormalisationMethod, PlayerConfig};
    use librespot_playback::convert::Converter;
    use librespot_playback::decoder::AudioPacket;
    use librespot_playback::mixer::softmixer::SoftMixer;
    use librespot_playback::mixer::{Mixer, MixerConfig};
    use librespot_playback::player::Player;

    use crate::decode::PipeWireSink;

    struct PipeWireLibrespotSink {
        sink: Option<PipeWireSink>,
        buf: Vec<f32>,
    }

    impl PipeWireLibrespotSink {
        fn new() -> Self {
            Self {
                sink: None,
                buf: Vec::with_capacity(4096),
            }
        }
    }

    impl Sink for PipeWireLibrespotSink {
        fn start(&mut self) -> SinkResult<()> {
            if self.sink.is_none() {
                self.sink = Some(PipeWireSink::open(44_100, false));
            }
            Ok(())
        }

        fn stop(&mut self) -> SinkResult<()> {
            self.sink.take();
            Ok(())
        }

        fn write(&mut self, packet: AudioPacket, converter: &mut Converter) -> SinkResult<()> {
            if self.sink.is_none() {
                self.sink = Some(PipeWireSink::open(44_100, false));
            }
            if let Ok(samples) = packet.samples() {
                let converted = converter.f64_to_f32(samples);
                self.buf.clear();
                self.buf.extend_from_slice(&converted);
                if let Some(ref mut sink) = self.sink {
                    sink.write_interleaved(&self.buf);
                }
            }
            Ok(())
        }
    }

    pub struct SpotifyPlayback {
        player: Arc<Player>,
        spirc: Spirc,
        mixer: Arc<dyn Mixer>,
    }

    impl SpotifyPlayback {
        pub async fn start(
            device_name: String,
            session: Session,
            credentials: Credentials,
        ) -> Result<Self> {
            let mut player_cfg = PlayerConfig::default();
            player_cfg.bitrate = Bitrate::Bitrate320;
            player_cfg.gapless = true;
            player_cfg.normalisation = true;
            player_cfg.normalisation_method = NormalisationMethod::Dynamic;

            let mixer: Arc<dyn Mixer> = Arc::new(
                SoftMixer::open(MixerConfig::default())
                    .map_err(|e| anyhow!("librespot mixer init: {e}"))?,
            );
            let player = Player::new(
                player_cfg,
                session.clone(),
                mixer.get_soft_volume(),
                || Box::new(PipeWireLibrespotSink::new()),
            );

            let connect_cfg = ConnectConfig {
                name: device_name,
                device_type: DeviceType::Computer,
                ..ConnectConfig::default()
            };
            let (spirc, spirc_task) =
                Spirc::new(connect_cfg, session, credentials, Arc::clone(&player), Arc::clone(&mixer))
                    .await
                    .map_err(|e| anyhow!("librespot Spirc init: {e}"))?;
            tokio::spawn(spirc_task);
            Ok(Self {
                player,
                spirc,
                mixer,
            })
        }

        pub fn load_track(&self, spotify_id: &str, start_playing: bool, position_ms: u32) -> Result<()> {
            let clean = spotify_id
                .strip_prefix("spotify:track:")
                .unwrap_or(spotify_id);
            let uri = SpotifyUri::from_uri(&format!("spotify:track:{clean}"))
                .map_err(|e| anyhow!("invalid spotify track URI {spotify_id}: {e}"))?;
            self.player.load(uri, start_playing, position_ms);
            Ok(())
        }

        pub fn preload_track(&self, spotify_id: &str) -> Result<()> {
            let clean = spotify_id
                .strip_prefix("spotify:track:")
                .unwrap_or(spotify_id);
            let uri = SpotifyUri::from_uri(&format!("spotify:track:{clean}"))
                .map_err(|e| anyhow!("invalid spotify track URI {spotify_id}: {e}"))?;
            self.player.preload(uri);
            Ok(())
        }

        pub fn play(&self) {
            self.player.play();
            let _ = self.spirc.play();
        }

        pub fn pause(&self) {
            self.player.pause();
            let _ = self.spirc.pause();
        }

        pub fn stop(&self) {
            self.player.stop();
        }

        pub fn seek(&self, position_ms: u32) {
            self.player.seek(position_ms);
        }

        pub fn set_volume(&self, volume_0_to_1: f32) {
            let v = (volume_0_to_1.clamp(0.0, 1.0) * f32::from(u16::MAX)) as u16;
            self.mixer.set_volume(v);
            let _ = self.spirc.set_volume(v);
        }

        pub fn shutdown(&self) {
            let _ = self.spirc.shutdown();
            self.player.stop();
        }
    }
}

#[cfg(feature = "spotify-librespot")]
pub use inner::SpotifyPlayback;
