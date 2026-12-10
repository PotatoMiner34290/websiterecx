# WebsiteRecX

Play any site in its own window, then send friends **one link** to watch along. They open it
in a browser, with nothing to install. They see and hear only the video, never your desktop.

![WebsiteRecX](docs/screenshot.png)

## Watching together

1. Open something to watch.
2. Press **Watch together** (`F9`), then **Start a room**.
3. Send the link. Friends on your Wi-Fi can use the one shown. For anyone else, create an
   internet link.

Keep the app open while people watch. Each friend is a separate upload from your computer, so
one to four works best.

![Watch together](docs/share-panel.png)

## What works where

|                                 | Windows | Mac          | Linux |
| ------------------------------- | ------- | ------------ | ----- |
| Any site in a window            | Yes     | macOS 14.2+  | Yes   |
| Watch rooms                     | Yes     | Yes          | No    |
| Netflix, Disney+ and the like   | Should  | Should       | No    |

- **Copy-protected video is never shared.** It plays for you, and friends see a message.
- **Some sites don't let their video be read.** Friends see a message for those too.
- **On a Mac**, the first room asks to record audio, which is how friends hear the video. Only
  this app's sound is captured.
- **On Linux**, the system web engine is usually built without the video calling that rooms need.

## Shortcuts

| Key                                       | Does                |
| ----------------------------------------- | ------------------- |
| `F9`                                      | Watch together      |
| `F11` or `Ctrl`/`Cmd` + `Shift` + `F`     | Full screen         |
| `Ctrl`/`Cmd` + `L`                        | Address bar         |
| `F5` or `Ctrl`/`Cmd` + `R`                | Reload              |
| `T`                                       | Theater mode        |
| `P`                                       | Keep on top         |

## Building

Needs [Bun](https://bun.sh), [Rust](https://rustup.rs) and
[Tauri's system packages](https://tauri.app/start/prerequisites/).

```
bun install
bun run dev       # run it
bun run package   # make an installer, in src-tauri/target/release/bundle
bun test && cargo test --manifest-path src-tauri/Cargo.toml   # after bun run build
```

Every pull request is checked on Windows, macOS and Linux. To release, set the version in
`package.json`, merge it, then push a matching tag such as `v2.0.0`. That builds the installers and
publishes them. They are not signed, so Windows and macOS warn the first time they are opened.

## How it works

```
site's <video> ─► script in the page ─► WebRTC ─► friend's browser
                        ▲
        the app ────────┘  introduces the two sides (via PeerJS), serves the friend's page
```

| Folder          | What it is                                                            |
| --------------- | --------------------------------------------------------------------- |
| `src-tauri/`    | The app itself: windows, local server, internet link, Mac sound        |
| `src/renderer/` | The app's interface                                                   |
| `src/page/`     | The script added to each site: finds its video, streams and pauses it |
| `src/viewer/`   | What friends open                                                     |

Sites can't call into the app. The internet link uses a pinned, checksum-verified copy of
[cloudflared](https://github.com/cloudflare/cloudflared), downloaded the first time.

## License

MIT
