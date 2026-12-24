/**
 * Backend-verified payload builders for ModelPop AI's unified endpoints.
 * Strictly aligned with ModelPop's production task plugin decoders & MCP v1.1.10:
 * - seedance-2.6 / 2.6-flash: integer duration 4-30s (no -1), 720p/1080p(/4k flagship), mandatory stereo audio,
 *   public https:// first_frame/last_frame or images[], videos[], audios[] (5-15m async queue -> 21m timeout)
 * - kling-4.5-preview: integer duration 4-45s, 1080P only, prompt <= 2500 chars, mandatory stereo audio,
 *   public https:// start_image_url/end_image_url only (5-15m async queue -> 21m timeout)
 * - sandai (magi-2): integer duration (4-30, no -1), 1080P, ratio, generate_audio, images/videos/audios (https:// only)
 * - doubao (seedance-2.5*, seedance-2.0*): seconds, metadata.{resolution,ratio}, images[] / input_reference
 * - alibaba (happywan / Wan 4): duration (2-45 or -1), uppercase resolution (480P/720P/1080P), ratio, first_frame
 * - alibaba (wan3.0-video*): duration, uppercase resolution (480P/720P/1080P), ratio, images[]
 * - xai (grok-imagine-video-1.5): duration, lowercase resolution (480p/720p/1080p), aspect_ratio, image
 * - hailuo (MiniMax-H3*): duration, uppercase resolution (768P/1080P/2K/4K), ratio, input_reference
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
    return [...new Set(raw.split(/[\r\n,]+/).map((u) => u.trim()).filter(Boolean))]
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
      generate_audio: Boolean(generateAudio),
    }
    if (aspectRatio && aspectRatio.toLowerCase() !== 'auto') {
      body.aspect_ratio = aspectRatio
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
    const ratio = img && (!aspectRatio || aspectRatio === 'auto') ? 'adaptive' : aspectRatio
    const metadata = {
      resolution: resLower,
      ratio,
    }
    const body = {
      model: m,
      prompt: cleanPrompt,
      seconds: String(duration),
      metadata,
    }
    if (img) {
      body.input_reference = img
      metadata.content = [{ type: 'image_url', image_url: { url: img }, role: 'first_frame' }]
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
    const minimaxRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '768P' : resUpper
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: Number(duration),
      resolution: minimaxRes,
      ratio: aspectRatio,
      metadata: { ratio: aspectRatio },
    }
    if (img) body.input_reference = img
    return body
  }

  if (lower === 'happywan') {
    const body = {
      model: m,
      prompt: cleanPrompt,
      duration: Number(duration),
      resolution: resUpper,
      ratio: aspectRatio,
    }
    if (img) body.first_frame = img
    if (lastImg) body.last_frame = lastImg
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

export function buildImagePayload({ model, prompt, size = '1024x1024', n = 1 }) {
  return {
    model: String(model || 'gpt-image-2.6-flare').trim(),
    prompt,
    size,
    n: Number(n) || 1,
  }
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
