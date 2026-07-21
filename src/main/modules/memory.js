const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

class MemoryModule {
  constructor(manager) {
    this.manager = manager;
    this.memoryPath = null;
    this.memoryData = this.getDefaultMemory();
  }

  init() {
    this.registerIpc();
  }

  getDefaultMemory() {
    return {
      architecture: 'Not defined yet. Prompt GemCode to describe the project architecture to populate.',
      codingConventions: 'Not defined yet. Standard Javascript/ES6 practices by default.',
      importantFiles: [],
      currentTask: 'Awaiting user instructions.',
      recentEdits: []
    };
  }

  loadMemory() {
    const fsModule = this.manager.getModule('fileSystem');
    const workspace = fsModule.getWorkspace();
    
    if (!workspace) {
      this.memoryPath = null;
      this.memoryData = this.getDefaultMemory();
      return;
    }

    this.memoryPath = path.join(workspace, '.gemcode-memory.json');
    try {
      if (fs.existsSync(this.memoryPath)) {
        const raw = fs.readFileSync(this.memoryPath, 'utf8');
        this.memoryData = JSON.parse(raw);
      } else {
        this.memoryData = this.getDefaultMemory();
        this.saveMemory();
      }
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to load workspace memory', err);
      this.memoryData = this.getDefaultMemory();
    }
  }

  saveMemory() {
    if (!this.memoryPath) return;
    try {
      fs.writeFileSync(this.memoryPath, JSON.stringify(this.memoryData, null, 2), 'utf8');
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to save workspace memory', err);
    }
  }

  updateMemory(key, value) {
    this.loadMemory();
    this.memoryData[key] = value;
    this.saveMemory();
  }

  getMemory() {
    this.loadMemory();
    return this.memoryData;
  }

  registerIpc() {
    ipcMain.handle('memory-get', () => {
      return this.getMemory();
    });

    ipcMain.handle('memory-set', (event, key, value) => {
      this.updateMemory(key, value);
      return true;
    });
  }
}

module.exports = MemoryModule;