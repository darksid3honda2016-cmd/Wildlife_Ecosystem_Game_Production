# Asset Pipeline
- Source: `/assets_source` (Blender .blend, never overwritten by exports).
- Exports: `/assets_export` (Stage 1 sprites PNG; Stage 2+ glTF 2.0 .glb).
- Naming: `<type>_<id>_<variant>` e.g. `spr_rabbit_idle_01.png`, `mdl_rabbit.glb`.
- Scale: 1 unit = 1 m. +Y up in engine (glTF convention).
- Stage 1: placeholder shapes acceptable; Blender batch render to sprites later via `/tools`.
Not yet tested: no assets exist.
