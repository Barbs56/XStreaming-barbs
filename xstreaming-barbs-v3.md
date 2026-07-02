# XStreaming-barbs — v3 Plan

**Status:** Planned — not started  
**Fork:** `XStreaming-barbs` — Samsung / Snapdragon, native render, Kishi, remote play + xCloud  
**Baseline:** v2 complete — see `xstreaming-barbs-v2.md` ( **2.10.3-barbs** )

> **Scope:** Native **display grading** — expose and wire controls that already exist in storage, shaders, or the Web path but are hidden or no-op on native. Primary win: in-session sharpness, contrast, brightness (white point / punch), and optional HDR tone-map without switching to WebView render.

---

## Explicitly out of scope (v3)

| Item | Reason |
|------|--------|
| **H264-High / AV1 / HEVC** | Unchanged from v1/v2 — black screen or not on native path |
| **FSR for WebView** | Web already has display filters; v3 is native-only |
| **FSR 2/3 / frame generation** | Needs depth + motion from game engine — impossible on flat H.264 WebRTC |
| **DLSS / XeSS** | PC GPU + game integration — N/A on phone decode |
| **HID + XInput parallel input** | Rejected in v2 — permanent |
| **NIS or new upscale stacks** | Defer until existing FSR knobs are exposed and wired |

---

## Problem

Native is the daily driver (codec SDP, FSR, USB/Kishi), but **picture tuning stops at negotiation** (resolution, bitrate, codec, FSR on/off). Web render has full **Display** sliders and in-stream FSR sharpness; native does not.

| Stored setting | Wired on native? | UI exposed? |
|----------------|------------------|-------------|
| `fsr_display_options.sharpness` | Yes — `RTCFsrView` / RCAS | **No** (slider commented out in `display.ts`; Web in-stream modal only) |
| `fsr_display_options` brightness / contrast / saturation | **No** — `FsrVideoProcessor` no-ops | No |
| `display_options` (full grade) | **No** — WebView postMessage only | Blocked in Settings on native |
| `hdr_tone_mapping` | Yes — FSR shader PQ→SDR | **No** Settings toggle |

Users hit diminishing returns on bitrate/resolution/codec; **panel-side grade** is the highest-leverage remaining lever without new shader research.

---

## v3 goals

### 1. Native FSR sharpness (Settings + in-stream)

**Ship:**
- Uncomment / restore FSR sharpness in Settings → Display (or dedicated FSR section)
- In-stream adjust via native quick menu (mirror Web `Stream.tsx` → `FSRDisplay.tsx` pattern)
- Persist to `fsr_display_options.sharpness` (already read by `NativeStream.tsx` → `RTCFsrView`)

**Files (expected):** `src/common/settings/display.ts`, `src/pages/NativeStream.tsx`, optional `src/components/FSRDisplay.tsx` reuse

---

### 2. Native SDR grade (contrast / brightness / saturation)

**Ship:**
- Wire `fsr_display_options` or shared grade struct into `FsrVideoProcessor` draw path (shaders or uniform pass — today brightness/contrast/saturation setters are no-ops)
- Settings UI for native (remove or replace “not working in native render engine” block in `DisplaySettings.tsx` / `Settings.tsx`)
- In-stream grade modal on native (subset: at minimum **contrast + brightness** for black level / white point)

**Design note:** Web `display_options` uses sharpness 0–10, saturation/contrast/brightness 50–150%. Align ranges or document mapping into shader uniforms.

**Files (expected):** `android/.../FsrVideoProcessor.java`, FSR fragment shaders if needed, `src/components/Display.tsx` or native-specific grade component, `settingStore.ts`

---

### 3. HDR tone mapping toggle (optional, FSR-gated)

**Ship:**
- Settings → Display toggle for `hdr_tone_mapping` (strings exist in `en.ts`)
- Only effective when FSR enabled; describe as fix for washed HDR-ish sources (Xbox stream is normally SDR — low priority for remote play, useful for edge cases)

**Files (expected):** `src/common/settings/display.ts`, `settingStore.ts`, already wired in `NativeStream.tsx` / `RTCFsrVideoView`

---

### 4. Perf panel / docs

- Optional perf line: `FSR: on, sharp N, grade …` (only if cheap to read back from native)
- Update this doc → **v3 Complete** when shipped; bump version (e.g. 2.11.0-barbs)

---

## Upscale / sharpen landscape (reference)

**Already in tree:** AMD **FSR 1.x** — EASU upscale + RCAS sharpen (`FsrVideoProcessor`, `assets/fsr/2.0|3.0|3.1/`). Two-pass when driver allows; mobile single-pass fallback. Shaders include optional HDR tone map.

**Not in tree / not v3 unless scope expands:**

| Tech | Notes |
|------|--------|
| **NIS** | Same class as FSR 1 spatial upscale — could be alt shader later |
| **MediaCodec AI upscale** | OEM-dependent; not wired |
| **True HDR phone output** | EGL PQ window path exists in FSR code; unused in normal UI; stream is SDR |

**Principle:** Expose and wire what we built before adding new stacks.

---

## Suggested implementation order

1. FSR sharpness — Settings + in-stream (smallest diff; already wired to renderer)  
2. Shader/uniform grade pass — contrast + brightness (+ saturation if easy)  
3. Settings + in-stream grade UI on native  
4. HDR tone-map toggle (optional)  
5. Version bump + prod APK  

---

## Success criteria (v3)

- [ ] FSR sharpness adjustable on native without Web render
- [ ] Contrast + brightness (minimum) affect live native stream
- [ ] In-stream quick menu access to grade controls while connected
- [ ] Settings persist across sessions (`settingStore` / MMKV)
- [ ] No regression when FSR off (plain `RTCView` path unchanged)
- [ ] Prod release APK builds

---

## After v3

Revisit deferred v2 cleanup (`READ_PHONE_STATE`, dead code) as opportunistic hygiene. H264-High remains blocked until decode-safe path + reconnect-on-black exists. Wait for Microsoft xCloud platform changes before another large protocol/API push.
