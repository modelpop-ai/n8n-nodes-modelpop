import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeBaseUrl,
  buildUnifiedVideoPayload,
  buildImagePayload,
  buildChatPayload,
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
