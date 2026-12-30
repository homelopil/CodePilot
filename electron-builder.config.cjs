module.exports = {
  appId: 'dev.codepilot.desktop',
  productName: 'CodePilot',
  directories: { output: 'release' },
  files: [
    'dist/**/*',
    'src/main/**/*',
    'package.json',
    'update-config.json',
  ],
  publish: [{
    provider: 'github',
    owner: 'homelopil',
    repo: 'CodePilot',
    // The workflow creates the draft release before electron-builder uploads
    // assets. Publishing it as stable is a separate, validated CI step.
    releaseType: 'draft',
    publishAutoUpdate: true,
  }],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
  },
  nsis: {
    include: 'build/installer.nsh',
    oneClick: true,
    perMachine: false,
    allowElevation: false,
    allowToChangeInstallationDirectory: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    artifactName: 'CodePilot-Setup-${version}.${ext}',
  },
};
