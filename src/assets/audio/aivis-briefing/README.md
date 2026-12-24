# AivisSpeech Stage Briefings

These WAV files are generated with AivisSpeech Engine for the operation briefing screen.

- Voice model: [阿井田 茂](https://hub.aivis-project.com/aivm-models/47e53151-a378-46f3-abee-ce13aa07feb1) (CV 古山キリヲ), ACML 1.0. The [Aivis FAQ](https://aivis-project.com/faq) lists attribution as optional for ACML.
- Styles: ノーマル, Calm, Heavy, Shout
- Engine endpoint used during generation: `http://127.0.0.1:10101`
- Regeneration script: `scripts/generate_aivis_briefings.ps1`

Run from the repository root while AivisSpeech Engine is running:

```powershell
.\scripts\generate_aivis_briefings.ps1
```

Set `AIVIS_ENGINE_URL` to use a non-default engine URL.

For the 灯火作戦 campaign, the existing recordings were shortened at pauses.
Stage 02 omits the old facility count, stage 05 the two-island passage, and
stage 08 the shoal instruction. The script reflects the shortened lines.
No new speech was synthesized for these edits.
