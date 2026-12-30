'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUpdaterController } = require('./updater.cjs');

function createHarness(overrides = {}) {
  const app = new EventEmitter();
  app.isPackaged = overrides.isPackaged ?? true;
  app.getVersion = () => overrides.version || '0.4.0';

  const autoUpdater = new EventEmitter();
  autoUpdater.checkForUpdates = overrides.checkForUpdates || (async () => ({ isUpdateAvailable: true }));
  autoUpdater.quitAndInstallCalls = [];
  autoUpdater.quitAndInstall = (...args) => autoUpdater.quitAndInstallCalls.push(args);

  const events = [];
  const logger = overrides.logger || { info() {}, warn() {}, error() {}, debug() {} };
  const controller = createUpdaterController({
    app, autoUpdater, send: event => events.push(event), logger,
    platform: overrides.platform || 'win32',
    checkIntervalHours: overrides.checkIntervalHours ?? 1,
    checkIntervalMinutes: overrides.checkIntervalMinutes,
    startupDelayMs: overrides.startupDelayMs ?? 3000,
    timers: overrides.timers,
    timingFilePath: overrides.timingFilePath,
  });
  controller.initialize();
  return { app, autoUpdater, controller, events };
}


function createFakeTimers() {
  const timeouts = [];
  const intervals = [];
  return {
    timeouts,
    intervals,
    setTimeout(callback, delay) {
      const timer = { callback, delay, cleared: false, unref() {} };
      timeouts.push(timer);
      return timer;
    },
    clearTimeout(timer) { timer.cleared = true; },
    setInterval(callback, delay) {
      const timer = { callback, delay, cleared: false, unref() {} };
      intervals.push(timer);
      return timer;
    },
    clearInterval(timer) { timer.cleared = true; },
  };
}

test('checks shortly after startup and polls for new releases every five minutes', async () => {
  const timers = createFakeTimers();
  let checkCount = 0;
  const { controller } = createHarness({
    timers,
    startupDelayMs: 750,
    checkIntervalMinutes: 5,
    checkForUpdates: async () => {
      checkCount += 1;
      return { isUpdateAvailable: false };
    },
  });

  assert.equal(controller.start(), true);
  assert.equal(controller.start(), true);
  assert.equal(timers.timeouts.length, 1);
  assert.equal(timers.timeouts[0].delay, 750);
  assert.equal(timers.intervals.length, 1);
  assert.equal(timers.intervals[0].delay, 5 * 60 * 1000);

  timers.timeouts[0].callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checkCount, 1);

  timers.intervals[0].callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checkCount, 2);

  controller.stop();
  assert.equal(timers.timeouts[0].cleared, true);
  assert.equal(timers.intervals[0].cleared, true);
});

test('updater silently downloads and installs on normal app quit', () => {
  const { autoUpdater } = createHarness();
  assert.equal(autoUpdater.autoDownload, true);
  assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  assert.equal(autoUpdater.disableDifferentialDownload, false);
  assert.equal(typeof autoUpdater.crossOriginHeaders, 'function');
});

test('NSIS app check uses Windows APIs without optional NSIS plugins', () => {
  const installerMacro = fs.readFileSync(path.join(__dirname, '../../build/installer.nsh'), 'utf8');
  assert.match(installerMacro, /CreateToolhelp32Snapshot/);
  assert.match(installerMacro, /Process32FirstW/);
  assert.match(installerMacro, /WaitForSingleObject/);
  assert.doesNotMatch(installerMacro, /nsProcess::/);
  assert.doesNotMatch(installerMacro, /_CHECK_APP_RUNNING/);
});

test('passes the current app PID to the NSIS update handoff', () => {
  const key = 'CODEPILOT_UPDATE_PARENT_PID';
  const previous = process.env[key];
  try {
    delete process.env[key];
    const { autoUpdater } = createHarness();
    autoUpdater.emit('update-downloaded', { version: '0.4.15' });
    assert.equal(process.env[key], String(process.pid));
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

test('install is refused until electron-updater emits update-downloaded', () => {
  const { autoUpdater, controller } = createHarness();
  assert.equal(controller.installUpdate().ok, false);
  assert.equal(autoUpdater.quitAndInstallCalls.length, 0);
  autoUpdater.emit('update-downloaded', { version: '0.4.1' });
  assert.equal(controller.installUpdate().ok, true);
  assert.deepEqual(autoUpdater.quitAndInstallCalls, [[true, true]]);
});

test('failed update check reports error without quitting the app', async () => {
  const { autoUpdater, controller, events } = createHarness({
    checkForUpdates: async () => { throw new Error('simulated GitHub failure'); },
  });
  const result = await controller.checkForUpdates();
  assert.equal(result.ok, false);
  assert.equal(events.at(-1).state, 'error');
  assert.match(events.at(-1).message, /simulated GitHub failure/);
  assert.equal(autoUpdater.quitAndInstallCalls.length, 0);
});

test('concurrent checks do not start a second feed request', async () => {
  let resolveCheck;
  let checkCount = 0;
  const { controller } = createHarness({
    checkForUpdates: () => {
      checkCount += 1;
      return new Promise(resolve => { resolveCheck = resolve; });
    },
  });
  const first = controller.checkForUpdates();
  const second = await controller.checkForUpdates();
  assert.equal(checkCount, 1);
  assert.equal(second.ok, true);
  resolveCheck({ isUpdateAvailable: false });
  await first;
  assert.equal(checkCount, 1);
});

test('updater events publish available, progress and downloaded states', () => {
  const { autoUpdater, events } = createHarness();
  autoUpdater.emit('update-available', { version: '0.4.1' });
  autoUpdater.emit('download-progress', { percent: 47.6, transferred: 476, total: 1000 });
  autoUpdater.emit('update-downloaded', { version: '0.4.1' });
  assert.deepEqual(events.map(event => event.state), ['available', 'downloading', 'downloaded']);
  assert.equal(events[1].percent, 48);
  assert.equal(events[2].version, '0.4.1');
  assert.match(events[2].message, /автоматически при закрытии/);
});


test('records the full update restart time across the installer handoff', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'codepilot-update-timing-'));
  const timingFilePath = path.join(directory, 'install-timing.json');
  const log = [];
  const logger = {
    info: (...values) => log.push(values.join(' ')),
    warn() {}, error() {}, debug() {},
  };
  try {
    const previous = createHarness({ version: '0.4.11', timingFilePath });
    previous.autoUpdater.emit('update-downloaded', { version: '0.4.12' });
    assert.equal(previous.controller.installUpdate().ok, true);
    assert.equal(fs.existsSync(timingFilePath), true);

    createHarness({ version: '0.4.12', timingFilePath, logger });
    assert.equal(fs.existsSync(timingFilePath), false);
    assert.ok(log.some(line => line.includes('Update restart completed') && line.includes('totalMs:')));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('unpackaged builds never call the update feed', async () => {
  let feedCalls = 0;
  const { controller, autoUpdater } = createHarness({
    isPackaged: false,
    checkForUpdates: async () => { feedCalls += 1; },
  });
  assert.equal((await controller.checkForUpdates()).ok, false);
  assert.equal(feedCalls, 0);
  assert.equal(autoUpdater.quitAndInstallCalls.length, 0);
});
