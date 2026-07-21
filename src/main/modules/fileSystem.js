const { ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

class FileSystemModule {
  constructor(manager) {
    this.manager = manager;
    this.workspacePath = null;
  }

  init() {
    this.registerIpc();
  }

  setWorkspace(dirPath) {
    this.workspacePath = path.resolve(dirPath);
    this.manager.getModule('logger')?.info(`Workspace set to: ${this.workspacePath}`);
    
    const indexer = this.manager.getModule('indexer');
    if (indexer) {
      indexer.clearIndex();
    }
  }

  getWorkspace() {
    return this.workspacePath;
  }

  // Prevents directory traversal attacks
  isSafePath(targetPath) {
    if (!this.workspacePath) return false;
    const resolvedTarget = path.resolve(targetPath);
    return resolvedTarget.toLowerCase().startsWith(this.workspacePath.toLowerCase());
  }

  async selectWorkspace() {
    const win = this.manager.getMainWindow();
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const selectedPath = result.filePaths[0];
    this.setWorkspace(selectedPath);
    return selectedPath;
  }

  async readFile(targetPath) {
    const permModule = this.manager.getModule('permissions');

    if (!this.isSafePath(targetPath)) {
      throw new Error('Access denied: Path resides outside workspace sandbox.');
    }

    const authorized = await permModule.requestPermission('readFiles', path.basename(targetPath));
    if (!authorized) {
      throw new Error('Action blocked: readFiles permission rejected.');
    }

    return fs.readFileSync(targetPath, 'utf8');
  }

  async writeFile(targetPath, content) {
    const permModule = this.manager.getModule('permissions');

    if (!this.isSafePath(targetPath)) {
      throw new Error('Access denied: Path resides outside workspace sandbox.');
    }

    const authorized = await permModule.requestPermission('editFiles', path.basename(targetPath));
    if (!authorized) {
      throw new Error('Action blocked: editFiles permission rejected.');
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content, 'utf8');
    return true;
  }

  async deleteFile(targetPath) {
    const permModule = this.manager.getModule('permissions');

    if (!this.isSafePath(targetPath)) {
      throw new Error('Access denied: Path resides outside workspace sandbox.');
    }

    const authorized = await permModule.requestPermission('deleteFiles', path.basename(targetPath));
    if (!authorized) {
      throw new Error('Action blocked: deleteFiles permission rejected.');
    }

    if (fs.existsSync(targetPath)) {
      const stats = fs.statSync(targetPath);
      if (stats.isDirectory()) {
        fs.rmSync(targetPath, { recursive: true, force: true });
      } else {
        fs.unlinkSync(targetPath);
      }
      return true;
    }
    return false;
  }

  registerIpc() {
    ipcMain.handle('workspace-open', async () => {
      return await this.selectWorkspace();
    });

    ipcMain.handle('workspace-get', () => {
      return this.workspacePath;
    });

    ipcMain.handle('file-read', async (event, targetPath) => {
      return await this.readFile(targetPath);
    });

    ipcMain.handle('file-write', async (event, targetPath, content) => {
      return await this.writeFile(targetPath, content);
    });

    ipcMain.handle('file-delete', async (event, targetPath) => {
      return await this.deleteFile(targetPath);
    });
  }
}

module.exports = FileSystemModule;