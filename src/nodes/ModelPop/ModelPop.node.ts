import type {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow'

function makeIdempotencyKey(prefix: string): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } }
  if (typeof g.crypto?.randomUUID === 'function') {
    return `${prefix}-${g.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

const ASYNC_QUEUE_VIDEO_MODELS = new Set([
  'muse-video-2',
  'seedance-2.6',
  'seedance-2.6-flash',
  'kling-4.5-preview',
])

function getVideoPollingConfig(model: string): { intervalMs: number; maxAttempts: number } {
  const lower = String(model || '').trim().toLowerCase()
  if (ASYNC_QUEUE_VIDEO_MODELS.has(lower) || lower.includes('kling-4.5') || lower.includes('kling4.5')) {
    return { intervalMs: 10000, maxAttempts: 126 } // 21 min for 5-15 min async production queue
  }
  return { intervalMs: 4000, maxAttempts: 150 } // 10 min for standard fast video routes
}

function normalizeBaseUrl(rawUrl = 'https://modelpop.dev/v1'): string {
  const trimmed = String(rawUrl || 'https://modelpop.dev/v1').trim().replace(/\/+$/, '')
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`
}

function parseUrlList(raw?: string): string[] {
  if (!raw) return []
  return [...new Set(raw.split(/[\r\n,]+/).map((u) => u.trim()).filter(Boolean))]
}

function buildUnifiedVideoBody(params: {
  model: string
  prompt: string
  duration: number
  resolution: string
  aspectRatio: string
  imageUrl?: string
  lastFrameUrl?: string
  referenceImages?: string
  videoUrls?: string
  audioUrls?: string
  generateAudio?: boolean
}): Record<string, unknown> {
  const m = params.model.trim()
  const cleanPrompt = params.prompt.trim()
  const lower = m.toLowerCase()
  const resRaw = (params.resolution || '').trim()
  const resLower = !resRaw || resRaw.toLowerCase() === 'auto' ? '720p' : resRaw.toLowerCase()
  const resUpper = resLower.toUpperCase()
  const img = (params.imageUrl || '').trim()
  const lastImg = (params.lastFrameUrl || '').trim()
  const refImgs = parseUrlList(params.referenceImages)
  const videos = parseUrlList(params.videoUrls)
  const audios = parseUrlList(params.audioUrls)

  if (lower.includes('muse-video-2')) {
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Meta Muse Video 2.0 (${m}) requires an integer duration between 4 and 30 seconds (got ${params.duration}; auto/-1 is not supported).`,
      )
    }
    if (resRaw && resRaw.toLowerCase() !== 'auto' && resUpper !== '720P') {
      throw new Error(`Meta Muse Video 2.0 (${m}) supports 720P resolution only (got ${params.resolution}).`)
    }
    const cleanRatio = (params.aspectRatio || '').trim()
    const allowedMuseRatios = new Set(['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'])
    if (cleanRatio && !['auto', 'adaptive'].includes(cleanRatio.toLowerCase()) && !allowedMuseRatios.has(cleanRatio)) {
      throw new Error(
        `Meta Muse Video 2.0 (${m}) supports aspect ratios 16:9, 9:16, 1:1, 4:3, 3:4, or 21:9 only (got ${params.aspectRatio}; 9:21 is not supported).`,
      )
    }
    if (lastImg && !img) {
      throw new Error(`Meta Muse Video 2.0 (${m}) requires Reference Image URL (first_frame) whenever Last Frame URL is provided.`)
    }
    for (const candidate of [img, lastImg, ...refImgs, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`Meta Muse Video 2.0 (${m}) requires public https:// media URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).`)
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
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '720P',
      // First+last frame interpolation requires synchronized native audio.
      generate_audio: lastImg ? true : params.generateAudio !== false,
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
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `${m} requires an integer duration between 4 and 30 seconds (got ${params.duration}; auto/-1 is not supported).`,
      )
    }
    const normRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '720p' : resLower
    const allowedRes = isFlash ? ['720p', '1080p'] : ['720p', '1080p', '4k']
    if (!allowedRes.includes(normRes)) {
      throw new Error(`${m} supports ${allowedRes.join('/')} only (got ${params.resolution}).`)
    }
    if (lastImg && !img) {
      throw new Error(`${m} requires Reference Image URL (first_frame) whenever Last Frame URL is provided.`)
    }
    if (lastImg && videos.length > 0) {
      throw new Error(`${m} does not allow mixing first/last frame with reference video URLs.`)
    }
    for (const candidate of [img, lastImg, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// media URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).`)
      }
    }
    if (videos.length > maxVids) {
      throw new Error(`${m} supports at most ${maxVids} reference videos.`)
    }
    if (audios.length > maxAuds) {
      throw new Error(`${m} supports at most ${maxAuds} reference audios.`)
    }
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: normRes,
    }
    if (params.aspectRatio && params.aspectRatio.toLowerCase() !== 'auto') {
      body.aspect_ratio = params.aspectRatio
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
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 45) {
      throw new Error(`Kling 4.5 Preview (${m}) requires an integer duration between 4 and 45 seconds (got ${params.duration}).`)
    }
    if (resRaw && resRaw.toLowerCase() !== 'auto' && resUpper !== '1080P') {
      throw new Error(`Kling 4.5 Preview (${m}) supports 1080P resolution only (got ${params.resolution}).`)
    }
    if (videos.length > 0 || audios.length > 0) {
      throw new Error('Kling 4.5 Preview supports text and start/end frame images only (reference audio/video is not supported).')
    }
    if (lastImg && !img) {
      throw new Error('Kling 4.5 Preview requires Reference Image URL (start_image_url) whenever Last Frame URL is provided.')
    }
    for (const candidate of [img, lastImg]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error('Kling 4.5 Preview requires public https:// image URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).')
      }
    }
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
    }
    if (params.aspectRatio && params.aspectRatio.toLowerCase() !== 'auto' && params.aspectRatio.toLowerCase() !== 'adaptive') {
      body.aspect_ratio = params.aspectRatio
    }
    if (img) body.start_image_url = img
    if (lastImg) body.end_image_url = lastImg
    return body
  }

  if (lower === 'magi-2' || lower.startsWith('magi-')) {
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Sand AI Magi-2 (${m}) requires an integer duration between 4 and 30 seconds (got ${params.duration}; fractional durations and duration=-1 are not supported).`,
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
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
      ratio: params.aspectRatio && params.aspectRatio !== 'auto' && params.aspectRatio !== 'adaptive' ? params.aspectRatio : '16:9',
      generate_audio: true,
    }
    const magiImgs: Array<{ url: string; role: string }> = []
    if (img) magiImgs.push({ url: img, role: 'first_frame' })
    if (lastImg) magiImgs.push({ url: lastImg, role: 'last_frame' })
    if (magiImgs.length > 0) body.images = magiImgs
    if (videos.length > 0) body.videos = videos
    if (audios.length > 0) body.audios = audios
    return body
  }
  if (lower.startsWith('seedance-')) {
    const maxDur = lower.includes('1.5') || lower.includes('1.0') ? 12 : lower.includes('2.0') ? 15 : 30
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || (dur !== -1 && (dur < 4 || dur > maxDur))) {
      throw new Error(`${m} requires an integer duration between 4 and ${maxDur} seconds (or -1 for auto; got ${params.duration}).`)
    }
    if (lastImg && !img) {
      throw new Error(`${m} requires Reference Image URL (first_frame) whenever Last Frame URL is provided.`)
    }
    for (const candidate of [...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// reference video/audio URLs.`)
      }
    }
    if (lastImg && (videos.length > 0 || audios.length > 0)) {
      throw new Error(`${m} does not allow mixing first/last frame with reference video or audio URLs.`)
    }
    if (videos.length > 3) {
      throw new Error(`${m} supports at most 3 reference videos.`)
    }
    if (audios.length > 3) {
      throw new Error(`${m} supports at most 3 reference audios.`)
    }
    const ratio = img && (!params.aspectRatio || params.aspectRatio === 'auto') ? 'adaptive' : params.aspectRatio
    const metadata: Record<string, unknown> = { resolution: resLower, ratio }
    const body: Record<string, unknown> = {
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
      const content: Array<Record<string, unknown>> = [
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
      const existing = Array.isArray(metadata.content) ? (metadata.content as Array<Record<string, unknown>>) : []
      metadata.content = [...existing, ...audItems]
    }
    return body
  }
  if (lower.startsWith('grok-imagine-video')) {
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: params.duration,
      resolution: resLower,
      aspect_ratio: params.aspectRatio,
    }
    if (img) body.image = img
    return body
  }
  if (lower.startsWith('minimax-h3')) {
    const isH3Max = lower.includes('h3-max') || lower.includes('h3_max')
    const maxDur = isH3Max ? 30 : 15
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > maxDur) {
      throw new Error(`${m} requires an integer duration between 4 and ${maxDur} seconds (got ${params.duration}).`)
    }
    const minimaxRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '768P' : resUpper
    const allowedRes = isH3Max ? ['768P', '1080P', '2K', '4K'] : ['768P', '1080P', '2K']
    if (!allowedRes.includes(minimaxRes)) {
      const hint = !isH3Max && minimaxRes === '4K' ? ' (use MiniMax-H3-Max for 4K)' : ''
      throw new Error(`${m} supports ${allowedRes.join(', ')} resolution only${hint} (got ${params.resolution}).`)
    }
    for (const candidate of [...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`${m} requires public https:// reference video/audio URLs.`)
      }
    }
    if (!isH3Max && videos.length > 0) {
      throw new Error('MiniMax-H3 does not support reference video URLs (use MiniMax-H3-Max for reference video input).')
    }
    const metadata: Record<string, unknown> = { ratio: params.aspectRatio }
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: minimaxRes,
      ratio: params.aspectRatio,
      metadata,
    }
    if (img && !lastImg && refImgs.length === 0 && videos.length === 0 && audios.length === 0) {
      body.input_reference = img
    } else if (img || lastImg || refImgs.length > 0 || videos.length > 0 || audios.length > 0) {
      const content: Array<Record<string, unknown>> = []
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
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 45) {
      throw new Error(
        `HappyWan (${m}) requires an integer duration between 4 and 45 seconds (got ${params.duration}; auto/-1 is not supported).`,
      )
    }
    const hwRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '720P' : resUpper
    if (!['480P', '720P', '1080P'].includes(hwRes)) {
      throw new Error(`HappyWan (${m}) supports 480P, 720P, or 1080P resolution only (got ${params.resolution}).`)
    }
    if (lastImg && !img) {
      throw new Error(`HappyWan (${m}) requires Reference Image URL (first_frame) whenever Last Frame URL is provided.`)
    }
    for (const candidate of [img, lastImg, ...refImgs, ...videos, ...audios]) {
      if (candidate && !/^https:\/\//i.test(candidate)) {
        throw new Error(`HappyWan (${m}) requires public https:// media URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).`)
      }
    }
    const frameSet = new Set([img, lastImg].filter(Boolean))
    if (frameSet.size > 0) {
      if (videos.length > 0 || audios.length > 0) {
        throw new Error(`HappyWan (${m}) cannot mix first_frame/last_frame with reference video or audio URLs.`)
      }
      const extraRefs = refImgs.filter((u) => !frameSet.has(u))
      if (extraRefs.length > 0) {
        throw new Error(
          `HappyWan (${m}) cannot mix first_frame/last_frame with different Reference Image URLs. Use either first/last frames OR reference images.`,
        )
      }
    } else if (refImgs.length > 50) {
      throw new Error(`HappyWan (${m}) supports at most 50 reference images.`)
    }
    const body: Record<string, unknown> = {
      model: m,
      prompt: cleanPrompt,
      duration: dur,
      seconds: String(dur),
      resolution: hwRes,
      ratio: params.aspectRatio,
      audio: params.generateAudio !== false,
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
  const fallbackRes = !resRaw || resRaw.toLowerCase() === 'auto' ? '720P' : resUpper
  const body: Record<string, unknown> = {
    model: m,
    prompt: cleanPrompt,
    duration: params.duration,
    resolution: fallbackRes,
    ratio: params.aspectRatio,
  }
  if (img) body.images = [img]
  return body
}

export class ModelPop implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'ModelPop AI',
    name: 'modelPop',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["resource"] + ": " + $parameter["model"]}}',
    description:
      'Generate Videos (Meta Muse Video 2.0, Seedance 2.6 4K, Kling 4.5 Preview 45s 1080P, Magi-2, HappyWan / Wan 4, Seedance 2.5, Wan 3.0, MiniMax H3/H3-Max, Grok 1.5), Images (Midjourney V9/V8.2, GPT Image 2.6, NanoBanana 3/Pro), and LLM completions (Claude Fable 5.2, Opus/Sonnet 5.6, GPT-6.3 Astra) via ModelPop AI with Idempotency-Key & automatic $0 failed-task refunds.',
    defaults: { name: 'ModelPop AI' },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [{ name: 'modelPopApi', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Video Generation (/v1/videos)', value: 'video' },
          { name: 'Image Generation (/v1/images/generations)', value: 'image' },
          { name: 'Chat Completion (/v1/chat/completions)', value: 'chat' },
        ],
        default: 'video',
      },
      {
        displayName: 'Model',
        name: 'model',
        type: 'string',
        default: 'seedance-2.6',
        required: true,
        description:
          'Canonical ModelPop model ID (Video: muse-video-2, seedance-2.6, seedance-2.6-flash, kling-4.5-preview, magi-2, happywan, seedance-2.5-flash, seedance-2.5-cn, wan3.0-video, MiniMax-H3, MiniMax-H3-Max, grok-imagine-video-1.5; Image: midjourney-imagine-v9, midjourney-imagine-v8.2, gpt-image-2.6-flare, nano-banana-3, nano-banana-pro, nano-banana-2.1; Chat: claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6, gpt-6.3-astra, deepseek-v4.1-flash, gemini-4-argon — supports any live model on /api/pricing)',
      },
      {
        displayName: 'Prompt',
        name: 'prompt',
        type: 'string',
        typeOptions: { rows: 4 },
        default: '',
        required: true,
      },
      {
        displayName: 'Duration (Seconds)',
        name: 'duration',
        type: 'number',
        default: 5,
        displayOptions: { show: { resource: ['video'] } },
      },
      {
        displayName: 'Resolution',
        name: 'resolution',
        type: 'string',
        default: 'auto',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Resolution tier (auto picks model default: 720P for Meta Muse Video 2.0, 1080P for Kling 4.5 / Magi-2, 720p for Seedance 2.6, 768P for MiniMax-H3; explicit: 480p, 720p, 720P, 768P, 1080P, 2K, 4k)',
      },
      {
        displayName: 'Aspect Ratio',
        name: 'aspectRatio',
        type: 'string',
        default: '16:9',
        displayOptions: { show: { resource: ['video'] } },
      },
      {
        displayName: 'Reference Image URL (Optional I2V / Start Frame)',
        name: 'imageUrl',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
      },
      {
        displayName: 'Last Frame URL (Optional End Frame)',
        name: 'lastFrameUrl',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Public https:// end-frame URL for Meta Muse Video 2.0, Seedance 2.6, Kling 4.5 Preview, Magi-2, or HappyWan',
      },
      {
        displayName: 'Reference Image URLs (Optional Multi-Ref, Comma/Newline Separated)',
        name: 'referenceImages',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Public https:// reference image URLs for Meta Muse Video 2.0 (up to 20 at $0 extra)',
      },
      {
        displayName: 'Reference Video URLs (Optional Omni-Ref, Comma/Newline Separated)',
        name: 'videoUrls',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Public https:// reference videos for Meta Muse Video 2.0 (<=5, $0 extra), Seedance 2.6 (<=10), 2.6-Flash (<=5), Magi-2 (<=5), HappyWan, or MiniMax-H3-Max (billed per input second at output resolution rate)',
      },
      {
        displayName: 'Reference Audio URLs (Optional Omni-Ref, Comma/Newline Separated)',
        name: 'audioUrls',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Public https:// reference audios for Meta Muse Video 2.0 (<=5, $0 extra), Seedance 2.6 (<=10), 2.6-Flash (<=5), or Magi-2 (<=5)',
      },
      {
        displayName: 'Generate Native Audio',
        name: 'generateAudio',
        type: 'boolean',
        default: true,
        displayOptions: { show: { resource: ['video'] } },
        description: 'Enable/disable synchronized native audio where toggleable (e.g. Meta Muse Video 2.0, Magi-2, HappyWan)',
      },
      {
        displayName: 'Wait For Video Completion',
        name: 'waitForCompletion',
        type: 'boolean',
        default: true,
        displayOptions: { show: { resource: ['video'] } },
        description: 'Auto-polls up to 21 min for Meta Muse Video 2.0 / Seedance 2.6 / Kling 4.5 async queues (10 min for fast models)',
      },
      {
        displayName: 'Image Size',
        name: 'size',
        type: 'string',
        default: '1024x1024',
        displayOptions: { show: { resource: ['image'] } },
      },
      {
        displayName: 'System Prompt (Optional)',
        name: 'systemPrompt',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['chat'] } },
      },
    ],
  }

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData()
    const creds = await this.getCredentials('modelPopApi')
    const baseUrl = normalizeBaseUrl(String(creds.baseUrl || 'https://modelpop.dev/v1'))
    const returnData: INodeExecutionData[] = []

    for (let i = 0; i < items.length; i++) {
      const resource = this.getNodeParameter('resource', i) as string
      const model = this.getNodeParameter('model', i) as string
      const prompt = this.getNodeParameter('prompt', i) as string

      if (resource === 'video') {
        const duration = this.getNodeParameter('duration', i) as number
        const resolution = this.getNodeParameter('resolution', i) as string
        const aspectRatio = this.getNodeParameter('aspectRatio', i) as string
        const imageUrl = this.getNodeParameter('imageUrl', i, '') as string
        const lastFrameUrl = this.getNodeParameter('lastFrameUrl', i, '') as string
        const referenceImages = this.getNodeParameter('referenceImages', i, '') as string
        const videoUrls = this.getNodeParameter('videoUrls', i, '') as string
        const audioUrls = this.getNodeParameter('audioUrls', i, '') as string
        const generateAudio = this.getNodeParameter('generateAudio', i, true) as boolean
        const waitForCompletion = this.getNodeParameter('waitForCompletion', i) as boolean

        const idempotencyKey = makeIdempotencyKey('n8n-vid')
        const submitted = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
          method: 'POST',
          url: `${baseUrl}/videos`,
          headers: { 'Idempotency-Key': idempotencyKey },
          body: buildUnifiedVideoBody({
            model,
            prompt,
            duration,
            resolution,
            aspectRatio,
            imageUrl,
            lastFrameUrl,
            referenceImages,
            videoUrls,
            audioUrls,
            generateAudio,
          }),
          json: true,
        })

        let finalResult = submitted
        const taskId = submitted?.id || submitted?.task_id
        if (waitForCompletion && taskId) {
          const { intervalMs, maxAttempts } = getVideoPollingConfig(model)
          let finished = false
          let transientErrors = 0
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, intervalMs))
            try {
              const polled = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
                method: 'GET',
                url: `${baseUrl}/videos/${encodeURIComponent(String(taskId))}`,
                json: true,
              })
              transientErrors = 0
              finalResult = polled
              const st = String(polled?.status || polled?.state || '').toLowerCase()
              if (
                ['completed', 'succeeded', 'success', 'done', 'failed', 'fail', 'failure', 'error', 'expired', 'cancelled', 'canceled'].includes(st)
              ) {
                finished = true
                break
              }
            } catch (err) {
              transientErrors += 1
              if (transientErrors >= 10) {
                throw err
              }
            }
          }
          if (!finished) {
            throw new Error(
              `Timed out after ${Math.round((intervalMs * maxAttempts) / 1000)}s waiting for ModelPop video task ${taskId} (${model}). Query GET ${baseUrl}/videos/${encodeURIComponent(String(taskId))} to check final status.`,
            )
          }
        }
        returnData.push({ json: finalResult })
      } else if (resource === 'image') {
        const size = this.getNodeParameter('size', i) as string
        const res = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
          method: 'POST',
          url: `${baseUrl}/images/generations`,
          headers: { 'Idempotency-Key': makeIdempotencyKey('n8n-img') },
          body: { model, prompt, size, n: 1 },
          json: true,
        })
        returnData.push({ json: res })
      } else {
        const systemPrompt = this.getNodeParameter('systemPrompt', i) as string
        const messages: Array<{ role: string; content: string }> = []
        if (systemPrompt.trim()) messages.push({ role: 'system', content: systemPrompt.trim() })
        messages.push({ role: 'user', content: prompt })
        const res = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
          method: 'POST',
          url: `${baseUrl}/chat/completions`,
          body: { model, messages },
          json: true,
        })
        returnData.push({ json: res })
      }
    }

    return [returnData]
  }
}
