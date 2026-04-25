export class FileBrowser {
  constructor(el, { serial, onPathChange }) {
    this.el = el
    this.serial = serial
    this.onPathChange = onPathChange
    this.currentPath = '/sdcard'
    this.history = ['/sdcard']
  }

  render() {
    this.el.innerHTML = `
      <div class="sidebar-header">Bookmarks</div>
      <div class="tree" id="sidebar-tree"></div>
    `
    this._renderBookmarks()
  }

  _renderBookmarks() {
    const tree = this.el.querySelector('#sidebar-tree')
    const bookmarks = [
      { label: '/sdcard', path: '/sdcard', icon: '💾' },
      { label: 'DCIM/Camera', path: '/sdcard/DCIM/Camera', icon: '📷' },
      { label: 'Downloads', path: '/sdcard/Download', icon: '⬇' },
      { label: 'Documents', path: '/sdcard/Documents', icon: '📂' },
      { label: 'Music', path: '/sdcard/Music', icon: '🎵' },
      { label: 'Pictures', path: '/sdcard/Pictures', icon: '🖼' },
      { label: 'WhatsApp', path: '/sdcard/WhatsApp', icon: '💬' },
    ]

    tree.innerHTML = bookmarks.map(b => `
      <div class="tree-item${this.currentPath === b.path ? ' active' : ''}" data-path="${b.path}">
        <span class="icon">${b.icon}</span>
        <span class="name">${b.label}</span>
      </div>
    `).join('')

    tree.querySelectorAll('.tree-item').forEach(item => {
      item.addEventListener('click', () => {
        this.navigate(item.dataset.path)
      })
    })
  }

  navigate(path) {
    this.currentPath = path
    this._renderBookmarks()
    this.onPathChange(path)
  }

  renderBreadcrumb(el) {
    const parts = this.currentPath.split('/').filter(Boolean)
    const crumbs = parts.map((part, i) => ({
      label: part,
      path: '/' + parts.slice(0, i + 1).join('/'),
    }))

    el.innerHTML = crumbs.map((c, i) =>
      `<span data-path="${c.path}" title="${c.path}">${c.label}</span>` +
      (i < crumbs.length - 1 ? '<span class="sep">/</span>' : '')
    ).join('')

    el.querySelectorAll('span[data-path]').forEach(span => {
      span.addEventListener('click', () => this.navigate(span.dataset.path))
    })
  }
}
