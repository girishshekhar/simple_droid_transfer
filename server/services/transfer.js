import { createWriteStream } from 'fs'
import { mkdir, utimes } from 'fs/promises'
import { join, basename } from 'path'
import { pipeline } from 'stream/promises'
import PQueue from 'p-queue'
import { getClient } from './adb.js'
import { broadcast } from '../ws/handler.js'

const jobs = new Map()

const queue = new PQueue({ concurrency: 3 })

let jobCounter = 0

export function createJob(serial, files, destDir) {
  const jobId = `job_${++jobCounter}`
  jobs.set(jobId, {
    id: jobId,
    serial,
    destDir,
    total: files.length,
    done: 0,
    failed: 0,
    status: 'queued',
    files: files.map(f => ({ path: f, status: 'pending', bytesTransferred: 0, size: 0 })),
  })

  queue.add(() => runJob(jobId, serial, files, destDir))

  return jobId
}

export function getJob(jobId) {
  return jobs.get(jobId) || null
}

async function runJob(jobId, serial, files, destDir) {
  const job = jobs.get(jobId)
  job.status = 'running'
  broadcast({ type: 'job_start', jobId, total: files.length })

  await mkdir(destDir, { recursive: true })

  const fileQueue = new PQueue({ concurrency: 3 })

  for (const remotePath of files) {
    fileQueue.add(() => transferFile(jobId, serial, remotePath, destDir))
  }

  await fileQueue.onIdle()

  job.status = job.failed > 0 ? 'partial' : 'done'
  broadcast({ type: 'job_done', jobId, done: job.done, failed: job.failed })
}

async function transferFile(jobId, serial, remotePath, destDir) {
  const job = jobs.get(jobId)
  const fileEntry = job.files.find(f => f.path === remotePath)
  if (fileEntry) fileEntry.status = 'transferring'

  const localPath = join(destDir, basename(remotePath))
  const client = getClient()

  try {
    const sync = await client.getDevice(serial).syncService()
    const transfer = sync.pull(remotePath)

    let lastBroadcast = Date.now()

    transfer.on('progress', ({ bytesTransferred }) => {
      if (fileEntry) fileEntry.bytesTransferred = bytesTransferred
      const now = Date.now()
      if (now - lastBroadcast > 100) {
        lastBroadcast = now
        broadcast({ type: 'file_progress', jobId, file: remotePath, bytesTransferred })
      }
    })

    await pipeline(transfer, createWriteStream(localPath))
    sync.end()

    if (fileEntry) {
      fileEntry.status = 'done'
      fileEntry.size = fileEntry.bytesTransferred
    }
    job.done++
    broadcast({ type: 'file_done', jobId, file: remotePath })

    try {
      const nowDate = new Date()
      await utimes(localPath, nowDate, nowDate)
    } catch {}
  } catch (err) {
    if (fileEntry) fileEntry.status = 'failed'
    job.failed++
    broadcast({ type: 'file_error', jobId, file: remotePath, error: err.message })
  }
}
