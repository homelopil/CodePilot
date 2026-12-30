; During an in-app update, electron-updater starts NSIS from the running app.
; Wait for that exact parent process to exit instead of querying all processes
; through PowerShell/WMI. Manual installs and uninstalls fail safely if the app
; is still open; they never invoke electron-builder's default WMI-based macro.

!include "LogicLib.nsh"

!macro customCheckAppRunning
  Push $0
  Push $1
  Push $2
  ${If} ${isUpdated}
    ReadEnvStr $0 "CODEPILOT_UPDATE_PARENT_PID"
    ${If} $0 != ""
      System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i $0) p.r1'
      ${If} $1 != 0
        System::Call 'kernel32::WaitForSingleObject(p $1, i 15000) i.r2'
        System::Call 'kernel32::CloseHandle(p $1)'
        ${If} $2 == 258
          Abort "CodePilot did not close in time. The update was stopped safely; try again."
        ${ElseIf} $2 != 0
          Abort "Could not confirm that CodePilot closed. The update was stopped safely."
        ${EndIf}
      ${Else}
        System::Call 'kernel32::GetLastError() i.r2'
        ${If} $2 != 87
          Abort "Could not confirm that CodePilot closed. The update was stopped safely."
        ${EndIf}
      ${EndIf}
    ${Else}
      nsProcess::FindProcess "${APP_EXECUTABLE_FILENAME}" $2
      ${If} $2 == 0
        Abort "CodePilot is still running. Close it and try again."
      ${ElseIf} $2 != 603
        Abort "Could not check whether CodePilot is running. The update was stopped safely."
      ${EndIf}
    ${EndIf}
  ${Else}
    nsProcess::FindProcess "${APP_EXECUTABLE_FILENAME}" $2
    ${If} $2 == 0
      Abort "CodePilot is still running. Close it and try again."
    ${ElseIf} $2 != 603
      Abort "Could not check whether CodePilot is running. The operation was stopped safely."
    ${EndIf}
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
!macroend
