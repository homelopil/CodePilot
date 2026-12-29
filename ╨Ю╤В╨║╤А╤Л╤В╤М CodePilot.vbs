Option Explicit

Dim fso, shell, projectDir, nodeModules, logPath, command
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

projectDir = fso.GetParentFolderName(WScript.ScriptFullName)
nodeModules = fso.BuildPath(projectDir, "node_modules")
logPath = fso.BuildPath(projectDir, "codepilot-launch.log")

If Not fso.FolderExists(nodeModules) Then
    MsgBox "Первый запуск: откройте setup.bat один раз и дождитесь установки зависимостей." & vbCrLf & vbCrLf & _
           "После этого CodePilot можно будет запускать двойным щелчком по этому файлу.", _
           vbInformation, "CodePilot — первая настройка"
    WScript.Quit 1
End If

shell.CurrentDirectory = projectDir
command = "cmd.exe /d /c npm.cmd run dev > """ & logPath & """ 2>&1"
shell.Run command, 0, False
