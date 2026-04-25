# Architecture

## Overview

`simple-droid-xfer` is a local web application with two layers:

- **Server** — a Node.js/Fastify process that wraps ADB via `@devicefarmer/adbkit`, serves the static frontend, and provides REST + WebSocket APIs
- **Client** — a vanilla JS single-page application served by the same Fastify process; no framework, no build step, no external dependencies

```
┌─────────────────────────────────────────────────────────┐
│              Browser  (http://localhost:3000)            │
│  Vanilla JS — state machine, virtual scroll, WS client  │
└─────────────┬────────────────────────┬──────────────────┘
              │ HTTP REST              │ WebSocket
              ▼                        ▼
┌─────────────────────────────────────────────────────────┐
│              Fastify Server  (Node.js)                   │
│                                                          │
│  GET  /api/devices           list ADB devices            │
│  GET  /api/files             readdir + server-side filter│
│  GET  /api/thumbnail         EXIF extract → Sharp cache  │
│  POST /api/transfer          enqueue bulk job            │
│  GET  /api/transfer/:id      job status                  │
│  WS   /ws                    real-time progress fan-out  │
└─────────────┬───────────────────────────────────────────┘
              │ ADB sync protocol (via adbkit)
              ▼
┌─────────────────────────────────────────────────────────┐
│  adb server  (binary in PATH, port 5037)                │
└─────────────┬───────────────────────────────────────────┘
              │ USB or WiFi
              ▼
┌─────────────────────────────────────────────────────────┐
│  Android device  (adbd)                                  │
└─────────────────────────────────────────────────────────┘
```

All traffic stays on `localhost`. Nothing leaves the machine.

---

## Directory structure

```
simple-droid-xfer/
├── server/
│   ├── index.js                  Entry point — registers Fastify plugins and routes
│   ├── routes/
│   │   ├── devices.js            GET /api/devices, GET /api/adb-check
│   │   ├── files.js              GET /api/files
│   │   ├── thumbnails.js         GET /api/thumbnail
│   │   └── transfer.js           POST /api/transfer, GET /api/transfer/:id
│   ├── services/
│   │   ├── adb.js                adbkit client singleton, device tracker
│   │   ├── thumbnail.js          EXIF extraction, Sharp resize, disk LRU cache
│   │   └── transfer.js           Concurrent transfer queue, WS progress emitter
│   └── ws/
│       └── handler.js            WebSocket connection registry and broadcast
├── client/
│   ├── index.html                Single HTML entry point
│   ├── css/
│   │   └── app.css               All styles — dark theme, no fonts/icons from CDN
│   └── js/
│       ├── app.js                Top-level state machine and view orchestration
│       ├── api.js                fetch wrapper + WebSocket client factory
│       └── components/
│           ├── DeviceGuide.js    Connection guide, auto-polls /api/devices
│           ├── FileBrowser.js    Sidebar bookmarks, breadcrumb navigation
│           ├── FileGrid.js       Virtual-scrolled thumbnail grid, lazy loading
│           ├── FilterBar.js      Regex input, date range picker, sort selector
│           └── TransferQueue.js  Live per-file progress bars via WebSocket
├── docs/
│   └── architecture.md           This file
├── cache/
│   └── thumbs/                   EXIF thumbnail cache (git-ignored)
├── .gitignore
├── package.json
└── README.md
```

---

## Server

### `server/index.js`

Bootstraps Fastify with three plugins:

| Plugin | Purpose |
|--------|---------|
| `@fastify/static` | Serves `client/` at `/` |
| `@fastify/websocket` | Enables `{ websocket: true }` route option |
| Content-type parser | Parses `application/json` request bodies |

Registers all route modules, then calls `initAdb()` before the server starts listening. ADB init failure is non-fatal — the server boots and shows an error in the UI instead.

### `server/services/adb.js`

Holds the singleton `adbkit` client and device list. Key behaviours:

- **`getClient()`** — returns the shared client, creating it lazily on first call. The client connects to the local ADB server on port 5037. If `adb` is not in PATH, adbkit will fail to start the server and throw; this is caught in `initAdb()`.
- **`initAdb()` / `startTracker()`** — calls `client.trackDevices()` which opens a persistent connection to the ADB server and fires `add`/`remove`/`change` events. On `end` (ADB server restart), the tracker reconnects after 2 seconds.
- **`escapeShellArg()`** — single-quote escapes a string for safe use in `adb shell` commands.

> **Import note:** `@devicefarmer/adbkit` is a CommonJS module. In an ESM project (`"type": "module"`), import it as:
> ```js
> import pkg from '@devicefarmer/adbkit'
> const { Adb } = pkg
> // then use: Adb.createClient()
> ```

### `server/services/thumbnail.js`

Generates and caches JPEG thumbnails for image files on the device.

**Why not pull the full file?** Most smartphone JPEGs embed a small thumbnail (typically 160×120 px) inside their EXIF header, within the first ~64 KB. Reading only 4 × 64 KB blocks (256 KB total) via `dd` over ADB is fast enough that thumbnails for an entire directory load in a few seconds even over WiFi.

**Flow:**

```
Request for thumbnail (serial, path, mtime)
    │
    ├─ Cache hit? ──yes──► return cached JPEG
    │
    └─ Cache miss
           │
           ▼
   adb shell: dd if=<path> bs=65536 count=4
           │
           ▼
   exifr.thumbnail(buffer)   ← extracts embedded EXIF thumb
           │
           ├─ No thumbnail (PNG, screenshot, etc.) ──► return null → UI shows icon
           │
           └─ Thumbnail found
                   │
                   ▼
           sharp: resize to 200×200, JPEG quality 75
                   │
                   ▼
           write to cache/thumbs/<sha1>.jpg
                   │
                   ▼
           return buffer
```

Cache key: `SHA1(serial + ":" + remotePath + ":" + mtime)`. The mtime component means the cache entry is automatically invalidated if the file on the device is replaced.

### `server/services/transfer.js`

Manages bulk file transfers using `p-queue` with `concurrency: 3`.

- **`createJob(serial, files, destDir)`** — registers a job, adds it to the outer queue (one job at a time; each job internally runs 3 concurrent file transfers), returns a `jobId`.
- **`transferFile()`** — opens an `adbkit` sync service, calls `sync.pull(remotePath)`, pipes the stream to a local `WriteStream`. Progress events from the transfer stream are rate-limited to one broadcast per 100 ms to avoid flooding WebSocket clients.
- After each file completes, `broadcast()` sends a `file_done` event. After all files, a `job_done` event.

### `server/ws/handler.js`

A minimal fan-out registry. Stores open `WebSocket` sockets in a `Set`. `broadcast(data)` serialises to JSON and sends to all connected clients, silently removing any that have closed.

### `server/routes/files.js`

`GET /api/files?serial=&path=&regex=&from=&to=&sort=`

Opens an adbkit `syncService` for the device, calls `sync.readdir(path)`, applies filters server-side, sorts, and returns the entry list. The sync service is closed immediately after the readdir.

| Query param | Type | Description |
|-------------|------|-------------|
| `serial` | string | Device serial (required) |
| `path` | string | Remote directory path (default `/sdcard`) |
| `regex` | string | JS regex tested against `entry.name` (case-insensitive) |
| `from` | number | Unix timestamp ms — exclude files older than this |
| `to` | number | Unix timestamp ms — exclude files newer than this |
| `sort` | `name`\|`date`\|`size` | Sort order (default `name`) |

Directories always sort before files. Regex filters are not applied to directory entries.

---

## Client

The frontend is deliberately framework-free. Each component is an ES module class that accepts a DOM element and renders into it. Communication between components goes through `app.js`, which acts as the top-level state machine.

### `client/js/app.js` — state machine

Three views, each a distinct DOM tree:

| State | DOM | Description |
|-------|-----|-------------|
| `connecting` | `DeviceGuide` | Polls `/api/devices` every 2 s |
| `picking` | Device list | Shown when multiple devices are connected |
| `browsing` | Full browser layout | Active once a device is selected |

View transitions are triggered by WebSocket `device_connected` / `device_disconnected` events or by the guide's polling loop.

### `client/js/components/FileGrid.js` — virtual scroll

Rendering thousands of file thumbnails at once would freeze the browser. The grid calculates how many cells fit per row based on container width, then renders only the rows visible in the current scroll position plus a small overscan buffer.

```
containerWidth / CELL_WIDTH  → cols per row
totalItems / cols            → total rows
scrollTop / CELL_HEIGHT      → first visible row
```

A `ResizeObserver` recalculates layout when the container is resized. An `IntersectionObserver` triggers thumbnail `<img>` src loading only when a cell enters the viewport, preventing unnecessary ADB shell commands for off-screen images.

Each `<img>` starts with `data-lazy="1"` and no `src`. The observer sets the `src` to `/api/thumbnail?...` when the cell becomes visible. A 204 response (no thumbnail) leaves the image hidden and shows a fallback icon.

### `client/js/components/DeviceGuide.js`

Renders side-by-side USB and WiFi connection instructions. Polls `/api/devices` every 2 seconds. When a device with `type === "device"` appears, calls `onDeviceSelected(device)` which triggers the state transition in `app.js`. Also listens for `device_connected` WebSocket events for instant detection without waiting for the next poll.

### `client/js/components/TransferQueue.js`

Listens for WebSocket messages and maintains a per-job, per-file progress display. File entries are created lazily (when the first `file_progress` event for a path arrives) to keep the initial render fast for large batches. Progress bars animate via CSS transition on the `width` property.

---

## Data flow — file transfer

```
User clicks Transfer
    │
    ▼
app.js: promptTransfer(serial)
    │  prompt() for destDir
    ▼
POST /api/transfer  { serial, files: [...paths], destDir }
    │
    ▼
transfer.js: createJob() → p-queue.add(runJob)
    │
    ▼
runJob(): inner p-queue (concurrency 3)
    │  for each file:
    ▼
transferFile()
    ├─ sync.pull(remotePath)  ← adbkit ADB sync pull
    ├─ pipe → fs.WriteStream(localPath)
    ├─ progress events → broadcast({ type: 'file_progress', ... })
    └─ on end → broadcast({ type: 'file_done', ... })
    │
    ▼ (WebSocket)
TransferQueue.js: updates progress bars in real time
```

---

## Dependencies

| Package | Version | Role |
|---------|---------|------|
| `fastify` | ^5 | HTTP server |
| `@fastify/static` | ^8 | Static file serving |
| `@fastify/websocket` | ^11 | WebSocket support |
| `@devicefarmer/adbkit` | ^3 | ADB protocol client |
| `exifr` | ^7 | EXIF thumbnail extraction |
| `sharp` | ^0.33 | Image resize / encode |
| `p-queue` | ^8 | Concurrency-limited async queue |

No runtime network calls are made by any of these packages during normal operation.

---

## Privacy model

| What | Where it stays |
|------|---------------|
| Device files | On the device until you explicitly transfer |
| Transferred files | In the destination folder you choose on your PC |
| Thumbnails | `./cache/thumbs/` — local disk only |
| Device serial / file paths | In memory for the lifetime of the server process |
| Logs | None — logging is disabled in Fastify (`logger: false`) |

Nothing is written to a database. Nothing is sent to the network beyond `localhost`. Stopping the server process clears all in-memory state.
