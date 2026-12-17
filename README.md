<p align="center">
  <img src="apps/taxmate/src-tauri/icons/icon.png" alt="TaxMate PH app logo" width="112" />
</p>

<h1 align="center">TaxMate PH</h1>

<p align="center">
  Prepare Philippine tax returns on desktop and Android.<br />
  <strong>Free to download and use, forever.</strong>
</p>

<p align="center">
  <a href="https://accntech.github.io/taxmate-ph/">Website</a> ·
  <a href="https://github.com/accntech/taxmate-ph/releases">Download TaxMate PH</a> ·
  <a href="https://github.com/accntech/taxmate-ph">GitHub</a>
  <img src="https://accntech.github.io/taxmate-ph/downloads.svg" alt="" align="center" />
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

### Download statistics

The download page works without analytics. To enable it, create a [GoatCounter site](https://www.goatcounter.com/), keep **Settings → Data collection → Sessions** enabled, and set the [GitHub Actions repository variable](https://github.com/accntech/taxmate-ph/settings/variables/actions) `GOATCOUNTER_CODE` to the site code alone. For `example.goatcounter.com`, use `example`. The code is public. Never enter an API token. Run [Deploy web to GitHub Pages](https://github.com/accntech/taxmate-ph/actions/workflows/deploy-web.yml) after changing or removing it.

In GoatCounter’s **Events**, use `download` for the overall count. Events such as `download-linux-v0.2.5` break it down by platform and release. Each event counts once per [session](https://www.goatcounter.com/help/sessions), which expires after eight hours of inactivity. A visitor can click multiple platforms, so don’t add those counts together.

The homepage, download page and README badge show the overall total starting at 100 downloads. The Pages workflow refreshes it daily at 12:17 a.m. Manila time and on each deployment. Create a [GoatCounter API token](https://www.goatcounter.com/help/api) with only **Read statistics** for the site, and save it as the [Actions secret](https://github.com/accntech/taxmate-ph/settings/secrets/actions) `GOATCOUNTER_API_TOKEN`. Only the statistics step receives the token. The build receives `DOWNLOAD_COUNT` once the threshold is reached. Leave it unset locally to hide the counter.

The estimate counts sessions in which someone selects an installer on the website. It cannot confirm completed transfers or installations. The site sends event names without cookies, page URLs, referrers, or tax data. GoatCounter uses the IP address and browser user agent in memory to estimate unique sessions. The site honors Do Not Track and Global Privacy Control, skips scripted activations and common automation, and relies on GoatCounter’s [known bot filtering](https://www.goatcounter.com/help/faq). Disguised bots can still count. Blocked scripts and direct GitHub downloads are missed.

## Support

Report a bug or ask a question on [GitHub Issues](https://github.com/accntech/taxmate-ph/issues).
If you don’t have a GitHub account, email [accntech.dev@gmail.com](mailto:accntech.dev@gmail.com).

## Sponsor

TaxMate PH is free and open-source. If you find it helpful and want to support ongoing development, visit the [Sponsor page](https://accntech.github.io/taxmate-ph/sponsor/).
