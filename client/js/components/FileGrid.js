import { thumbnailUrl } from '../api.js'

const CELL_W = 200  // 192 + 8 gap
const CELL_H = 188  // 180 + 8 gap
const OVERSCAN = 2  // extra rows to render above/below viewport

const IMAGE_EXTS = new Set(['jpg','jpeg','heic','heif','png','gif','webp','bmp','raw','dng'])
const VIDEO_EXTS = new Set(['mp4','mov','avi','mkv','3gp','webm'])

function ext(name) {
  return name.split('.').pop().toLowerCase()
}

function isImage(name) { return IMAGE_EXTS.has(ext(name)) }
function isVideo(name) { return VIDEO_EXTS.has(ext(name)) }

function fmtSize(bytes) {
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  if (bytes >= 1e3) return (bytes / 1e3).toFixed(0) + ' KB'
  return bytes + ' B'
}

function fmtDate(ms) {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' })
}

export class FileGrid {
  constructor(el, { serial, onSelectionChange }) {
    this.el = el
    this.serial = serial
    this.onSelectionChange = onSelectionChange
    this.items = []
    this.selected = new Set()
    this.cols = 1
    this.observer = null
    this._scrollEl = null
    this._vpEl = null
    this._lastSelectedIdx = null
  }

  setItems(items) {
    this.items = items
    this.selected = new Set()
    this._lastSelectedIdx = null
    this.onSelectionChange(this.selected)
    this._render()
  }

  getSelected() {
    return [...this.selected]
  }

  selectAll() {
    this.items.filter(i => !i.isDir).forEach(i => this.selected.add(i.path))
    this.onSelectionChange(this.selected)
    this._refreshSelection()
  }

  clearSelection() {
    this.selected.clear()
    this._lastSelectedIdx = null
    this.onSelectionChange(this.selected)
    this._refreshSelection()
  }

  _render() {
    this.el.innerHTML = ''

    if (!this.items.length) {
      this.el.innerHTML = '<div class="grid-empty">No files</div>'
      return
    }

    const scrollEl = document.createElement('div')
    scrollEl.className = 'grid-scroll'
    this.el.appendChild(scrollEl)
    this._scrollEl = scrollEl

    const vpEl = document.createElement('div')
    vpEl.className = 'grid-viewport'
    scrollEl.appendChild(vpEl)
    this._vpEl = vpEl

    this._cols = null
    this._update()

    scrollEl.addEventListener('scroll', () => this._update(), { passive: true })
    this._resizeObs = new ResizeObserver(() => this._update())
    this._resizeObs.observe(scrollEl)
  }

  _update() {
    const scrollEl = this._scrollEl
    if (!scrollEl) return

    const containerW = scrollEl.clientWidth
    const containerH = scrollEl.clientHeight
    const scrollTop = scrollEl.scrollTop

    const cols = Math.max(1, Math.floor(containerW / CELL_W))
    const rows = Math.ceil(this.items.length / cols)
    const totalH = rows * CELL_H + 8

    this._vpEl.style.height = totalH + 'px'

    const startRow = Math.max(0, Math.floor(scrollTop / CELL_H) - OVERSCAN)
    const endRow = Math.min(rows - 1, Math.ceil((scrollTop + containerH) / CELL_H) + OVERSCAN)

    // Remove rows outside range
    for (const rowEl of [...this._vpEl.children]) {
      const r = parseInt(rowEl.dataset.row)
      if (r < startRow || r > endRow) rowEl.remove()
    }

    // Add missing rows
    const existing = new Set([...this._vpEl.children].map(el => parseInt(el.dataset.row)))

    for (let r = startRow; r <= endRow; r++) {
      if (existing.has(r)) continue

      const startIdx = r * cols
      const rowItems = this.items.slice(startIdx, startIdx + cols)
      if (!rowItems.length) continue

      const rowEl = document.createElement('div')
      rowEl.className = 'grid-row'
      rowEl.dataset.row = r
      rowEl.style.top = (r * CELL_H + 4) + 'px'

      for (let i = 0; i < rowItems.length; i++) {
        rowEl.appendChild(this._makeCell(rowItems[i], startIdx + i))
      }

      this._vpEl.appendChild(rowEl)
      this._lazyLoadRow(rowEl)
    }
  }

  _makeCell(item, idx) {
    const cell = document.createElement('div')
    cell.className = 'file-cell' + (item.isDir ? ' is-dir' : '') + (this.selected.has(item.path) ? ' selected' : '')
    cell.dataset.path = item.path

    const thumbEl = document.createElement('div')
    thumbEl.className = 'cell-thumb'

    if (item.isDir) {
      thumbEl.innerHTML = '<span class="icon-large">📁</span>'
    } else if (isImage(item.name)) {
      const img = document.createElement('img')
      img.dataset.serial = this.serial
      img.dataset.path = item.path
      img.dataset.mtime = item.mtime
      img.dataset.lazy = '1'
      img.alt = ''
      img.onerror = () => { img.style.display = 'none'; thumbEl.innerHTML += '<span class="icon-large">🖼</span>' }
      thumbEl.appendChild(img)
    } else if (isVideo(item.name)) {
      thumbEl.innerHTML = '<span class="icon-large">🎬</span>'
    } else {
      thumbEl.innerHTML = '<span class="icon-large">📄</span>'
    }

    const info = document.createElement('div')
    info.className = 'cell-info'
    info.innerHTML = `<div class="cell-name" title="${item.name}">${item.name}</div>` +
      `<div class="cell-meta">${item.isDir ? 'folder' : fmtSize(item.size)} · ${fmtDate(item.mtime)}</div>`

    if (!item.isDir) {
      const checkWrap = document.createElement('div')
      checkWrap.className = 'cell-check'
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      cb.checked = this.selected.has(item.path)
      cb.addEventListener('change', e => {
        e.stopPropagation()
        this._toggleItem(item.path, cb.checked, cell)
      })
      checkWrap.appendChild(cb)
      cell.appendChild(checkWrap)
    }

    cell.appendChild(thumbEl)
    cell.appendChild(info)

    cell.addEventListener('click', e => {
      if (e.target.tagName === 'INPUT') return
      if (item.isDir) {
        this.onDirOpen?.(item.path)
      } else if (e.shiftKey && this._lastSelectedIdx !== null) {
        this._shiftSelect(idx)
      } else {
        this._toggleItem(item.path, !this.selected.has(item.path), cell)
        const cb = cell.querySelector('input[type=checkbox]')
        if (cb) cb.checked = this.selected.has(item.path)
        this._lastSelectedIdx = idx
      }
    })

    return cell
  }

  _toggleItem(path, selected, cellEl) {
    if (selected) this.selected.add(path)
    else this.selected.delete(path)
    cellEl.classList.toggle('selected', selected)
    this.onSelectionChange(this.selected)
  }

  _shiftSelect(toIdx) {
    const from = Math.min(this._lastSelectedIdx, toIdx)
    const to = Math.max(this._lastSelectedIdx, toIdx)
    for (let i = from; i <= to; i++) {
      const it = this.items[i]
      if (it && !it.isDir) this.selected.add(it.path)
    }
    this._lastSelectedIdx = toIdx
    this.onSelectionChange(this.selected)
    this._refreshSelection()
  }

  _refreshSelection() {
    if (!this._vpEl) return
    for (const cell of this._vpEl.querySelectorAll('.file-cell')) {
      const path = cell.dataset.path
      const sel = this.selected.has(path)
      cell.classList.toggle('selected', sel)
      const cb = cell.querySelector('input[type=checkbox]')
      if (cb) cb.checked = sel
    }
  }

  _lazyLoadRow(rowEl) {
    if (!this.observer) {
      this.observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const img = entry.target
          if (!img.dataset.lazy) continue
          img.src = thumbnailUrl(img.dataset.serial, img.dataset.path, img.dataset.mtime)
          delete img.dataset.lazy
          this.observer.unobserve(img)
        }
      }, { root: this._scrollEl, rootMargin: '100px' })
    }
    for (const img of rowEl.querySelectorAll('img[data-lazy]')) {
      this.observer.observe(img)
    }
  }

  destroy() {
    this._resizeObs?.disconnect()
    this.observer?.disconnect()
    this.el.innerHTML = ''
  }
}
