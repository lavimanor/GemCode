const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

class PluginsModule {
  constructor(manager) {
    this.manager = manager;
    this.loadedPlugins = {};
  }

  init() {
    this.registerIpc();
  }

  loadPlugins() {
    const fsModule = this.manager.getModule('fileSystem');
    const logger = this.manager.getModule('logger');
    const workspace = fsModule.getWorkspace();

    this.loadedPlugins = {};

    if (!workspace) return;

    const pluginsDir = path.join(workspace, '.gemcode-plugins');
    if (!fs.existsSync(pluginsDir)) return;

    try {
      const files = fs.readdirSync(pluginsDir);
      for (const file of files) {
        if (file.endsWith('.js')) {
          const pluginPath = path.join(pluginsDir, file);
          
          // Clears CommonJS require cache to support Hot-Reloading dynamically on scan
          delete require.cache[require.resolve(pluginPath)];
          
          const pluginInit = require(pluginPath);
          const pluginInstance = pluginInit(this.manager);
          
          if (pluginInstance && pluginInstance.name) {
            this.loadedPlugins[pluginInstance.name] = pluginInstance;
            logger.info(`Workspace plugin loaded: ${pluginInstance.name}`);
          }
        }
      }
    } catch (err) {
      logger.error('Failed to parse workspace plugins', err);
    }
  }

  getCommandModifiers() {
    const modifiers = {};
    for (const name in this.loadedPlugins) {
      const plugin = this.loadedPlugins[name];
      if (plugin.commands) {
        Object.assign(modifiers, plugin.commands);
      }
    }
    return modifiers;
  }

  getPromptModifiers(prompt) {
    let modifiedPrompt = prompt;
    for (const name in this.loadedPlugins) {
      const plugin = this.loadedPlugins[name];
      if (typeof plugin.modifyPrompt === 'function') {
        modifiedPrompt = plugin.modifyPrompt(modifiedPrompt);
      }
    }
    return modifiedPrompt;
  }

  registerIpc() {
    ipcMain.handle('plugins-load', () => {
      this.loadPlugins();
      return Object.keys(this.getCommandModifiers());
    });

    ipcMain.handle('plugins-run-command', async (event, command, args) => {
      const modifiers = this.getCommandModifiers();
      if (modifiers[command]) {
        return await modifiers[command](args);
      }
      throw new Error(`Plugin command '${command}' is not registered.`);
    });
  }
}

module.exports = PluginsModule;