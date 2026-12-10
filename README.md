# n8n-nodes-modelpop

[![npm version](https://img.shields.io/npm/v/n8n-nodes-modelpop.svg)](https://www.npmjs.com/package/n8n-nodes-modelpop)

Official **n8n** community node for **[ModelPop AI](https://modelpop.dev)** — unified multimodal AI API gateway for frontier **Video, Image, and LLM** models with transparent pay-as-you-go USD billing ($0 monthly fee) and automatic **$0 refunds on failed media tasks**.

## Supported Resources & Canonical Models

- **Video Generation (`POST /v1/videos` + auto-polling):**
  - `happywan` (Alibaba Wan 4 — 2–45s clips, native audio `$0` extra, `$0.056/s` at 720P)
  - `seedance-2.5` / `seedance-2.5-cn` / `seedance-2.5-flash` / `seedance-2.0`
  - `wan3.0-video` / `wan3.0-video-prime`
  - `MiniMax-H3` (`$0.037/s` 768P · `$0.049/s` 1080P · `$0.061/s` 2K) / `MiniMax-H3-Max`
  - `grok-imagine-video-1.5`
  - *Dynamic string model ID — any newly launched ModelPop video model works Day-1 without waiting for a package update.*
- **Image Generation (`POST /v1/images/generations`):**
  - `nano-banana-3` (Google Flagship — 1K/2K `$0.019`, true native 4K `$0.024`, transparency & 14-ref edits)
  - `gpt-image-2.6-flare` ($0.009/img) / `gpt-image-2.6-sunburst`
  - `nano-banana-pro` / `nano-banana-2.1`
  - `midjourney-imagine-v8.2` / `midjourney-imagine-v7` (No Discord required)
  - `Seedream5.5` / `Seedream5.0pro`
- **Chat Completions (`POST /v1/chat/completions`):**
  - `claude-opus-5`, `claude-sonnet-5`, `gpt-6.1-terra`, `gpt-6.2-astra`, `deepseek-v4.1-flash`, `gemini-4-argon`, `grok-4.7`

All video model parameter schemas (`metadata.{resolution,ratio}` + `seconds` for Seedance, `aspect_ratio` for Grok, uppercase `720P`/`768P`/`2K` for Wan & MiniMax) are automatically normalized to match ModelPop's production decoders.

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

1. Create an API key at [modelpop.dev](https://modelpop.dev) (or request a **$2 developer evaluation key** in [GitHub Discussions](https://github.com/modelpop-ai/modelpop-examples/discussions/2)).
2. Add **ModelPop AI API** credentials in n8n:
   - **API Key:** `sk-...`
   - **Base URL:** `https://modelpop.dev/v1`

## Related Official Assets
- Live Pricing & Catalog: https://modelpop.dev/pricing
- Live 30-Day Production Reliability & `$0` Refund Proof: https://modelpop.dev/api/public/reliability
- Independent 90-Day Uptime Monitor: https://modelpop-ai.github.io/status/
- Reproducible Multimodal API Benchmarks: https://modelpop-ai.github.io/benchmarks/
- 1-Line `fal.subscribe()` & `replicate.run()` Drop-In Adapters: https://github.com/modelpop-ai/modelpop-examples
- Official Glama-Verified MCP Server (`v1.1.0`): https://github.com/modelpop-ai/modelpop-mcp-server
