<h1 align="center">Deck de Mesa</h1>

<p align="center">Got an old Android phone sitting in a drawer? Turn it into a desk dashboard for your Windows PC: e-mails, music, weather, CPU/GPU/RAM/network, headphone and mouse battery, and shortcut buttons. Free and open source.</p>

<p align="center"><b>English</b> · <a href="README.md">Português</a></p>

![Built-in themes and custom themes](docs/temas.gif)

## Download

| Where | File | Link |
|---|---|---|
| Windows PC | Installer (`.exe`) | [DeckDeMesa-Setup.exe](../../releases/latest/download/DeckDeMesa-Setup.exe) |
| Android phone | App (`.apk`) | [DeckDeMesa.apk](../../releases/latest/download/DeckDeMesa.apk) |

All versions are in [Releases](../../releases) with a `SHA256SUMS.txt`. The installer is not code-signed, so Windows SmartScreen will warn you: click **More info**, then **Run anyway**.

## Get started

1. Install the `.exe` on the PC and open Deck de Mesa (it lives next to the Windows clock).
2. Install the `.apk` on the phone. Both must be on the same Wi-Fi.
3. In the PC app click **Gerar QR code** (generate QR code). On the phone tap **Escanear QR code** (scan QR code).

## What it does

- Clock, weather, music controls with volume, CPU/GPU/RAM/network usage, headphone and mouse battery.
- E-mail notifications (Outlook, read from Windows notifications) showing only sender and subject.
- Shortcut buttons: the phone only sends a shortcut id, never a command.
- Mirror a PC window to the phone like a second monitor (experimental, no audio).
- Four built-in themes and a custom theme (colors, gradient, font, corner roundness) with live preview. Drag and resize blocks to build your own layout.

## Security

Pairing uses a one-time 8-digit code that expires in 2 minutes. Each phone gets its own token (only its hash is stored), traffic is HTTPS with a pinned certificate, and the server only answers on the local network. See [SECURITY.md](SECURITY.md).

## Status

A personal project that keeps evolving. PC-only (Windows 10/11) because music, volume and notifications use Windows features. The e-mail, Bluetooth battery and mirror features depend on what Windows exposes and may not work on every setup. Issues and ideas are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Roadmap in the [Portuguese README](README.md#roadmap) (modular API, per-device layouts, ESP32 touchscreen version).

## License

[MIT](LICENSE).
