//! Serves the page friends open.

use std::io;
use std::time::Duration;

use include_dir::{Dir, include_dir};
use tauri::async_runtime::JoinHandle;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinSet;

static VIEWER: Dir = include_dir!("$CARGO_MANIFEST_DIR/../out/viewer");
const MAX_REQUEST: usize = 16 * 1024;
const MAX_CONNECTIONS: usize = 128;
const TIMEOUT: Duration = Duration::from_secs(30);

pub struct Server {
    port: u16,
    task: JoinHandle<()>,
}

impl Server {
    pub async fn start(code: &str) -> io::Result<Self> {
        let listener = TcpListener::bind(("0.0.0.0", 0)).await?;
        let port = listener.local_addr()?.port();
        let code = code.to_owned();
        let task = tauri::async_runtime::spawn(async move {
            // Owned by this task, so stopping the server also cuts off whoever is connected.
            let mut open = JoinSet::new();
            loop {
                while open.try_join_next().is_some() {}
                match listener.accept().await {
                    Ok((stream, _)) if open.len() < MAX_CONNECTIONS => {
                        let code = code.clone();
                        open.spawn(async move { drop(tokio::time::timeout(TIMEOUT, answer(stream, &code)).await) });
                    }
                    Ok(_) => {}
                    Err(_) => tokio::time::sleep(Duration::from_millis(100)).await,
                }
            }
        });
        Ok(Self { port, task })
    }

    pub fn port(&self) -> u16 {
        self.port
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn answer(mut stream: TcpStream, code: &str) -> io::Result<()> {
    let mut request = Vec::new();
    while !request.windows(4).any(|end| end == b"\r\n\r\n") {
        if request.len() > MAX_REQUEST || stream.read_buf(&mut request).await? == 0 {
            return Ok(());
        }
    }
    let line = request.split(|byte| *byte == b'\r').next().unwrap_or_default();
    let line = String::from_utf8_lossy(line);
    let mut words = line.split(' ');
    let (method, path) = (words.next().unwrap_or_default(), words.next().unwrap_or_default());

    let (status, kind, body) = match find(path, code) {
        Some((kind, body)) if matches!(method, "GET" | "HEAD") => ("200 OK", kind, body),
        _ => {
            ("404 Not Found", "text/plain; charset=utf-8", &b"This room is not open. Ask the host for a new link."[..])
        }
    };
    let head = format!(
        "HTTP/1.1 {status}\r\ncontent-type: {kind}\r\ncontent-length: {}\r\ncache-control: no-store\r\n\
         x-content-type-options: nosniff\r\nreferrer-policy: no-referrer\r\nconnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes()).await?;
    if method != "HEAD" {
        stream.write_all(body).await?;
    }
    stream.shutdown().await
}

/// Only the current room has a page, and the code is never revealed to someone who lacks it.
fn find(path: &str, code: &str) -> Option<(&'static str, &'static [u8])> {
    let path = path.split('?').next()?;
    let name = if path.strip_prefix("/w/") == Some(code) {
        "index.html"
    } else {
        path.strip_prefix('/').filter(|name| name.starts_with("assets/"))?
    };
    let file = VIEWER.get_file(name)?;
    let kind = match name.rsplit('.').next()? {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    };
    Some((kind, file.contents()))
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn get(port: u16, path: &str) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        stream.write_all(format!("GET {path} HTTP/1.1\r\nhost: x\r\n\r\n").as_bytes()).await.unwrap();
        let mut response = Vec::new();
        stream.read_to_end(&mut response).await.unwrap();
        String::from_utf8_lossy(&response).into_owned()
    }

    #[test]
    fn serves_the_room_and_nothing_else() {
        tauri::async_runtime::block_on(async {
            let server = Server::start("ABCDEFGHJK").await.unwrap();
            let page = get(server.port(), "/w/ABCDEFGHJK").await;
            assert!(page.starts_with("HTTP/1.1 200") && page.contains("<!doctype html>"), "{page}");

            for path in
                ["/", "/w/WRONGCODE2", "/w/", "/index.html", "/assets/../index.html", "/assets/..%2findex.html", "*"]
            {
                let response = get(server.port(), path).await;
                assert!(response.starts_with("HTTP/1.1 404"), "{path}: {response}");
                assert!(!response.contains("ABCDEFGHJK"));
            }
        });
    }

    #[test]
    fn page_assets_resolve() {
        let script =
            VIEWER.get_dir("assets").unwrap().files().find(|file| file.path().extension().unwrap() == "js").unwrap();
        let path = format!("/{}", script.path().to_string_lossy().replace('\\', "/"));
        assert_eq!(find(&path, "CODE").unwrap().0, "text/javascript; charset=utf-8");
    }

    #[test]
    fn stops_when_dropped() {
        tauri::async_runtime::block_on(async {
            let server = Server::start("ABCDEFGHJK").await.unwrap();
            let port = server.port();
            drop(server);
            tokio::time::sleep(Duration::from_millis(100)).await;
            assert!(TcpStream::connect(("127.0.0.1", port)).await.is_err());
        });
    }
}
