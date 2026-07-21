const { ipcMain } = require('electron');

class ConversationModule {
  constructor(manager) {
    this.manager = manager;
    this.history = [];
  }

  init() {
    this.registerIpc();
  }

  getHistory() {
    return this.history;
  }

  addMessage(role, text) {
    this.history.push({
      role: role === 'assistant' ? 'model' : role,
      parts: [{ text }]
    });
  }

  clear() {
    this.history = [];
  }

  registerIpc() {
    ipcMain.handle('conversation-get-count', () => {
      return this.history.length;
    });

    ipcMain.handle('conversation-clear', () => {
      this.clear();
      return true;
    });
  }
}

module.exports = ConversationModule;