# TaxMate PH PDF Renderer

Windows PDF export uses WebView2 by default. On macOS and Linux, TaxMate looks
for a browser in common Chrome, Chromium, and Edge install locations. To
override the default on any desktop platform, set `EBIRFORMS_PDF_RENDERER` to a
Chromium-compatible browser executable before starting TaxMate.

When running a browser executable, TaxMate passes the following arguments.

- `--headless=new`
- `--user-data-dir=/absolute/path/to/temporary-profile`
- `--no-first-run`
- `--disable-gpu`
- `--no-pdf-header-footer`
- `--print-to-pdf=/absolute/path/to/export.pdf`
- `--print-to-pdf-no-header`
- `--run-all-compositor-stages-before-draw`
- `--virtual-time-budget=1000`
- `file:///absolute/path/to/export.html`

The HTML document must:

- define `@page` size and margins
- include background images and colors
- use print CSS for the final layout

If the project later bundles its own renderer sidecar, binaries must follow Tauri
target-triple naming, for example:

- `ebirforms-pdf-renderer-aarch64-apple-darwin`
- `ebirforms-pdf-renderer-x86_64-pc-windows-msvc.exe`
