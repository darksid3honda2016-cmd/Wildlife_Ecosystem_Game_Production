# Project Health Report — 2026-12-08 (Stage 1, M0 Task 1)

## Toolchain (verified)
| Tool | Version |
|---|---|
| Node.js | v26.13.1 |
| npm | 11.20.0 |
| Git | 2.56.0.windows.4 |
| Python | 3.15.2 |
| Blender | 5.2.3 LTS — CLI verified (`blender --background --version`) |
| Godot | 4.7.2 stable **.NET (C#)** — `%LOCALAPPDATA%\Programs\Godot\4.7.2-mono` (`godot` on user PATH via godot.cmd; SHA-512 verified). Standard build kept at `…\4.7.2` (not on PATH). Export templates 4.7.2.stable.mono installed (`%APPDATA%\Godot\export_templates`, SHA-512 verified) |
| .NET | SDK 10.0.403 builds Godot's net8.0 (desktop) / net9.0 (Android) targets |
| JDK | Microsoft OpenJDK 17.0.21 (portable, `%LOCALAPPDATA%\Programs\Java\jdk-17.0.21.1+2`, SHA-256 verified); `JAVA_HOME` set (user) |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk` (`ANDROID_HOME` set): cmdline-tools 17093898 (SHA-1 verified), platform-tools 37.0.3, build-tools 35.0.1, platforms;android-35; SDK license accepted by user 2026-12-09 |
| Android debug key | `%APPDATA%\Godot\keystores\debug.keystore` (standard debug credentials; debug builds only) |
| OS | Windows 11 Home |

## State
- New project; no prior code.
- Git repo initialized (`main`); `.gitignore`, `.gitattributes` (LF, binary assets).
- Folder structure per spec §36 created.
- Docs set per spec §35 created.
- `data/schema/species.schema.json` + `data/species/rabbit.json`.
- `tools/validate-data.mjs`: passes on valid data; negative test (bad enum, out-of-range) correctly fails.

## Missing prerequisites / risks
1. Git identity not set → no commits possible yet.
2. No off-machine backup.
3. Real phone on same Wi-Fi needed for smoke test; Windows Firewall may prompt for Node on first `vite --host`.
4. Blender CLI (`blender --background --python`) untested.
5. Node 26 is very new; pin Vite/Three.js/Vitest versions known to work on it during Task 2.

## Next
Task 2 — Stage 1 smoke test (spec §15), after user approval.
