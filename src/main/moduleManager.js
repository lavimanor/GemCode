const path = require('path');
const fs = require('fs');

class ModuleManager {
  constructor() {
    this.modules = {};
    this.mainWindow = null;
  }

  setMainWindow(win) {
    this.mainWindow = win;
  }

  getMainWindow() {
    return this.mainWindow;
  }

  initialize() {
    const modulesDir = path.join(__dirname, 'modules');
    if (!fs.existsSync(modulesDir)) {
      fs.mkdirSync(modulesDir, { recursive: true });
    }

    const coreModules = [
      'logger', 
      'config', 
      'conversation', 
      'gemini',
      'permissions',
      'fileSystem',
      'indexer',
      'commandExec',
      'agentLoop',
      'git',
      'memory',
      'plugins',
      'sessions' // Added Sessions Persistence Module
    ];

    for (const modName of coreModules) {
      try {
        const ModuleClass = require(`./modules/${modName}`);
        const instance = new ModuleClass(this);
        instance.init();
        this.modules[modName] = instance;
        this.getModule('logger')?.info(`Module loaded: ${modName}`);
      } catch (err) {
        console.error(`Failed to load module "${modName}":`, err);
      }
    }
  }

  getModule(name) {
    return this.modules[name];
  }
}

module.exports = ModuleManager;