// SPDX-License-Identifier: Apache-2.0
// Shell discovery adapted from zed-industries/zed#63339.

use std::path::{Path, PathBuf};

fn program_files_shell(base: &Path, preview: bool) -> Option<PathBuf> {
    base.join("PowerShell")
        .read_dir()
        .ok()?
        .filter_map(Result::ok)
        .filter(|entry| matches!(entry.file_type(), Ok(kind) if kind.is_dir()))
        .filter_map(|entry| {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let version = if preview {
                name.strip_suffix("-preview")?.parse::<u32>().ok()?
            } else {
                name.parse::<u32>().ok()?
            };
            let executable = entry.path().join("pwsh.exe");
            executable.is_file().then_some((version, executable))
        })
        .max_by_key(|(version, _)| *version)
        .map(|(_, path)| path)
}

fn msix_shell(local_app_data: &Path, preview: bool) -> Option<PathBuf> {
    let family = if preview {
        "Microsoft.PowerShellPreview_8wekyb3d8bbwe"
    } else {
        "Microsoft.PowerShell_8wekyb3d8bbwe"
    };
    let executable = local_app_data
        .join("Microsoft")
        .join("WindowsApps")
        .join(family)
        .join("pwsh.exe");
    executable.exists().then_some(executable)
}

fn profile_shell(profile: &Path, dotnet: bool) -> Option<PathBuf> {
    let executable = if dotnet {
        profile.join(".dotnet").join("tools").join("pwsh.exe")
    } else {
        profile.join("scoop").join("shims").join("pwsh.exe")
    };
    executable.is_file().then_some(executable)
}

fn system_shell(system_root: &Path, powershell: bool) -> PathBuf {
    let system = system_root.join("System32");
    if powershell {
        system
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe")
    } else {
        system.join("cmd.exe")
    }
}

/// Returns PowerShell when available, without substituting an incompatible shell.
#[cfg(target_os = "windows")]
pub fn get_powershell() -> Option<String> {
    fn program_files(alternate: bool, preview: bool) -> Option<PathBuf> {
        let variable = match (cfg!(target_pointer_width = "64"), alternate) {
            (true, true) => "ProgramFiles(x86)",
            (false, true) => "ProgramW6432",
            (_, false) => "ProgramFiles",
        };
        program_files_shell(&PathBuf::from(std::env::var_os(variable)?), preview)
    }

    fn msix(preview: bool) -> Option<PathBuf> {
        msix_shell(&PathBuf::from(std::env::var_os("LOCALAPPDATA")?), preview)
    }

    fn profile(dotnet: bool) -> Option<PathBuf> {
        profile_shell(&PathBuf::from(std::env::var_os("USERPROFILE")?), dotnet)
    }

    fn windows_powershell() -> Option<PathBuf> {
        let executable = system_shell(&PathBuf::from(std::env::var_os("SystemRoot")?), true);
        executable.is_file().then_some(executable)
    }

    static POWERSHELL: std::sync::LazyLock<Option<String>> = std::sync::LazyLock::new(|| {
        let locations: [fn() -> Option<PathBuf>; 11] = [
            || program_files(false, false),
            || program_files(true, false),
            || msix(false),
            || program_files(false, true),
            || msix(true),
            || program_files(true, true),
            || profile(false),
            || profile(true),
            || which::which_global("pwsh.exe").ok(),
            || which::which_global("powershell.exe").ok(),
            windows_powershell,
        ];
        locations
            .into_iter()
            .find_map(|location| location())
            .map(|path| path.to_string_lossy().into_owned())
            .inspect(|shell| log::info!("Found PowerShell in: {shell}"))
    });
    POWERSHELL.clone()
}

/// Returns PowerShell or the absolute system command interpreter as a fallback.
#[cfg(target_os = "windows")]
pub fn get_windows_system_shell() -> String {
    get_powershell().unwrap_or_else(|| {
        log::warn!("PowerShell not found, falling back to `cmd`");
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        system_shell(&PathBuf::from(root), false)
            .to_string_lossy()
            .into_owned()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture(PathBuf);

    impl Fixture {
        fn new() -> Self {
            static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let path =
                std::env::temp_dir().join(format!("kgx-shell-{}-{next}", std::process::id()));
            std::fs::create_dir(&path).unwrap();
            Self(path)
        }

        fn file(&self, path: &str) -> PathBuf {
            let path = self.0.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, []).unwrap();
            path
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.0).unwrap();
        }
    }

    #[test]
    fn program_files_prefers_the_latest_valid_version_in_each_channel() {
        let fixture = Fixture::new();
        assert_eq!(program_files_shell(&fixture.0, false), None);
        fixture.file("PowerShell/7/pwsh.exe");
        let stable = fixture.file("PowerShell/10/pwsh.exe");
        let preview = fixture.file("PowerShell/11-preview/pwsh.exe");
        fixture.file("PowerShell/unrelated/pwsh.exe");
        fixture.file("PowerShell/12-preview-extra/pwsh.exe");
        std::fs::create_dir_all(fixture.0.join("PowerShell/99/pwsh.exe")).unwrap();
        assert_eq!(program_files_shell(&fixture.0, false), Some(stable));
        assert_eq!(program_files_shell(&fixture.0, true), Some(preview));
    }

    #[test]
    fn resolves_known_msix_profile_and_system_locations() {
        let fixture = Fixture::new();
        assert_eq!(msix_shell(&fixture.0, false), None);
        assert_eq!(profile_shell(&fixture.0, true), None);
        let stable =
            fixture.file("Microsoft/WindowsApps/Microsoft.PowerShell_8wekyb3d8bbwe/pwsh.exe");
        let preview = fixture
            .file("Microsoft/WindowsApps/Microsoft.PowerShellPreview_8wekyb3d8bbwe/pwsh.exe");
        assert_eq!(msix_shell(&fixture.0, false), Some(stable));
        assert_eq!(msix_shell(&fixture.0, true), Some(preview));
        let dotnet = fixture.file(".dotnet/tools/pwsh.exe");
        let scoop = fixture.file("scoop/shims/pwsh.exe");
        assert_eq!(profile_shell(&fixture.0, true), Some(dotnet));
        assert_eq!(profile_shell(&fixture.0, false), Some(scoop));
        assert_eq!(
            system_shell(&fixture.0, true),
            fixture
                .0
                .join("System32/WindowsPowerShell/v1.0/powershell.exe")
        );
        assert_eq!(
            system_shell(&fixture.0, false),
            fixture.0.join("System32/cmd.exe")
        );
    }
}
