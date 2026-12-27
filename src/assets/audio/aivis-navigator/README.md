# AivisSpeech Navigator Voice

These WAV files are generated with AivisSpeech Engine for the in-game navigator.

- Voice model: 阿井田 茂
- Styles: ノーマル, Heavy, Shout
- Engine endpoint used during generation: `http://127.0.0.1:10101`
- Regeneration script: `scripts/generate_aivis_navigator.ps1`

Run from the repository root while AivisSpeech Engine is running:

```powershell
.\scripts\generate_aivis_navigator.ps1
```

Set `AIVIS_ENGINE_URL` to use a non-default engine URL.

Regenerate just the flagship detection warning with `./scripts/generate_aivis_navigator.ps1 -ClipId enemy-spotted-us`. The line 「敵に見つかりました」 uses 阿井田 茂 (Shout), AivisSpeech Engine 1.3.1. The two short alarm pulses are synthesized separately on the game's effects channel.
