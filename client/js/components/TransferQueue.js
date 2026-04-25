function fmtBytes(b) {
  if (!b) return '0 B'
  if (b >= 1e9) return (b / 1e9).toFixed(1) + ' GB'
  if (b >= 1e6) return (b / 1e6).toFixed(1) + ' MB'
  if (b >= 1e3) return (b / 1e3).toFixed(0) + ' KB'
  return b + ' B'
}

export class TransferQueue {
  constructor(el) {
    this.el = el
    this.jobs = new Map()
  }

  show() { this.el.classList.remove('hidden') }
  hide() { this.el.classList.add('hidden') }

  onJobStart({ jobId, total }) {
    this.jobs.set(jobId, {
      id: jobId, total, done: 0, failed: 0,
      files: new Map(),
    })
    this.show()
    this._renderJob(jobId)
  }

  onFileProgress({ jobId, file, bytesTransferred }) {
    const job = this.jobs.get(jobId)
    if (!job) return
    if (!job.files.has(file)) job.files.set(file, { status: 'transferring', bytesTransferred: 0, size: 0 })
    job.files.get(file).bytesTransferred = bytesTransferred
    this._updateFileBar(jobId, file)
  }

  onFileDone({ jobId, file }) {
    const job = this.jobs.get(jobId)
    if (!job) return
    const f = job.files.get(file) || { bytesTransferred: 0, size: 0 }
    f.status = 'done'
    job.done++
    job.files.set(file, f)
    this._updateFileBar(jobId, file)
    this._updateJobSummary(jobId)
  }

  onFileError({ jobId, file }) {
    const job = this.jobs.get(jobId)
    if (!job) return
    const f = job.files.get(file) || {}
    f.status = 'error'
    job.failed++
    job.files.set(file, f)
    this._updateFileBar(jobId, file)
    this._updateJobSummary(jobId)
  }

  onJobDone({ jobId }) {
    const job = this.jobs.get(jobId)
    if (!job) return
    job.status = 'done'
    this._updateJobSummary(jobId)
  }

  _renderJob(jobId) {
    const job = this.jobs.get(jobId)
    const body = this.el.querySelector('.queue-body')

    const jobEl = document.createElement('div')
    jobEl.id = `job-${jobId}`

    const summary = document.createElement('div')
    summary.className = 'job-summary'
    summary.id = `job-sum-${jobId}`
    summary.innerHTML = `<div>Job ${jobId} — <span class="job-progress">0 / ${job.total}</span> files</div>`

    jobEl.appendChild(summary)
    body.appendChild(jobEl)
  }

  _updateFileBar(jobId, file) {
    const job = this.jobs.get(jobId)
    if (!job) return
    const fileInfo = job.files.get(file)
    const body = this.el.querySelector('.queue-body')
    const jobEl = document.getElementById(`job-${jobId}`)
    if (!jobEl) return

    const fileId = `file-${jobId}-${btoa(file).replace(/[^a-z0-9]/gi, '').slice(0, 20)}`
    let fileEl = document.getElementById(fileId)

    if (!fileEl) {
      fileEl = document.createElement('div')
      fileEl.id = fileId
      fileEl.className = 'queue-item'
      fileEl.innerHTML = `
        <div class="queue-item-name">${file.split('/').pop()}</div>
        <div class="progress-bar"><div class="progress-fill" style="width:0%"></div></div>
        <div class="queue-meta"><span class="q-bytes">0 B</span><span class="q-status">transferring…</span></div>
      `
      jobEl.appendChild(fileEl)
    }

    const fill = fileEl.querySelector('.progress-fill')
    const bytesEl = fileEl.querySelector('.q-bytes')
    const statusEl = fileEl.querySelector('.q-status')

    if (fileInfo.status === 'done') {
      fill.style.width = '100%'
      fill.className = 'progress-fill done'
      statusEl.textContent = '✓ done'
      bytesEl.textContent = fmtBytes(fileInfo.bytesTransferred)
    } else if (fileInfo.status === 'error') {
      fill.className = 'progress-fill error'
      statusEl.textContent = '✗ failed'
    } else {
      fill.style.width = fileInfo.size ? (fileInfo.bytesTransferred / fileInfo.size * 100) + '%' : '50%'
      bytesEl.textContent = fmtBytes(fileInfo.bytesTransferred)
    }
  }

  _updateJobSummary(jobId) {
    const job = this.jobs.get(jobId)
    if (!job) return
    const el = document.getElementById(`job-sum-${jobId}`)
    if (!el) return
    const prog = el.querySelector('.job-progress')
    if (prog) prog.textContent = `${job.done} / ${job.total}`
  }
}
