// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! OS-level sandboxing policy generation:
//! - Landlock LSM rule descriptors + Linux kernel syscall enforcement (`ABI v1..v5`)
//! - Bubblewrap (`bwrap`) bind-mount argv builder for native bundles & Wine/Proton apps
//! - TCC-gated Linux -> Windows folder mount descriptors for `yuzu-compatd`

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::db::TccStore;
use crate::model::AuthValue;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WineFolderMount {
    pub scope: String,
    pub service: String,
    pub linux_path: String,
    pub windows_target: String,
    pub read_write: bool,
    pub granted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LandlockRule {
    pub path: String,
    pub access: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SandboxPlan {
    pub app_id: String,
    pub bwrap_argv: Vec<String>,
    pub landlock_rules: Vec<LandlockRule>,
    pub wine_mounts: Vec<WineFolderMount>,
}

fn granted(store: &TccStore, service: &str, client: &str) -> bool {
    store
        .check(service, client, "", None)
        .map(AuthValue::is_granted)
        .unwrap_or(false)
}

/// Computes TCC-gated Linux folder -> Windows user directory & drive mappings for `yuzu-compatd`.
pub fn compute_wine_mounts(store: &TccStore, client: &str, home: &Path) -> Vec<WineFolderMount> {
    let fda = granted(store, "full-disk-access", client);
    let specs = [
        ("desktop", "files:desktop", home.join("Desktop"), "Desktop"),
        ("documents", "files:documents", home.join("Documents"), "Documents"),
        ("downloads", "files:downloads", home.join("Downloads"), "Downloads"),
        ("pictures", "photos", home.join("Pictures"), "Pictures"),
        ("music", "files:documents", home.join("Music"), "Music"),
        (
            "removable-volumes",
            "files:removable-volumes",
            PathBuf::from("/run/media"),
            "drive_e:",
        ),
        (
            "network-volumes",
            "files:network-volumes",
            PathBuf::from("/mnt"),
            "drive_z_mnt:",
        ),
    ];

    specs
        .into_iter()
        .map(|(scope, service, path, win_target)| {
            let allow = fda || granted(store, service, client);
            WineFolderMount {
                scope: scope.to_owned(),
                service: service.to_owned(),
                linux_path: path.to_string_lossy().into_owned(),
                windows_target: win_target.to_owned(),
                read_write: allow,
                granted: allow,
            }
        })
        .collect()
}

/// Builds a complete Bubblewrap + Landlock sandbox execution plan for a native or Wine/Proton app.
pub fn build_sandbox_plan(
    store: &TccStore,
    app_id: &str,
    command: &[String],
    home: &Path,
    runtime_dir: &Path,
    bundle_dir: Option<&Path>,
    extra_ro_binds: &[String],
    extra_rw_binds: &[String],
) -> SandboxPlan {
    let full_disk = granted(store, "full-disk-access", app_id);
    let app_mgmt = full_disk || granted(store, "app-management", app_id);
    let camera = granted(store, "camera", app_id);
    let local_net = granted(store, "local-network", app_id);
    let wine_mounts = compute_wine_mounts(store, app_id, home);

    let mut argv: Vec<String> = vec![
        "bwrap".into(),
        "--die-with-parent".into(),
        "--new-session".into(),
        "--unshare-pid".into(),
        "--proc".into(),
        "/proc".into(),
        "--dev".into(),
        "/dev".into(),
        "--tmpfs".into(),
        "/tmp".into(),
    ];
    let mut landlock_rules: Vec<LandlockRule> = Vec::new();

    for sys_dir in ["/usr", "/lib", "/lib64", "/bin", "/sbin", "/etc"] {
        if Path::new(sys_dir).exists() {
            argv.extend(["--ro-bind".into(), sys_dir.into(), sys_dir.into()]);
            landlock_rules.push(LandlockRule {
                path: sys_dir.into(),
                access: "ro".into(),
            });
        }
    }

    if Path::new("/dev/dri").exists() {
        argv.extend(["--dev-bind".into(), "/dev/dri".into(), "/dev/dri".into()]);
    }
    if camera && Path::new("/dev/video0").exists() {
        argv.extend(["--dev-bind".into(), "/dev/video0".into(), "/dev/video0".into()]);
        landlock_rules.push(LandlockRule {
            path: "/dev/video0".into(),
            access: "rw".into(),
        });
    }

    let runtime_str = runtime_dir.to_string_lossy().into_owned();
    if runtime_dir.exists() {
        argv.extend(["--bind".into(), runtime_str.clone(), runtime_str.clone()]);
        landlock_rules.push(LandlockRule {
            path: runtime_str,
            access: "rw".into(),
        });
    }

    let home_str = home.to_string_lossy().into_owned();
    let tccd_dir = home.join(".local/share/yuzu-tccd").to_string_lossy().into_owned();
    let legacy_tcc_dir = home.join(".local/share/yuzu/tcc").to_string_lossy().into_owned();
    let apps_dir = home.join("Applications");

    if full_disk {
        argv.extend(["--bind".into(), home_str.clone(), home_str.clone()]);
        // Always shield TCC SQLite stores even under Full Disk Access.
        argv.extend(["--tmpfs".into(), tccd_dir]);
        argv.extend(["--tmpfs".into(), legacy_tcc_dir]);
        landlock_rules.push(LandlockRule {
            path: home_str,
            access: "rw".into(),
        });
    } else {
        argv.extend(["--tmpfs".into(), home_str]);
        for subdir in [
            home.join(".local/share").join(app_id),
            home.join(".config").join(app_id),
            home.join(".cache").join(app_id),
        ] {
            if subdir.exists() {
                let s = subdir.to_string_lossy().into_owned();
                argv.extend(["--bind".into(), s.clone(), s.clone()]);
                landlock_rules.push(LandlockRule {
                    path: s,
                    access: "rw".into(),
                });
            }
        }
        if apps_dir.exists() {
            let s = apps_dir.to_string_lossy().into_owned();
            let flag = if app_mgmt { "--bind" } else { "--ro-bind" };
            argv.extend([flag.into(), s.clone(), s.clone()]);
            landlock_rules.push(LandlockRule {
                path: s,
                access: if app_mgmt { "rw".into() } else { "ro".into() },
            });
        }
        for mount in &wine_mounts {
            if !mount.granted {
                continue;
            }
            if Path::new(&mount.linux_path).exists() {
                argv.extend([
                    "--bind".into(),
                    mount.linux_path.clone(),
                    mount.linux_path.clone(),
                ]);
                landlock_rules.push(LandlockRule {
                    path: mount.linux_path.clone(),
                    access: "rw".into(),
                });
            }
        }
    }

    for rw in extra_rw_binds {
        if !rw.is_empty() && Path::new(rw).exists() {
            argv.extend(["--bind".into(), rw.clone(), rw.clone()]);
            landlock_rules.push(LandlockRule {
                path: rw.clone(),
                access: "rw".into(),
            });
        }
    }
    for ro in extra_ro_binds {
        if !ro.is_empty() && Path::new(ro).exists() {
            argv.extend(["--ro-bind".into(), ro.clone(), ro.clone()]);
            landlock_rules.push(LandlockRule {
                path: ro.clone(),
                access: "ro".into(),
            });
        }
    }
    if let Some(bundle) = bundle_dir {
        if bundle.exists() {
            let s = bundle.to_string_lossy().into_owned();
            argv.extend(["--ro-bind".into(), s.clone(), s.clone()]);
            landlock_rules.push(LandlockRule {
                path: s,
                access: "ro".into(),
            });
        }
    }

    if !local_net {
        argv.extend(["--setenv".into(), "YUZU_TCC_LOCAL_NETWORK".into(), "denied".into()]);
    }
    argv.extend(["--setenv".into(), "YUZU_TCC_APP_ID".into(), app_id.into()]);
    argv.push("--".into());
    argv.extend(command.iter().cloned());

    SandboxPlan {
        app_id: app_id.to_owned(),
        bwrap_argv: argv,
        landlock_rules,
        wine_mounts,
    }
}

/// Applies Linux Landlock LSM filesystem restrictions to the current process when invoked
/// from a launcher wrapper (`yuzu-tccd --exec-confined`). Returns true if Landlock ABI >= 1
/// is active on the running kernel.
#[cfg(target_os = "linux")]
pub fn apply_landlock_rules(rules: &[LandlockRule]) -> bool {
    use std::ffi::CString;

    const LANDLOCK_ACCESS_FS_READ_FILE: u64 = 1 << 2;
    const LANDLOCK_ACCESS_FS_READ_DIR: u64 = 1 << 3;
    const LANDLOCK_ACCESS_FS_EXECUTE: u64 = 1 << 0;
    const LANDLOCK_ACCESS_FS_WRITE_FILE: u64 = 1 << 1;
    const LANDLOCK_ACCESS_FS_MAKE_REG: u64 = 1 << 7;
    const LANDLOCK_ACCESS_FS_MAKE_DIR: u64 = 1 << 6;
    const LANDLOCK_ACCESS_FS_REMOVE_FILE: u64 = 1 << 5;
    const LANDLOCK_ACCESS_FS_REMOVE_DIR: u64 = 1 << 4;
    const LANDLOCK_RULE_PATH_BENEATH: u32 = 1;

    #[repr(C)]
    struct LandlockRulesetAttr {
        handled_access_fs: u64,
    }

    #[repr(C, packed)]
    struct LandlockPathBeneathAttr {
        allowed_access: u64,
        parent_fd: i32,
    }

    let ro_mask = LANDLOCK_ACCESS_FS_EXECUTE
        | LANDLOCK_ACCESS_FS_READ_FILE
        | LANDLOCK_ACCESS_FS_READ_DIR;
    let rw_mask = ro_mask
        | LANDLOCK_ACCESS_FS_WRITE_FILE
        | LANDLOCK_ACCESS_FS_MAKE_REG
        | LANDLOCK_ACCESS_FS_MAKE_DIR
        | LANDLOCK_ACCESS_FS_REMOVE_FILE
        | LANDLOCK_ACCESS_FS_REMOVE_DIR;

    let attr = LandlockRulesetAttr {
        handled_access_fs: rw_mask,
    };

    let ruleset_fd = unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            &attr as *const LandlockRulesetAttr,
            std::mem::size_of::<LandlockRulesetAttr>(),
            0u32,
        )
    };
    if ruleset_fd < 0 {
        return false;
    }

    for rule in rules {
        let Ok(cpath) = CString::new(rule.path.as_str()) else {
            continue;
        };
        let fd = unsafe { libc::open(cpath.as_ptr(), libc::O_PATH | libc::O_CLOEXEC) };
        if fd < 0 {
            continue;
        }
        let path_attr = LandlockPathBeneathAttr {
            allowed_access: if rule.access == "rw" { rw_mask } else { ro_mask },
            parent_fd: fd,
        };
        unsafe {
            libc::syscall(
                libc::SYS_landlock_add_rule,
                ruleset_fd as i32,
                LANDLOCK_RULE_PATH_BENEATH,
                &path_attr as *const LandlockPathBeneathAttr,
                0u32,
            );
            libc::close(fd);
        }
    }

    unsafe {
        libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
        let rc = libc::syscall(libc::SYS_landlock_restrict_self, ruleset_fd as i32, 0u32);
        libc::close(ruleset_fd as i32);
        rc == 0
    }
}

#[cfg(not(target_os = "linux"))]
#[allow(dead_code)]
pub fn apply_landlock_rules(_rules: &[LandlockRule]) -> bool {
    false
}
