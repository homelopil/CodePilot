; During an in-app update, electron-updater starts NSIS from the running app.
; Wait for that exact parent process to exit instead of querying processes
; through PowerShell/WMI. Manual installs and uninstalls enumerate processes
; with the Windows Toolhelp API, avoiding external NSIS plugin dependencies.

!include "LogicLib.nsh"

!macro CODEPILOT_ABORT_IF_RUNNING
  System::Call 'kernel32::CreateToolhelp32Snapshot(i 2, i 0) p.r1'
  ${If} $1 == -1
    Abort "Could not check running processes. The operation was stopped safely."
  ${EndIf}

  System::Alloc 1024
  Pop $2
  System::Call "*$2(i 556)"
  System::Call 'kernel32::Process32FirstW(p r1, p r2) i.r3'
  ${If} $3 == 0
    System::Call 'kernel32::CloseHandle(p r1)'
    System::Free $2
    Abort "Could not read the process list. The operation was stopped safely."
  ${EndIf}

  StrCpy $5 0
  ${DoWhile} $3 != 0
    System::Call "*$2(i,i,i,i,i,i,i,i,i,&w260.r4)"
    ${If} $4 == "CodePilot.exe"
      StrCpy $5 1
    ${EndIf}
    System::Call 'kernel32::Process32NextW(p r1, p r2) i.r3'
  ${Loop}

  System::Call 'kernel32::CloseHandle(p r1)'
  System::Free $2
  ${If} $5 == 1
    Abort "CodePilot is still running. Close it and try again."
  ${EndIf}
!macroend

!macro customCheckAppRunning
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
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
      !insertmacro CODEPILOT_ABORT_IF_RUNNING
    ${EndIf}
  ${Else}
    !insertmacro CODEPILOT_ABORT_IF_RUNNING
  ${EndIf}
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend
