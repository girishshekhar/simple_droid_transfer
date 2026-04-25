import pkg from '@devicefarmer/adbkit'
const { Adb } = pkg
import { broadcast } from '../ws/handler.js'

let adbClient = null
let tracker = null
let currentDevices = []

export function getClient() {
  if (!adbClient) {
    adbClient = Adb.createClient()
  }
  return adbClient
}

export function getDevices() {
  return currentDevices
}

async function startTracker() {
  const client = getClient()
  try {
    tracker = await client.trackDevices()
  } catch (err) {
    broadcast({ type: 'adb_error', message: 'ADB server not found. Ensure adb is installed and in PATH.' })
    setTimeout(startTracker, 3000)
    return
  }

  tracker.on('add', device => {
    currentDevices = currentDevices.filter(d => d.id !== device.id)
    currentDevices.push(device)
    broadcast({ type: 'device_connected', device })
  })

  tracker.on('remove', device => {
    currentDevices = currentDevices.filter(d => d.id !== device.id)
    broadcast({ type: 'device_disconnected', device })
  })

  tracker.on('change', device => {
    currentDevices = currentDevices.map(d => d.id === device.id ? device : d)
    broadcast({ type: 'device_changed', device })
  })

  tracker.on('end', () => {
    currentDevices = []
    broadcast({ type: 'adb_disconnected' })
    setTimeout(startTracker, 2000)
  })

  tracker.on('error', () => {
    setTimeout(startTracker, 2000)
  })

  try {
    currentDevices = await client.listDevices()
  } catch {
    currentDevices = []
  }
}

export async function initAdb() {
  await startTracker()
}

export function escapeShellArg(arg) {
  return "'" + arg.replace(/'/g, "'\\''") + "'"
}
