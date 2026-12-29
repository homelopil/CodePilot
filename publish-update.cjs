'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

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
  const projectDir = __dirname;
  const packagePath = path.join(projectDir, 'package.json');
  const releaseDir = path.join(projectDir, 'release');
  const packageJson = JSON.parse(await fs.readFile(packagePath, 'utf8'));
  const version = String(packageJson.version || '').trim();

  if (!/^\d+(?:\.\d+){1,3}$/.test(version)) {
    throw new Error(`Invalid version in package.json: ${version || '(empty)'}`);
  }

  const installerName = `CodePilot-Setup-${version}.exe`;
  const installerSource = path.join(releaseDir, installerName);
  const sourceStat = await fs.stat(installerSource).catch(() => null);
  if (!sourceStat || !sourceStat.isFile()) {
    throw new Error(`Installer not found: ${installerSource}. Build the app first.`);
  }

  const oneDriveRoot = await findOneDriveRoot();
  if (!oneDriveRoot) {
    throw new Error('OneDrive folder was not found. Run create-update-folder.bat first and make sure OneDrive is running.');
  }

  const updateFolder = path.join(oneDriveRoot, 'CodePilotUpdate');
  await fs.mkdir(updateFolder, { recursive: true });

  const installerDestination = path.join(updateFolder, installerName);
  console.log(`Copying ${installerName} to ${updateFolder}`);
  await fs.copyFile(installerSource, installerDestination);

  const installerBuffer = await fs.readFile(installerDestination);
  const sha256 = crypto.createHash('sha256').update(installerBuffer).digest('hex');
  const manifest = {
    schemaVersion: 1,
    version,
    installer: installerName,
    sha256,
    notes: `CodePilot update ${version}`,
    publishedAt: new Date().toISOString(),
  };

  const manifestPath = path.join(updateFolder, 'manifest.json');
  const tempManifestPath = `${manifestPath}.tmp`;
  await fs.writeFile(tempManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await fs.rename(tempManifestPath, manifestPath);

  console.log('Update published successfully.');
  console.log(`Folder: ${updateFolder}`);
  console.log(`Version: ${version}`);
  console.log(`Installer: ${installerName}`);
  console.log(`SHA-256: ${sha256}`);
  console.log('Wait for OneDrive synchronization to finish.');
}

main().catch(error => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
