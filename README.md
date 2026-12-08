# AeroCat MP3 Player (Windows Desktop + Live Web App)

A **Frutiger Aero & colorful Apple iMac bubble-inspired MP3 player** for Windows, sculpted in the silhouette of a chubby catbat (aka a "hushbat" in the Liliverse) with a floating golden halo and sparkly bat wings.

See how a song would sound "slowed + reverb"ed! Organize your songs by folders (good for iPod users). Immerse yourself in the sounds of "at a party but stuck in the bathroom" by combining a dance beat with Another Room turned all the way up. It has very few features, but that's the beauty -- whimsical and only as many buttons as it needs to be engaging to use.


![Aero Cat Player Preview](aero-cat-player-preview.png)

---

## Features

- **Shaped Frameless Transparent Windows App**:
  - In Windows Electron mode, the player floats directly over your desktop wallpaper with **true alpha transparency** and **automatic click-through** on empty regions outside the cat silhouette and retracted deck.
  - Grab and drag anywhere on the cat's glossy body or tail to move it around your screen.
  - Hover near the right ear to reveal subtle micro-controls (**Always-on-Top Pin**, **Minimize**, **Cycle Shell Finish**, **Quit**).
- **Boop-the-Nose Slide-Out Playlist Deck**:
  - **Click the cat's `:3` nose** (or the right-flank arrow coupler tab / `✕` button) to smoothly slide the translucent Aero glass playlist deck out on the right-hand side and retract it back behind the cat's body.
- **Recursive Folder-Based Playlist System**:
  - Click **📁** in the deck toolbar (or **drag & drop any folder** from Windows File Explorer) to load a folder tree of `.mp3` files (also supports `.flac`, `.wav`, `.ogg`, `.m4a`, `.aac`).
  - **Recursive inclusion from higher folder levels**: Selecting a root or parent folder in the **Folder Tree (`📂 ▾`)** or **Breadcrumb bar** automatically includes all audio files in that folder *and* every nested subfolder beneath it.
  - Toggle **`✓ Subfolders`** anytime to compare recursive folder playback vs. direct-folder-only playback.
- **Dual-Mode Convex Belly Bubble Screen**:
  - **Click the screen or the bottom-right paw print (`🐾`)** to toggle between:
    1. **Frutiger Aero Visualizer + Track Info** (60fps WebAudio liquid wave + glossy spectrum bars + rising micro-bubbles)
    2. **Embedded ID3v2 Cover Art + Metadata** (reads `TIT2`, `TPE1`, `TALB`, and `APIC` album art directly from `.mp3` files, with folder `cover.jpg` and procedural Aero orb fallbacks).
- **5-Star Ratings & Sort by Rating**:
  - Rate tracks (`1★`–`5★`, click same star again or press `0` to clear) directly from the **Belly Screen** (in both Visualizer and Cover Art views), **inline on every Playlist Deck row**, or via keys **`1`–`5`**.
  - Click **`★ Sort`** in the deck toolbar to sort by **Folder Order**, **Rating: High → Low (`5★ → 0★`)**, **Rating: Low → High (`0★ → 5★`)**, or **Track Title (`A → Z`)**, plus filter by minimum star rating (`All`, `1★+`, `3★+`, `4★+`, `5★`).
  - Ratings persist automatically (`localStorage` + `%APPDATA%\aero-cat-mp3-player\aero-cat-ratings.json` on Windows).
- **Full Transport + Turtle Speed + "Other Room" Doorway Acoustics**:
  - **Previous (`⏪`)**, **Play (`▶`)**, **Pause (`⏸`)**, **Stop (`⏹`)**, **Next (`⏩`)**, **Volume + Mute**, **Seek Scrubber**, **Shuffle (`🔀`)**, **Repeat (`🔁`: Folder / One / Off)**, and **Turtle Mode (`🐢`: `1.0×`, `0.85× Chill`, `0.70× Turtle`, `1.15× Peppy`)**.
  - **Multi-Stage "Playing in Another Room" Button (Ajar Doorway + Sound Waves icon on far right, or key `R`)**: Cycles just like the Turtle button through 3 progressively stronger architectural muffling stages (`Off` → `Doorway` → `Closed Door` → `Through Wall` → `Off`):
    1. **`Doorway`**: Gentle `300 Hz` high-pass + `3.45 kHz` low-pass + `-1.8 dB @ 1.85 kHz` warmth dip + `0.68×` direct signal + light `25%` domestic room reverb.
    2. **`Closed Door`**: Dual-stage `24 dB/oct` low-pass (`~1 kHz`) + `235 Hz` high-pass + `-6.5 dB @ 1.55 kHz` vocal presence scoop + diffused `48%` hallway reverb.
    3. **`Through Wall`**: Heavy `24 dB/oct` wall occlusion (`~550–640 Hz`) + `-9.5 dB @ 1.45 kHz` vocal intelligibility crush + deep `64%` muffled structural room resonance—preserving the warm distant beat and melody hum while making vocals indistinct and hard to make out clearly.
- **Glossy Plastic & Translucent Bubble Finishes**:
  - Defaults to **Off-White Bright Gloss Plastic** with translucent Aero glass screen & deck, plus instant shell switching to **Clear Aero Bubble**, **Bondi Blue iMac**, **Grape Berry iMac**, and **Lime Mint iMac**.

---

## Running on Windows

### Option 1: One-Click Desktop Launch (Node.js)
1. Extract `aero-cat-player-windows.zip` anywhere on your Windows PC.
2. Double-click **`run-windows.bat`**.
   - On first launch, it automatically installs Electron if needed and opens the frameless transparent cat directly on your desktop.

### Option 2: Build a Standalone Portable `.exe`
1. Double-click **`build-windows-exe.bat`** (or run `npm install && npm run pack:win`).
2. Open **`release\AeroCat-MP3-Player-Portable.exe`** — no installation required!

### Option 3: Zero-Install Browser Mode
- You can also run `node server.js` or open the app in Microsoft Edge / Chrome on Windows and use the **`📁`** folder picker or folder drag-and-drop directly.

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `N` or `P` | Boop cat's nose (Slide playlist deck out / in) |
| `V` | Switch screen between Aero Visualizer & Cover Art |
| `R` | Toggle "Playing in the Other Room" Doorway Acoustics |
| `1` – `5` (`0`) | Rate current song 1–5 stars (`0` to clear) |
| `←` / `→` | Seek `-5s` / `+5s` (`Shift + ←/→` for Previous / Next track) |
| `↑` / `↓` | Volume Up / Down |
| `M` | Mute / Unmute |
