import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeBaseUrl,
  buildUnifiedVideoPayload,
  buildImagePayload,
  buildImageRequest,
  buildChatPayload,
  getVideoPollingConfig,
} from '../src/payloads.mjs'

test('normalizeBaseUrl appends /v1 cleanly', () => {
  assert.equal(normalizeBaseUrl('https://modelpop.dev'), 'https://modelpop.dev/v1')
  assert.equal(normalizeBaseUrl('https://modelpop.dev/v1/'), 'https://modelpop.dev/v1')
})

test('seedance-2.5 uses seconds + metadata.{resolution,ratio} without duplicating input_reference + metadata.content', () => {
  const single = buildUnifiedVideoPayload({
    model: 'seedance-2.5',
    prompt: 'Ocean waves at sunrise',
    duration: 5,
    resolution: '720P',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/frame.png',
  })
  assert.equal(single.duration, 5)
  assert.equal(single.seconds, '5')
  assert.equal(single.resolution, '720p')
  assert.equal(single.input_reference, 'https://example.com/frame.png')
  assert.deepEqual(single.images, ['https://example.com/frame.png'])
  assert.deepEqual(single.metadata, { resolution: '720p', ratio: '16:9' })

  const multiRef = buildUnifiedVideoPayload({
    model: 'seedance-2.5-cn',
    prompt: 'Character walk',
    duration: 6,
    resolution: '1080p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/f1.png',
    referenceImages: 'https://example.com/f2.png',
  })
  assert.equal(multiRef.input_reference, undefined)
  assert.deepEqual(multiRef.images, ['https://example.com/f1.png', 'https://example.com/f2.png'])
  assert.equal(multiRef.metadata.content, undefined)

  const twoFrame = buildUnifiedVideoPayload({
    model: 'seedance-2.5-flash',
    prompt: 'Morph transition',
    duration: -1,
    resolution: '720p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.png',
    lastFrameUrl: 'https://example.com/end.png',
  })
  assert.equal(twoFrame.input_reference, undefined)
  assert.equal(twoFrame.images, undefined)
  assert.deepEqual(twoFrame.metadata.content, [
    { type: 'image_url', image_url: { url: 'https://example.com/start.png' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'https://example.com/end.png' }, role: 'last_frame' },
  ])

  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.5', prompt: 'x', duration: 3 }), /4 and 30/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.0', prompt: 'x', duration: 16 }), /4 and 15/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.5', prompt: 'x', duration: 5, lastFrameUrl: 'https://example.com/e.png' }), /first_frame/)
})

test('grok-imagine-video-1.5 uses aspect_ratio, lowercase resolution, and image for I2V', () => {
  const body = buildUnifiedVideoPayload({
    model: 'grok-imagine-video-1.5',
    prompt: 'Cyberpunk city flythrough',
    duration: 6,
    resolution: '720P',
    aspectRatio: '9:16',
    imageUrl: 'https://example.com/start.png',
  })
  assert.equal(body.resolution, '720p')
  assert.equal(body.aspect_ratio, '9:16')
  assert.equal(body.image, 'https://example.com/start.png')
  assert.equal(body.ratio, undefined)
})

test('MiniMax-H3 & H3-Max enforce 4-15s/4-30s, 4K & ref-video H3-Max-only, and metadata.content without input_reference', () => {
  const body = buildUnifiedVideoPayload({
    model: 'MiniMax-H3',
    prompt: 'Product reveal shot',
    duration: 6,
    resolution: '2k',
    aspectRatio: '16:9',
  })
  assert.equal(body.resolution, '2K')
  assert.equal(body.ratio, '16:9')
  assert.deepEqual(body.metadata, { ratio: '16:9' })

  const h3Max = buildUnifiedVideoPayload({
    model: 'MiniMax-H3-Max',
    prompt: '4K motion transfer',
    duration: 20,
    resolution: '4K',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.png',
    videoUrls: 'https://example.com/ref.mp4',
  })
  assert.equal(h3Max.resolution, '4K')
  assert.equal(h3Max.input_reference, undefined)
  assert.deepEqual(h3Max.metadata.content, [
    { type: 'image_url', image_url: { url: 'https://example.com/start.png' }, role: 'first_frame' },
    { type: 'video_url', video_url: { url: 'https://example.com/ref.mp4' } },
  ])

  assert.throws(() => buildUnifiedVideoPayload({ model: 'MiniMax-H3', prompt: 'x', duration: 6, resolution: '4K' }), /MiniMax-H3-Max/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'MiniMax-H3', prompt: 'x', duration: 3 }), /4 and 15/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'MiniMax-H3', prompt: 'x', duration: 16 }), /4 and 15/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'MiniMax-H3', prompt: 'x', duration: 6, videoUrls: 'https://example.com/v.mp4' }), /MiniMax-H3-Max/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'MiniMax-H3-Max', prompt: 'x', duration: 31 }), /4 and 30/)
})

test('happywan (Alibaba Wan 4) enforces 4-45s int, 480P/720P/1080P, https://, and no frame+different-ref mixing', () => {
  const body = buildUnifiedVideoPayload({
    model: 'happywan',
    prompt: 'Sunrise mist drifting across terraced valleys',
    duration: 10,
    resolution: '720p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.jpg',
    referenceImages: 'https://example.com/start.jpg',
  })
  assert.equal(body.model, 'happywan')
  assert.equal(body.duration, 10)
  assert.equal(body.seconds, '10')
  assert.equal(body.resolution, '720P')
  assert.equal(body.ratio, '16:9')
  assert.equal(body.audio, true)
  assert.equal(body.output_format, 'mp4')
  assert.equal(body.first_frame, 'https://example.com/start.jpg')
  assert.equal(body.reference_images, undefined)
  assert.equal(body.images, undefined)

  const refMode = buildUnifiedVideoPayload({
    model: 'happywan',
    prompt: 'Multi-ref crowd shot',
    duration: 4,
    resolution: '480p',
    referenceImages: 'https://example.com/r1.jpg, https://example.com/r2.jpg',
    videoUrls: 'https://example.com/v1.mp4',
  })
  assert.deepEqual(refMode.reference_images, ['https://example.com/r1.jpg', 'https://example.com/r2.jpg'])
  assert.deepEqual(refMode.videos, ['https://example.com/v1.mp4'])

  for (const badDur of [-1, 0, 2, 3, 46, 5.5, true]) {
    assert.throws(() => buildUnifiedVideoPayload({ model: 'happywan', prompt: 'x', duration: badDur }), /4 and 45/)
  }
  assert.throws(() => buildUnifiedVideoPayload({ model: 'happywan', prompt: 'x', duration: 5, resolution: '4K' }), /480P, 720P, or 1080P/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'happywan', prompt: 'x', duration: 5, lastFrameUrl: 'https://example.com/end.jpg' }), /first_frame/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'happywan', prompt: 'x', duration: 5, imageUrl: 'http://example.com/s.jpg' }), /https:\/\//)
  assert.throws(
    () =>
      buildUnifiedVideoPayload({
        model: 'happywan',
        prompt: 'x',
        duration: 5,
        imageUrl: 'https://example.com/start.jpg',
        referenceImages: 'https://example.com/other.jpg',
      }),
    /cannot mix/
  )
  assert.throws(
    () =>
      buildUnifiedVideoPayload({
        model: 'happywan',
        prompt: 'x',
        duration: 5,
        imageUrl: 'https://example.com/start.jpg',
        videoUrls: 'https://example.com/v.mp4',
      }),
    /cannot mix/
  )
})

test('magi-2 (Sand AI) uses 1080P, integer 4-30s, generate_audio, and {url, role} images', () => {
  const body = buildUnifiedVideoPayload({
    model: 'magi-2',
    prompt: 'Rainy Tokyo neon street chef',
    duration: 6,
    resolution: '720p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.jpg',
  })
  assert.equal(body.model, 'magi-2')
  assert.equal(body.duration, 6)
  assert.equal(body.seconds, '6')
  assert.equal(body.resolution, '1080P')
  assert.equal(body.ratio, '16:9')
  assert.equal(body.generate_audio, true)
  assert.deepEqual(body.images, [{ url: 'https://example.com/start.jpg', role: 'first_frame' }])

  assert.throws(() => buildUnifiedVideoPayload({ model: 'magi-2', prompt: 'x', duration: -1 }), /4 and 30/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'magi-2', prompt: 'x', duration: 5.5 }), /integer duration/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'magi-2', prompt: 'x', duration: 6, imageUrl: 'DATA:image/png;base64,AAA' }), /https:\/\//)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'magi-2', prompt: 'x', duration: 6, imageUrl: 'http://example.com/start.jpg' }), /https:\/\//)
})

test('seedance-2.6 and 2.6-flash contracts, Omni-Ref videos/audios, polling config & guards', () => {
  assert.deepEqual(getVideoPollingConfig('seedance-2.6'), { intervalMs: 10000, maxAttempts: 126 })
  assert.deepEqual(getVideoPollingConfig('kling-4.5-preview'), { intervalMs: 10000, maxAttempts: 126 })
  assert.deepEqual(getVideoPollingConfig('seedance-2.5'), { intervalMs: 4000, maxAttempts: 150 })

  const body4k = buildUnifiedVideoPayload({
    model: 'seedance-2.6',
    prompt: 'Glass greenhouse at dawn @Video1',
    duration: 6,
    resolution: '4K',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/char.png',
    videoUrls: 'https://example.com/v1.mp4\nhttps://example.com/v1.mp4',
    audioUrls: 'https://example.com/a1.mp3',
  })
  assert.equal(body4k.resolution, '4k')
  assert.equal(body4k.duration, 6)
  assert.equal(body4k.seconds, '6')
  assert.deepEqual(body4k.images, ['https://example.com/char.png'])
  assert.deepEqual(body4k.videos, ['https://example.com/v1.mp4'])
  assert.deepEqual(body4k.audios, ['https://example.com/a1.mp3'])
  assert.equal(body4k.metadata, undefined)

  const frames = buildUnifiedVideoPayload({
    model: 'seedance-2.6-flash',
    prompt: 'Smooth dusk transition',
    duration: 5,
    resolution: '1080P',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.png',
    lastFrameUrl: 'https://example.com/end.png',
  })
  assert.equal(frames.first_frame, 'https://example.com/start.png')
  assert.equal(frames.last_frame, 'https://example.com/end.png')
  assert.equal(frames.images, undefined)

  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.6-flash', prompt: 'x', duration: 5, resolution: '4k' }), /720p\/1080p/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.6', prompt: 'x', duration: -1 }), /4 and 30/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'seedance-2.6', prompt: 'x', duration: 5, lastFrameUrl: 'https://example.com/e.png' }), /first_frame/)
  assert.throws(
    () =>
      buildUnifiedVideoPayload({
        model: 'seedance-2.6',
        prompt: 'x',
        duration: 5,
        imageUrl: 'https://example.com/s.png',
        lastFrameUrl: 'https://example.com/e.png',
        videoUrls: 'https://example.com/v.mp4',
      }),
    /mixing/
  )
})

test('kling-4.5-preview contracts, 4-45s 1080P & pre-flight guards', () => {
  const body = buildUnifiedVideoPayload({
    model: 'kling-4.5-preview',
    prompt: '45s continuous steadicam take',
    duration: 45,
    resolution: 'auto',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.png',
    lastFrameUrl: 'https://example.com/end.png',
  })
  assert.equal(body.resolution, '1080P')
  assert.equal(body.duration, 45)
  assert.equal(body.start_image_url, 'https://example.com/start.png')
  assert.equal(body.end_image_url, 'https://example.com/end.png')

  assert.throws(() => buildUnifiedVideoPayload({ model: 'kling-4.5-preview', prompt: 'x', duration: 5, resolution: '720p' }), /1080P/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'kling-4.5-preview', prompt: 'x', duration: 46 }), /4 and 45/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'kling-4.5-preview', prompt: 'a'.repeat(2501), duration: 5 }), /2500/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'kling-4.5-preview', prompt: 'x', duration: 5, videoUrls: 'https://example.com/v.mp4' }), /not supported/)
})

test('wan3.0-video uses uppercase resolution and images array', () => {
  const body = buildUnifiedVideoPayload({
    model: 'wan3.0-video',
    prompt: 'Studio lighting turnaround',
    duration: 5,
    resolution: '720p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/product.jpg',
  })
  assert.equal(body.resolution, '720P')
  assert.deepEqual(body.images, ['https://example.com/product.jpg'])
})

test('image and chat payload builders preserve canonical model IDs and enforce f4017bb7 Midjourney guards', () => {
  const img = buildImagePayload({ model: 'gpt-image-2.6-flare', prompt: 'Minimal icon', size: '1024x1024', n: 2 })
  assert.equal(img.model, 'gpt-image-2.6-flare')
  assert.equal(img.n, 2)

  // Midjourney V9: 16:9 2K (2752x1536) allowed + appends --hd, up to 4 refs, rejects 4K / >=3200px / 1K+2K & size2K+--hd=false conflicts
  const mjV9 = buildImageRequest({
    model: 'midjourney-imagine-v9',
    prompt: 'Alpine pavilion --4k=false',
    size: '2752x1536',
    aspectRatio: '16:9',
    referenceImages: 'https://example.com/1.png\nhttps://example.com/2.png',
    n: 4,
  })
  assert.equal(mjV9.endpoint, '/v1/images/generations')
  assert.equal(mjV9.isAsyncMj, false)
  assert.match(mjV9.body.prompt, /--ar 16:9/)
  assert.match(mjV9.body.prompt, /--hd$/)
  assert.deepEqual(mjV9.body.images, ['https://example.com/1.png', 'https://example.com/2.png'])

  const mjV7Refs = buildImageRequest({
    model: 'midjourney-imagine-v7',
    prompt: 'Studio',
    referenceImages: 'https://example.com/1.png, https://example.com/2.png',
    n: 4,
  })
  assert.deepEqual(mjV7Refs.body.images, ['https://example.com/1.png', 'https://example.com/2.png'])

  const mjAsync = buildImageRequest({ model: 'midjourney-imagine', prompt: 'Studio', aspectRatio: '16:9' })
  assert.equal(mjAsync.endpoint, '/generations')
  assert.equal(mjAsync.isAsyncMj, true)
  assert.equal(mjAsync.body.n, 1)

  // Non-square explicit size without aspectRatio auto-infers --ar 16:9 on Midjourney
  const mjV9InferAr = buildImageRequest({
    model: 'midjourney-imagine-v9',
    prompt: 'Alpine pavilion',
    size: '2752x1536',
    n: 4,
  })
  assert.equal(mjV9InferAr.body.prompt, 'Alpine pavilion --ar 16:9 --hd')

  // Non-MJ / non-Seedream /v1/images/edits flags useMultipart=true and keeps refs out of scalar body
  const nbEdit = buildImageRequest({
    model: 'nano-banana-3',
    prompt: 'Add morning fog',
    resolution: '4K',
    referenceImages: 'https://example.com/r1.png, data:image/jpeg;base64,/9j/4AAQ\nhttps://example.com/r2.png',
    n: 1,
  })
  assert.equal(nbEdit.endpoint, '/v1/images/edits')
  assert.equal(nbEdit.useMultipart, true)
  assert.deepEqual(nbEdit.referenceImages, ['https://example.com/r1.png', 'data:image/jpeg;base64,/9j/4AAQ', 'https://example.com/r2.png'])
  assert.equal(nbEdit.body.image, undefined)
  assert.equal(nbEdit.body.images, undefined)
  assert.equal(nbEdit.body.imageSize, '4K')
  assert.equal(nbEdit.body.quality, '4K')

  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v9', prompt: 'x', size: '3200x1800' }), /3200/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v9', prompt: 'x --4k=false --4k' }), /4K/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v8.2', prompt: 'x', resolution: '4K' }), /4K/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v8.2', prompt: 'x --4k' }), /4K/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v8.2', prompt: 'x', size: '3200x1800' }), /3200/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v9', prompt: 'x --hd', resolution: '1K' }), /conflicting resolution \(1K\)/i)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v9', prompt: 'x --hd=false', size: '2752x1536' }), /conflicting resolution\/size \(2K\)/i)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v8.2', prompt: 'x', n: 2 }), /n=1 \/ n=4/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine-v7', prompt: 'x', resolution: '2K' }), /--hd/)
  assert.throws(() => buildImageRequest({ model: 'midjourney-imagine', prompt: 'x', referenceImages: 'https://example.com/1.png' }), /does not support reference/i)

  const chat = buildChatPayload({ model: 'claude-sonnet-5', systemPrompt: 'Be concise', prompt: 'Hello' })
  assert.equal(chat.messages.length, 2)
  assert.equal(chat.messages[0].role, 'system')
})

test('muse-video-2 enforces 720P, 4-30s int, no 9:21, FLF audio lock, https:// media, 20 ref images & 21m polling', () => {
  const pollCfg = getVideoPollingConfig('muse-video-2')
  assert.equal(pollCfg.maxAttempts, 126)

  const body = buildUnifiedVideoPayload({
    model: 'muse-video-2',
    prompt: 'Coastal sunrise tracking shot',
    duration: 8,
    resolution: 'auto',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.png',
    lastFrameUrl: 'https://example.com/end.png',
    referenceImages: 'https://example.com/r1.png, https://example.com/r2.png',
    videoUrls: 'https://example.com/ref.mp4',
    audioUrls: 'https://example.com/bgm.mp3',
    generateAudio: false,
  })
  assert.deepEqual(body, {
    model: 'muse-video-2',
    prompt: 'Coastal sunrise tracking shot',
    duration: 8,
    seconds: '8',
    resolution: '720P',
    generate_audio: true,
    aspect_ratio: '16:9',
    first_frame: 'https://example.com/start.png',
    last_frame: 'https://example.com/end.png',
    images: ['https://example.com/r1.png', 'https://example.com/r2.png'],
    videos: ['https://example.com/ref.mp4'],
    audios: ['https://example.com/bgm.mp3'],
  })

  const silentT2v = buildUnifiedVideoPayload({
    model: 'muse-video-2',
    prompt: 'Silent ocean aerial',
    duration: 5,
    aspectRatio: '21:9',
    generateAudio: false,
  })
  assert.equal(silentT2v.generate_audio, false)
  assert.equal(silentT2v.aspect_ratio, '21:9')

  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: -1 }), /4 and 30/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, resolution: '1080P' }), /720P/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, aspectRatio: '9:21' }), /9:21/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, lastFrameUrl: 'https://example.com/e.png' }), /first_frame/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, videoUrls: 'http://example.com/v.mp4' }), /https:\/\//)
  assert.throws(
    () => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, referenceImages: Array.from({ length: 21 }, (_, i) => `https://example.com/${i}.png`).join(',') }),
    /20 reference images/
  )
})
