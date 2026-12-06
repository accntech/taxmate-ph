# BIR return submission dataflow

TaxMate prepares returns locally. **Prepare locally** writes two XML copies on the
device for revisions with an installer-format encoder. **Send to BIR** enables
the experimental legacy SFTP path for those revisions. The encoder tests cover
52 catalog revisions. The other 27 support draft preparation, validation, and
PDF workpapers. Live BIR acceptance and Windows ANSI byte parity remain
unverified. [Serializer coverage tests](../src/tests/lib/legacy/submission-payload.test.ts),
[installer reference and verification limits](../README.md#pdfs-and-filing).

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
