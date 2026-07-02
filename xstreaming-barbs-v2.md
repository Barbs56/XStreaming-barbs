# XStreaming-barbs — v2 Complete

**Status:** Done (2026-06-30) — **2.10.3-barbs** prod-ready for commit  
**Fork:** `XStreaming-barbs` — Samsung / Snapdragon, native render, Kishi, remote play + xCloud  
**Baseline:** v1 complete — see `xstreaming-barbs-v1.md` or git tag `v1`

> **Outbrief:** v2 added observability (LL decoder + audio path in perf panel), privacy (Umeng removed, upstream update checks disabled), production audio tuning (LL + stereo opt-in, audio usage mode), three-tier H.264 codec selection, and two Kishi-critical USB fixes: **selective XInput interface claim** (3.5 mm passthrough in XInput mode) and **manifest USB attach + re-enumeration debounce** (no permission spam on headphone jack). HID+XInput split input path was tried and rejected permanently.

---

## Release history (v2 line)

| Version | Highlights |
|---------|------------|
| **2.10.0-barbs** | v2 core: perf panel LL dec + audio path, Umeng removed, update checks off, audio lab |
| **2.10.1-barbs** | Audio lab promoted to Settings → Audio; stereo SDP override removed; codec tier labels |
| **2.10.2-barbs** | **Kishi audio:** `AbstractXboxController` claims XInput interface only — leaves USB audio/HID to OS |
| **2.10.3-barbs** | **Kishi USB UX:** `MainActivity` manifest attach → auto-grant; detach handler; permission retry on jack re-enumeration |

**APK:** `android/app/build/outputs/apk/prod/release/app-prod-release.apk`

---

## v2 goals — shipped

### 1. Low-latency decoder — perf panel

- Perf panel line: `LL dec: on/off` + `active | inactive | unknown`
- No other LL decoder logic changes in v2
- **Note:** LL decoder adjusts MediaCodec timing flags (`low-latency`, `allow-frame-drop`, QTI vendor keys) — latency/timing, not source bitrate or resolution

### 2. Block upstream update checks

- Default `check_update: false`
- `utils/updater.ts` stubbed — no Geocld/XStreaming GitHub release nag on launch

### 3. Remove non-official telemetry

- Umeng removed from `MainApplication.java` + `build.gradle`
- Fake `addProcessedFrame` telemetry already removed in v1

### 4. Audio — lab → production

| Setting | Default | Notes |
|---------|---------|-------|
| `audio_ll_with_stereo` | **off** (opt-in) | `setUseLowLatency(true)` with stereo when enabled |
| `audio_usage` | `media` | `GAME` / `MEDIA` / `VOICE` — restart required |
| Stereo SDP override | **removed** | Was debug-only; prod uses device path only |
| Perf panel | `Audio: stereo + LL on/off + usage` | Effective path readout |

Subjective validation: LL + stereo improved lip-sync on test device (~10% lower DT in perf panel; fudge factors may not apply at ~5 ms decode).

### 5. Codec tiers (Settings → Display)

| UI label | SDP profile | Role |
|----------|-------------|------|
| Auto | (unchanged) | Xbox picks; perf panel shows negotiated profile |
| H264-Main — highest available | `4d002a` | Daily driver for quality |
| H264-Constrained Baseline — mid | `42e01f` | Fallback if Main glitches |
| H264-Baseline — lowest | `42001f` | Maximum compatibility |

**Still out of scope:** H264-High (`64…`) — negotiates but **black screens** on native MediaCodec path.

---

## Post-v2 USB fixes (2.10.2 / 2.10.3)

### Kishi 3.5 mm + XInput (2.10.2)

**Problem:** `AbstractXboxController.start()` claimed **all** USB interfaces with `force=true`, including the Kishi’s **USB audio** interface → Android could not route stream audio to the 3.5 mm jack in XInput mode. HID mode worked because the app never claimed XInput.

**Fix:** Claim only vendor XInput interfaces (Xbox One subclass 71 / protocol 208; Xbox 360 subclass 93 / protocol 1). Skip audio and HID. Resolve IN/OUT endpoints on the XInput interface, not hardcoded `getInterface(0)`.

**Validated:** XInput + rumble + 3.5 mm passthrough on Kishi V3 Pro (hardware jack confirmed good).

### Headphone jack USB re-enumeration (2.10.3)

**Problem:** Insert/remove 3.5 mm causes USB re-enumeration → new `/dev/bus/usb/…` → `UsbDriverService` called `requestPermission()` every time despite `device_filter.xml`.

**Root cause:** Silent auto-grant only applies when **MainActivity** receives `USB_DEVICE_ATTACHED` via manifest intent filter. Service-only attach path always prompted.

**Fix:**
- `MainActivity.onCreate` / `onNewIntent` → `onManifestUsbDeviceAttached()`
- `ACTION_USB_DEVICE_DETACHED` handler — clean controller teardown, track VID/PID for re-enumeration grace window
- Retry ~5.6 s before `requestPermission()` on manifest attach / recent re-enumeration
- Dedupe pending permission requests; skip duplicate controller opens

**Not removed:** One-time USB approval on first XInput claim may still appear depending on OEM; jack toggle should not re-prompt.

### Permanently rejected

| Idea | Reason |
|------|--------|
| **HID + XInput parallel input** | Double registration, menu/game control chaos — do not revisit |

---

## Explicitly out of scope (v2 — unchanged)

| Item | Reason |
|------|--------|
| **Auto / H264-High codec path** | Black screen on native; defer until decode-safe High + reconnect-on-black |
| **Browser H264-High wiring** | Native is daily driver |
| **FSR for WebView path** | Web has display filters; native FSR stays native-only |
| **ICE reconnect / jitter buffer / AV1** | Rejected in v1 |
| **DualSense “claim all interfaces” cleanup** | Not a daily-driver issue; DS USB override unchanged |

---

## Platform notes (reference)

| Topic | Guidance |
|-------|----------|
| **Native vs Web** | **Native for play** (~5 ms decode, USB/rumble, codec SDP, FSR). Web for display slider A/B only. |
| **Codec daily use** | **H264-Main** + perf panel **Codec** line confirmation |
| **Quality preset** | 1081 (HQ) + H264-Main + FSR + custom host bitrate 25–40 Mbps on good Wi‑Fi |
| **LL decoder** | Latency/timing knob — not a picture-quality lever |
| **Kishi** | XInput mode + 2.10.2+ for passthrough audio; 2.10.3+ for jack plug UX |

---

## Success criteria (v2)

- [x] Perf panel shows LL decoder state without logcat
- [x] No Umeng; no upstream XStreaming update prompts on launch
- [x] Audio: LL + stereo opt-in + usage mode in Settings → Audio; perf panel audio path
- [x] Three codec tiers with availability labels
- [x] Kishi XInput + 3.5 mm passthrough (selective interface claim)
- [x] Kishi jack re-enumeration without permission spam
- [x] Prod release APK builds through **2.10.3-barbs**

---

## Deferred cleanup (low priority)

| Item | Notes |
|------|--------|
| **`READ_PHONE_STATE` permission** | Umeng leftover |
| **History screen GitHub fetch** | Manual open only |
| **`titles.json` jsDelivr CDN** | Catalog enrichment, not streaming |
| **`REQUEST_INSTALL_PACKAGES`** | Dormant while updater stubbed |
| **Dead code** | `Input.ts` `addProcessedFrame`; optional USB banner polish |
| **Web render bundle analytics** | N/A for native daily driver |

---

## After v2

Daily driver: **2.10.3-barbs** on native + Kishi XInput. Next planned work: **native display grading** — see `xstreaming-barbs-v3.md`. H264-High remains deferred until decode-safe path + reconnect-on-black exists.
