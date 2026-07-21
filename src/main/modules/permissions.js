const { ipcMain } = require('electron');

class PermissionsModule {
  constructor(manager) {
    this.manager = manager;
  }

  init() {
    this.registerIpc();
  }

  async requestPermission(operation, detail = '') {
    const configModule = this.manager.getModule('config');
    const logger = this.manager.getModule('logger');
    
    if (!configModule.config.permissions) {
      configModule.config.permissions = {};
    }

    const mode = configModule.config.permissions[operation] || 'ask';

    if (mode === 'allow') return true;
    if (mode === 'deny') {
      logger.warn(`Permission blocked by policy: ${operation} (${detail})`);
      return false;
    }

    const win = this.manager.getMainWindow();
    if (!win) return false;

    logger.info(`Suspending execution: requesting user consent for ${operation} (${detail})`);
    
    return new Promise((resolve) => {
      const requestId = `${operation}-${Date.now()}-${Math.random()}`;
      
      ipcMain.once(`permission-response-${requestId}`, (event, choice) => {
        logger.info(`Received consent response: ${choice}`);
        if (choice === 'always-allow') {
          configModule.config.permissions[operation] = 'allow';
          configModule.saveConfig();
          resolve(true);
        } else if (choice === 'always-deny') {
          configModule.config.permissions[operation] = 'deny';
          configModule.saveConfig();
          resolve(false);
        } else if (choice === 'allow') {
          resolve(true);
        } else {
          resolve(false);
        }
      });

      win.webContents.send('permission-request', { requestId, operation, detail });
    });
  }

  registerIpc() {
    ipcMain.handle('permissions-get', () => {
      const configModule = this.manager.getModule('config');
      return configModule?.config?.permissions || {};
    });

    ipcMain.handle('permissions-set', (event, operation, value) => {
      const configModule = this.manager.getModule('config');
      if (!configModule.config.permissions) configModule.config.permissions = {};
      configModule.config.permissions[operation] = value;
      configModule.saveConfig();
      return true;
    });
  }
}

module.exports = PermissionsModule;