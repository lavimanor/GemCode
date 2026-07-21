const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

class ConfigModule {
  constructor(manager) {
    this.manager = manager;
    this.configPath = path.join(app.getPath('userData'), 'config.json');
    this.config = {};
  }

  init() {
    this.loadConfig();
    this.registerIpc();
  }

  loadConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        this.config = JSON.parse(raw);
      } else {
        this.config = this.getDefaultConfig();
        this.saveConfig();
      }
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to load config', err);
      this.config = this.getDefaultConfig();
    }
  }

  getDefaultConfig() {
    return {
      model: 'gemini-2.5-flash', // Updated to modern GA model
      temperature: 0.2,
      theme: 'dark',
      permissions: {
        readFiles: 'allow',
        editFiles: 'ask',
        executeCommands: 'ask',
        deleteFiles: 'ask'
      },
      indexing: {
        exclude: ['node_modules', '.git', 'dist', 'build']
      }
    };
  }

  saveConfig() {
    try {
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to save config', err);
    }
  }

  registerIpc() {
    ipcMain.handle('config-get', (event, key) => {
      if (!key) return this.config;
      return this.config[key];
    });

    ipcMain.handle('config-set', (event, key, value) => {
      this.config[key] = value;
      this.saveConfig();
      return true;
    });
  }
}

module.exports = ConfigModule;