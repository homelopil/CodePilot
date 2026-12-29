CODEPILOT UPDATE FOLDER

Separate folder: OneDrive\CodePilotUpdate

The folder is separate from the installed application directory.
It contains manifest.json and the latest CodePilot-Setup-x.y.z.exe installer.

Create it by running create-update-folder.bat, or prepare.bat for the full setup.
Publish a new release by increasing package.json version and running publish-windows.bat.
Wait for OneDrive synchronization to finish before expecting the installed app to see it.
