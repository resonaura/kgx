// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Owner-only (`0600`) Unix Domain Socket JSON-RPC + live pub-sub server for `yuzu-msgd`.

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::{Mutex, broadcast};
use uuid::Uuid;

use crate::apns::{ApnsController, HardwareValidationInfo, parse_hardware_validation};
use crate::bluez_map::BluetoothMapBridge;
use crate::store::{AttachmentMeta, ChatRecord, MessageRecord, MessageStore, Participant, normalize_handle};

#[derive(Deserialize)]
struct RpcRequest {
    id: Value,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Serialize)]
struct RpcResponse {
    id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<RpcError>,
}

#[derive(Serialize)]
struct RpcError {
    code: i32,
    message: String,
}

pub fn default_socket_path() -> PathBuf {
    if let Ok(custom) = std::env::var("YUZU_MSGD_SOCKET") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    let runtime = std::env::var("XDG_RUNTIME_DIR")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "/tmp".to_owned());
    PathBuf::from(runtime).join("yuzu").join("msgd.sock")
}

pub struct MsgdContext {
    pub store: Mutex<MessageStore>,
    pub apns: ApnsController,
    pub sms: BluetoothMapBridge,
    pub events: broadcast::Sender<Value>,
}

pub async fn serve(socket_path: &Path, ctx: Arc<MsgdContext>) -> Result<()> {
    if socket_path.exists() {
        let _ = std::fs::remove_file(socket_path);
    }
    if let Some(parent) = socket_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let listener = UnixListener::bind(socket_path)
        .with_context(|| format!("binding {}", socket_path.display()))?;
    std::fs::set_permissions(socket_path, std::fs::Permissions::from_mode(0o600))?;
    log::info!("yuzu-msgd listening on {}", socket_path.display());

    loop {
        tokio::select! {
            accepted = listener.accept() => {
                match accepted {
                    Ok((stream, _)) => {
                        let c = ctx.clone();
                        tokio::spawn(async move {
                            if let Err(err) = handle_conn(stream, c).await {
                                log::debug!("msgd IPC client disconnected: {err:#}");
                            }
                        });
                    }
                    Err(err) => log::warn!("msgd accept error: {err}"),
                }
            }
            _ = tokio::signal::ctrl_c() => {
                log::info!("yuzu-msgd shutting down");
                break;
            }
        }
    }
    let _ = std::fs::remove_file(socket_path);
    Ok(())
}

async fn handle_conn(stream: UnixStream, ctx: Arc<MsgdContext>) -> Result<()> {
    let (read_half, mut write_half) = stream.into_split();
    let mut lines = BufReader::new(read_half).lines();
    while let Some(line) = lines.next_line().await? {
        if line.trim().is_empty() {
            continue;
        }
        let req: RpcRequest = match serde_json::from_str(&line) {
            Ok(r) => r,
            Err(err) => {
                let resp = RpcResponse {
                    id: Value::Null,
                    result: None,
                    error: Some(RpcError {
                        code: -32700,
                        message: format!("invalid JSON-RPC: {err}"),
                    }),
                };
                write_half.write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes()).await?;
                continue;
            }
        };
        if req.method == "events.subscribe" {
            let ack = RpcResponse {
                id: req.id,
                result: Some(json!({ "subscribed": true })),
                error: None,
            };
            write_half.write_all(format!("{}\n", serde_json::to_string(&ack)?).as_bytes()).await?;
            write_half.flush().await?;
            let mut rx = ctx.events.subscribe();
            while let Ok(ev) = rx.recv().await {
                if write_half
                    .write_all(format!("{}\n", serde_json::to_string(&ev)?).as_bytes())
                    .await
                    .is_err()
                {
                    break;
                }
                let _ = write_half.flush().await;
            }
            return Ok(());
        }
        let id = req.id;
        let resp = match dispatch(&req.method, req.params, &ctx).await {
            Ok(result) => RpcResponse {
                id,
                result: Some(result),
                error: None,
            },
            Err(err) => RpcResponse {
                id,
                result: None,
                error: Some(RpcError {
                    code: -32000,
                    message: err.to_string(),
                }),
            },
        };
        write_half
            .write_all(format!("{}\n", serde_json::to_string(&resp)?).as_bytes())
            .await?;
        write_half.flush().await?;
    }
    Ok(())
}

async fn dispatch(method: &str, params: Value, ctx: &MsgdContext) -> Result<Value> {
    match method {
        "health" | "/health" | "status" => {
            let apns = ctx.apns.status().await;
            let sms = ctx.sms.status().await;
            let (chat_count, hw) = {
                let st = ctx.store.lock().await;
                let hw = st
                    .get_kv("hardware_validation")
                    .and_then(|s| serde_json::from_str::<HardwareValidationInfo>(&s).ok());
                (st.chat_count(), hw)
            };
            Ok(json!({
                "ok": true,
                "daemon": "yuzu-msgd",
                "apns": apns,
                "sms": sms,
                "hardware": hw,
                "chat_count": chat_count,
            }))
        }
        "pair.hardware" => {
            let code = params
                .get("code")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow!("missing hardware validation code"))?;
            let info = parse_hardware_validation(code)?;
            {
                let st = ctx.store.lock().await;
                st.set_kv("hardware_validation", Some(&serde_json::to_string(&info)?))?;
                st.set_kv("hardware_raw", Some(code.trim()))?;
            }
            ctx.apns.reconnect().await;
            Ok(serde_json::to_value(info)?)
        }
        "pair.unpair" => {
            let st = ctx.store.lock().await;
            st.set_kv("hardware_validation", None)?;
            st.set_kv("hardware_raw", None)?;
            Ok(json!({ "ok": true }))
        }
        "sms.status" => Ok(serde_json::to_value(ctx.sms.status().await)?),
        "sms.connect" => Ok(serde_json::to_value(ctx.sms.probe_and_connect().await)?),
        "chats.list" => {
            let limit = params.get("limit").and_then(Value::as_i64).unwrap_or(100);
            let chats = ctx.store.lock().await.list_chats(limit)?;
            Ok(json!({ "chats": chats }))
        }
        "chats.create" => {
            let handles: Vec<String> = params
                .get("handles")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(|v| v.as_str().map(normalize_handle)).filter(|s| !s.is_empty()).collect())
                .unwrap_or_default();
            if handles.is_empty() {
                return Err(anyhow!("at least one recipient handle is required"));
            }
            let service = params.get("service").and_then(Value::as_str).unwrap_or("imessage");
            let is_group = handles.len() > 1;
            let now = Utc::now().timestamp_millis();
            let chat = {
                let st = ctx.store.lock().await;
                if !is_group {
                    if let Some(existing) = st.find_chat_by_handle(&handles[0]) {
                        existing
                    } else {
                        let prefix = if service == "sms" { "SMS" } else { "iMessage" };
                        let c = ChatRecord {
                            guid: format!("{prefix};-;{}", handles[0]),
                            service: service.to_owned(),
                            display_name: handles[0].clone(),
                            participants: vec![Participant {
                                handle: handles[0].clone(),
                                display_name: handles[0].clone(),
                            }],
                            is_group: false,
                            last_text: String::new(),
                            last_date: now,
                            unread_count: 0,
                            pinned: false,
                            muted: false,
                            contact_silenced: false,
                        };
                        st.upsert_chat(&c)?;
                        c
                    }
                } else {
                    let c = ChatRecord {
                        guid: format!("iMessage;+;chat-{}", Uuid::new_v4().simple()),
                        service: service.to_owned(),
                        display_name: handles.join(", "),
                        participants: handles
                            .iter()
                            .map(|h| Participant {
                                handle: h.clone(),
                                display_name: h.clone(),
                            })
                            .collect(),
                        is_group: true,
                        last_text: String::new(),
                        last_date: now,
                        unread_count: 0,
                        pinned: false,
                        muted: false,
                        contact_silenced: false,
                    };
                    st.upsert_chat(&c)?;
                    c
                }
            };
            if let Some(initial) = params.get("text").and_then(Value::as_str).filter(|t| !t.trim().is_empty()) {
                let _ = send_text_inner(ctx, &chat.guid, initial, None, None, Vec::new()).await?;
            }
            let refreshed = ctx.store.lock().await.get_chat(&chat.guid)?.unwrap_or(chat);
            let _ = ctx.events.send(json!({ "event": "chat.updated", "chat": refreshed }));
            Ok(json!({ "chat": refreshed }))
        }
        "chats.rename" => {
            let guid = str_param(&params, "chat_guid")?;
            let name = str_param(&params, "name")?;
            ctx.store.lock().await.rename_chat(&guid, &name)?;
            Ok(json!({ "ok": true }))
        }
        "chats.mark_read" => {
            let guid = str_param(&params, "chat_guid")?;
            ctx.store.lock().await.update_chat_flags(&guid, None, None, Some(0))?;
            let _ = ctx.events.send(json!({ "event": "chat.read", "chat_guid": guid }));
            Ok(json!({ "ok": true }))
        }
        "chats.pin" => {
            let guid = str_param(&params, "chat_guid")?;
            let pinned = params.get("pinned").and_then(Value::as_bool).unwrap_or(true);
            ctx.store.lock().await.update_chat_flags(&guid, Some(pinned), None, None)?;
            Ok(json!({ "ok": true }))
        }
        "chats.mute" => {
            let guid = str_param(&params, "chat_guid")?;
            let muted = params.get("muted").and_then(Value::as_bool).unwrap_or(true);
            ctx.store.lock().await.update_chat_flags(&guid, None, Some(muted), None)?;
            Ok(json!({ "ok": true }))
        }
        "messages.list" => {
            let guid = str_param(&params, "chat_guid")?;
            let limit = params.get("limit").and_then(Value::as_i64).unwrap_or(80);
            let msgs = ctx.store.lock().await.list_messages(&guid, limit)?;
            Ok(json!({ "messages": msgs }))
        }
        "messages.search" => {
            let query = str_param(&params, "query")?;
            let limit = params.get("limit").and_then(Value::as_i64).unwrap_or(40);
            let msgs = ctx.store.lock().await.search_messages(&query, limit)?;
            Ok(json!({ "messages": msgs }))
        }
        "messages.send" => {
            let chat_guid = str_param(&params, "chat_guid")?;
            let text = params.get("text").and_then(Value::as_str).unwrap_or("");
            let service_override = params.get("service").and_then(Value::as_str);
            let reply_to = params.get("reply_to_guid").and_then(Value::as_str).map(ToOwned::to_owned);
            let attachments: Vec<AttachmentMeta> = params
                .get("attachments")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let msg = send_text_inner(ctx, &chat_guid, text, service_override, reply_to, attachments).await?;
            Ok(json!({ "message": msg }))
        }
        "messages.edit" => {
            let guid = str_param(&params, "guid")?;
            let text = str_param(&params, "text")?;
            let updated = ctx
                .store
                .lock()
                .await
                .edit_message(&guid, &text, Utc::now().timestamp_millis())?;
            let _ = ctx.events.send(json!({ "event": "message.updated", "message": updated }));
            Ok(json!({ "message": updated }))
        }
        "messages.unsend" => {
            let guid = str_param(&params, "guid")?;
            let updated = ctx
                .store
                .lock()
                .await
                .unsend_message(&guid, Utc::now().timestamp_millis())?;
            let _ = ctx.events.send(json!({ "event": "message.updated", "message": updated }));
            Ok(json!({ "message": updated }))
        }
        "messages.react" => {
            let guid = str_param(&params, "guid")?;
            let kind = str_param(&params, "kind")?;
            let emoji = params.get("emoji").and_then(Value::as_str).map(ToOwned::to_owned);
            let remove = params.get("remove").and_then(Value::as_bool).unwrap_or(false);
            let updated = ctx
                .store
                .lock()
                .await
                .toggle_reaction(&guid, &kind, emoji, "me", true, remove)?;
            let _ = ctx.events.send(json!({ "event": "message.updated", "message": updated }));
            Ok(json!({ "message": updated }))
        }
        "messages.typing" => {
            let chat_guid = str_param(&params, "chat_guid")?;
            let typing = params.get("typing").and_then(Value::as_bool).unwrap_or(true);
            let _ = ctx.events.send(json!({
                "event": "message.typing",
                "chat_guid": chat_guid,
                "typing": typing,
            }));
            Ok(json!({ "ok": true }))
        }
        "messages.send_self_trigger" => {
            let text = str_param(&params, "text")?;
            log::info!("Sending Focus self-message trigger: {text}");
            let _ = ctx.events.send(json!({ "event": "focus.self_trigger", "text": text }));
            Ok(json!({ "ok": true }))
        }
        "attachments.put" => {
            let name = str_param(&params, "name")?;
            let mime = params.get("mime").and_then(Value::as_str).unwrap_or("application/octet-stream");
            let data_b64 = str_param(&params, "data_base64")?;
            let bytes = B64.decode(data_b64)?;
            let meta = ctx.store.lock().await.store_attachment(&name, mime, &bytes)?;
            Ok(serde_json::to_value(meta)?)
        }
        "attachments.get" => {
            let id = str_param(&params, "id")?;
            let bytes = ctx.store.lock().await.read_attachment(&id)?;
            Ok(json!({ "data_base64": B64.encode(bytes) }))
        }
        "statuskit.publish" => {
            let silenced = params.get("silenced").and_then(Value::as_bool).unwrap_or(false);
            ctx.apns.publish_statuskit(silenced).await;
            Ok(json!({ "ok": true, "silenced": silenced }))
        }
        "calls.start" => {
            let chat_guid = str_param(&params, "chat_guid")?;
            let video = params.get("video").and_then(Value::as_bool).unwrap_or(true);
            let url = ctx.apns.create_call_link(&chat_guid, video);
            Ok(json!({ "url": url, "video": video }))
        }
        other => Err(anyhow!("unknown msgd RPC method: {other}")),
    }
}

async fn send_text_inner(
    ctx: &MsgdContext,
    chat_guid: &str,
    text: &str,
    service_override: Option<&str>,
    reply_to_guid: Option<String>,
    attachments: Vec<AttachmentMeta>,
) -> Result<MessageRecord> {
    let chat = ctx.store.lock().await.get_chat(chat_guid)?;
    let service = service_override
        .or_else(|| chat.as_ref().map(|c| c.service.as_str()))
        .unwrap_or_else(|| if chat_guid.starts_with("SMS;") { "sms" } else { "imessage" })
        .to_owned();

    if service == "sms" {
        let recipient = chat
            .as_ref()
            .and_then(|c| c.participants.first().map(|p| p.handle.clone()))
            .unwrap_or_else(|| chat_guid.strip_prefix("SMS;-;").unwrap_or(chat_guid).to_owned());
        ctx.sms.send_sms(&recipient, text).await?;
    }

    let now = Utc::now().timestamp_millis();
    let msg = MessageRecord {
        guid: format!("yuzu-{}", Uuid::new_v4()),
        chat_guid: chat_guid.to_owned(),
        service,
        sender: "me".into(),
        sender_name: "Me".into(),
        is_from_me: true,
        text: text.to_owned(),
        sent_at: now,
        status: if ctx.apns.status().await.connected { "delivered" } else { "sent" }.into(),
        read_at: 0,
        reply_to_guid,
        edited_at: None,
        unsent: false,
        attachments,
        reactions: Vec::new(),
    };
    ctx.store.lock().await.upsert_message(&msg)?;
    let _ = ctx.events.send(json!({ "event": "message.created", "message": msg }));
    Ok(msg)
}

fn str_param(params: &Value, key: &str) -> Result<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .ok_or_else(|| anyhow!("missing string parameter `{key}`"))
}
