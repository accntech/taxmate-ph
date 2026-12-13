# TaxMate PH terms review

Reviewed against the [first-launch terms](../../src/lib/terms/terms-and-conditions.md). These are release considerations for Philippine counsel. The review does not establish certification or legal compliance.

## Before relying on live filing

TaxMate’s [submission workflow](../bir-submission-dataflow.md) distinguishes an upload from BIR acknowledgment and records that live acceptance remains unverified. Confirm with the BIR which rules apply to this free application and obtain evidence for each form and filing method before claiming approval. For providers covered by [BIR RMO 8-2019, section V, paragraphs 8–14](https://bir-cdn.bir.gov.ph/local/pdf/RMO%20NO.%208-2019.pdf), certification is form-specific. The taxpayer supplies accurate inputs and the provider remains responsible for generating correct information. A disclaimer cannot establish approval or shift mandatory duties.

## What the acceptance record establishes

The [Electronic Commerce Act, sections 11–12 and 16](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/3888) recognizes electronic agreements and makes authenticity and reliability relevant to their evidentiary weight. The unchecked box and explicit button record a choice. The saved text and device time can be changed or cleared. They cannot identify the individual who accepted on a shared profile, establish authority to represent a taxpayer or sign a return.

Confirm the contracting party’s legal name and contact information. The draft uses the AccounTech name and support address in Settings. Keep a dated copy of each published revision. The [Civil Code, articles 1171–1173, 1306 and 1317](https://lawphil.net/statutes/repacts/ra1949/ra_386_1949.html) limits contractual waivers and requires authority to contract for others. A waiver of future fraud is void.

## Privacy review

Identify the controller and any processors for filing, device sync, connected agents and support. Document purposes, recipients, retention, safeguards, applicable lawful grounds and how individuals can exercise their rights. Provide required notices separately. Individual tax returns can contain sensitive information under the [Data Privacy Act, sections 3, 11–13, 16 and 20–21](https://privacy.gov.ph/data-privacy-act/). Where optional processing depends on consent, collect that consent separately from app access under the [NPC Guidelines on Consent](https://privacy.gov.ph/wp-content/uploads/2023/11/NPC-Circular-No.-2023-04_Guidelines-on-Consent_07Nov2023.pdf).

## Updating the terms

Keep the Markdown title, revision paragraph, unique second-level headings and plain paragraphs. Update the version number and the last-updated month and year for publication. The app compares the current text with the saved copy on launch. A wording change alone triggers a new prompt, even if the version and month stay the same. Publication does not bind a user to revised terms before acceptance. See [Civil Code, article 1308](https://lawphil.net/statutes/repacts/ra1949/ra_386_1949.html). Run `bun run test:browser tests/browser/terms-acceptance.spec.ts` from `apps/taxmate`.
