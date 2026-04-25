import { fetchDevices, fetchAdbCheck } from '../api.js'

export class DeviceGuide {
  constructor(el, onDeviceSelected) {
    this.el = el
    this.onDeviceSelected = onDeviceSelected
    this.pollTimer = null
    this.adbError = false
  }

  render() {
    this.el.innerHTML = `
      <div class="guide">
        <h2>Connect your Android device</h2>
        <p>ADB must be installed on your computer. Choose USB or WiFi below. The app will detect your device automatically.</p>
        ${this.adbError ? '<div class="guide-adb-error">⚠ ADB server not responding. Ensure <code>adb</code> is installed and in your PATH, then restart this app.</div>' : ''}
        <div class="guide-cols">
          <div class="guide-card">
            <h3>🔌 USB</h3>
            <ol>
              <li><strong>Enable Developer Options:</strong><br>Settings → About Phone → tap <em>Build Number</em> 7 times</li>
              <li><strong>Enable USB Debugging:</strong><br>Developer Options → USB Debugging → ON</li>
              <li><strong>Connect cable</strong> to your PC and tap <em>Allow</em> on the phone when prompted</li>
              <li>Verify: run <code>adb devices</code> in a terminal — your device should appear</li>
            </ol>
          </div>
          <div class="guide-card">
            <h3>📡 WiFi (Android 11+)</h3>
            <ol>
              <li><strong>Enable Developer Options</strong> (same as USB, step 1)</li>
              <li><strong>Enable Wireless Debugging:</strong><br>Developer Options → Wireless Debugging → ON</li>
              <li>Tap <em>Pair device with pairing code</em> — note the IP:port and 6-digit code</li>
              <li>In a terminal run:<br><code>adb pair &lt;ip&gt;:&lt;port&gt;</code></li>
              <li>Then connect:<br><code>adb connect &lt;ip&gt;:&lt;debug-port&gt;</code></li>
            </ol>
          </div>
        </div>
        <div class="guide-status">
          <div class="spinner"></div>
          <span>Waiting for device…</span>
        </div>
      </div>
    `
    this.startPolling()
  }

  startPolling() {
    this.stopPolling()
    this.pollTimer = setInterval(() => this.poll(), 2000)
    this.poll()
  }

  stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer)
    this.pollTimer = null
  }

  async poll() {
    try {
      const { devices } = await fetchDevices()
      const ready = devices.filter(d => d.type === 'device')
      if (ready.length === 1) {
        this.stopPolling()
        this.onDeviceSelected(ready[0])
      } else if (ready.length > 1) {
        this.stopPolling()
        this.onDeviceSelected(ready) // pass array for picker
      }
    } catch {}
  }

  onWsMessage(msg) {
    if (msg.type === 'device_connected' && msg.device.type === 'device') {
      this.stopPolling()
      this.onDeviceSelected(msg.device)
    }
    if (msg.type === 'adb_error') {
      this.adbError = true
      this.render()
    }
  }

  destroy() {
    this.stopPolling()
    this.el.innerHTML = ''
  }
}
