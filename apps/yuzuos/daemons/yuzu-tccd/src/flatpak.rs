// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Live `flatpak override --user` enforcement when TCC toggles change for Flatpak apps.

use tokio::process::Command;

use crate::model::{AuthValue, ClientType, TccEntry};

/// Maps a TCC permission decision into exact `flatpak override --user` flags.
pub fn flatpak_override_args(service: &str, client: &str, auth: AuthValue) -> Option<Vec<String>> {
    if !is_valid_flatpak_id(client) {
        return None;
    }
    let granted = auth.is_granted();
    let flag: &str = match service {
        "full-disk-access" => {
            if granted {
                "--filesystem=host"
            } else {
                "--nofilesystem=host"
            }
        }
        "app-management" => {
            if granted {
                "--filesystem=~/Applications"
            } else {
                "--nofilesystem=~/Applications"
            }
        }
        "files:desktop" => {
            if granted {
                "--filesystem=xdg-desktop"
            } else {
                "--nofilesystem=xdg-desktop"
            }
        }
        "files:documents" => {
            if granted {
                "--filesystem=xdg-documents"
            } else {
                "--nofilesystem=xdg-documents"
            }
        }
        "files:downloads" => {
            if granted {
                "--filesystem=xdg-download"
            } else {
                "--nofilesystem=xdg-download"
            }
        }
        "files:removable-volumes" => {
            if granted {
                "--filesystem=/run/media"
            } else {
                "--nofilesystem=/run/media"
            }
        }
        "files:network-volumes" => {
            if granted {
                "--filesystem=/mnt"
            } else {
                "--nofilesystem=/mnt"
            }
        }
        "photos" => {
            if granted {
                "--filesystem=xdg-pictures"
            } else {
                "--nofilesystem=xdg-pictures"
            }
        }
        "camera" => {
            if granted {
                "--device=all"
            } else {
                "--nodevice=all"
            }
        }
        "microphone" => {
            if granted {
                "--socket=pulseaudio"
            } else {
                "--nosocket=pulseaudio"
            }
        }
        "bluetooth" => {
            if granted {
                "--allow=bluetooth"
            } else {
                "--disallow=bluetooth"
            }
        }
        "local-network" => {
            if granted {
                "--share=network"
            } else {
                "--unshare=network"
            }
        }
        _ => return None,
    };

    Some(vec![
        "override".into(),
        "--user".into(),
        flag.into(),
        client.to_owned(),
    ])
}

fn is_valid_flatpak_id(id: &str) -> bool {
    !id.is_empty()
        && id.contains('.')
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

/// Immediately applies live `flatpak override --user` for a changed entry when on Linux.
pub async fn apply_flatpak_override(entry: &TccEntry) -> bool {
    if entry.client_type != ClientType::FlatpakId {
        return false;
    }
    let Some(args) = flatpak_override_args(&entry.service, &entry.client, entry.auth_value) else {
        return false;
    };
    match Command::new("flatpak").args(&args).output().await {
        Ok(out) => {
            if !out.status.success() {
                log::debug!(
                    "flatpak override failed for {}: {}",
                    entry.client,
                    String::from_utf8_lossy(&out.stderr).trim()
                );
            }
            out.status.success()
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_exact_flatpak_override_flags() {
        let allow = flatpak_override_args("files:documents", "org.blender.Blender", AuthValue::Allowed)
            .unwrap();
        assert_eq!(
            allow,
            vec!["override", "--user", "--filesystem=xdg-documents", "org.blender.Blender"]
        );

        let deny = flatpak_override_args("full-disk-access", "org.blender.Blender", AuthValue::Denied)
            .unwrap();
        assert_eq!(
            deny,
            vec!["override", "--user", "--nofilesystem=host", "org.blender.Blender"]
        );
    }
}
