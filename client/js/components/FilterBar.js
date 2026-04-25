export class FilterBar {
  constructor(el, onChange) {
    this.el = el
    this.onChange = onChange
    this.regex = ''
    this.from = ''
    this.to = ''
    this.sort = 'name'
  }

  render() {
    this.el.innerHTML = `
      <div class="filter-group">
        <label>Regex</label>
        <input type="text" id="f-regex" placeholder="e.g. IMG_2024.*\\.jpg" value="${this.regex}" style="width:200px">
      </div>
      <div class="filter-group">
        <label>From</label>
        <input type="date" id="f-from" value="${this.from}">
        <label>To</label>
        <input type="date" id="f-to" value="${this.to}">
      </div>
      <div class="filter-group">
        <label>Sort</label>
        <select id="f-sort" style="background:var(--bg);border:1px solid var(--border);border-radius:4px;color:var(--text);padding:4px 6px;font-size:13px">
          <option value="name" ${this.sort==='name'?'selected':''}>Name</option>
          <option value="date" ${this.sort==='date'?'selected':''}>Date</option>
          <option value="size" ${this.sort==='size'?'selected':''}>Size</option>
        </select>
      </div>
      <button class="btn-secondary btn-sm" id="f-clear">Clear</button>
    `

    this.el.querySelector('#f-regex').addEventListener('input', e => {
      this.regex = e.target.value
      this.emit()
    })
    this.el.querySelector('#f-from').addEventListener('change', e => {
      this.from = e.target.value
      this.emit()
    })
    this.el.querySelector('#f-to').addEventListener('change', e => {
      this.to = e.target.value
      this.emit()
    })
    this.el.querySelector('#f-sort').addEventListener('change', e => {
      this.sort = e.target.value
      this.emit()
    })
    this.el.querySelector('#f-clear').addEventListener('click', () => {
      this.regex = ''
      this.from = ''
      this.to = ''
      this.sort = 'name'
      this.render()
      this.emit()
    })
  }

  emit() {
    const fromMs = this.from ? new Date(this.from).getTime() : null
    const toMs = this.to ? new Date(this.to + 'T23:59:59').getTime() : null
    this.onChange({ regex: this.regex, from: fromMs, to: toMs, sort: this.sort })
  }

  getFilters() {
    const fromMs = this.from ? new Date(this.from).getTime() : null
    const toMs = this.to ? new Date(this.to + 'T23:59:59').getTime() : null
    return { regex: this.regex, from: fromMs, to: toMs, sort: this.sort }
  }
}
