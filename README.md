# n8n-nodes-modelpop

[![npm version](https://img.shields.io/npm/v/n8n-nodes-modelpop.svg)](https://www.npmjs.com/package/n8n-nodes-modelpop)

Official **n8n** community node for **[ModelPop AI (ModelPopAI)](https://modelpop.dev/)** — unified multimodal AI API gateway for frontier **Video, Image, and LLM** models with transparent pay-as-you-go USD billing ($0 monthly fee), native **`Idempotency-Key`** 24h retry protection on media POSTs, and automatic **$0 refunds on failed media tasks**.

## Supported Resources & Canonical Models

- **Video Generation (`POST /v1/videos` + auto-polling + `Idempotency-Key`):**
  - `muse-video-2` (Meta Muse Video 2.0 — native `720P`, `4–30s`, toggleable native audio via `generateAudio` — locked `true` on first+last frame — up to **20 reference images / 5 videos / 5 audios at `$0` extra surcharge**, flat **`$0.032/s`** `-60%` vs Meta official / `-20%` vs fal.ai; 2-tier redundancy async queue `~2–6 min` with automatic 21-min poll budget)
  - `seedance-2.6` (ByteDance flagship native 4K `$0.719/s` `-29%`, `720p $0.189/s`, `1080p $0.429/s`, `4–30s`, 3-tier redundancy, full Omni-Reference `videos`/`audios`; automatic 21-min poll budget) & `seedance-2.6-flash` (`$0.119/$0.269/s`)
  - `kling-4.5-preview` (Kling AI native `1080P`, `4–45s` continuous takes + stereo audio, `$0.149/s` `-24%–39%`, 2-tier redundancy; automatic 21-min poll budget)
  - `magi-2` (Sand AI — native 1080P audio-video, `4–30s`, up to 10 images / 5 videos / 5 audios, `$0.072/s`)
  - `happywan` (Alibaba Wan 4 — `4–45s` integer clips, native audio `$0` extra, up to 50 ref images / 70 total ref assets, `$0.056/s` at 720P; reference/edit input video seconds billed at output rate)
  - `seedance-2.5` / `seedance-2.5-cn` / `seedance-2.5-flash` / `seedance-2.0`
  - `wan3.0-video` / `wan3.0-video-prime`
  - `MiniMax-H3` (`$0.037/s` 768P · `$0.049/s` 1080P · `$0.061/s` 2K, `4–15s`, up to 9 free ref images, no ref video) / `MiniMax-H3-Max` (`$0.076–$0.144/s` `768P–4K`, `4–30s`, reference video billed per input second at output resolution rate)
  - `grok-imagine-video-1.5`
  - *Dynamic string model ID — any newly launched ModelPop video model works Day-1 without waiting for a package update.*
- **Image Generation (`POST /v1/images/generations`, multipart `/v1/images/edits` & async `/generations` + auto-polling):**
  - Supports optional `imageResolution` (`1K`/`1.5K`/`2K`/`4K`), `imageAspectRatio` (or auto-inferred `--ar` from non-square `size`), `imageReferenceUrls` (up to 4 refs on Midjourney V9/V8.2/V7; up to 14 on Nano Banana / GPT Image uploaded automatically via RFC 7578 `multipart/form-data` with zero auth leak to third-party image hosts), and automatic polling on async `midjourney-imagine` 4-image grids
  - `gpt-image-2.6-flare` (`$0.011` 1K/2K · `$0.015` 4K) / `gpt-image-2.6-sunburst` (`$0.012` / `$0.016`)
  - `nano-banana-2.1` (`$0.018` 1K/2K · `$0.022` 4K) / `nano-banana-pro` (`$0.024` 1K · `$0.027` 2K · `$0.0295` 4K)
  - `nano-banana-3` (`$0.019` 1K/2K · `$0.024` 4K, transparency & 14-ref edits)
  - `midjourney-imagine-v9` (4 pre-split PNGs/call: `$0.049/img × 4 = $0.196` 1K · `$0.075/img × 4 = $0.300` 2K `--hd`, `--thinking` `$0` extra) / `midjourney-imagine-v8.2` / `midjourney-imagine-v7` / `midjourney-imagine` (`$0.045/grid`, No Discord required)
  - `Seedream5.5` / `Seedream5.0pro`
- **Chat Completions (`POST /v1/chat/completions`):**
  - `claude-fable-5-2` (`$2.48/$12.40` per 1M, `-69%`), `claude-opus-5-6` (`$1.25/$6.25`, `-69%`), `claude-sonnet-5-6` (`$0.62/$3.10`, `-69%`), `gpt-6.3-astra` (`$1.80/$9.00/$0.09` per 1M, `-77.5%`), `claude-opus-5-5`, `claude-sonnet-5-5`, `deepseek-v4.1-flash`, `gemini-4-argon`, `grok-4.7`

All video model parameter schemas (`metadata.{resolution,ratio,content}` + `seconds` for Seedance, `aspect_ratio` + `image` for Grok 1.5, uppercase `720P`/`768P`/`2K` + `metadata.ratio` for MiniMax-H3 & Wan) are automatically normalized to match ModelPop's production decoders.

## Ready-to-Import n8n Workflow Templates

Import directly via **n8n → Workflows → Import from File** (or paste raw JSON from GitHub):

1. **[`workflows/01-nano-banana-pro-to-minimax-h3-video.json`](https://github.com/modelpop-ai/n8n-nodes-modelpop/blob/main/workflows/01-nano-banana-pro-to-minimax-h3-video.json)** — Generates a 1K keyframe with `nano-banana-pro` (`$0.024`) and animates a 6s 768P clip with `MiniMax-H3` (`$0.037/s`, `$0.222` per 6s) using built-in auto-polling + automatic `$0` failed-job refunds.
2. **[`workflows/02-gpt-6-3-astra-prompt-to-gpt-image-2-6-flare.json`](https://github.com/modelpop-ai/n8n-nodes-modelpop/blob/main/workflows/02-gpt-6-3-astra-prompt-to-gpt-image-2-6-flare.json)** — Uses `gpt-6.3-astra` (`$1.80/$9.00` per 1M) to expand a product brief and renders a commercial product shot with `gpt-image-2.6-flare` (`$0.011/img`).

## Installation (n8n Community Nodes or Self-Hosted)

Install directly from **n8n → Settings → Community Nodes** by entering:

```text
n8n-nodes-modelpop
```

Or via npm CLI:

```bash
npm install n8n-nodes-modelpop
```

Or run unit tests locally:

```bash
npm test
```

## Credentials

1. Create an API key at [modelpop.dev](https://modelpop.dev) (`$5` minimum prepaid USD via Waffo Pancake MoR — Visa, Mastercard, AMEX, JCB, Apple Pay, Google Pay, Alipay, WeChat Pay & 18 global/local wallets; `$0/month` subscription, `0%` top-up fee, automatic `$0` refund on failed generations; consumed API credits are non-refundable while remaining unused prepaid balance is refundable within 14 calendar days).
2. Add **ModelPop AI API** credentials in n8n:
   - **API Key:** `sk-...`
   - **Base URL:** `https://modelpop.dev/v1`

## Related Official Assets
- Live Pricing & 12 Provider Hubs: https://modelpop.dev/pricing · https://modelpop.dev/providers ([Meta Muse Video 2.0](https://modelpop.dev/providers/meta)) · [Web AI Studio](https://modelpop.dev/studio)
- 110 Verified Prompts & 13 Model API Spec Hubs (`Accept: text/markdown`): https://modelpop.dev/prompts ([Seedance 2.6](https://modelpop.dev/prompts/model/seedance-2.6) · [Kling 4.5](https://modelpop.dev/prompts/model/kling-4.5) · [Magi-2](https://modelpop.dev/prompts/model/magi-2) · [HappyWan](https://modelpop.dev/prompts/model/happywan) · [Nano Banana](https://modelpop.dev/prompts/model/nano-banana) · [Seedance 2.5](https://modelpop.dev/prompts/model/seedance-2.5) · [MiniMax-H3](https://modelpop.dev/prompts/model/minimax-h3) · [GPT Image 2.6](https://modelpop.dev/prompts/model/gpt-image-2.6))
- Live 30-Day Production Reliability & `$0` Refund Proof: https://modelpop.dev/api/public/reliability
- Independent 90-Day Uptime Monitor: https://modelpop-ai.github.io/status/
- Reproducible Multimodal API Benchmarks: https://modelpop.dev/benchmarks · https://modelpop-ai.github.io/benchmarks/
- Official ComfyUI Custom Nodes (`v1.0.4` · **Registered in Official ComfyUI Manager — 1-click install!**): https://github.com/modelpop-ai/comfyui-modelpop
- Official Agent Skills (`v1.2.3` · `npx skills add modelpop-ai/skills` · [skills-hub.ai Security Grade A 100/100](https://skills-hub.ai/skills/modelpop-api)): https://github.com/modelpop-ai/skills
- 1-Line `fal.subscribe()` & `replicate.run()` Drop-In Adapters: https://github.com/modelpop-ai/modelpop-examples
- Official MCP Server (`v1.1.14` · `https://modelpop.dev/mcp` remote + npm · mcptry `100/100` #1): https://github.com/modelpop-ai/modelpop-mcp-server
