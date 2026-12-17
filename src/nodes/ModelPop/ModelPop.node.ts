import type {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow'

function normalizeBaseUrl(rawUrl = 'https://modelpop.dev/v1'): string {
  const trimmed = String(rawUrl || 'https://modelpop.dev/v1').trim().replace(/\/+$/, '')
  return trimmed.endsWith('/v1') ? trimmed : `${trimmed}/v1`
}

function buildUnifiedVideoBody(params: {
  model: string
  prompt: string
  duration: number
  resolution: string
  aspectRatio: string
  imageUrl?: string
}): Record<string, unknown> {
  const m = params.model.trim()
  const lower = m.toLowerCase()
  const resLower = params.resolution.trim().toLowerCase()
  const resUpper = resLower.toUpperCase()
  const img = (params.imageUrl || '').trim()

  if (lower === 'magi-2' || lower.startsWith('magi-')) {
    const dur = Number(params.duration)
    if (!Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error(
        `Sand AI Magi-2 (${m}) requires an integer duration between 4 and 30 seconds (got ${params.duration}; fractional durations and duration=-1 are not supported).`,
      )
    }
    if (img && !/^https:\/\//i.test(img)) {
      throw new Error('Sand AI Magi-2 requires public https:// image URLs (inline base64 data URIs and non-HTTPS URLs are not accepted).')
    }
    const body: Record<string, unknown> = {
      model: m,
      prompt: params.prompt,
      duration: dur,
      seconds: String(dur),
      resolution: '1080P',
      ratio: params.aspectRatio && params.aspectRatio !== 'auto' && params.aspectRatio !== 'adaptive' ? params.aspectRatio : '16:9',
      generate_audio: true,
    }
    if (img) body.images = [{ url: img, role: 'first_frame' }]
    return body
  }
  if (lower.startsWith('seedance-')) {
    const ratio = img && (!params.aspectRatio || params.aspectRatio === 'auto') ? 'adaptive' : params.aspectRatio
    const metadata: Record<string, unknown> = { resolution: resLower, ratio }
    const body: Record<string, unknown> = {
      model: m,
      prompt: params.prompt,
      seconds: String(params.duration),
      metadata,
    }
    if (img) {
      body.input_reference = img
      metadata.content = [{ type: 'image_url', image_url: { url: img }, role: 'first_frame' }]
    }
    return body
  }
  if (lower.startsWith('grok-imagine-video')) {
    const body: Record<string, unknown> = {
      model: m,
      prompt: params.prompt,
      duration: params.duration,
      resolution: resLower,
      aspect_ratio: params.aspectRatio,
    }
    if (img) body.image = img
    return body
  }
  if (lower.startsWith('minimax-h3')) {
    const body: Record<string, unknown> = {
      model: m,
      prompt: params.prompt,
      duration: params.duration,
      resolution: resUpper,
      ratio: params.aspectRatio,
      metadata: { ratio: params.aspectRatio },
    }
    if (img) body.input_reference = img
    return body
  }
  if (lower === 'happywan') {
    const body: Record<string, unknown> = {
      model: m,
      prompt: params.prompt,
      duration: params.duration,
      resolution: resUpper,
      ratio: params.aspectRatio,
    }
    if (img) body.first_frame = img
    return body
  }
  const body: Record<string, unknown> = {
    model: m,
    prompt: params.prompt,
    duration: params.duration,
    resolution: resUpper,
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
      'Generate Videos (Magi-2, HappyWan / Wan 4, Seedance 2.5, Wan 3.0, MiniMax H3, Grok 1.5), Images (GPT Image 2.6, NanoBanana 3/Pro, Midjourney V8.2), and LLM completions via ModelPop AI with automatic $0 failed-task refunds.',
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
        default: 'seedance-2.5',
        required: true,
        description:
          'Canonical ModelPop model ID (Video: magi-2, happywan, seedance-2.5-flash, seedance-2.5-cn, wan3.0-video, MiniMax-H3, grok-imagine-video-1.5; Image: gpt-image-2.6-flare, nano-banana-3, nano-banana-pro, nano-banana-2.1, midjourney-imagine-v8.2; Chat: gpt-6.3-astra, claude-sonnet-5-5, deepseek-v4.1-flash, gemini-4-argon — supports any live model on /api/pricing)',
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
        default: '720p',
        displayOptions: { show: { resource: ['video'] } },
        description: 'Resolution tier (e.g. 480p, 720p, 768P, 1080P, 2K)',
      },
      {
        displayName: 'Aspect Ratio',
        name: 'aspectRatio',
        type: 'string',
        default: '16:9',
        displayOptions: { show: { resource: ['video'] } },
      },
      {
        displayName: 'Reference Image URL (Optional I2V)',
        name: 'imageUrl',
        type: 'string',
        default: '',
        displayOptions: { show: { resource: ['video'] } },
      },
      {
        displayName: 'Wait For Video Completion',
        name: 'waitForCompletion',
        type: 'boolean',
        default: true,
        displayOptions: { show: { resource: ['video'] } },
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
        const imageUrl = this.getNodeParameter('imageUrl', i) as string
        const waitForCompletion = this.getNodeParameter('waitForCompletion', i) as boolean

        const submitted = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
          method: 'POST',
          url: `${baseUrl}/videos`,
          body: buildUnifiedVideoBody({ model, prompt, duration, resolution, aspectRatio, imageUrl }),
          json: true,
        })

        let finalResult = submitted
        const taskId = submitted?.id || submitted?.task_id
        if (waitForCompletion && taskId) {
          for (let attempt = 0; attempt < 90; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 4000))
            const polled = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
              method: 'GET',
              url: `${baseUrl}/videos/${encodeURIComponent(String(taskId))}`,
              json: true,
            })
            finalResult = polled
            const st = String(polled?.status || '').toLowerCase()
            if (['completed', 'succeeded', 'success', 'done', 'failed', 'fail', 'failure', 'error', 'expired', 'cancelled', 'canceled'].includes(st)) {
              break
            }
          }
        }
        returnData.push({ json: finalResult })
      } else if (resource === 'image') {
        const size = this.getNodeParameter('size', i) as string
        const res = await this.helpers.httpRequestWithAuthentication.call(this, 'modelPopApi', {
          method: 'POST',
          url: `${baseUrl}/images/generations`,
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
