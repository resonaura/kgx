// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `yuzu-msgd` — Native YuzuOS Messages daemon (APNs Courier TLS / IDS + BlueZ `obexd` MAP SMS +
//! StatusKit + encrypted SQLite FTS5 store).

mod apns;
mod bluez_map;
mod rpc;
mod store;

use std::sync::Arc;

use anyhow::Result;
use serde_json::json;
use tokio::sync::{Mutex, broadcast};

use crate::apns::{ApnsController, ApnsInbound};
use crate::bluez_map::BluetoothMapBridge;
use crate::rpc::{MsgdContext, default_socket_path, serve};
use crate::store::{ChatRecord, DaemonLock, MessageRecord, MessageStore, Participant};

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    let data_dir = MessageStore::default_dir();
    let _lock = DaemonLock::acquire(&data_dir)?;
    let store = MessageStore::open(data_dir)?;
    let existing_apns_token = store.get_kv("apns_token");

    let (events_tx, _) = broadcast::channel(256);
    let (apns_in_tx, mut apns_in_rx) = broadcast::channel::<ApnsInbound>(128);
    let apns = ApnsController::spawn(existing_apns_token, apns_in_tx);
    let sms = BluetoothMapBridge::new();
    let _ = sms.probe_and_connect().await;

    let ctx = Arc::new(MsgdContext {
        store: Mutex::new(store),
        apns,
        sms,
        events: events_tx.clone(),
    });

    // Forward inbound APNs push messages / StatusKit updates into SQLite + live event bus.
    let fwd_ctx = ctx.clone();
    tokio::spawn(async move {
        while let Ok(ev) = apns_in_rx.recv().await {
            match ev {
                ApnsInbound::Message {
                    chat_guid,
                    guid,
                    sender,
                    text,
                    sent_at,
                } => {
                    let msg = MessageRecord {
                        guid,
                        chat_guid: chat_guid.clone(),
                        service: "imessage".into(),
                        sender: sender.clone(),
                        sender_name: sender.clone(),
                        is_from_me: false,
                        text: text.clone(),
                        sent_at,
                        status: "delivered".into(),
                        read_at: 0,
                        reply_to_guid: None,
                        edited_at: None,
                        unsent: false,
                        attachments: Vec::new(),
                        reactions: Vec::new(),
                    };
                    let st = fwd_ctx.store.lock().await;
                    if st.get_chat(&chat_guid).ok().flatten().is_none() {
                        let _ = st.upsert_chat(&ChatRecord {
                            guid: chat_guid.clone(),
                            service: "imessage".into(),
                            display_name: sender.clone(),
                            participants: vec![Participant {
                                handle: sender.clone(),
                                display_name: sender.clone(),
                            }],
                            is_group: false,
                            last_text: text.clone(),
                            last_date: sent_at,
                            unread_count: 1,
                            pinned: false,
                            muted: false,
                            contact_silenced: false,
                        });
                    }
                    let _ = st.upsert_message(&msg);
                    drop(st);
                    let _ = fwd_ctx.events.send(json!({
                        "event": "message.incoming",
                        "message": msg,
                    }));
                }
                ApnsInbound::StatusKit { handle, silenced } => {
                    let _ = fwd_ctx.store.lock().await.set_contact_silenced(&handle, silenced);
                    let _ = fwd_ctx.events.send(json!({
                        "event": "statuskit.updated",
                        "handle": handle,
                        "silenced": silenced,
                    }));
                }
                ApnsInbound::Typing {
                    chat_guid,
                    sender,
                    typing,
                } => {
                    let _ = fwd_ctx.events.send(json!({
                        "event": "message.typing",
                        "chat_guid": chat_guid,
                        "sender": sender,
                        "typing": typing,
                    }));
                }
            }
        }
    });

    let socket_path = default_socket_path();
    serve(&socket_path, ctx).await
}
