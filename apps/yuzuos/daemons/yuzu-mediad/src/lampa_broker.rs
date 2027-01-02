// SPDX-License-Identifier: Apache-2.0
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::{Client, Method, Url};
use serde_json::{json, Value};
use std::net::{IpAddr, Ipv4Addr};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::task::JoinSet;

const MAX_FRAME: u64 = 1024 * 1024;
const MAX_BODY: usize = 8 * 1024 * 1024;

struct PublicDns;

fn public_v4(addr: Ipv4Addr) -> bool {
    let [a, b, c, _] = addr.octets();
    a > 0 && a < 224 && !addr.is_private() && !addr.is_loopback() && !addr.is_link_local()
        && !addr.is_documentation() && !(a == 100 && (64..=127).contains(&b))
        && !(a == 192 && b == 0) && !(a == 198 && matches!(b, 18 | 19))
        && !(a == 192 && b == 88 && c == 99)
}

fn is_public(addr: IpAddr) -> bool {
    match addr {
        IpAddr::V4(addr) => public_v4(addr),
        IpAddr::V6(addr) => {
            // Limit IPv6 to ordinary global unicast. Exclude transition and documentation prefixes.
            let [a, b, ..] = addr.segments();
            (0x2000..0x4000).contains(&a) && a != 0x2002
                && !(a == 0x2001 && (b <= 0x1ff || b == 0x0db8))
                && !(a == 0x3fff && b < 0x1000)
        }
    }
}

impl Resolve for PublicDns {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let addresses: Vec<_> = tokio::net::lookup_host((name.as_str(), 0))
                .await?.filter(|addr| is_public(addr.ip())).collect();
            if addresses.is_empty() {
                return Err(std::io::Error::other("No public address").into());
            }
            Ok(Box::new(addresses.into_iter()) as Addrs)
        })
    }
}

pub(crate) fn public_client() -> Result<Client, &'static str> {
    Client::builder().dns_resolver(Arc::new(PublicDns)).no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(7)).timeout(Duration::from_secs(35))
        .user_agent("YuzuOS Cinema (Lampa compatibility)")
        .build().map_err(|_| "worker_network_unavailable")
}

pub(crate) fn public_url(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    let host = url.domain()?;
    (host.contains('.') && !host.trim_end_matches('.').ends_with(".local")).then_some(url)
}

async fn transfer(http: &Client, message: &Value) -> Option<Value> {
    let mut url = public_url(message["url"].as_str()?)?;
    let mut method = match message["method"].as_str()? {
        "GET" => Method::GET,
        "POST" => Method::POST,
        "HEAD" => Method::HEAD,
        _ => return None,
    };
    let headers = message["headers"].as_object();
    let body = message["body"].as_str().filter(|body| body.len() <= 64 * 1024);
    for redirects in 0..=4 {
        let mut request = http.request(method.clone(), url.clone());
        for (name, value) in headers.into_iter().flatten().take(32) {
            if matches!(name.as_str(), "accept" | "content-type" | "range")
                || (redirects == 0 && (name == "authorization" || name.starts_with("x-")))
            {
                if let Some(value) = value.as_str().filter(|value| value.len() < 8192) {
                    request = request.header(name.as_str(), value);
                }
            }
        }
        if method == Method::POST {
            request = request.body(body?.to_owned());
        }
        let mut response = request.send().await.ok()?;
        if response.status().is_redirection() {
            // Never replay a credential-bearing POST or its headers onto another host.
            let redirected = url.join(response.headers().get("location")?.to_str().ok()?).ok()?;
            if method == Method::POST {
                if ![301, 302, 303].contains(&response.status().as_u16()) { return None; }
                method = Method::GET;
            }
            url = public_url(redirected.as_str())?;
            continue;
        }
        let status = response.status().as_u16();
        let mime = response.headers().get("content-type").and_then(|value| value.to_str().ok()).map(str::to_owned);
        let mut data = Vec::new();
        while let Some(bytes) = response.chunk().await.ok()? {
            if data.len() + bytes.len() > MAX_BODY { return None; }
            data.extend_from_slice(&bytes);
        }
        return Some(json!({"status":status,"headers":{"content-type":mime.unwrap_or_default()},"body":String::from_utf8_lossy(&data)}));
    }
    None
}

fn executable(name: PathBuf) -> Option<PathBuf> {
    if name.components().count() > 1 {
        return name.canonicalize().ok().filter(|path| path.is_file());
    }
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .map(|dir| dir.join(&name))
        .find_map(|path| path.canonicalize().ok().filter(|path| path.is_file()))
}

fn sandboxed(node: &Path, worker: &Path) -> Result<Command, &'static str> {
    #[cfg(target_os = "linux")]
    {
        let bwrap = executable("bwrap".into()).ok_or("sandbox_unavailable")?;
        let mut command = Command::new(bwrap);
        command.args(["--unshare-all", "--die-with-parent", "--new-session", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"]);
        for dir in ["/usr", "/lib", "/lib64", "/nix/store", "/etc/ld.so.cache"] {
            if Path::new(dir).exists() {
                command.args(["--ro-bind", dir, dir]);
            }
        }
        command.arg("--ro-bind").arg(node).arg("/cinema-node");
        command.arg("--ro-bind").arg(worker).arg("/cinema-worker.mjs");
        command.args(["--chdir", "/", "/cinema-node", "--permission", "--max-old-space-size=256", "--allow-fs-read=/cinema-worker.mjs", "/cinema-worker.mjs"]);
        Ok(command)
    }
    #[cfg(target_os = "macos")]
    {
        let policy = r#"(version 1)
            (allow default)
            (deny network*)
            (deny process-fork)
            (deny file-write*)
            (deny file-read-data)
            (allow file-read-data (literal "/") (literal (param "NODE")) (literal (param "WORKER"))
                (literal "/dev/null") (literal "/dev/urandom")
                (subpath "/System") (subpath "/usr/lib") (subpath "/private/var/db/dyld"))"#;
        let mut command = Command::new("/usr/bin/sandbox-exec");
        command.arg("-p").arg(policy)
            .arg("-D").arg(format!("NODE={}", node.display()))
            .arg("-D").arg(format!("WORKER={}", worker.display()))
            .arg(node).args(["--permission", "--max-old-space-size=256"])
            .arg(format!("--allow-fs-read={}", worker.display())).arg(worker);
        Ok(command)
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    {
        let _ = (node, worker);
        Err("sandbox_unavailable")
    }
}

async fn read_line_bounded(
    stdout: &mut BufReader<tokio::process::ChildStdout>,
    line: &mut Vec<u8>,
) -> Result<usize, &'static str> {
    let remaining = (MAX_FRAME + 1).saturating_sub(line.len() as u64);
    if remaining == 0 {
        return Err("worker_failed");
    }
    let mut frame = stdout.take(remaining);
    frame.read_until(b'\n', line).await.map_err(|_| "worker_failed")
}

async fn finish_child(child: &mut tokio::process::Child) {
    let _ = child.kill().await;
}

pub async fn run(path: &Path, payload: Value) -> Result<Value, &'static str> {
    let node = executable(std::env::var_os("YUZU_NODE_BIN").map(PathBuf::from).unwrap_or_else(|| "node".into()))
        .ok_or("worker_unavailable")?;
    let worker = path.canonicalize().map_err(|_| "worker_missing")?;
    let mut child = sandboxed(&node, &worker)?.env_clear().current_dir("/").kill_on_drop(true)
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_| "sandbox_unavailable")?;
    let mut stdin = child.stdin.take().ok_or("worker_unavailable")?;
    let mut stdout = BufReader::new(child.stdout.take().ok_or("worker_unavailable")?);
    let outcome = run_loop(&mut stdin, &mut stdout, &payload).await;
    drop(stdin);
    finish_child(&mut child).await;
    outcome
}

async fn run_loop(
    stdin: &mut tokio::process::ChildStdin,
    stdout: &mut BufReader<tokio::process::ChildStdout>,
    payload: &Value,
) -> Result<Value, &'static str> {
    write_line(stdin, payload).await?;
    let mut jobs = JoinSet::new();
    let mut line = Vec::new();
    let http = public_client()?;
    loop {
        tokio::select! {
            length = read_line_bounded(stdout, &mut line) => {
                let length = length?;
                if length == 0 || line.len() as u64 > MAX_FRAME { return Err("worker_failed"); }
                let msg: Value = serde_json::from_slice(&line).map_err(|_| "worker_invalid_reply")?;
                line.clear();
                match msg["kind"].as_str() {
                    Some("result") => return Ok(msg),
                    Some("request") => {
                        let id = msg["id"].as_u64().ok_or("worker_invalid_reply")?;
                        if jobs.len() >= 12 {
                            write_line(stdin, &json!({"id":id})).await?;
                            continue;
                        }
                        let http = http.clone();
                        jobs.spawn(async move {
                            let mut reply = transfer(&http, &msg).await.unwrap_or_else(|| json!({}));
                            reply["id"] = json!(id);
                            reply
                        });
                    }
                    _ => return Err("worker_invalid_reply"),
                }
            }
            result = jobs.join_next(), if !jobs.is_empty() => {
                let reply = result.ok_or("worker_failed")?.map_err(|_| "worker_failed")?;
                write_line(stdin, &reply).await?;
            }
        }
    }
}

async fn write_line(stdin: &mut tokio::process::ChildStdin, data: &Value) -> Result<(), &'static str> {
    stdin.write_all(format!("{data}\n").as_bytes()).await.map_err(|_| "worker_failed")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_public_urls_and_addresses() {
        assert!(public_url("https://api.video.example/test").is_some());
        assert!(public_url("https://api.video.example:443/test").is_some());
        assert!(public_url("http://api.video.example/test").is_none());
        assert!(public_url("https://api.video.example:8443/test").is_none());
        assert!(public_url("https://user:pass@api.video.example/test").is_none());
        assert!(public_url("https://router.local/test").is_none());
        assert!(public_url("https://127.0.0.1/test").is_none());
        assert!(public_url("https://[::1]/test").is_none());

        assert!(!is_public(IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))));
        assert!(!is_public(IpAddr::V4(Ipv4Addr::new(10, 0, 0, 5))));
        assert!(!is_public(IpAddr::V4(Ipv4Addr::new(192, 168, 1, 10))));
        assert!(!is_public(IpAddr::V4(Ipv4Addr::new(100, 64, 0, 1))));
        assert!(!is_public(IpAddr::V4(Ipv4Addr::new(169, 254, 169, 254))));
        assert!(is_public(IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1))));
        assert!(!is_public("::1".parse().unwrap()));
        assert!(!is_public("fc00::1".parse().unwrap()));
        assert!(!is_public("fe80::1".parse().unwrap()));
        assert!(!is_public("2001:db8::1".parse().unwrap()));
        assert!(!is_public("::ffff:127.0.0.1".parse().unwrap()));
        assert!(is_public("2606:4700:4700::1111".parse().unwrap()));
    }

    #[tokio::test]
    async fn sandbox_blocks_secret_file_reads_and_direct_network() {
        let dir = tempfile::tempdir().unwrap();
        let secret = dir.path().canonicalize().unwrap().join("secret.txt");
        let worker = dir.path().canonicalize().unwrap().join("probe.mjs");
        std::fs::write(&secret, "top-secret").unwrap();
        std::fs::write(
            &worker,
            format!(
                r#"
import fs from 'node:fs';
let fileBlocked = false;
try {{ fs.readFileSync({:?}, 'utf8'); }} catch {{ fileBlocked = true; }}
let netBlocked = false;
try {{ await fetch('https://example.com/'); }} catch {{ netBlocked = true; }}
console.log(JSON.stringify({{ kind: 'result', fileBlocked, netBlocked }}));
"#,
                secret.display().to_string()
            ),
        )
        .unwrap();
        let out = run(&worker, json!({})).await.unwrap();
        assert_eq!(out["fileBlocked"], true);
        assert_eq!(out["netBlocked"], true);
    }
}
