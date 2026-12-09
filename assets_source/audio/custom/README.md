# Custom audio (your own sounds)

Drop a file here with the **same name** as a generated sound and it replaces it in both games:

| Name | Plays when |
|---|---|
| `ambient_day.wav` | Daytime background loop (wind + birds) |
| `ambient_night.wav` | Night background loop (crickets) |
| `step.wav` | Player footstep |
| `gather.wav` | Gathering berries/seeds/sticks |
| `plant.wav` | Planting seeds |
| `discover.wav` | A new species or place discovered |
| `objective.wav` | Objective complete |
| `build.wav` | Hide built |
| `crythyn.wav` | Crythyn senses something |
| `restored.wav` | Damaged ground fully restored |

Format: WAV (16-bit PCM, mono or stereo). Loops should loop cleanly. Then run `python tools/gen_audio.py` (copies your files over the generated ones into `assets_export/audio/`).
