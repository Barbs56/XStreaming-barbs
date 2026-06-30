# XStreaming-barbs — v1 Complete

**Status:** Done (2026-06-28)  
**Fork:** `XStreaming-barbs` on Samsung / Snapdragon, native render, remote play + xCloud

> **Outbrief:** v1 targeted the native streaming path end-to-end — USB/XInput controllers (Kishi v3 Pro), video/audio quality, and session reliability. We fixed broken USB claim and input routing (XInput always claimed on modern kernels; event-driven gamepad reports instead of 62.5 Hz polling; persistent USB permission + live status banner), unlocked H264-Main for sharper video, wired Opus bitrate and video bitrate hints, improved xCloud region handling and remote teardown, and cleaned up codec/rumble/UI quirks. Network metrics stayed flat (~18 Mbps, ~7 ms RTT, ~5 ms decode, ~2 ms jitter) but controller feel, picture quality, rumble, and exit behavior improved materially. Reconnect, jitter buffer, H264-High, and AV1 were tried and dropped.

---

## v1 Results (Remote Play)

| Metric | Value |
|---|---|
| Bitrate | ~18 Mbps |
| Decode | ~5 ms |
| Jitter | ~2 ms |
| Ping (RTT) | ~7 ms |

Qualitative wins: lower controller latency, better video (H264-Main), working USB rumble, reliable remote teardown, clearer settings/perf panel.

---

## USB / Controller / Navigation

### Root causes fixed

| Problem | Fix |
|---|---|
| `bind_usb_device` mislabeled — toggle is DualSense-only; XInput always claimed | Relabeled "DualSense direct USB control" |
| `isUsbMode = bind_usb_device && hasValidUsbDevice` broke XInput | `isUsbMode = hasValidUsbDevice` |
| `shouldClaimDevice()` skipped XInput when Android saw HID (Samsung) | XInput devices always claimed when interface exists |
| USB input throttled by `polling_rate` timer | Event-driven `onGamepadReport` → `setGamepadState` at USB packet rate |

### Shipped

- **Live USB bridge** — `onUsbStateChanged` events → Redux (`usbConnected`, `usbController`)
- **Status banner** — `⚡ {Controller} • Menu Navigation Requires Touch` (hidden during stream)
- **TIPS modals removed** — banner replaces pre-stream USB warnings on Home / TitleDetail
- **Auto re-enumerate** — `restartUsbDriver()` when DualSense toggle changes (no replug)
- **Persistent USB permission** — `device_filter.xml` + manifest intent filter (Microsoft, Razer, Sony, PowerA)
- **Perf panel** — Input Hz + optimal input Hz; battery moved to end
- **Code hygiene** — Phase 1 comment/dead-code cleanup in USB stack; `build.ps1` for reproducible prod APKs

### Controller display names

| Java class | Banner label |
|---|---|
| `XboxOneController` | Xbox One/S/X |
| `Xbox360Controller` | Xbox 360 |
| `Xbox360WirelessDongle` | Xbox 360 Wireless |
| `DualSenseController` | DualSense |

---

## Streaming (Video / Audio / Connection)

### Video / codec

| Item | What we did |
|---|---|
| **H264-Main** | In-place fmtp rewrite to Main (`4d002a`) — Xbox honors it, Android decodes it |
| **H264-Baseline** | Explicit option forces Baseline (`42e01f`) |
| **Auto** | No SDP change — check **Codec** in perf panel for negotiated profile |
| **Video bitrate** | `b=AS:` in SDP when custom mode (xHome + xCloud) |
| **Low-latency decoder** | Existing Snapdragon toggle (restart app after change) |
| **Fake timestamps** | Removed hardcoded `addProcessedFrame` telemetry |

### Connection / xCloud

| Item | What we did |
|---|---|
| **Region spoof** | `X-Forwarded-For` on login and all xCloud session APIs |
| **Signal server** | User picks primary datacenter (descriptions clarified) |
| **Region fallback** | `fallbackRegionNames` from token (was empty) |
| **Remote teardown** | Auto-exit on Xbox quit — control channel close, ICE fail/close, keepalive loss |

### Audio

| Item | What we did |
|---|---|
| **Opus bitrate** | Native `maxaveragebitrate` when Custom (32–510 kbps) |
| **Stereo** | Opus fmtp `stereo=1` when enabled |
| **Audio rumble** | 100 ms cooldown between vibrate calls |

### Perf panel (streaming)

- Negotiated codec (`H264-Main`, `H264-Baseline`, etc.)
- xCloud datacenter on RTT line
- Input rate + optimal Hz (USB path)

---

## Skipped / Rejected

| Item | Reason |
|---|---|
| ICE reconnect | Annoying; broke clean exit |
| H264-High | Xbox won't encode High |
| AV1 / H265 native | Not in Android WebRTC M124 capabilities |
| HDR tone mapping | Not supported on stream |
| Jitter buffer native tuning | No perceptible effect |
| setCodecPreferences migration | Deferred; fmtp rewrite works |
| Native display options | v2 — needs GL pass |

---

## Deferred / v2

- Native saturation/contrast/brightness (GL post-processing)
- Adaptive bitrate from live stats
- Optional ICE reconnect (off by default)
- Perf panel: ICE type, NACK, bandwidth estimate
- `vibration_mode` on native path / force-rumble polish
- Portrait stream banner; post-stream Android popups
- `useIceConnection: true` investigation

---

## Recommended Config

| Setting | Value |
|---|---|
| Render engine | Native |
| Codec | H264-Main (or Auto + verify in perf panel) |
| Ultra low latency decoder | On (restart after toggle) |
| Video bitrate | Custom 15–25 Mbps |
| Opus audio | Custom 128–256 kbps |
| Region fallback | On (xCloud) |
| Signal server | Closest datacenter |
| USB | Plug in XInput controller — claim is automatic |

---

## Build

```powershell
cd c:\Users\adamh\kishi
.\build.ps1 -flavor prod -type release
```

Output: `XStreaming-barbs\android\app\build\outputs\apk\prod\release\app-prod-release.apk`

---

## File Reference

| Area | Path |
|---|---|
| Stream / codec / teardown | `XStreaming-barbs/src/pages/NativeStream.tsx` |
| WebRTC | `XStreaming-barbs/src/webrtc/index.ts` |
| xCloud API | `XStreaming-barbs/src/xCloud/index.ts` |
| Region helpers | `XStreaming-barbs/src/utils/xcloudRegions.ts` |
| USB claim / rumble | `XStreaming-barbs/android/.../UsbDriverService.java`, `UsbRumbleManager.java` |
| USB banner / bridge | `XStreaming-barbs/src/components/UsbStatusBadge.tsx`, `App.tsx` |
| Perf panel | `XStreaming-barbs/src/components/PerfPanel.tsx` |
| Settings | `XStreaming-barbs/src/store/settingStore.ts`, `src/common/settings/` |
| Low-latency decoder | `XStreaming-barbs/android/.../LowLatencyVideoDecoderFactory.java` |
| Build | `build.ps1` |
