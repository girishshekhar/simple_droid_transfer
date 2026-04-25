import { createWS, fetchFiles, startTransfer, fetchDefaultDest } from './api.js'
import { DeviceGuide } from './components/DeviceGuide.js'
import { FileBrowser } from './components/FileBrowser.js'
import { FileGrid } from './components/FileGrid.js'
import { FilterBar } from './components/FilterBar.js'
import { TransferQueue } from './components/TransferQueue.js'

const app = document.getElementById('app')
let ws = null

// ── State ──────────────────────────────────────────
let state = { view: 'connecting', device: null }
let guide = null
let grid = null
let browser = null
let filterBar = null
let transferQueue = null
let currentItems = []
let selection = new Set()
let defaultDest = ''

// ── WS bootstrap ───────────────────────────────────
function startWS() {
  ws = createWS(msg => {
    guide?.onWsMessage?.(msg)
    handleWsMessage(msg)
  })
}

function handleWsMessage(msg) {
  if (!transferQueue) return
  if (msg.type === 'job_start') transferQueue.onJobStart(msg)
  else if (msg.type === 'file_progress') transferQueue.onFileProgress(msg)
  else if (msg.type === 'file_done') transferQueue.onFileDone(msg)
  else if (msg.type === 'file_error') transferQueue.onFileError(msg)
  else if (msg.type === 'job_done') transferQueue.onJobDone(msg)
  else if (msg.type === 'device_disconnected') {
    if (state.view === 'browsing' && state.device?.id === msg.device?.id) {
      showGuide()
    }
  }
}

// ── Views ───────────────────────────────────────────
function showGuide() {
  state = { view: 'connecting', device: null }
  app.innerHTML = `
    <div class="top-bar"><h1>simple-droid-xfer</h1></div>
    <div class="main"><div id="guide-area" style="flex:1;overflow-y:auto"></div></div>
  `
  guide = new DeviceGuide(document.getElementById('guide-area'), onDeviceReady)
  guide.render()
}

function onDeviceReady(deviceOrList) {
  if (Array.isArray(deviceOrList)) {
    showDevicePicker(deviceOrList)
  } else {
    showBrowser(deviceOrList)
  }
}

function showDevicePicker(devices) {
  state = { view: 'picking', device: null }
  app.innerHTML = `
    <div class="top-bar"><h1>simple-droid-xfer</h1></div>
    <div class="main">
      <div class="device-list">
        <h2>Select device</h2>
        ${devices.map(d => `
          <div class="device-item" data-id="${d.id}">
            <div>
              <div class="device-id">${d.id}</div>
              <div class="device-type">${d.type}</div>
            </div>
            <button class="btn-primary btn-sm">Select</button>
          </div>
        `).join('')}
      </div>
    </div>
  `
  app.querySelectorAll('.device-item button').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.closest('.device-item').dataset.id
      const device = devices.find(d => d.id === id)
      if (device) showBrowser(device)
    })
  })
}

async function showBrowser(device) {
  state = { view: 'browsing', device }
  guide = null

  defaultDest = (await fetchDefaultDest()).destDir

  app.innerHTML = `
    <div class="top-bar">
      <h1>simple-droid-xfer</h1>
      <span style="font-size:12px;color:var(--muted)">📱 ${device.id}</span>
      <div class="spacer"></div>
      <div class="sel-toolbar">
        <span class="sel-count" id="sel-count"></span>
        <button class="btn-secondary btn-sm" id="btn-select-all">Select all</button>
        <button class="btn-secondary btn-sm" id="btn-clear-sel">Clear</button>
        <button class="btn-primary btn-sm" id="btn-transfer" disabled>Transfer</button>
      </div>
    </div>
    <div class="main">
      <div class="sidebar" id="sidebar"></div>
      <div class="content">
        <div class="breadcrumb" id="breadcrumb"></div>
        <div class="filter-bar" id="filter-bar"></div>
        <div class="file-area" id="file-area">
          <div class="grid-loading"><div class="spinner"></div> Loading…</div>
        </div>
        <div class="bottom-bar">
          <span id="status-count">0 items</span>
        </div>
      </div>
      <div class="queue-panel hidden" id="queue-panel">
        <div class="queue-header">
          <h3>Transfers</h3>
          <button class="btn-secondary btn-sm" id="btn-hide-queue">×</button>
        </div>
        <div class="queue-body"></div>
      </div>
    </div>
  `

  // Sidebar
  browser = new FileBrowser(document.getElementById('sidebar'), {
    serial: device.id,
    onPathChange: path => loadFiles(path),
  })
  browser.render()

  // Filter bar
  filterBar = new FilterBar(document.getElementById('filter-bar'), filters => {
    loadFiles(browser.currentPath, filters)
  })
  filterBar.render()

  // Grid
  grid = new FileGrid(document.getElementById('file-area'), {
    serial: device.id,
    onSelectionChange: sel => {
      selection = sel
      updateSelectionUI()
    },
  })
  grid.onDirOpen = path => browser.navigate(path)

  // Transfer queue
  transferQueue = new TransferQueue(document.getElementById('queue-panel'))

  // Toolbar actions
  document.getElementById('btn-select-all').addEventListener('click', () => grid.selectAll())
  document.getElementById('btn-clear-sel').addEventListener('click', () => grid.clearSelection())
  document.getElementById('btn-transfer').addEventListener('click', () => promptTransfer(device.id))
  document.getElementById('btn-hide-queue').addEventListener('click', () => transferQueue.hide())

  await loadFiles('/sdcard')
}

async function loadFiles(path, filters) {
  const f = filters || filterBar?.getFilters() || {}
  document.getElementById('file-area').innerHTML = '<div class="grid-loading"><div class="spinner"></div> Loading…</div>'

  try {
    const { items, error } = await fetchFiles({
      serial: state.device.id,
      path,
      regex: f.regex || '',
      from: f.from || '',
      to: f.to || '',
      sort: f.sort || 'name',
    })

    if (error) {
      document.getElementById('file-area').innerHTML = `<div class="grid-empty">Error: ${error}</div>`
      return
    }

    currentItems = items || []
    document.getElementById('status-count').textContent =
      `${currentItems.length} item${currentItems.length !== 1 ? 's' : ''}`

    // Re-init grid in the file-area
    const fileArea = document.getElementById('file-area')
    fileArea.innerHTML = ''
    if (grid) grid.destroy?.()
    grid = new FileGrid(fileArea, {
      serial: state.device.id,
      onSelectionChange: sel => {
        selection = sel
        updateSelectionUI()
      },
    })
    grid.onDirOpen = path => browser.navigate(path)
    grid.setItems(currentItems)

    // Update breadcrumb
    browser.currentPath = path
    browser.renderBreadcrumb(document.getElementById('breadcrumb'))
    browser._renderBookmarks()
  } catch (err) {
    document.getElementById('file-area').innerHTML = `<div class="grid-empty">Failed to load: ${err.message}</div>`
  }
}

function updateSelectionUI() {
  const count = selection.size
  const el = document.getElementById('sel-count')
  if (el) el.textContent = count ? `${count} selected` : ''
  const btn = document.getElementById('btn-transfer')
  if (btn) btn.disabled = count === 0
}

async function promptTransfer(serial) {
  const dest = prompt('Destination folder on this computer:', defaultDest)
  if (!dest) return

  const files = [...selection]
  const { jobId, error } = await startTransfer({ serial, files, destDir: dest })

  if (error) {
    alert('Transfer error: ' + error)
    return
  }

  transferQueue.show()
  transferQueue.onJobStart({ jobId, total: files.length })
  grid.clearSelection()
}

// ── Boot ─────────────────────────────────────────────
startWS()
showGuide()
