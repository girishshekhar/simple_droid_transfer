const BASE = ''

export async function fetchDevices() {
  const r = await fetch(`${BASE}/api/devices`)
  return r.json()
}

export async function fetchAdbCheck() {
  const r = await fetch(`${BASE}/api/adb-check`)
  return r.json()
}

export async function fetchFiles({ serial, path, regex, from, to, sort }) {
  const params = new URLSearchParams({ serial, path: path || '/sdcard' })
  if (regex) params.set('regex', regex)
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  if (sort) params.set('sort', sort)
  const r = await fetch(`${BASE}/api/files?${params}`)
  return r.json()
}

export function thumbnailUrl(serial, path, mtime) {
  const params = new URLSearchParams({ serial, path, mtime: mtime || '0' })
  return `${BASE}/api/thumbnail?${params}`
}

export async function startTransfer({ serial, files, destDir }) {
  const r = await fetch(`${BASE}/api/transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serial, files, destDir }),
  })
  return r.json()
}

export async function fetchTransferJob(jobId) {
  const r = await fetch(`${BASE}/api/transfer/${jobId}`)
  return r.json()
}

export async function fetchDefaultDest() {
  const r = await fetch(`${BASE}/api/transfer/default-dest`)
  return r.json()
}

export function createWS(onMessage) {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${protocol}://${location.host}/ws`)
  ws.onmessage = e => {
    try { onMessage(JSON.parse(e.data)) } catch {}
  }
  ws.onclose = () => setTimeout(() => reconnectWS(onMessage), 2000)
  return ws
}

function reconnectWS(onMessage) {
  createWS(onMessage)
}
