# Build resources

electron-builder reads packaging assets from this directory (`buildResources`).
Drop the app icon here before cutting a release — until then builds fall back to
the default Electron icon.

## Required icon files

| File              | Platform | Spec                                      |
| ----------------- | -------- | ----------------------------------------- |
| `icon.ico`        | Windows  | multi-size .ico (include 256×256)         |
| `icon.icns`       | macOS    | .icns (up to 1024×1024)                   |
| `icon.png`        | Linux    | 512×512 (or 1024×1024) PNG                 |

electron-builder picks these up automatically by name — no config change needed.
Generate them from a single 1024×1024 source PNG (e.g. with `electron-icon-builder`
or an online converter).

> These are binary design assets, intentionally not committed yet — add the real
> Vidus icon here when it's ready.
