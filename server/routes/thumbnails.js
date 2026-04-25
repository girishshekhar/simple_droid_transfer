import { getThumbnail } from '../services/thumbnail.js'

export default async function thumbnailsRoutes(fastify) {
  fastify.get('/api/thumbnail', async (req, reply) => {
    const { serial, path: remotePath, mtime = '0' } = req.query

    if (!serial || !remotePath) {
      reply.code(400)
      return { error: 'serial and path required' }
    }

    const buf = await getThumbnail(serial, remotePath, mtime)
    if (!buf) {
      reply.code(204)
      return
    }

    reply.type('image/jpeg').send(buf)
  })
}
