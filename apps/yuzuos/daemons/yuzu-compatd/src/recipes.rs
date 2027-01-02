// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Curated App Store Recipes Engine (declarative manifests + extensible remote catalog).
//! Ships zero copyrighted binaries or piracy scripts: installs official open runtimes/Flatpaks
//! or prepares pre-tuned Wine/Proton/KVM environments for installers the user already owns.

use std::path::Path;

use crate::model::{CompatRuntimeKind, CuratedRecipe, RecipeModeKind, RecipeModeSpec};

pub fn builtin_recipes() -> Vec<CuratedRecipe> {
    vec![
        CuratedRecipe {
            id: "adobe-creative-cloud".into(),
            app_id: "com.adobe.CreativeCloud".into(),
            name: "Adobe Creative Cloud & Photoshop".into(),
            subtitle: "2021 / 2025 / 2026 — Patched Wine-Adobe (MSXML3/MSHTML), KVM, or Local Installer".into(),
            publisher: "Adobe (User-Provided Installer)".into(),
            section: "create".into(),
            categories: vec!["Graphics".into(), "Photography".into(), "Create".into()],
            umu_id: Some("umu-adobe-cc-2026".into()),
            sha256_matches: vec![],
            filename_patterns: vec![
                "creative_cloud".into(),
                "creativecloud".into(),
                "photoshop".into(),
                "adobe".into(),
                "set-up.exe".into(),
            ],
            compatibility_label: "Curated Recipe · 3 Modes".into(),
            shared_prefix_group: Some("adobe-creative-cloud".into()),
            modes: vec![
                RecipeModeSpec {
                    id: "native-wine".into(),
                    kind: RecipeModeKind::NativeWine,
                    label: "Mode A: Native Wine (2026 MSXML3/MSHTML)".into(),
                    subtitle: "Pinned Wine-Adobe with PhialsBasement MSXML3 & MSHTML fixes, corefonts, vcrun2022, GPU/OpenCL toggles & Wayland/XWayland flags.".into(),
                    runtime: CompatRuntimeKind::WineAdobe2026,
                    verbs: vec![
                        "corefonts".into(),
                        "vcrun2022".into(),
                        "msxml3".into(),
                        "msxml6".into(),
                        "atmlib".into(),
                        "gdiplus".into(),
                        "dxvk".into(),
                    ],
                    env: vec![
                        ("WINE_ADOBE_MSXML3_FIX".into(), "1".into()),
                        ("WINE_ADOBE_MSHTML_FIX".into(), "1".into()),
                        ("WINE_ENABLE_OPENCL".into(), "1".into()),
                        ("DXVK_ASYNC".into(), "1".into()),
                        ("WINEDLLOVERRIDES".into(), "msxml3,msxml6,mshtml=n,b".into()),
                    ],
                    requires_local_installer: true,
                    recommended: true,
                },
                RecipeModeSpec {
                    id: "seamless-kvm".into(),
                    kind: RecipeModeKind::SeamlessKvm,
                    label: "Mode B: Seamless KVM Fallback (WinApps)".into(),
                    subtitle: "Guided Seamless Windows VM over RDP-over-virtio for heavy Creative Cloud suites requiring full native GPU/plugin parity.".into(),
                    runtime: CompatRuntimeKind::SeamlessKvm,
                    verbs: vec!["winapps-virtio".into(), "xfreerdp3-remoteapp".into()],
                    env: vec![
                        ("YUZU_KVM_MODE".into(), "remoteapp-virtio".into()),
                        ("YUZU_KVM_GPU_PASSTHROUGH".into(), "auto".into()),
                    ],
                    requires_local_installer: false,
                    recommended: false,
                },
                RecipeModeSpec {
                    id: "custom-local".into(),
                    kind: RecipeModeKind::CustomLocalInstaller,
                    label: "Mode C: Custom Local Installer / Offline Package".into(),
                    subtitle: "Select any local .exe, .msi, or offline installer directory you already own and run it inside the pre-tuned Adobe/Win32 prefix.".into(),
                    runtime: CompatRuntimeKind::WineAdobe2026,
                    verbs: vec![
                        "corefonts".into(),
                        "vcrun2022".into(),
                        "msxml3".into(),
                        "gdiplus".into(),
                        "dxvk".into(),
                    ],
                    env: vec![
                        ("WINE_ADOBE_MSXML3_FIX".into(), "1".into()),
                        ("WINE_ADOBE_MSHTML_FIX".into(), "1".into()),
                    ],
                    requires_local_installer: true,
                    recommended: false,
                },
            ],
            flatpak_id: None,
            permissions: vec!["files-and-folders".into(), "files:documents".into(), "photos".into()],
            notes: "YuzuOS ships zero copyrighted Adobe binaries. Bring your own licensed Adobe Creative Cloud or Photoshop installer.".into(),
        },
        CuratedRecipe {
            id: "affinity-suite".into(),
            app_id: "com.serif.AffinitySuite".into(),
            name: "Affinity Suite (Photo · Designer · Publisher)".into(),
            subtitle: "Native Linux build when available + tuned Wine-Staging DXVK/WinMetadata recipe".into(),
            publisher: "Serif / Canva".into(),
            section: "create".into(),
            categories: vec!["Graphics".into(), "Design".into(), "Create".into()],
            umu_id: Some("umu-affinity-2".into()),
            sha256_matches: vec![],
            filename_patterns: vec![
                "affinity".into(),
                "serif".into(),
                "affinity-photo".into(),
                "affinity-designer".into(),
                "affinity-publisher".into(),
            ],
            compatibility_label: "Curated Recipe · Wine + Native".into(),
            shared_prefix_group: Some("affinity-suite".into()),
            modes: vec![
                RecipeModeSpec {
                    id: "native-wine".into(),
                    kind: RecipeModeKind::NativeWine,
                    label: "Tuned Wine-Staging + DXVK + WinMetadata".into(),
                    subtitle: "Runs Affinity v2 MSIX/EXE installers with Vulkan DXVK acceleration and TCC-gated file access.".into(),
                    runtime: CompatRuntimeKind::WineStaging,
                    verbs: vec!["dotnet48".into(), "vcrun2022".into(), "corefonts".into(), "dxvk".into(), "vkd3d".into()],
                    env: vec![
                        ("WINE_WAYLAND".into(), "1".into()),
                        ("DXVK_STATE_CACHE".into(), "1".into()),
                    ],
                    requires_local_installer: true,
                    recommended: true,
                },
                RecipeModeSpec {
                    id: "custom-local".into(),
                    kind: RecipeModeKind::CustomLocalInstaller,
                    label: "Custom Local Installer (.exe / .msix)".into(),
                    subtitle: "Pick your downloaded Affinity installer directly.".into(),
                    runtime: CompatRuntimeKind::WineStaging,
                    verbs: vec!["vcrun2022".into(), "corefonts".into(), "dxvk".into()],
                    env: vec![],
                    requires_local_installer: true,
                    recommended: false,
                },
            ],
            flatpak_id: None,
            permissions: vec!["files-and-folders".into(), "files:documents".into(), "photos".into()],
            notes: "Automatically uses native Linux builds when published; falls back cleanly to tuned Wine-Staging.".into(),
        },
        CuratedRecipe {
            id: "ableton-live-12".into(),
            app_id: "com.ableton.Live12".into(),
            name: "Ableton Live 12".into(),
            subtitle: "Low-latency PipeWire ASIO bridge + tuned Wine-Staging music production environment".into(),
            publisher: "Ableton".into(),
            section: "create".into(),
            categories: vec!["Audio".into(), "Music".into(), "Create".into()],
            umu_id: Some("umu-ableton-live-12".into()),
            sha256_matches: vec![],
            filename_patterns: vec!["ableton".into(), "live 12".into(), "ableton_live".into()],
            compatibility_label: "Curated Recipe · Low-Latency Audio".into(),
            shared_prefix_group: Some("ableton-live".into()),
            modes: vec![RecipeModeSpec {
                id: "native-wine".into(),
                kind: RecipeModeKind::NativeWine,
                label: "Wine-Staging + PipeWire ASIO".into(),
                subtitle: "Pre-configures PipeWire JACK/ASIO low-latency bridge, vcrun2022, and corefonts for your Ableton Live 12 installer.".into(),
                runtime: CompatRuntimeKind::WineStaging,
                verbs: vec!["vcrun2022".into(), "corefonts".into(), "gdiplus".into(), "wineasio".into()],
                env: vec![("PIPEWIRE_LATENCY".into(), "128/48000".into())],
                requires_local_installer: true,
                recommended: true,
            }],
            flatpak_id: None,
            permissions: vec!["microphone".into(), "files-and-folders".into(), "files:documents".into()],
            notes: "Includes automatic PipeWire JACK/ASIO routing for VST plugins and audio interfaces.".into(),
        },
        CuratedRecipe {
            id: "fl-studio".into(),
            app_id: "com.imageline.FLStudio".into(),
            name: "FL Studio".into(),
            subtitle: "Complete DAW recipe with corefonts, gdiplus, DXVK, and PipeWire audio routing".into(),
            publisher: "Image-Line".into(),
            section: "create".into(),
            categories: vec!["Audio".into(), "Music".into(), "Create".into()],
            umu_id: Some("umu-flstudio".into()),
            sha256_matches: vec![],
            filename_patterns: vec!["flstudio".into(), "fl_studio".into(), "fl64.exe".into()],
            compatibility_label: "Proton Gold · DAW".into(),
            shared_prefix_group: Some("fl-studio".into()),
            modes: vec![RecipeModeSpec {
                id: "native-wine".into(),
                kind: RecipeModeKind::NativeWine,
                label: "Wine-Staging + PipeWire Audio".into(),
                subtitle: "Runs the official Image-Line FL Studio installer with low-latency audio and transparent Documents/Downloads access.".into(),
                runtime: CompatRuntimeKind::WineStaging,
                verbs: vec!["corefonts".into(), "gdiplus".into(), "vcrun2022".into(), "dxvk".into()],
                env: vec![("PIPEWIRE_LATENCY".into(), "256/48000".into())],
                requires_local_installer: true,
                recommended: true,
            }],
            flatpak_id: None,
            permissions: vec!["microphone".into(), "files-and-folders".into(), "files:documents".into()],
            notes: "Bring your official FL Studio Windows installer; YuzuOS handles all fonts and audio routing automatically.".into(),
        },
        CuratedRecipe {
            id: "steam".into(),
            app_id: "com.valvesoftware.Steam".into(),
            name: "Steam".into(),
            subtitle: "1-click gaming platform with Proton Experimental & GE-Proton enabled out of the box".into(),
            publisher: "Valve Corporation".into(),
            section: "play".into(),
            categories: vec!["Game".into(), "Play".into()],
            umu_id: None,
            sha256_matches: vec![],
            filename_patterns: vec!["steamsetup.exe".into()],
            compatibility_label: "Native Linux · Proton Ready".into(),
            shared_prefix_group: None,
            modes: vec![RecipeModeSpec {
                id: "flatpak-proton".into(),
                kind: RecipeModeKind::NativeFlatpak,
                label: "1-Click Flatpak + Proton Enabled".into(),
                subtitle: "Installs Steam via per-user Flatpak and links YuzuOS GE-Proton into compatibilitytools.d automatically.".into(),
                runtime: CompatRuntimeKind::NativeFlatpak,
                verbs: vec!["ge-proton-link".into()],
                env: vec![],
                requires_local_installer: false,
                recommended: true,
            }],
            flatpak_id: Some("com.valvesoftware.Steam".into()),
            permissions: vec!["files-and-folders".into(), "local-network".into(), "bluetooth".into()],
            notes: "Works identically across Arch, CachyOS, NixOS, Fedora, and Ubuntu without touching multilib system configs.".into(),
        },
        CuratedRecipe {
            id: "heroic-launchers".into(),
            app_id: "com.heroicgameslauncher.hgl".into(),
            name: "Battle.net · Epic · GOG (via Heroic / umu)".into(),
            subtitle: "Play Epic Games, GOG, Amazon, and Battle.net libraries seamlessly via GE-Proton & umu-launcher".into(),
            publisher: "Heroic & Open-Wine-Components".into(),
            section: "play".into(),
            categories: vec!["Game".into(), "Play".into()],
            umu_id: Some("umu-battlenet".into()),
            sha256_matches: vec![],
            filename_patterns: vec!["battle.net".into(), "epicgames".into(), "gog_galaxy".into()],
            compatibility_label: "Proton Gold · umu-launcher".into(),
            shared_prefix_group: Some("game-launchers".into()),
            modes: vec![
                RecipeModeSpec {
                    id: "heroic-flatpak".into(),
                    kind: RecipeModeKind::NativeFlatpak,
                    label: "Heroic Games Launcher (Epic / GOG / Amazon)".into(),
                    subtitle: "1-click per-user Flatpak pre-wired with YuzuOS GE-Proton & umu-launcher.".into(),
                    runtime: CompatRuntimeKind::NativeFlatpak,
                    verbs: vec!["ge-proton-link".into()],
                    env: vec![],
                    requires_local_installer: false,
                    recommended: true,
                },
                RecipeModeSpec {
                    id: "battlenet-umu".into(),
                    kind: RecipeModeKind::ProtonUmu,
                    label: "Battle.net Direct (GE-Proton + umu)".into(),
                    subtitle: "Runs Battle.net-Setup.exe inside a dedicated GE-Proton + umu-launcher sandbox.".into(),
                    runtime: CompatRuntimeKind::GeProton,
                    verbs: vec!["vcrun2022".into(), "dxvk".into(), "vkd3d".into()],
                    env: vec![("GAMEID".into(), "umu-battlenet".into())],
                    requires_local_installer: true,
                    recommended: false,
                },
            ],
            flatpak_id: Some("com.heroicgameslauncher.hgl".into()),
            permissions: vec!["files-and-folders".into(), "local-network".into()],
            notes: "Pre-configures umu-launcher + GE-Proton + protonfixes with zero manual Wine setup.".into(),
        },
        CuratedRecipe {
            id: "google-chrome".into(),
            app_id: "com.google.Chrome".into(),
            name: "Google Chrome".into(),
            subtitle: "1-click Wayland-native install across Arch, NixOS, Fedora & Ubuntu without AUR breakage".into(),
            publisher: "Google LLC".into(),
            section: "work".into(),
            categories: vec!["Network".into(), "Work".into()],
            umu_id: None,
            sha256_matches: vec![],
            filename_patterns: vec![],
            compatibility_label: "Native Linux · Flatpak".into(),
            shared_prefix_group: None,
            modes: vec![RecipeModeSpec {
                id: "flatpak".into(),
                kind: RecipeModeKind::NativeFlatpak,
                label: "Per-User Flatpak (Safe on Arch & NixOS)".into(),
                subtitle: "Zero AUR builds or Nix flake mutations; hardware video acceleration enabled.".into(),
                runtime: CompatRuntimeKind::NativeFlatpak,
                verbs: vec![],
                env: vec![],
                requires_local_installer: false,
                recommended: true,
            }],
            flatpak_id: Some("com.google.Chrome".into()),
            permissions: vec!["camera".into(), "microphone".into(), "location".into(), "files:downloads".into()],
            notes: "Cleanly solves installing Google Chrome on Arch/CachyOS and NixOS in 1 click.".into(),
        },
        CuratedRecipe {
            id: "spotify".into(),
            app_id: "com.spotify.Client".into(),
            name: "Spotify".into(),
            subtitle: "Music & podcasts via per-user Flatpak — zero broken system libraries".into(),
            publisher: "Spotify AB".into(),
            section: "play".into(),
            categories: vec!["Audio".into(), "Play".into()],
            umu_id: None,
            sha256_matches: vec![],
            filename_patterns: vec![],
            compatibility_label: "Native Linux · Flatpak".into(),
            shared_prefix_group: None,
            modes: vec![RecipeModeSpec {
                id: "flatpak".into(),
                kind: RecipeModeKind::NativeFlatpak,
                label: "Per-User Flatpak (Universal)".into(),
                subtitle: "Isolated from host glibc/OpenSSL updates with MPRIS media controls wired to YuzuOS.".into(),
                runtime: CompatRuntimeKind::NativeFlatpak,
                verbs: vec![],
                env: vec![],
                requires_local_installer: false,
                recommended: true,
            }],
            flatpak_id: Some("com.spotify.Client".into()),
            permissions: vec!["local-network".into()],
            notes: "Installs cleanly on every Linux distro including Arch and NixOS.".into(),
        },
    ]
}

/// Loads built-in recipes plus any user/remote declarative JSON recipe manifests in `recipes_dir`.
pub fn load_all_recipes(recipes_dir: &Path) -> Vec<CuratedRecipe> {
    let mut recipes = builtin_recipes();
    if let Ok(entries) = std::fs::read_dir(recipes_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = std::fs::read_to_string(&path) {
                if let Ok(recipe) = serde_json::from_str::<CuratedRecipe>(&raw) {
                    if let Some(slot) = recipes.iter_mut().find(|r| r.id == recipe.id) {
                        *slot = recipe;
                    } else {
                        recipes.push(recipe);
                    }
                }
            }
        }
    }
    recipes
}

/// Matches a double-clicked `.exe` / `.msi` against SHA256 hashes or filename patterns.
pub fn match_exe_recipe(
    recipes: &[CuratedRecipe],
    file_name: &str,
    sha256: &str,
) -> Option<CuratedRecipe> {
    let lower_name = file_name.to_ascii_lowercase();
    if let Some(exact) = recipes.iter().find(|r| {
        r.sha256_matches
            .iter()
            .any(|h| h.eq_ignore_ascii_case(sha256))
    }) {
        return Some(exact.clone());
    }
    recipes
        .iter()
        .find(|r| {
            r.filename_patterns
                .iter()
                .any(|p| !p.is_empty() && lower_name.contains(&p.to_ascii_lowercase()))
        })
        .cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_curated_adobe_and_fl_studio_installers() {
        let recipes = builtin_recipes();
        let adobe = match_exe_recipe(&recipes, "Adobe_Photoshop_2026_Setup.exe", "0000").unwrap();
        assert_eq!(adobe.id, "adobe-creative-cloud");
        assert_eq!(adobe.modes.len(), 3);

        let fl = match_exe_recipe(&recipes, "flstudio_win64_24.exe", "0000").unwrap();
        assert_eq!(fl.id, "fl-studio");
    }
}
