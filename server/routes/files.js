import { getClient } from '../services/adb.js'

const S_IFDIR = 0o040000
const S_IFLNK = 0o120000

function isDir(mode) { return (mode & S_IFDIR) === S_IFDIR }
function isLink(mode) { return (mode & S_IFLNK) === S_IFLNK }

function toMs(mtime) {
  if (mtime instanceof Date) return mtime.getTime()
  if (typeof mtime === 'number') return mtime < 1e10 ? mtime * 1000 : mtime
  return 0
}

export default async function filesRoutes(fastify) {
  fastify.get('/api/files', async (req, reply) => {
    const { serial, path: remotePath = '/sdcard', regex, from, to, sort = 'name' } = req.query

    if (!serial) {
      reply.code(400)
      return { error: 'serial required' }
    }

    const client = getClient()
    let sync
    try {
      sync = await client.getDevice(serial).syncService()
    } catch (err) {
      reply.code(503)
      return { error: 'Cannot open sync service: ' + err.message }
    }

    let entries
    try {
      entries = await sync.readdir(remotePath)
    } catch (err) {
      reply.code(404)
      return { error: 'Cannot read directory: ' + err.message }
    } finally {
      sync.end()
    }

    const re = regex ? new RegExp(regex, 'i') : null
    const fromMs = from ? parseInt(from) : null
    const toMs2 = to ? parseInt(to) : null

    let items = entries
      .map(e => ({
        name: e.name,
        size: e.size,
        mtime: toMs(e.mtime),
        isDir: isDir(e.mode),
        isLink: isLink(e.mode),
        mode: e.mode,
        path: remotePath.replace(/\/$/, '') + '/' + e.name,
      }))
      .filter(e => {
        if (re && !e.isDir && !re.test(e.name)) return false
        if (fromMs !== null && e.mtime < fromMs) return false
        if (toMs2 !== null && e.mtime > toMs2) return false
        return true
      })

    items.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
      if (sort === 'date') return b.mtime - a.mtime
      if (sort === 'size') return b.size - a.size
      return a.name.localeCompare(b.name)
    })

    return { path: remotePath, items }
  })
}
