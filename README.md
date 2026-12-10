# WebsiteRecX

Play any site in its own window, then send friends **one link** and watch together.
They open it in a browser — nothing to install, no screen sharing, and they see
only the app window, not your desktop.

![WebsiteRecX](docs/screenshot.png)

## Why this exists

Screen sharing a stream to friends usually means either a black window (DRM) or
showing them your whole machine. WebsiteRecX does neither: the player is a real
Chromium window with Widevine, and the share stream is cropped to exactly that
window.

## Features

- **Any site, in a player.** Hardened Chromium view, real Chrome user agent,
  persistent logins, autoplay unlocked, popup logins in a normal window.
- **DRM playback.** Ships the castLabs Electron runtime with the Widevine CDM, so
  Netflix / Crunchyroll / Disney+ / Prime / Max actually play *inside* the app.
- **Watch together over the internet.** One click starts a room; one link opens
  the player in any browser. Play/pause from a viewer controls the real player.
- **Theater, fullscreen, always-on-top** for a clean stream.
- **Open in browser (↗)** when a site misbehaves.

![Watch together](docs/share-panel.png)

![DRM playback](docs/drm-working.png)

## Using it

1. Open something — a service from the home screen, or paste any URL.
2. Press **Watch together** (`F9`) → **Start live room**.
3. Send the link.

| Friends are… | Do this |
| --- | --- |
| On your Wi-Fi | Use the link the app gives you (`http://192.168.x.x:PORT/w/CODE`) |
| Anywhere on the internet | **Get an internet link (tunnel)** |

The tunnel needs `cloudflared` installed once:

```
winget install Cloudflare.cloudflared
```

Then the button returns a public `https://…trycloudflare.com/w/CODE` link. Keep
the app open while anyone is watching.

**Viewers:** 1–4 comfortably. Each viewer is a separate upload from your machine;
there is no relay doing the fan-out.

**Windows Firewall** will ask once — allow it, or LAN viewers cannot connect.

## Building

```
npm install
npm run fetch:runtime   # castLabs Electron 45 + Widevine (~160 MB, cached in ecs/)
npm run package         # dist/WebsiteRecX-win32-x64
npm run install:local   # copies to %LOCALAPPDATA%\Programs\WebsiteRecX + desktop shortcut
```

`npm start` runs the app from source. Note that stock `electron` cannot play DRM —
use the packaged build (or point your local Electron at the fetched runtime) to
test protected video.

## Publishing to GitHub

The workflow `.github/workflows/build.yml` builds the Windows app on every push
and attaches the zip to a release when you push a tag.

```
git init
git add .
git commit -m "WebsiteRecX 1.0"
git branch -M main
git remote add origin https://github.com/<you>/websiterecx.git
git push -u origin main

git tag v1.0.0
git push origin v1.0.0
```

Pushing a tag produces a release with `WebsiteRecX-win32-x64.zip`, which people
can unpack and run (no installer step).

## How the sharing works

```
app window ──screen capture──► crop to window ──► canvas ──► WebRTC ──► viewer tab
                                    │
                        local HTTP server serves the viewer page
                        PeerJS cloud only relays signalling
```

- The HTTP server serves `src/viewer/` — the page your friends load.
- Capture is the display, cropped to the window rectangle (the OS does not hand
  an app its own window). Theater mode hides the toolbar if you want it clean.
- The stream goes peer-to-peer; the cloud only helps the two sides find each other.
- Viewer pause/play is forwarded to the host, which drives the site's own
  `<video>` through a small preload script (`src/sync-preload.js`).

## DRM details

The runtime is [castLabs Electron for Content Security](https://github.com/castlabs/electron-releases)
(`v45.5.0+wvcus`), which bundles the Widevine CDM as a component. Verified on a
built app:

```
components.whenReady() -> Widevine Content Decryption Module 4.10.3112.0
requestMediaKeySystemAccess('com.widevine.alpha') -> available
Crunchyroll episode -> playing (0:14 / 23:45)
```

Because the build is unsigned, `--no-verify-widevine-cdm` is set in `src/main.js`.
Services that demand VMP-signed playback or Widevine L1 (typically Netflix and
Disney+ on some platforms) may still refuse. castLabs sells the signing service
if you want to close that gap.

Streaming DRM video to viewers still shows black — that is the protection working,
and this app does not attempt to defeat it. What this app streams is the *page*;
services that block capture block capture.

## Layout

```
src/main.js            window, sessions, shortcuts, capture, live server IPC
src/preload.js         context bridge
src/sync-preload.js    inside the page: pause/play the site's own <video>
src/live-server.js     local HTTP server for the viewer page
src/viewer/            the page friends open (peerjs + player UI)
src/renderer/          the app's own UI
scripts/               fetch runtime, installer, icon
```

## License

MIT. The castLabs runtime and Widevine CDM keep their own licences.
