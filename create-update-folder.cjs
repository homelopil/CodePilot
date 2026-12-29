'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

async function findOneDriveRoot() {
  const candidates = [
    process.env.OneDrive,
    process.env.OneDriveConsumer,
    process.env.OneDriveCommercial,
    path.join(os.homedir(), 'OneDrive'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isDirectory()) return path.resolve(candidate);
    } catch {
      // Try the next candidate.
    }
  }

  try {
    const entries = await fs.readdir(os.homedir(), { withFileTypes: true });
    const match = entries.find(entry => entry.isDirectory() && /^OneDrive(?:\s+-|$)/i.test(entry.name));
    if (match) return path.join(os.homedir(), match.name);
  } catch {
    // The home directory may not be readable.
  }

  return null;
}

async function main() {
  const oneDriveRoot = await findOneDriveRoot();
  if (!oneDriveRoot) {
    throw new Error('OneDrive folder was not found. Start/sign in to OneDrive, then run this file again.');
  }

  const updateFolder = path.join(oneDriveRoot, 'CodePilotUpdate');
  await fs.mkdir(updateFolder, { recursive: true });

  const readme = [
    'CodePilot update folder',
    '',
    'This folder is separate from the installed CodePilot application.',
    'OneDrive synchronizes this folder between your devices.',
    '',
    'Files published here:',
    '- manifest.json: version, installer filename, and SHA-256 checksum.',
    '- CodePilot-Setup-x.y.z.exe: the Windows installer for that version.',
    '',
    'To publish a new version:',
    '1. Increase the version in the source project package.json.',
    '2. Run publish-windows.bat from the source project folder.',
    '3. Wait until OneDrive finishes synchronizing.',
    '',
    'The installed app checks this folder on startup and every 6 hours.',
    'A newer installer is verified and installed after the app closes.',
    '',
  ].join('\r\n');

  await fs.writeFile(path.join(updateFolder, 'README.txt'), readme, 'utf8');
  console.log('Update folder is ready:');
  console.log(updateFolder);
}

main().catch(error => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
