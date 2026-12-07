; Adapted from Suki apps/dining/src-tauri/windows/installer-hooks.nsh (MIT declared in package.json).
; Source commit: 072f8ef0b8c360906875fcd3388b44cef3c88198. Native appearance only; no application data access.
; The runtime is shared with other apps. Never uninstall it with TaxMate PH.
; Keep installation per-user and do not force-close other Windows App SDK apps.
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  IfFileExists "$INSTDIR\window-chrome\windowsappruntimeinstall-x64.exe" 0 taxmate_runtime_done
  DetailPrint "Installing the Windows App Runtime for TaxMate PH's optional native titlebar..."
  ClearErrors
  ExecWait '"$INSTDIR\window-chrome\windowsappruntimeinstall-x64.exe" --quiet' $0
  IfErrors taxmate_runtime_failed
  StrCmp $0 "0" taxmate_runtime_done
  DetailPrint "Windows App Runtime returned $0. TaxMate PH can still use the standard Windows titlebar."
  Goto taxmate_runtime_done
  taxmate_runtime_failed:
  DetailPrint "Windows App Runtime could not start. TaxMate PH can still use the standard Windows titlebar."
  taxmate_runtime_done:
  ClearErrors

  ; Set only on self-signed builds, to the public certificate used by the signer.
  !if /FileExists "$%TAXMATE_WINDOWS_TRUST_CERT%"
    IfSilent taxmate_cert_done
    StrCmp $PassiveMode "1" taxmate_cert_done
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "Trust the TaxMate PH signing certificate for this Windows account? This adds Ogie Galicia's self-signed TaxMate PH certificate to your Trusted Root Certification Authorities store. Choose No to finish setup without changing certificate trust." \
      /SD IDNO IDYES taxmate_cert_add
    Goto taxmate_cert_done

    taxmate_cert_add:
    InitPluginsDir
    File "/oname=$PLUGINSDIR\TaxMate-PH-Windows.cer" "$%TAXMATE_WINDOWS_TRUST_CERT%"
    nsExec::ExecToLog '"$SYSDIR\certutil.exe" -user -addstore Root "$PLUGINSDIR\TaxMate-PH-Windows.cer"'
    Pop $0
    StrCmp $0 "0" taxmate_cert_done
    MessageBox MB_OK|MB_ICONEXCLAMATION "Windows did not add the TaxMate PH certificate. TaxMate PH is installed. You can import the public certificate separately." /SD IDOK

    taxmate_cert_done:
  !endif

  Pop $0
!macroend
