const { ipcMain } = require('electron');
const { exec } = require('child_process');

class GitModule {
  constructor(manager) {
    this.manager = manager;
  }

  init() {
    this.registerIpc();
  }

  async runGit(args) {
    const fsModule = this.manager.getModule('fileSystem');
    const permModule = this.manager.getModule('permissions');
    const logger = this.manager.getModule('logger');

    const cwd = fsModule.getWorkspace();
    if (!cwd) {
      throw new Error('No active workspace mounted. Mount a folder using "/open" first.');
    }

    const fullCmd = `git ${args.join(' ')}`;
    const authorized = await permModule.requestPermission('executeCommands', fullCmd);
    if (!authorized) {
      throw new Error('Action blocked: Git command execution rejected.');
    }

    logger.info(`Running Git command: ${fullCmd} inside ${cwd}`);

    return new Promise((resolve) => {
      exec(fullCmd, { cwd }, (err, stdout, stderr) => {
        resolve({
          exitCode: err ? err.code || 1 : 0,
          stdout: stdout || '',
          stderr: stderr || ''
        });
      });
    });
  }

  registerIpc() {
    ipcMain.handle('git-exec', async (event, args) => {
      return await this.runGit(args);
    });
  }
}

module.exports = GitModule;