# Simple Droid Transfer

A local, privacy-first Android file browser and transfer tool. No phone app needed — it connects via ADB and serves a browser UI so you can browse your device, select files, and pull them to your computer.

No internet calls. Everything runs locally.

---

## Prerequisites

### Node.js
- **Version:** 18 or later
- Download from [nodejs.org](https://nodejs.org)

### ADB (Android Debug Bridge)

**Windows**
1. Download [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools) and extract it.
2. Add the extracted folder to your system `PATH` so `adb.exe` is accessible from any terminal.
3. Verify: `adb version`

**macOS**
```bash
brew install android-platform-tools
```

**Linux / Ubuntu**
```bash
sudo apt install adb
```

### Android device — enable USB debugging
1. Go to **Settings → About phone**.
2. Tap **Build number** 7 times to unlock Developer Options.
3. Go to **Settings → Developer options** and enable **USB debugging**.
4. Connect via USB and accept the "Allow USB debugging?" prompt on the phone.

For wireless ADB (Android 11+):
1. Go to **Settings → Developer options → Wireless debugging**.
2. Tap **Pair device with pairing code** and note the IP, port, and code.
3. On your computer: `adb pair <ip>:<port>` then enter the code.
4. Then: `adb connect <ip>:<port-shown-in-wireless-debugging>`.

---

## Setup

```bash
# Clone the repo
git clone https://github.com/girishshekhar/simple_droid_transfer.git
cd simple_droid_transfer

# Install dependencies
npm install
```

---

## Running

```bash
npm start
```

Then open your browser to **http://localhost:3000**.

The app will detect any ADB-connected devices automatically. If no device is found, follow the on-screen guide.

---

## Usage

| Action | How |
|---|---|
| Browse files | Click into folders in the sidebar or grid |
| Select a file | Click the card or the checkbox |
| Select a range | Click one file, then **Shift+click** another |
| Select all files | Click **Select All** in the toolbar |
| Transfer to PC | Select files → click **Download** → choose destination folder |
| Switch device | Use the device picker in the top bar |

---

## Notes

- **WSL2 users:** ADB must be installed inside WSL2 (or use Windows ADB with a TCP bridge). The server runs in WSL2 but ADB calls go through the host — if `adb devices` returns nothing inside WSL2, either install ADB in WSL2 or run the app natively on Windows.
- Large directories (Camera roll, etc.) use virtual scrolling — only visible cards are rendered.
- Thumbnails are extracted directly from image EXIF data and cached on disk to avoid re-fetching.
