'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const { createUpdaterController } = require('./updater.cjs');

function createHarness(overrides = {}) {
  const app = new EventEmitter();
  app.isPackaged = overrides.isPackaged ?? true;
  app.getVersion = () => '0.4.0';

  const autoUpdater = new EventEmitter();
  autoUpdater.checkForUpdates = overrides.checkForUpdates || (async () => ({ isUpdateAvailable: true }));
  autoUpdater.quitAndInstallCalls = [];
  autoUpdater.quitAndInstall = (...args) => autoUpdater.quitAndInstallCalls.push(args);

  const events = [];
  const logger = { info() {}, warn() {}, error() {}, debug() {} };
  const controller = createUpdaterController({
    app, autoUpdater, send: event => events.push(event), logger,
    platform: overrides.platform || 'win32',
    checkIntervalHours: 1, startupDelayMs: 3000,
  });
  controller.initialize();
  return { app, autoUpdater, controller, events };
}

test('updater silently downloads and installs on normal app quit', () => {
  const { autoUpdater } = createHarness();
  assert.equal(autoUpdater.autoDownload, true);
  assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  assert.equal(typeof autoUpdater.crossOriginHeaders, 'function');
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
