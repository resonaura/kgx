// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Native Linux MPRIS2 D-Bus service (`org.mpris.MediaPlayer2.yuzu_music`) wiring `yuzu-musicd`
//! directly into YuzuOS Control Center Now Playing, Lock Screen media controls, and hardware
//! media keys (`PlayPause`, `Next`, `Previous`, `Seek`, `Volume`, `Metadata`).

#[cfg(target_os = "linux")]
mod linux {
    use std::collections::HashMap;
    use std::sync::Arc;

    use anyhow::Result;
    use tokio::sync::{RwLock, broadcast, mpsc};
    use zbus::interface;
    use zbus::zvariant::{ObjectPath, Value};

    use crate::models::{PlaybackSnapshot, RepeatMode};

    #[derive(Debug)]
    pub enum MprisCommand {
        Play,
        Pause,
        PlayPause,
        Stop,
        Next,
        Previous,
        SeekOffsetUs(i64),
        SetPositionUs(u64),
        SetVolume(f64),
        SetShuffle(bool),
        SetLoopStatus(RepeatMode),
    }

    struct RootIface;

    #[interface(name = "org.mpris.MediaPlayer2")]
    impl RootIface {
        fn raise(&self) {}
        fn quit(&self) {}

        #[zbus(property)]
        fn can_quit(&self) -> bool {
            false
        }
        #[zbus(property)]
        fn can_raise(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn has_track_list(&self) -> bool {
            false
        }
        #[zbus(property)]
        fn identity(&self) -> &str {
            "YuzuOS Music"
        }
        #[zbus(property)]
        fn desktop_entry(&self) -> &str {
            "com.kazumigx.yuzuos.music"
        }
        #[zbus(property)]
        fn supported_uri_schemes(&self) -> Vec<String> {
            vec!["file".into(), "https".into(), "rsnra".into(), "spotify".into()]
        }
        #[zbus(property)]
        fn supported_mime_types(&self) -> Vec<String> {
            vec![
                "audio/flac".into(),
                "audio/mpeg".into(),
                "audio/mp4".into(),
                "audio/ogg".into(),
                "audio/wav".into(),
            ]
        }
    }

    struct PlayerIface {
        state: Arc<RwLock<PlaybackSnapshot>>,
        tx: mpsc::UnboundedSender<MprisCommand>,
    }

    #[interface(name = "org.mpris.MediaPlayer2.Player")]
    impl PlayerIface {
        fn next(&self) {
            let _ = self.tx.send(MprisCommand::Next);
        }
        fn previous(&self) {
            let _ = self.tx.send(MprisCommand::Previous);
        }
        fn pause(&self) {
            let _ = self.tx.send(MprisCommand::Pause);
        }
        fn play_pause(&self) {
            let _ = self.tx.send(MprisCommand::PlayPause);
        }
        fn stop(&self) {
            let _ = self.tx.send(MprisCommand::Stop);
        }
        fn play(&self) {
            let _ = self.tx.send(MprisCommand::Play);
        }
        fn seek(&self, offset: i64) {
            let _ = self.tx.send(MprisCommand::SeekOffsetUs(offset));
        }
        fn set_position(&self, _track_id: ObjectPath<'_>, position: i64) {
            let _ = self.tx.send(MprisCommand::SetPositionUs(position.max(0) as u64));
        }

        #[zbus(property)]
        async fn playback_status(&self) -> String {
            let st = self.state.read().await;
            if st.playing {
                "Playing".into()
            } else if st.current.is_some() {
                "Paused".into()
            } else {
                "Stopped".into()
            }
        }

        #[zbus(property)]
        async fn loop_status(&self) -> String {
            match self.state.read().await.repeat {
                RepeatMode::Off => "None".into(),
                RepeatMode::One => "Track".into(),
                RepeatMode::All => "Playlist".into(),
            }
        }

        #[zbus(property)]
        async fn set_loop_status(&self, status: String) {
            let mode = match status.as_str() {
                "Track" => RepeatMode::One,
                "Playlist" => RepeatMode::All,
                _ => RepeatMode::Off,
            };
            let _ = self.tx.send(MprisCommand::SetLoopStatus(mode));
        }

        #[zbus(property)]
        async fn shuffle(&self) -> bool {
            self.state.read().await.shuffle
        }

        #[zbus(property)]
        async fn set_shuffle(&self, value: bool) {
            let _ = self.tx.send(MprisCommand::SetShuffle(value));
        }

        #[zbus(property)]
        async fn volume(&self) -> f64 {
            f64::from(self.state.read().await.volume)
        }

        #[zbus(property)]
        async fn set_volume(&self, value: f64) {
            let _ = self.tx.send(MprisCommand::SetVolume(value.clamp(0.0, 1.0)));
        }

        #[zbus(property)]
        async fn position(&self) -> i64 {
            (self.state.read().await.position_ms * 1000) as i64
        }

        #[zbus(property)]
        async fn metadata(&self) -> HashMap<String, Value<'static>> {
            let st = self.state.read().await;
            let mut map: HashMap<String, Value<'static>> = HashMap::new();
            if let Some(ref tr) = st.current {
                let path = ObjectPath::try_from("/org/mpris/MediaPlayer2/yuzu_music/track/current")
                    .unwrap();
                map.insert("mpris:trackid".into(), Value::from(path));
                map.insert("xesam:title".into(), Value::from(tr.title.clone()));
                map.insert("xesam:artist".into(), Value::from(vec![tr.artist.clone()]));
                map.insert("xesam:album".into(), Value::from(tr.album.clone()));
                map.insert(
                    "mpris:length".into(),
                    Value::from((st.duration_ms.max(tr.duration_ms) * 1000) as i64),
                );
                if let Some(ref art) = tr.artwork_url {
                    map.insert("mpris:artUrl".into(), Value::from(art.clone()));
                }
                map.insert(
                    "yuzu:source".into(),
                    Value::from(tr.source.as_str().to_owned()),
                );
            }
            map
        }

        #[zbus(property)]
        fn can_go_next(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn can_go_previous(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn can_play(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn can_pause(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn can_seek(&self) -> bool {
            true
        }
        #[zbus(property)]
        fn can_control(&self) -> bool {
            true
        }
    }

    pub async fn spawn_mpris(
        state: Arc<RwLock<PlaybackSnapshot>>,
        mut events: broadcast::Receiver<serde_json::Value>,
        cmd_tx: mpsc::UnboundedSender<MprisCommand>,
    ) -> Result<()> {
        let conn = zbus::Connection::session().await?;
        {
            let obj_server = conn.object_server();
            obj_server.at("/org/mpris/MediaPlayer2", RootIface).await?;
            obj_server
                .at(
                    "/org/mpris/MediaPlayer2",
                    PlayerIface {
                        state: Arc::clone(&state),
                        tx: cmd_tx,
                    },
                )
                .await?;
        }
        conn.request_name("org.mpris.MediaPlayer2.yuzu_music").await?;
        log::info!("MPRIS2 registered on org.mpris.MediaPlayer2.yuzu_music");

        tokio::spawn(async move {
            while let Ok(ev) = events.recv().await {
                if ev.get("event").and_then(|v| v.as_str()) == Some("playback.state")
                    && let Ok(iface) = conn
                        .object_server()
                        .interface::<_, PlayerIface>("/org/mpris/MediaPlayer2")
                        .await
                {
                    let ctxt = iface.signal_context();
                    let _ = iface.get().await.playback_status_changed(ctxt).await;
                    let _ = iface.get().await.metadata_changed(ctxt).await;
                    let _ = iface.get().await.volume_changed(ctxt).await;
                }
            }
        });
        Ok(())
    }
}

#[cfg(target_os = "linux")]
pub use linux::{MprisCommand, spawn_mpris};

#[cfg(not(target_os = "linux"))]
#[derive(Debug)]
pub enum MprisCommand {
    Play,
    Pause,
    PlayPause,
    Stop,
    Next,
    Previous,
    SeekOffsetUs(i64),
    SetPositionUs(u64),
    SetVolume(f64),
    SetShuffle(bool),
    SetLoopStatus(crate::models::RepeatMode),
}

#[cfg(not(target_os = "linux"))]
pub async fn spawn_mpris(
    _state: std::sync::Arc<tokio::sync::RwLock<crate::models::PlaybackSnapshot>>,
    _events: tokio::sync::broadcast::Receiver<serde_json::Value>,
    _cmd_tx: tokio::sync::mpsc::UnboundedSender<MprisCommand>,
) -> anyhow::Result<()> {
    Ok(())
}
