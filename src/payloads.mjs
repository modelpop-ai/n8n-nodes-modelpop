/**
 * Backend-verified payload builders for ModelPop AI's unified endpoints.
 * Strictly aligned with ModelPop's production task plugin decoders & MCP v1.1.12:
 * - seedance-2.6 / 2.6-flash: integer duration 4-30s (no -1), 720p/1080p(/4k flagship), mandatory stereo audio,
 *   public https:// first_frame/last_frame or images[], videos[], audios[] (5-15m async queue -> 21m timeout)
 * - kling-4.5-preview: integer duration 4-45s, 1080P only, prompt <= 2500 chars, mandatory stereo audio,
 *   public https:// start_image_url/end_image_url only (5-15m async queue -> 21m timeout)
 * - sandai (magi-2): integer duration (4-30, no -1), 1080P, ratio, generate_audio, images/videos/audios (https:// only)
 * - doubao (seedance-2.5*, seedance-2.0*): integer 4..maxDur or -1, seconds, metadata.{resolution,ratio}, input_reference+images OR metadata.content (never both)
 * - alibaba (happywan / Wan 4): integer duration 4-45 (no -1), uppercase resolution (480P/720P/1080P), ratio, https:// frames OR reference_images/videos/audios (never mixed)
 * - alibaba (wan3.0-video*): duration, uppercase resolution (480P/720P/1080P), ratio, images[]
 * - xai (grok-imagine-video-1.5): duration, lowercase resolution (480p/720p/1080p), aspect_ratio, image
 * - hailuo (MiniMax-H3*): integer 4-15s (MiniMax-H3: 768P/1080P/2K, no ref video) / 4-30s (MiniMax-H3-Max: 768P/1080P/2K/4K, ref video billed per input second), ratio + metadata.ratio, input_reference OR metadata.content (never both)
 */

export const ASYNC_QUEUE_VIDEO_MODELS = new Set([
  'muse-video-2',
  'seedance-2.6',
  'seedance-2.6-flash',
  'kling-4.5-preview',
])

export function getVideoPollingConfig(model = '') {
  const lower = String(model || '').trim().toLowerCase()
  if (ASYNC_QUEUE_VIDEO_MODELS.has(lower) || lower.includes('kling-4.5') || lower.includes('kling4.5')) {
    // 5-15 min cost-optimized async production render queue -> 21 min (1260s) budget
    return { intervalMs: 10000, maxAttempts: 126 }
  }
  return { intervalMs: 4000, maxAttempts: 150 }
}

export function normalizeBaseUrl(rawUrl = 'https://modelpop.dev/v1') {
  const trimmed = String(rawUrl || 'https://modelpop.dev/v1').trim().replace(/\/+$/, '')
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`
}

function parseUrlList(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((u) => String(u || '').trim()).filter(Boolean))]
  }
  if (typeof raw === 'string') {
    const items = []
    for (const line of raw.split(/\r?\n+/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      for (const part of trimmed.split(/,\s*(?=(?:https?:\/\/|data:))/i)) {
        const clean = part.trim()
        if (clean) items.push(clean)
      }
    }
    return [...new Set(items)]
  }
  return []
}

export function buildUnifiedVideoPayload({
  model,
  prompt,
  duration = 5,
  resolution = '',
  aspectRatio = '16:9',
  imageUrl = '',
  lastFrameUrl = '',
  referenceImages = '',
  videoUrls = '',
  audioUrls = '',
  generateAudio = true,
}) {
  const m = String(model || '').trim()
  const cleanPrompt = String(prompt || '').trim()
  const lower = m.toLowerCase()
  const resRaw = String(resolution || '').trim()
  const resLower = !resRaw || resRaw.toLowerCase() === 'auto' ? '720p' : resRaw.toLowerCase()
  const resUpper = resLower.toUpperCase()
  const img = String(imageUrl || '').trim()
  const lastImg = String(lastFrameUrl || '').trim()
  const refImgs = parseUrlList(referenceImages)
  const videos = parseUrlList(videoUrls)
  const audios = parseUrlList(audioUrls)

  if (lower.includes('muse-video-2')) {
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Meta Muse Video 2.0 (${m}) requires an integer duration between 4 and 30 seconds (got ${duration}; auto/-1 is not supported).`
      )
    }
    if (resRaw && resRaw.toLowerCase() !== 'auto' && resUpper !== '720P') {
      throw new Error(`Meta Muse Video 2.0 (${m}) supports 720P resolution only (got ${resolution}).`)
    }
    const cleanRatio = String(aspectRatio || '').trim()
    const allowedMuseRatios = new Set(['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'])
    if (cleanRatio && !['auto', 'adaptive'].includes(cleanRatio.toLowerCase()) && !allowedMuseRatios.has(cleanRatio)) {
      throw new Error(
        `Meta Muse Video 2.0 (${m}) supports aspect ratios 16:9, 9:16, 1:1, 4:3, 3:4, or 21:9 only (got ${aspectRatio}; 9:21 is not supported).`
      )
    }
    if (lastImg && !img) {
      throw new Error(`Meta Muse Video 2.0 (${m}) requires imageUrl (first_frame) whenever lastFrameUrl is provided.`)
    }
    for (const candidate of [img, lastImg, ...refImgs, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`Meta Muse Video 2.0 (${m}) requires public https:// media URLs (inline data: URIs and non-HTTPS URLs are not accepted).`)
      }
    }
    if (refImgs.length > 20) {
      throw new Error(`Meta Muse Video 2.0 (${m}) supports at most 20 reference images.`)
    }
    if (videos.length > 5) {
      throw new Error(`Meta Muse Video 2.0 (${m}) supports at most 5 reference videos.`)
    }
    if (audios.length > 5) {
      throw new Error(`Meta Muse Video 2.0 (${m}) supports at most 5 reference audios.`)
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '720P',
      // First+last frame interpolation requires synchronized native audio.
      generate_audio: lastImg ? true : Boolean(generateAudio),
    }
    if (cleanRatio && !['auto', 'adaptive'].includes(cleanRatio.toLowerCase())) {
      body.aspect_ratio = cleanRatio
    }
    if (img) body.first_frame = img
    if (lastImg) body.last_frame = lastImg
    if (refImgs.length > 0) body.images = refImgs
    if (videos.length > 0) body.videos = videos
    if (audios.length > 0) body.audios = audios
    return body
  }

  if (lower === 'seedance-2.6' || lower === 'seedance-2.6-flash') {
    const isFlash = lower === 'seedance-2.6-flash'
    const maxVids = isFlash ? 5 : 10
    const maxAuds = isFlash ? 5 : 10
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `${m} requires an integer duration between 4 and 30 seconds (got ${duration}; auto/-1 is not supported).`
      )
    }
    const normRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '720p' : resLower
    const allowedRes = isFlash ? ['720p', '1080p'] : ['720p', '1080p', '4k']
    if (!allowedRes.includes(normRes)) {
      throw new Error(`${m} supports ${allowedRes.join('/')} only (got ${resolution}).`)
    }
    if (lastImg && !img) {
      throw new Error(`${m} requires imageUrl (first_frame) whenever lastFrameUrl is provided.`)
    }
    if (lastImg && videos.length > 0) {
      throw new Error(`${m} does not allow mixing first/last frame with reference videoUrls.`)
    }
    for (const candidate of [img, lastImg, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// media URLs (inline data: URIs and non-HTTPS URLs are not accepted).`)
      }
    }
    if (videos.length > maxVids) {
      throw new Error(`${m} supports at most ${maxVids} reference videos.`)
    }
    if (audios.length > maxAuds) {
      throw new Error(`${m} supports at most ${maxAuds} reference audios.`)
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: normRes,
    }
    if (aspectRatio && aspectRatio.toLowerCase() !== 'auto') {
      body.aspect_ratio = aspectRatio
    }
    if (lastImg) {
      body.first_frame = img
      body.last_frame = lastImg
    } else if (img) {
      body.images = [img]
    }
    if (videos.length > 0) body.videos = videos
    if (audios.length > 0) body.audios = audios
    return body
  }

  if (lower.includes('kling-4.5') || lower.includes('kling4.5')) {
    if (cleanPrompt.length > 2500) {
      throw new Error(`Kling 4.5 Preview (${m}) prompt must be at most 2500 characters (got ${cleanPrompt.length}).`)
    }
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 45) {
      throw new Error(`Kling 4.5 Preview (${m}) requires an integer duration between 4 and 45 seconds (got ${duration}).`)
    }
    if (resRaw && resRaw.toLowerCase() !== 'auto' && resUpper !== '1080P') {
      throw new Error(`Kling 4.5 Preview (${m}) supports 1080P resolution only (got ${resolution}).`)
    }
    if (videos.length > 0 || audios.length > 0) {
      throw new Error('Kling 4.5 Preview supports text and start/end frame images only (reference audio/video is not supported).')
    }
    if (lastImg && !img) {
      throw new Error('Kling 4.5 Preview requires imageUrl (start_image_url) whenever lastFrameUrl is provided.')
    }
    for (const candidate of [img, lastImg]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error('Kling 4.5 Preview requires public https:// image URLs (inline data: URIs and non-HTTPS URLs are not accepted).')
      }
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
    }
    if (aspectRatio && aspectRatio.toLowerCase() !== 'auto' && aspectRatio.toLowerCase() !== 'adaptive') {
      body.aspect_ratio = aspectRatio
    }
    if (img) body.start_image_url = img
    if (lastImg) body.end_image_url = lastImg
    return body
  }

  if (lower === 'magi-2' || lower.startsWith('magi-')) {
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Sand AI Magi-2 (${m}) requires an integer duration between 4 and 30 seconds (got ${duration}; fractional durations and duration=-1 are not supported).`
      )
    }
    for (const candidate of [img, lastImg, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error('Sand AI Magi-2 requires public https:// media URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).')
      }
    }
    if (videos.length > 5) {
      throw new Error('Sand AI Magi-2 supports at most 5 reference videos.')
    }
    if (audios.length > 5) {
      throw new Error('Sand AI Magi-2 supports at most 5 reference audios.')
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
      ratio: aspectRatio && aspectRatio !== 'auto' && aspectRatio !== 'adaptive' ? aspectRatio : '16:9',
      generate_audio: true,
    }
    const magiImgs = []
    if (img) magiImgs.push({ url: img, role: 'first_frame' })
    if (lastImg) magiImgs.push({ url: lastImg, role: 'last_frame' })
    if (magiImgs.length > 0) body.images = magiImgs
    if (videos.length > 0) body.videos = videos
    if (audios.length > 0) body.audios = audios
    return body
  }

  if (lower.startsWith('seedance-')) {
    const maxDur = lower.includes('1.5') || lower.includes('1.0') ? 12 : lower.includes('2.0') ? 15 : 30
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || (dur !== -1 && (dur < 4 || dur > maxDur))) {
      throw new Error(`${m} requires an integer duration between 4 and ${maxDur} seconds (or -1 for auto; got ${duration}).`)
    }
    if (lastImg && !img) {
      throw new Error(`${m} requires imageUrl (first_frame) whenever lastFrameUrl is provided.`)
    }
    for (const candidate of [...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// reference video/audio URLs.`)
      }
    }
    if (lastImg && (videos.length > 0 || audios.length > 0)) {
      throw new Error(`${m} does not allow mixing first/last frame with reference videoUrls or audioUrls.`)
    }
    if (videos.length > 3) {
      throw new Error(`${m} supports at most 3 reference videos.`)
    }
    if (audios.length > 3) {
      throw new Error(`${m} supports at most 3 reference audios.`)
    }
    const ratio = img && (!aspectRatio || aspectRatio === 'auto') ? 'adaptive' : aspectRatio
    const metadata = {
      resolution: resLower,
      ratio,
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: resLower,
      metadata,
    }
    if (ratio && ratio.toLowerCase() !== 'auto') {
      body.aspect_ratio = ratio
    }
    // Never emit input_reference alongside metadata.content or multi-image arrays.
    if (lastImg) {
      const content = [
        { type: 'image_url', image_url: { url: img }, role: 'first_frame' },
        { type: 'image_url', image_url: { url: lastImg }, role: 'last_frame' },
      ]
      const frameUrls = new Set([img, lastImg])
      for (const u of refImgs) {
        if (!frameUrls.has(u)) {
          content.push({ type: 'image_url', image_url: { url: u }, role: 'reference_image' })
        }
      }
      metadata.content = content
    } else if (img || refImgs.length > 0) {
      const allImgs = [...new Set([img, ...refImgs].filter(Boolean))]
      if (allImgs.length === 1) {
        body.input_reference = allImgs[0]
        body.images = allImgs
      } else if (allImgs.length > 1) {
        body.images = allImgs
      }
    }
    if (videos.length > 0) body.videos = videos
    if (audios.length > 0) {
      body.audio_urls = audios
      const audItems = audios.map((url) => ({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' }))
      metadata.content = Array.isArray(metadata.content) ? [...metadata.content, ...audItems] : audItems
    }
    return body
  }

  if (lower.startsWith('grok-imagine-video')) {
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: Number(duration),
      resolution: resLower,
      aspect_ratio: aspectRatio,
    }
    if (img) body.image = img
    return body
  }

  if (lower.startsWith('minimax-h3')) {
    const isH3Max = lower.includes('h3-max') || lower.includes('h3_max')
    const maxDur = isH3Max ? 30 : 15
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > maxDur) {
      throw new Error(`${m} requires an integer duration between 4 and ${maxDur} seconds (got ${duration}).`)
    }
    const minimaxRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '768P' : resUpper
    const allowedRes = isH3Max ? ['768P', '1080P', '2K', '4K'] : ['768P', '1080P', '2K']
    if (!allowedRes.includes(minimaxRes)) {
      const hint = !isH3Max && minimaxRes === '4K' ? ' (use MiniMax-H3-Max for 4K)' : ''
      throw new Error(`${m} supports ${allowedRes.join(', ')} resolution only${hint} (got ${resolution}).`)
    }
    for (const candidate of [...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// reference video/audio URLs.`)
      }
    }
    if (!isH3Max && videos.length > 0) {
      throw new Error('MiniMax-H3 does not support reference videoUrls (use MiniMax-H3-Max for reference video input).')
    }
    const metadata = { ratio: aspectRatio }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: minimaxRes,
      ratio: aspectRatio,
      metadata,
    }
    if (img && !lastImg && refImgs.length === 0 && videos.length === 0 && audios.length === 0) {
      body.input_reference = img
    } else if (img || lastImg || refImgs.length > 0 || videos.length > 0 || audios.length > 0) {
      const content = []
      let imgCount = 0
      if (img) {
        content.push({ type: 'image_url', image_url: { url: img }, role: 'first_frame' })
        imgCount++
      }
      if (lastImg && imgCount < 9) {
        content.push({ type: 'image_url', image_url: { url: lastImg }, role: 'last_frame' })
        imgCount++
      }
      for (const u of refImgs) {
        if (imgCount >= 9) break
        content.push({ type: 'image_url', image_url: { url: u }, role: 'reference_image' })
        imgCount++
      }
      for (const u of videos) {
        content.push({ type: 'video_url', video_url: { url: u } })
      }
      for (const u of audios) {
        content.push({ type: 'audio_url', audio_url: { url: u }, role: 'reference_audio' })
      }
      metadata.content = content
    }
    return body
  }

  if (lower === 'happywan') {
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 45) {
      throw new Error(
        `HappyWan (${m}) requires an integer duration between 4 and 45 seconds (got ${duration}; auto/-1 is not supported).`
      )
    }
    const hwRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '720P' : resUpper
    if (!['480P', '720P', '1080P'].includes(hwRes)) {
      throw new Error(`HappyWan (${m}) supports 480P, 720P, or 1080P resolution only (got ${resolution}).`)
    }
    if (lastImg && !img) {
      throw new Error(`HappyWan (${m}) requires imageUrl (first_frame) whenever lastFrameUrl is provided.`)
    }
    for (const candidate of [img, lastImg, ...refImgs, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`HappyWan (${m}) requires public https:// media URLs (inline data: URIs and non-HTTPS URLs are not accepted).`)
      }
    }
    const frameSet = new Set([img, lastImg].filter(Boolean))
    if (frameSet.size > 0) {
      if (videos.length > 0 || audios.length > 0) {
        throw new Error(`HappyWan (${m}) cannot mix first_frame/last_frame with reference videoUrls or audioUrls.`)
      }
      const extraRefs = refImgs.filter((u) => !frameSet.has(u))
      if (extraRefs.length > 0) {
        throw new Error(
          `HappyWan (${m}) cannot mix first_frame/last_frame with different referenceImages URLs. Use either first/last frames OR referenceImages.`
        )
      }
    } else if (refImgs.length > 50) {
      throw new Error(`HappyWan (${m}) supports at most 50 reference images.`)
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: hwRes,
      ratio: aspectRatio,
      audio: Boolean(generateAudio),
      output_format: 'mp4',
    }
    if (img) body.first_frame = img
    if (lastImg) body.last_frame = lastImg
    if (frameSet.size === 0) {
      if (refImgs.length > 0) body.reference_images = refImgs
      if (videos.length > 0) body.videos = videos
      if (audios.length > 0) body.audios = audios
    }
    return body
  }

  // Default: Wan 3.0 / Alibaba unified video schema
  const body = {
    model: m,
    prompt: cleanPrompt,
    duration: Number(duration),
    resolution: resUpper,
    ratio: aspectRatio,
  }
  if (img) body.images = [img]
  return body
}

const ASYNC_MIDJOURNEY_MODELS = new Set([
  'midjourney-imagine',
  'midjourney-imagine-fast',
  'midjourney-imagine-economy',
])

function inspectMjFlag(prompt, flagNames) {
  const tokens = String(prompt || '').split(/[\s,;]+/).filter(Boolean)
  let present = false
  let active = false
  for (const raw of tokens) {
    const low = raw.toLowerCase()
    for (const name of flagNames) {
      const prefix = `--${name}`
      if (low === prefix) {
        present = true
        active = true
      } else if (low.startsWith(`${prefix}=`)) {
        present = true
        const val = low.slice(prefix.length + 1).trim()
        active = !['false', '0', 'no', 'off'].includes(val)
      }
    }
  }
  return { present, active }
}

function inferMjAspectRatioFromSize(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width === height) {
    return ''
  }
  const ratio = width / height
  const canonical = [
    ['16:9', 16 / 9],
    ['9:16', 9 / 16],
    ['21:9', 21 / 9],
    ['9:21', 9 / 21],
    ['3:2', 3 / 2],
    ['2:3', 2 / 3],
    ['4:3', 4 / 3],
    ['3:4', 3 / 4],
    ['5:4', 5 / 4],
    ['4:5', 4 / 5],
  ]
  for (const [label, target] of canonical) {
    if (Math.abs(ratio - target) / target <= 0.025) return label
  }
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b))
  const g = gcd(Math.round(width), Math.round(height)) || 1
  return `${Math.round(width) / g}:${Math.round(height) / g}`
}

export function buildImageRequest({
  model,
  prompt,
  size = '',
  resolution = '',
  aspectRatio = '',
  referenceImages = '',
  n = 1,
}) {
  const cleanModel = String(model || 'gpt-image-2.6-flare').trim()
  const cleanPrompt = String(prompt || '').trim()
  if (!cleanModel || !cleanPrompt) {
    throw new Error('Both model and prompt are required.')
  }
  const lower = cleanModel.toLowerCase()
  const isAsyncMj = ASYNC_MIDJOURNEY_MODELS.has(lower)
  const isSyncMj = lower.startsWith('midjourney-imagine-') && !isAsyncMj
  const isMj = isAsyncMj || isSyncMj
  const isSeedream = lower.includes('seedream')
  const isUnifiedClarity = lower.startsWith('gpt-image-2') || lower.startsWith('nano-banana')

  const cleanSize = String(size || '').trim()
  const cleanRes = String(resolution || '').trim()
  const normRes = !cleanRes || cleanRes.toLowerCase() === 'auto' ? '' : cleanRes.toUpperCase()
  const cleanAr = String(aspectRatio || '').trim()
  const effAr = !cleanAr || cleanAr.toLowerCase() === 'auto' ? '' : cleanAr
  const refs = Array.isArray(referenceImages)
    ? [...new Set(referenceImages.map((u) => String(u || '').trim()).filter(Boolean))]
    : parseUrlList(referenceImages)
  const count = Number(n) || 1

  const sizeMatch = /^\s*(\d{3,5})\s*[xX*×]\s*(\d{3,5})\s*$/.exec(cleanSize)
  const sizeW = sizeMatch ? Number(sizeMatch[1]) : 0
  const sizeH = sizeMatch ? Number(sizeMatch[2]) : 0
  const sizeMaxSide = sizeMatch ? Math.max(sizeW, sizeH) : 0

  if (isSyncMj && count !== 1 && count !== 4) {
    throw new Error(`${cleanModel} returns 4 standalone PNGs per call (omit n or set n=1 / n=4).`)
  }
  if (isSeedream && count !== 1) {
    throw new Error(`${cleanModel} requires n=1.`)
  }
  if (isAsyncMj && refs.length > 0) {
    throw new Error(`Async ${cleanModel} (/generations) does not support reference images. Switch to midjourney-imagine-v9 or midjourney-imagine-v8.2.`)
  }
  if (isAsyncMj && (normRes === '2K' || normRes === '4K')) {
    throw new Error(`Async ${cleanModel} (/generations) produces standard 4-image grids (not ${normRes}).`)
  }

  if (lower === 'midjourney-imagine-v7') {
    const bad = []
    if (inspectMjFlag(cleanPrompt, ['hd']).active) bad.push('--hd')
    if (inspectMjFlag(cleanPrompt, ['4k', 'uhd']).active) bad.push('--4k')
    for (const flag of ['--cref', '--stop']) {
      if (new RegExp(`(?:^|[\\s,;])${flag.replace('-', '\\-')}(?:=[^\\s,;]+)?(?:$|[\\s,;])`, 'i').test(cleanPrompt)) {
        bad.push(flag)
      }
    }
    if ((normRes === '2K' || normRes === '4K') && !bad.includes('--hd')) bad.push(`--hd (resolution=${normRes})`)
    if (sizeMaxSide >= 1800 && !bad.includes('--hd')) bad.push(`--hd (size=${cleanSize})`)
    if (bad.length > 0) {
      throw new Error(`midjourney-imagine-v7 does not support ${bad.join(', ')} (rejected at $0).`)
    }
  }

  if (lower === 'midjourney-imagine-v9' || lower === 'midjourney-imagine-v8.2') {
    if (normRes === '4K' || inspectMjFlag(cleanPrompt, ['4k', 'uhd']).active || /4k|uhd/i.test(cleanSize) || sizeMaxSide >= 3200) {
      throw new Error(`${cleanModel} supports 1K (default) and native 2K (--hd) only; 4K (>=3200px) is not supported.`)
    }
    const hdFlag = inspectMjFlag(cleanPrompt, ['hd'])
    if (normRes === '1K' && (sizeMaxSide >= 1800 || hdFlag.active)) {
      throw new Error(`${cleanModel} has conflicting resolution (1K) and 2K/--hd parameters.`)
    }
    if ((normRes === '2K' || (sizeMaxSide >= 1800 && sizeMaxSide < 3200)) && hdFlag.present && !hdFlag.active) {
      throw new Error(`${cleanModel} has conflicting resolution/size (2K) and disabled --hd flag.`)
    }
  }

  if (isSyncMj) {
    if (refs.length > 4) {
      throw new Error(`${cleanModel} supports at most 4 reference image URLs.`)
    }
    for (const u of refs) {
      if (!/^https:\/\//i.test(u) && !/^data:image\//i.test(u)) {
        throw new Error(`${cleanModel} requires public https:// (or data:image/) reference URLs.`)
      }
    }
  } else if (refs.length > 14) {
    throw new Error(`${cleanModel} supports at most 14 reference image URLs.`)
  } else if (refs.length > 0) {
    for (const u of refs) {
      if (!/^https:\/\//i.test(u) && !/^data:image\//i.test(u)) {
        throw new Error(`${cleanModel} requires public https:// (or data:image/) reference URLs.`)
      }
    }
  }

  let effectivePrompt = cleanPrompt
  if (isMj) {
    const mjAr = effAr || inferMjAspectRatioFromSize(sizeW, sizeH)
    if (mjAr && !/(?:^|[\s,;])--(?:ar|aspect)(?:=[^\s,;]+)?(?:$|[\s,;])/i.test(effectivePrompt)) {
      effectivePrompt = `${effectivePrompt} --ar ${mjAr}`
    }
    if (
      isSyncMj &&
      lower !== 'midjourney-imagine-v7' &&
      (normRes === '2K' || (sizeMaxSide >= 1800 && sizeMaxSide < 3200)) &&
      !inspectMjFlag(effectivePrompt, ['hd']).active
    ) {
      effectivePrompt = `${effectivePrompt} --hd`
    }
  }

  const useMultipart = !isMj && !isSeedream && refs.length > 0
  const endpoint = isAsyncMj ? '/generations' : !isMj && refs.length > 0 ? '/v1/images/edits' : '/v1/images/generations'
  const body = { model: cleanModel, prompt: effectivePrompt }

  if (isAsyncMj) {
    body.n = 1
  } else if (isSyncMj) {
    if (refs.length === 1) body.image = refs[0]
    else if (refs.length > 1) body.images = refs
  } else {
    body.n = count
    if (cleanSize) body.size = cleanSize
    if (effAr) body.aspect_ratio = effAr
    if (normRes) {
      body.resolution = cleanRes
      if (isUnifiedClarity) {
        body.imageSize = cleanRes
        body.quality = cleanRes
      }
    }
    if (!useMultipart) {
      if (refs.length === 1) body.image = refs[0]
      else if (refs.length > 1) body[isSeedream ? 'image' : 'images'] = refs
    }
  }

  return { endpoint, body, isAsyncMj, useMultipart, referenceImages: refs }
}

export function buildImagePayload(params) {
  return buildImageRequest(params).body
}

export function buildChatPayload({ model, systemPrompt = '', prompt, temperature = 0.7, maxTokens = 1024 }) {
  const messages = []
  if (systemPrompt && String(systemPrompt).trim()) {
    messages.push({ role: 'system', content: String(systemPrompt).trim() })
  }
  messages.push({ role: 'user', content: prompt })
  return {
    model: String(model || 'claude-sonnet-5').trim(),
    messages,
    temperature: Number(temperature),
    max_tokens: Number(maxTokens) || 1024,
  }
}
