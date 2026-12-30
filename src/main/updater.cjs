'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');

function formatLogValue(value) {
  if (value instanceof Error) return value.stack || value.message;
  if (typeof value === 'string') return value;
  try {
    const encoded = JSON.stringify(value);
    return encoded === undefined ? String(value) : encoded;
  } catch {
    return String(value);
  }
}

function createUpdaterLogger(logPath, output = console) {
  let writeQueue = Promise.resolve();
  const write = (level, values) => {
    const line = '[' + new Date().toISOString() + '] [' + level.toUpperCase() + '] ' +
      values.map(formatLogValue).join(' ') + '\n';
    writeQueue = writeQueue
      .then(async () => {
        await fs.mkdir(path.dirname(logPath), { recursive: true });
        await fs.appendFile(logPath, line, 'utf8');
      })
      .catch(() => undefined);
    try {
      const method = output && (output[level] || output.log);
      if (typeof method === 'function') method.call(output, '[updater]', ...values);
    } catch {
      // Logging must never interrupt the update lifecycle.
    }
  };
  return {
    info: (...values) => write('info', values),
    warn: (...values) => write('warn', values),
    error: (...values) => write('error', values),
    debug: (...values) => write('debug', values),
    logPath,
  };
}

function createUpdaterController(options) {
  const {
    app,
    autoUpdater,
    send = () => undefined,
    logger = console,
    checkIntervalHours = 1,
    checkIntervalMinutes,
    startupDelayMs = 1000,
    platform = process.platform,
    timers = globalThis,
    timingFilePath,
  } = options || {};

  if (!app || !autoUpdater) throw new TypeError('createUpdaterController requires app and autoUpdater.');

  let initialized = false;
  let started = false;
  let checking = false;
  let downloading = false;
  let updateDownloaded = false;
  let installing = false;
  let latestVersion = '';
  let startupTimer = null;
  let intervalTimer = null;
  const installMarkerPath = timingFilePath || (typeof app.getPath === 'function'
    ? path.join(app.getPath('userData'), 'logs', 'install-timing.json')
    : null);
  const isSupported = () => Boolean(app.isPackaged && platform === 'win32');

  function publish(state, message, extra = {}) {
    const event = { state, message, ...extra };
    try { logger.info('[state]', state, message); } catch {}
    try {
      send(event);
    } catch (error) {
      try { logger.warn('Unable to deliver updater state to renderer:', error); } catch {}
    }
    return event;
  }

  function reportError(error) {
    const message = error && error.message ? error.message : String(error);
    checking = false;
    downloading = false;
    installing = false;
    try { logger.error('Update operation failed:', error); } catch {}
    publish('error', 'Ошибка обновления: ' + message, latestVersion ? { version: latestVersion } : {});
    return { ok: false, message };
  }

  function initialize() {
    if (initialized) return isSupported();
    initialized = true;
    if (!isSupported()) return false;

    if (installMarkerPath) {
      try {
        if (fsSync.existsSync(installMarkerPath)) {
          const marker = JSON.parse(fsSync.readFileSync(installMarkerPath, 'utf8'));
          fsSync.unlinkSync(installMarkerPath);
          const elapsedMs = Math.max(0, Date.now() - Number(marker.requestedAt || Date.now()));
          logger.info('Update restart completed; from:', marker.fromVersion || 'unknown',
            'to:', app.getVersion(), 'totalMs:', elapsedMs, 'installerTarget:', marker.toVersion || 'unknown');
        }
      } catch (error) {
        try { logger.warn('Could not read previous update timing marker:', error); } catch {}
      }
    }

    // Download in the background. Install silently on normal app exit, like Spotify.
    // The user can still choose the explicit restart button to apply it immediately.
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    // Keep electron-updater's blockmap-based differential downloads enabled.
    autoUpdater.disableDifferentialDownload = false;
    autoUpdater.crossOriginHeaders = () => [];
    autoUpdater.logger = logger;

    autoUpdater.on('checking-for-update', () => {
      checking = true;
      publish('checking', 'Проверяем обновления…');
    });

    autoUpdater.on('update-available', info => {
      latestVersion = String(info && info.version ? info.version : '');
      downloading = Boolean(autoUpdater.autoDownload);
      updateDownloaded = false;
      publish('available', 'Найдена версия ' + (latestVersion || 'новая') + '. Загружаем обновление в фоне…',
        latestVersion ? { version: latestVersion } : {});
    });

    autoUpdater.on('update-not-available', info => {
      checking = false;
      downloading = false;
      if (updateDownloaded) return;
      const version = String((info && info.version) || app.getVersion());
      latestVersion = version;
      publish('current', 'Установлена последняя версия CodePilot ' + version + '.', { version });
    });

    autoUpdater.on('download-progress', progress => {
      downloading = true;
      const value = Number(progress && progress.percent);
      const percent = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
      const transferred = Number(progress && progress.transferred) || 0;
      const total = Number(progress && progress.total) || 0;
      publish('downloading', 'Загрузка CodePilot ' + (latestVersion || '') + ': ' + percent + '%', {
        version: latestVersion || undefined, percent, transferred, total,
      });
    });

    autoUpdater.on('update-downloaded', info => {
      latestVersion = String((info && info.version) || latestVersion || '');
      checking = false;
      downloading = false;
      updateDownloaded = true;
      // Pass this exact app-process PID to the NSIS update check. The installer waits
      // for this process to exit instead of enumerating all processes through WMI.
      process.env.CODEPILOT_UPDATE_PARENT_PID = String(process.pid);
      publish('downloaded',
        'Обновление ' + (latestVersion || '') + ' загружено и проверено. Оно установится автоматически при закрытии CodePilot. Можно перезапустить и обновить сейчас.',
        { version: latestVersion || undefined, percent: 100 });
    });

    autoUpdater.on('update-cancelled', info => {
      latestVersion = String((info && info.version) || latestVersion || '');
      downloading = false;
      updateDownloaded = false;
      publish('error', 'Загрузка обновления была отменена. CodePilot продолжает работать.',
        latestVersion ? { version: latestVersion } : {});
    });

    autoUpdater.on('error', error => reportError(error));
    if (typeof app.on === 'function') {
      app.on('before-quit-for-update', () => {
        try { logger.info('electron-updater started the update handoff.'); } catch {}
      });
    }

    try { logger.info('Updater initialized. App version:', app.getVersion(), 'Platform:', platform); } catch {}
    return true;
  }

  async function checkForUpdates() {
    if (!isSupported()) {
      return { ok: false, message: 'Автообновление доступно только в установленной Windows-версии CodePilot.' };
    }
    if (!initialized) initialize();
    if (installing) return { ok: false, message: 'Установка обновления уже запускается.' };
    if (updateDownloaded) return { ok: true, message: 'Обновление уже загружено и установится при закрытии приложения.' };
    if (checking || downloading) return { ok: true, message: 'Проверка или загрузка уже выполняется.' };

    checking = true;
    publish('checking', 'Проверяем обновления…');
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (error) {
      return reportError(error);
    } finally {
      checking = false;
    }
  }

  function installUpdate() {
    if (!isSupported()) {
      return { ok: false, message: 'Установка обновления доступна только в установленной Windows-версии CodePilot.' };
    }
    if (!initialized) initialize();
    if (installing) return { ok: false, message: 'Установка обновления уже запускается.' };
    if (!updateDownloaded) return { ok: false, message: 'Обновление ещё не скачано и не проверено.' };

    installing = true;
    const installRequestedAt = Date.now();
    if (installMarkerPath) {
      try {
        fsSync.mkdirSync(path.dirname(installMarkerPath), { recursive: true });
        fsSync.writeFileSync(installMarkerPath, JSON.stringify({
          requestedAt: installRequestedAt,
          fromVersion: app.getVersion(),
          toVersion: latestVersion,
          pid: process.pid,
        }), 'utf8');
      } catch (error) {
        installing = false;
        try { logger.error('Could not persist update timing marker:', error); } catch {}
        return { ok: false, message: 'Не удалось сохранить журнал установки обновления.' };
      }
    }
    try { logger.info('Install requested; from:', app.getVersion(), 'to:', latestVersion || 'unknown'); } catch {}
    publish('installing',
      'Установка CodePilot ' + (latestVersion || '') + ' запускается. Приложение перезапустится автоматически.',
      latestVersion ? { version: latestVersion } : {});

    try {
      autoUpdater.quitAndInstall(true, true);
      return { ok: true, message: 'Установщик запущен.' };
    } catch (error) {
      if (installMarkerPath) {
        try { fsSync.unlinkSync(installMarkerPath); } catch {}
      }
      return reportError(error);
    }
  }

  function start() {
    if (!isSupported()) return false;
    if (!initialize() || started) return started;
    started = true;
    const delay = Math.max(250, Number(startupDelayMs) || 1000);
    const configuredMinutes = Number(checkIntervalMinutes);
    const intervalMinutes = Number.isFinite(configuredMinutes) && configuredMinutes > 0
      ? Math.max(1, configuredMinutes)
      : Math.max(1, Number(checkIntervalHours) || 1) * 60;
    startupTimer = timers.setTimeout(() => { void checkForUpdates(); }, delay);
    intervalTimer = timers.setInterval(() => { void checkForUpdates(); }, intervalMinutes * 60 * 1000);
    if (startupTimer && typeof startupTimer.unref === 'function') startupTimer.unref();
    if (intervalTimer && typeof intervalTimer.unref === 'function') intervalTimer.unref();
    try { logger.info('Automatic checks scheduled. Startup delay:', delay, 'ms; interval:', intervalMinutes, 'minutes.'); } catch {}
    return true;
  }

  function stop() {
    if (startupTimer) timers.clearTimeout(startupTimer);
    if (intervalTimer) timers.clearInterval(intervalTimer);
    startupTimer = null;
    intervalTimer = null;
    started = false;
  }

  return { initialize, start, stop, checkForUpdates, installUpdate };
}

module.exports = { createUpdaterController, createUpdaterLogger };
