// ALUN_API_KEY is read only by this local tool. Pass the output path without an extension.
// npm run asset -- image "云岛上的红色灯塔" shots/lighthouse
// npm run asset -- speech "风从桥的另一端吹来。" audio-src/arrival
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'

const endpoint = 'https://web2.alunapi.top/v1/'
const extensions = { image: ['png', 'jpg', 'webp'], speech: ['mp3'] }

async function checkedFetch(url, options) {
  const response = await fetch(url, { signal: AbortSignal.timeout(300000), ...options })
  if (!response.ok) throw new Error(`素材请求失败（HTTP ${response.status}）`)
  return response
}

function format(bytes, kind) {
  const head = bytes.subarray(0, 12).toString('latin1')
  if (kind === 'speech') {
    if (head.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0)) return 'mp3'
  } else {
    if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
    if (head.startsWith('\xff\xd8\xff')) return 'jpg'
    if (head.startsWith('RIFF') && head.endsWith('WEBP')) return 'webp'
  }
  throw new Error('服务返回的文件格式无效或不受支持')
}

export async function generate(kind, text, stem, key = process.env.ALUN_API_KEY) {
  if (!Object.hasOwn(extensions, kind) || !text?.trim() || !stem) {
    throw new Error('用法：npm run asset -- image|speech "提示词或台词" 不含扩展名的输出路径')
  }
  if (!key?.trim()) throw new Error('请在本地环境设置 ALUN_API_KEY')
  const folder = dirname(stem)
  await mkdir(folder, { recursive: true })
  const files = await readdir(folder)
  if (extensions[kind].some(ext => files.includes(`${basename(stem)}.${ext}`))) {
    throw new Error('素材已存在，请使用新的输出名称')
  }
  const image = kind === 'image'
  const body = image
    ? { model: 'gpt-image-2.6', prompt: text, n: 1 }
    : { model: 'gpt-tts', input: text, voice: 'alloy' }
  let response = await checkedFetch(endpoint + (image ? 'images/generations' : 'audio/speech'), {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}` },
    body: JSON.stringify(body),
  })
  let bytes
  if (image && !response.headers.get('content-type')?.startsWith('image/')) {
    const item = (await response.json()).data?.[0]
    if (item?.b64_json) bytes = Buffer.from(item.b64_json, 'base64')
    else if (item?.url && new URL(item.url).protocol === 'https:') {
      response = await checkedFetch(item.url, { redirect: 'error' })
    } else throw new Error('未收到可用的图片数据')
  }
  bytes ??= Buffer.from(await response.arrayBuffer())
  const path = `${stem}.${format(bytes, kind)}`
  await writeFile(path, bytes, { flag: 'wx' })
  return path
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [kind, text, stem] = process.argv.slice(2)
  generate(kind, text, stem).then(console.log).catch(error => {
    console.error(error instanceof SyntaxError ? '接口未返回有效的 JSON 数据' : error.message)
    process.exitCode = 1
  })
}
