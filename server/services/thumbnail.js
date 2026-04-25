import { createHash } from 'crypto'
import { readFile, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { pipeline } from 'stream/promises'
import { createWriteStream } from 'fs'
import { Writable } from 'stream'
import exifr from 'exifr'
const { thumbnail: exifrThumbnail } = exifr
import sharp from 'sharp'
import { getClient, escapeShellArg } from './adb.js'

const CACHE_DIR = join(process.cwd(), 'cache', 'thumbs')
const MAX_READ_BYTES = 256 * 1024

await mkdir(CACHE_DIR, { recursive: true })

async function streamToBuffer(stream, maxBytes) {
  const chunks = []
  let total = 0
  for await (const chunk of stream) {
    chunks.push(chunk)
    total += chunk.length
    if (total >= maxBytes) break
  }
  return Buffer.concat(chunks).slice(0, maxBytes)
}

export async function getThumbnail(serial, remotePath, mtime) {
  const cacheKey = createHash('sha1')
    .update(`${serial}:${remotePath}:${mtime}`)
    .digest('hex')
  const cachePath = join(CACHE_DIR, `${cacheKey}.jpg`)

  try {
    return await readFile(cachePath)
  } catch {}

  const client = getClient()
  let stream
  try {
    stream = await client.getDevice(serial).shell(`dd if=${escapeShellArg(remotePath)} bs=65536 count=4 2>/dev/null`)
  } catch {
    return null
  }

  const buf = await streamToBuffer(stream, MAX_READ_BYTES)
  if (!buf.length) return null

  let thumbBuf
  try {
    thumbBuf = await exifrThumbnail(buf)
  } catch {
    return null
  }

  if (!thumbBuf || !thumbBuf.length) return null

  try {
    const resized = await sharp(Buffer.from(thumbBuf))
      .resize(200, 200, { fit: 'inside' })
      .jpeg({ quality: 75 })
      .toBuffer()
    await writeFile(cachePath, resized)
    return resized
  } catch {
    return null
  }
}
