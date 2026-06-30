# XStreaming-barbs — v2 Plan

**Status:** Planned (not started)  
**Fork:** `XStreaming-barbs` — Samsung / Snapdragon, native render, Kishi, remote play + xCloud  
**Baseline:** v1 complete — see `../xstreaming-v1.md` (parent `kishi` folder) or git tag `v1` after push

> **Scope:** Polish, privacy, observability, and **audio sync**. No codec Auto/High work in v2 (H264-High negotiated but black-screened on native — defer until decode fallback exists).

---

## Explicitly out of scope (v2)

| Item | Reason |
|------|--------|
| **Auto / H264-High codec path** | High negotiated on native but **black screen** (SDP ok, MediaCodec path failed). Auto “prefer High” would recreate this. Keep **Main / Baseline / Auto-as-today** until reconnect-on-black or decode-safe High exists. |
| **Browser H264-High wiring** | Defer; native is daily driver. Web render useful for comparison only. |
| **FSR for WebView path** | Browser has sharpness/display filters only; native FSR stays native-only. |
| **ICE reconnect / jitter buffer / AV1** | Rejected in v1; unchanged. |

---

## v2 goals (in build order)

### 1. Low-latency decoder — perf panel debug line only

**Problem:** `native_low_latency_decoder` only applies at cold start via `LowLatencyVideoDecoderFactory`; no UI confirmation if reflection patch actually worked.

**Ship:**
- One perf panel line: `LL dec: on/off` + `active | inactive | unknown` from native pref + wrapper install status.
- **No other LL decoder changes in v2.**

**Validate (manual):** Enable toggle → restart → stream → `adb logcat -s LowLatencyDecoder:*`

---

### 2. Block upstream update checks

**Problem:** `check_update: true` calls **Geocld/XStreaming** GitHub releases and can offer the wrong APK.

**Ship:**
- Default `check_update: false`.
- Remove or disable upstream GitHub release check for barbs (no auto-nag, no foreign APK install prompt).
- Optional: point at barbs-owned releases only if update checks return later.

**Files (expected):** `App.tsx`, `utils/updater.ts`, `settingStore.ts`, `others` settings.

---

### 3. Remove non-official telemetry

**Problem:** Umeng (Chinese mobile analytics) initialized in `MainApplication` — unrelated to Xbox streaming.

**Ship:**
- Remove `UMConfigure.preInit` / `UMConfigure.init`.
- Remove `com.umeng.umsdk` dependencies from `android/app/build.gradle`.
- Grep for any other third-party analytics/beacons; remove.
- **Keep** normal Xbox session traffic (auth, SDP, keepalive) — required to stream.

**Already done (v1):** Fake `addProcessedFrame` hardcoded telemetry removed from `NativeStream.tsx`.

**Optional (only if using Web render):** Block xCloud client analytics in `android/app/src/main/assets/stream/` bundle — low priority if `render_engine: native` only.

---

### 4. Audio sync lab (temporary debug module)

**Problem:** Audio delayed vs video. Root suspect: **`setUseLowLatency(true)` only when stereo is OFF** — default `enable_stereo_audio: true` uses `USAGE_MEDIA` path without low-latency playout. **Stereo off = mono — not acceptable as the fix.**

**Ship:** Debug-only screen (Settings → Debug or “Audio sync lab”) with batch-test toggles; show **effective audio path** summary on perf panel.

| Toggle | Purpose |
|--------|---------|
| `useLowLatency` playout **independent of stereo** | Test #1 suspect |
| Audio `USAGE` (`GAME` / `MEDIA` / `VOICE`) | OS buffer behavior |
| Force stereo SDP on/off | Isolate SDP vs device path (stereo default **on**) |
| Effective config readout | Perf panel: e.g. `Audio: stereo + LL off + MEDIA` |

**Rules:**
- Each change that touches `MainApplication` audio setup → **restart required** (same as stereo / LL decoder today).
- Label all options **experimental**.
- After finding a winning combo, promote to one production default; remove or hide lab.

**Not in first audio batch:** BxC-style combine A/V streams (WebView-only pattern); manual A/V delay slider unless WebRTC exposes playout delay.

---

## Platform notes (reference)

| Topic | Guidance |
|-------|----------|
| **Native vs Web** | **Native for play** (~5 ms decode, USB/rumble, codec SDP control). Web/WebView for occasional quality comparison — not daily driver on this device. |
| **Codec daily use** | **H264-Main** forced or confirmed in perf panel. **Auto** = no SDP change (unchanged). **No High in v2.** |
| **PC vs phone** | PC web ~1.5 ms decode; phone ~5 ms — both fine. Phone wins input/rumble. |
| **Better xCloud** | Same API tricks (Edge desktop spoof, regions); barbs wins native stack + Kishi rumble. |

---

## Suggested implementation order

1. Perf panel LL dec line  
2. Nuke Umeng + block upstream updates  
3. Audio sync lab + perf panel audio path summary  
4. (Future) Promote winning audio settings to defaults; optional LL dec “inactive” warning in Settings  

---

## Success criteria (v2)

- [ ] Perf panel shows LL decoder state without logcat  
- [ ] No Umeng; no upstream XStreaming update prompts  
- [ ] Audio sync lab usable for A/B; at least one config tested with subjective lip-sync improvement **without disabling stereo**  
- [ ] Prod release APK builds; version remains `2.9.0-barbs` or bumped as needed  

---

## After v2

Wait for **Microsoft xCloud platform changes** before another big streaming push. Revisit H264-High only with **decode verification + reconnect-on-black** fallback.
