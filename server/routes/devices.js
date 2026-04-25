import { getDevices, getClient } from '../services/adb.js'

export default async function devicesRoutes(fastify) {
  fastify.get('/api/devices', async () => {
    return { devices: getDevices() }
  })

  fastify.get('/api/adb-check', async (req, reply) => {
    const client = getClient()
    try {
      const devices = await client.listDevices()
      return { ok: true, deviceCount: devices.length }
    } catch (err) {
      reply.code(503)
      return { ok: false, message: 'ADB server unreachable. Is adb installed and in PATH?' }
    }
  })
}
