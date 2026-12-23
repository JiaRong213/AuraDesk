import { app, globalShortcut, session } from 'electron';
import { registerIpcHandlers } from './ipcHandlers';
import { OverlayManager } from './overlayManager';
import { StorageService } from './storage';
import { win32 } from './win32';

let storage: StorageService | null = null;
let overlays: OverlayManager | null = null;

// Always restore Windows taskbar & AppBar work area on unexpected termination
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    win32.removeTopAppBar();
    win32.restoreTaskbarIfHidden();
    app.quit();
  });
}

process.on('uncaughtException', (err) => {
  console.error('[AuraDesk] Uncaught exception:', err);
  win32.removeTopAppBar();
  win32.restoreTaskbarIfHidden();
});

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    overlays?.openSettings();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.auradesk.app');

    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => {
      cb(false);
    });

    if (app.isPackaged) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self';",
            ],
          },
        });
      });
    }

    storage = new StorageService();
    overlays = new OverlayManager(storage);
    registerIpcHandlers(overlays, storage);
    await overlays.init();

    try {
      globalShortcut.register('CommandOrControl+Alt+G', () => {
        overlays?.toggleGameMode();
      });
    } catch {
      // ignore if another app holds the shortcut
    }
  });

  app.on('before-quit', () => {
    win32.removeTopAppBar();
    win32.restoreTaskbarIfHidden();
    if (overlays) {
      void overlays.shutdown();
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    win32.removeTopAppBar();
    win32.restoreTaskbarIfHidden();
  });

  // Keep running in system tray even when Settings window closes
  app.on('window-all-closed', () => {
    // Desktop beautifier stays alive via tray until explicitly exited
  });
}
