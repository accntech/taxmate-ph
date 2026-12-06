# BIR return submission dataflow

TaxMate prepares returns locally. **Prepare locally** writes two copies of the
app XML on the device. **Send to BIR** uses the experimental legacy SFTP path
from Form 1601-EQ with a revision-specific installer payload and filename.
Live BIR acceptance and Windows ANSI byte parity remain unverified.
[Serializer coverage tests](../src/tests/lib/legacy/submission-payload.test.ts),
[installer reference and verification limits](../README.md#pdfs-and-filing).

| Revisions | Submission scope |
| --- | --- |
| 1704, 1706, 1707 and 1707-A | Compatible original and amended returns, with the date, transaction or property identifiers, and schedule fields required by each installed revision. |
| 1800 and 1801 | Both catalog revisions of each form, within their applicable periods and installed schedule capacity. |
| 2000 and 2000-OT | Both catalog revisions of each form. The June 2006 Form 2000 supports Section A constructive affixture for DS125. |
| 2200-A, 2200-AN, 2200-C, 2200-M, 2200-P, 2200-S and 2200-T | Revisions that have a production route and an installer-format encoder. For older rates, locations, product subcategories and payment methods, the encoder checks representability before handing off to the transport. |

The July 1999 Form 1706 sender uses the property's Item 14A RDO and the title
number in the installer filename. TaxMate reserves the next amendment filename
locally and stops before transport when it cannot represent Item 30E or match
the installer computation. [BIR eBIRForms catalog](https://www.bir.gov.ph/ebirforms)

The January 2018 Form 2000 encoder uses constructive affixture. It stops before
transport when the installer would calculate a different amount or could not
represent a documented tax term. The January 2018 Form 2000-OT encoder applies
the same compatibility check to shares and property computations.
[BIR RMC 48-2024 and Annexes](https://www.bir.gov.ph/2024-Revenue-Memorandum-Circulars)
· [BIR RMC 33-2021](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%2033-2021%20%281%29.pdf)

The January 2020 Form 2200-A, January 2018 Form 2200-AN, January 2018 Form
2200-M, and January 2020 Form 2200-P remain preparation-only. The verified
7.9.6.2 installer has no production SFTP folder for those revision keys.
[Native production route checks](../src-tauri/src/submission.rs)

## Level 1 dataflow

The two views share the output from process 2. Rectangles represent external
entities, rounded nodes represent processes, and cylinders represent local
data stores. Labels identify the data carried by each arrow.

### Local preparation

```mermaid
flowchart TB
    Filer["Taxpayer or preparer"]

    subgraph Device["TaxMate desktop"]
        Profiles[("Taxpayer profiles")]
        Working[("Working returns")]
        Settings[("Submission preferences")]
        Capture("1. Validate and serialize return")
        Stage("2. Prepare local copies")
        Present("5. Present result and update working return")
        Savefile[("savefile/")]
        Copies[("IAF_RDO_Copy/")]

        Profiles -->|"Profile defaults"| Capture
        Working -->|"Saved return and identity"| Capture
        Settings -->|"Sending mode and dispatcher configuration"| Capture
        Capture -->|"Submission request via Tauri IPC"| Stage
        Stage -->|"Prepared app XML"| Savefile
        Stage -->|"Prepared RDO copy"| Copies
        Stage -->|"Prepared receipt · local mode"| Present
        Present -->|"Captured values and local status"| Working
    end

    Filer -->|"Return values and submission request"| Capture
    Present -->|"Preparation status"| Filer
```

The request carries app XML, return identifiers, and the selected mode. For
live mode it also carries the separately encoded RDO XML and history metadata.
Validation or encoding errors return to the filer before the native command
starts. In local mode the prepared receipt ends the submission path. In live
mode process 2 passes the staged paths and request metadata to process 3.

### Live transport

```mermaid
flowchart TB
    Dispatcher["BIR dispatcher"]
    Receiver["BIR SFTP receiver"]
    Filer["Taxpayer or preparer"]

    subgraph Device["TaxMate desktop"]
        Stage("2. Prepare local copies")
        Vault[("OS credential store")]
        Route("3. Resolve route and package upload")
        Result("4. Send copy and record outcome")
        Copies[("IAF_RDO_Copy/")]
        History[("submitted-returns/")]
        Savefile[("savefile/")]
        Log[("logfile/submission.log")]
        Present("5. Present result and update working return")
        Working[("Working returns")]

        Vault -->|"Submission passwords"| Stage
        Stage -->|"Staged paths, request data and passwords"| Route
        Copies -->|"Staged RDO XML"| Route
        Route -->|"Compressed and encrypted copy"| Copies
        Route -->|"Upload plan and return metadata"| Result
        Copies -->|"Encrypted upload bytes"| Result
        Result -->|"Uploaded snapshot and metadata · success"| History
        Result -->|"App XML with updated final flag"| Savefile
        Result -->|"Transport events and local write warnings"| Log
        Result -->|"Upload receipt or failure"| Present
        Present -->|"Captured values and status · success"| Working
    end

    Route -->|"TIN and form revision"| Dispatcher
    Dispatcher -->|"Routing mode and connection settings"| Route
    Result -->|"Encrypted return copy via SFTP"| Receiver
    Receiver -->|"SFTP operation result"| Result
    Present -->|"Upload status and warnings"| Filer
```

Preparation and routing also write diagnostic events to the log. The workspace
presents preparation and routing errors, and updates a matching saved working
return after a prepared or uploaded result.

## What the records mean

| Record or outcome | Meaning |
| --- | --- |
| **Draft** | Editable working copy saved by TaxMate. |
| **Final** | Working copy validated and marked final locally. |
| **Prepare locally** | TaxMate writes app XML to `savefile/` and an email-named copy derived from that XML to `IAF_RDO_Copy/`. The local receipt records preparation. |
| **Submitted** | TaxMate recorded a completed SFTP transfer. The native command updates the app XML and attempts to save a submission history snapshot. Local write problems after transfer are reported as warnings alongside the upload result. |
| **BIR acknowledgment** | Filing evidence obtained separately from the applicable BIR channel. For eBIRForms, BIR describes the Tax Return Receipt Confirmation as an email confirming receipt subject to BIR validation. [RMC 141-2022](https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%20141-2022%20%281%29.pdf). |

The live path stages revision-specific RDO XML and keeps the app XML under its
own filename. If the dispatcher requires eFPS or disallows SFTP, TaxMate reports
the route error and leaves the staged files on the device. Use the applicable
BIR channel for eFPS filing. PDF export produces a local review copy through a
separate path. Production use requires the applicable BIR authorization and
approved interface for the certified forms.
[BIR eServices](https://www.bir.gov.ph/eServices),
[BIR software certification guidance](https://bir-cdn.bir.gov.ph/local/pdf/RMO%20NO.%208-2019.pdf).

## Implementation references

| Processes | Code |
| --- | --- |
| 1 and 5 | [Return workspace](../src/lib/ebirforms/ebirforms-workspace.svelte.ts), [installer payload encoders](../src/lib/legacy/submission-payload.ts), [Tauri request and receipt types](../src/lib/tauri/submission.ts) |
| 2–4 | [Native submission workflow](../src-tauri/src/submission.rs), [credential storage](../src-tauri/src/submission-passwords.rs), [submitted-return history](../src-tauri/src/return_history.rs) |
| Local records and PDF | [Working-return storage](../src-tauri/src/working_returns.rs), [return report](../src/lib/printing/return-report.ts), [TaxMate implementation guide](verification/taxmate-implementation-guide.md#verify-locally) |
