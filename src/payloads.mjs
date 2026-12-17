/**
 * Backend-verified payload builders for ModelPop AI's unified endpoints.
 * Strictly aligned with ModelPop's production task plugin decoders:
 * - sandai (magi-2): integer duration (4–30, no -1), 1080P, ratio, generate_audio, images: [{url, role}] (public https:// only)
 * - doubao (seedance-2.5*, seedance-2.0*): seconds, metadata.{resolution,ratio}, images[] / input_reference
 * - alibaba (happywan / Wan 4): duration (2–45 or -1), uppercase resolution (480P/720P/1080P), ratio, first_frame / reference_images
 * - alibaba (wan3.0-video*): duration, uppercase resolution (480P/720P/1080P), ratio, images[]
 * - xai (grok-imagine-video-1.5): duration, lowercase resolution (480p/720p/1080p), aspect_ratio, input_reference
 * - hailuo (MiniMax-H3*): duration, uppercase resolution (768P/1080P/2K/4K), ratio, input_reference
 */

export function normalizeBaseUrl(rawUrl = 'https://modelpop.dev/v1') {
  const trimmed = String(rawUrl || 'https://modelpop.dev/v1').trim().replace(/\/+$/, '')
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`
}

export function buildUnifiedVideoPayload({
  model,
  prompt,
  duration = 5,
  resolution = '720p',
  aspectRatio = '16:9',
  imageUrl = '',
}) {
  const m = String(model || '').trim()
  const lower = m.toLowerCase()
  const resLower = String(resolution || '720p').trim().toLowerCase()
  const resUpper = resLower.toUpperCase()
  const img = String(imageUrl || '').trim()

  if (lower === 'magi-2' || lower.startsWith('magi-')) {
    const dur = Number(duration)
    if (typeof duration === 'boolean' || !Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Sand AI Magi-2 (${m}) requires an integer duration between 4 and 30 seconds (got ${duration}; fractional durations and duration=-1 are not supported).`
      )
    }
    if (img && !/^https:\/\//i.test(img)) {
      throw new Error('Sand AI Magi-2 requires public https:// image URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).')
    }
    const body = {
      model: m,
      prompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
      ratio: aspectRatio && aspectRatio !== 'auto' && aspectRatio !== 'adaptive' ? aspectRatio : '16:9',
      generate_audio: true,
    }
    if (img) body.images = [{ url: img, role: 'first_frame' }]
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
      prompt,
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
      prompt,
      duration: Number(duration),
      resolution: resLower,
      aspect_ratio: aspectRatio,
    }
    if (img) body.image = img
    return body
  }

  if (lower.startsWith('minimax-h3')) {
    const body = {
      model: m,
      prompt,
      duration: Number(duration),
      resolution: resUpper,
      ratio: aspectRatio,
      metadata: { ratio: aspectRatio },
    }
    if (img) body.input_reference = img
    return body
  }

  if (lower === 'happywan') {
    const body = {
      model: m,
      prompt,
      duration: Number(duration),
      resolution: resUpper,
      ratio: aspectRatio,
    }
    if (img) body.first_frame = img
    return body
  }

  // Default: Wan 3.0 / Alibaba unified video schema
  const body = {
    model: m,
    prompt,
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
