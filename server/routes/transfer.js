import { createJob, getJob } from '../services/transfer.js'
import os from 'os'
import { join } from 'path'

const DEFAULT_DEST = join(os.homedir(), 'Pictures', 'simple-droid-xfer')

export default async function transferRoutes(fastify) {
  fastify.post('/api/transfer', async (req, reply) => {
    const { serial, files, destDir = DEFAULT_DEST } = req.body

    if (!serial || !Array.isArray(files) || files.length === 0) {
      reply.code(400)
      return { error: 'serial and non-empty files array required' }
    }

    const jobId = createJob(serial, files, destDir)
    return { jobId, destDir }
  })

  fastify.get('/api/transfer/default-dest', async () => {
    return { destDir: DEFAULT_DEST }
  })

  fastify.get('/api/transfer/:id', async (req, reply) => {
    const job = getJob(req.params.id)
    if (!job) {
      reply.code(404)
      return { error: 'Job not found' }
    }
    return job
  })
}
