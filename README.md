<p align="center">
  <img src="apps/taxmate/src-tauri/icons/icon.png" alt="TaxMate PH app logo" width="112" />
</p>

<h1 align="center">TaxMate PH</h1>

<p align="center">
  Prepare Philippine tax returns on desktop and Android.<br />
  <strong>Free to download and use, forever.</strong>
</p>

<p align="center">
  <a href="https://github.com/accntech/taxmate-ph/releases">Download TaxMate PH</a>
</p>

## A note to the BIR

I built TaxMate PH on my own to show how free, open-source software can make tax
preparation easier and more transparent. Anyone can inspect the code to see how
the app calculates returns. I hope TaxMate PH inspires the Bureau of Internal
Revenue (BIR) to imagine what those same principles could offer Filipino
taxpayers on desktop and mobile.

## Run from source

Install Bun 1.4.0, Rust, and the Tauri prerequisites for your platform. Run the following from the repository root.

```sh
bun install --frozen-lockfile
bun run tauri dev
```

On macOS, the development runner uses a local Apple Development or Developer ID Application certificate, when available, to keep the same Keychain identity across rebuilds. The first signed development launch may ask for **Always Allow**. Without a signing certificate, macOS may ask again after a rebuild.

The `taxmate` workspace lives in [apps/taxmate](apps/taxmate). From the repository root, run `bun run dev` for the browser, `bun run build` for the static frontend, `bun run check` for type checks, and `bun run test:run` for unit tests. Turborepo runs these tasks from the workspace. For app-relative commands such as `cargo` or direct scripts, start in `apps/taxmate`. Put any local app environment file in that directory.

See [PDF renderer setup](apps/taxmate/src-tauri/binaries/README.md) and [release documentation](apps/taxmate/docs/app-updates.md) for contributor setup and publishing.

## Astro website

The `web` workspace in [apps/web](apps/web) contains TaxMate PH’s note to the BIR and the sourced filing stories. From the repository root, run `bun run --filter web dev` to develop the site or `bun run --filter web build` to generate it in `apps/web/build/`. Run `bun run --filter web test:browser` to check the site in Chromium.

The footer uses the [Tabler Icons GitHub mark](https://tabler.io/icons/icon/brand-github) (MIT) and the [Solar Icons linear bug by 480 Design](https://www.figma.com/community/file/1166831539721848736) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).

## Support

Report a bug or ask a question on [GitHub Issues](https://github.com/accntech/taxmate-ph/issues).
If you don’t have a GitHub account, email [accntech.dev@gmail.com](mailto:accntech.dev@gmail.com).

## Sponsor

TaxMate PH is free and open-source. If you find it helpful and want to support development, you can sponsor via [Ko-fi](https://ko-fi.com/accountech), or directly via GCash or Maya:

| GCash | Maya |
| :---: | :---: |
| <img src=".github/assets/sponsor-gcash.svg" alt="GCash QR code" width="220" /> | <img src=".github/assets/sponsor-maya.svg" alt="Maya QR code" width="220" /> |
