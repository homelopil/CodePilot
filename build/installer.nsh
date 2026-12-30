; During an in-app update, electron-updater starts NSIS from the running app.
; Wait for that exact parent process to exit instead of querying every process
; through PowerShell/WMI. Manual installs and uninstalls keep the default check.

!macro customCheckAppRunning
  \u0024{if} \u0024{isUpdated}
    Push \u00240
    Push \u00241
    Push \u00242
    ReadEnvStr \u00240 "CODEPILOT_UPDATE_PARENT_PID"
    \u0024{if} \u00240 != ""
      System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i \u00240) p.r1'
      \u0024{if} \u00241 != 0
        System::Call 'kernel32::WaitForSingleObject(p \u00241, i 15000) i.r2'
        System::Call 'kernel32::CloseHandle(p \u00241)'
        \u0024{if} \u00242 == 258
          Abort "CodePilot did not close in time. The update was stopped safely; try again."
        \u0024{elseIf} \u00242 != 0
          Abort "Could not confirm that CodePilot closed. The update was stopped safely."
        \u0024{endIf}
      \u0024{else}
        System::Call 'kernel32::GetLastError() i.r2'
        \u0024{if} \u00242 != 87
          ; If the PID cannot be checked for a reason other than it already
          ; exiting, retain electron-builder's normal safety check.
          !insertmacro _CHECK_APP_RUNNING
        \u0024{endIf}
      \u0024{endIf}
    \u0024{else}
      !insertmacro _CHECK_APP_RUNNING
    \u0024{endIf}
    Pop \u00242
    Pop \u00241
    Pop \u00240
  \u0024{else}
    !insertmacro _CHECK_APP_RUNNING
  \u0024{endIf}
!macroend
