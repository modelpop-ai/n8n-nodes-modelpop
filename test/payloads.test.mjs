import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeBaseUrl,
  buildUnifiedVideoPayload,
  buildImagePayload,
  buildChatPayload,
  getVideoPollingConfig,
} from '../src/payloads.mjs'

test('normalizeBaseUrl appends /v1 cleanly', () => {
  assert.equal(normalizeBaseUrl('https://modelpop.dev'), 'https://modelpop.dev/v1')
  assert.equal(normalizeBaseUrl('https://modelpop.dev/v1/'), 'https://modelpop.dev/v1')
})

test('seedance-2.5 uses seconds + metadata.{resolution,ratio,content} + input_reference', () => {
  const body = buildUnifiedVideoPayload({
    model: 'seedance-2.5',
    prompt: 'Ocean waves at sunrise',
    duration: 5,
    resolution: '720P',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/frame.png',
  })
  assert.equal(body.seconds, '5')
  assert.deepEqual(body.metadata, {
    resolution: '720p',
    ratio: '16:9',
    content: [{ type: 'image_url', image_url: { url: 'https://example.com/frame.png' }, role: 'first_frame' }],
  })
  assert.equal(body.input_reference, 'https://example.com/frame.png')
  assert.equal(body.resolution, undefined)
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

test('MiniMax-H3 uses uppercase resolution, ratio, and metadata.ratio', () => {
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
})

test('happywan (Alibaba Wan 4) uses uppercase resolution, ratio, and first_frame', () => {
  const body = buildUnifiedVideoPayload({
    model: 'happywan',
    prompt: 'Sunrise mist drifting across terraced valleys',
    duration: 10,
    resolution: '720p',
    aspectRatio: '16:9',
    imageUrl: 'https://example.com/start.jpg',
  })
  assert.equal(body.model, 'happywan')
  assert.equal(body.duration, 10)
  assert.equal(body.resolution, '720P')
  assert.equal(body.ratio, '16:9')
  assert.equal(body.first_frame, 'https://example.com/start.jpg')
  assert.equal(body.images, undefined)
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

test('image and chat payload builders preserve canonical model IDs', () => {
  const img = buildImagePayload({ model: 'gpt-image-2.6-flare', prompt: 'Minimal icon', size: '1024x1024', n: 2 })
  assert.equal(img.model, 'gpt-image-2.6-flare')
  assert.equal(img.n, 2)

  const chat = buildChatPayload({ model: 'claude-sonnet-5', systemPrompt: 'Be concise', prompt: 'Hello' })
  assert.equal(chat.messages.length, 2)
  assert.equal(chat.messages[0].role, 'system')
})

test('muse-video-2 enforces 720P, 4-30s int, https:// media, first/last frame, 20 ref images, videos/audios, toggleable audio & 21m polling', () => {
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
    generate_audio: false,
    aspect_ratio: '16:9',
    first_frame: 'https://example.com/start.png',
    last_frame: 'https://example.com/end.png',
    images: ['https://example.com/r1.png', 'https://example.com/r2.png'],
    videos: ['https://example.com/ref.mp4'],
    audios: ['https://example.com/bgm.mp3'],
  })

  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: -1 }), /4 and 30/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, resolution: '1080P' }), /720P/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, lastFrameUrl: 'https://example.com/e.png' }), /first_frame/)
  assert.throws(() => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, videoUrls: 'http://example.com/v.mp4' }), /https:\/\//)
  assert.throws(
    () => buildUnifiedVideoPayload({ model: 'muse-video-2', prompt: 'x', duration: 5, referenceImages: Array.from({ length: 21 }, (_, i) => `https://example.com/${i}.png`).join(',') }),
    /20 reference images/
  )
})
