import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyWebsocket from '@fastify/websocket'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { initAdb } from './services/adb.js'
import { addClient, removeClient } from './ws/handler.js'
import devicesRoutes from './routes/devices.js'
import filesRoutes from './routes/files.js'
import thumbnailsRoutes from './routes/thumbnails.js'
import transferRoutes from './routes/transfer.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const fastify = Fastify({ logger: false })

await fastify.register(fastifyWebsocket)
await fastify.register(fastifyStatic, {
  root: join(__dirname, '..', 'client'),
  prefix: '/',
})

await fastify.register(devicesRoutes)
await fastify.register(filesRoutes)
await fastify.register(thumbnailsRoutes)
await fastify.register(transferRoutes)

fastify.get('/ws', { websocket: true }, (socket) => {
  addClient(socket)
  socket.on('close', () => removeClient(socket))
  socket.on('error', () => removeClient(socket))
})

fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  try { done(null, JSON.parse(body)) } catch (err) { done(err) }
})

const port = process.env.PORT || 3000
const host = process.env.HOST || '127.0.0.1'

try {
  await initAdb()
} catch (err) {
  console.warn('ADB init warning:', err.message)
}

await fastify.listen({ port, host })
console.log(`\nsimple-droid-xfer running at http://${host}:${port}\n`)
console.log('Open this URL in your browser to get started.')
