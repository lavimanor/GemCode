const { ipcMain } = require('electron');
const { spawn } = require('child_process');

class CommandExecModule {
  constructor(manager) {
    this.manager = manager;
    this.activeProcess = null;
  }

  init() {
    this.registerIpc();
  }

  async execute(command, event) {
    const fsModule = this.manager.getModule('fileSystem');
    const permModule = this.manager.getModule('permissions');
    const logger = this.manager.getModule('logger');

    const cwd = fsModule.getWorkspace();
    if (!cwd) {
      throw new Error('No active workspace mounted. Mount a folder using "/open" first.');
    }

    const authorized = await permModule.requestPermission('executeCommands', command);
    if (!authorized) {
      throw new Error('Action blocked: shell execution permission rejected.');
    }

    logger.info(`Running shell command: ${command} inside ${cwd}`);

    return new Promise((resolve) => {
      // Notify renderer that a streamed command session started
      event.sender.send('command-start', command);

      const child = spawn(command, {
        cwd,
        shell: true,
        env: process.env
      });

      this.activeProcess = child;
      let stdoutAccumulated = '';
      let stderrAccumulated = '';
      let isResolved = false;

      // Immediately close standard input. This sends an EOF signal.
      // If a script tries to prompt interactively, it exits/fails immediately
      // instead of hanging the agent execution loop.
      child.stdin.end();

      // Absolute safety timeout: kill process if it runs longer than 30 seconds
      const timeoutId = setTimeout(() => {
        if (!isResolved && this.activeProcess === child) {
          logger.warn(`Command timed out after 30s: ${command}. Terminating process tree...`);
          event.sender.send('command-stderr', `\n⚠️ [TIMEOUT] Command execution exceeded 30 seconds. Process killed.\n`);
          try {
            child.kill();
          } catch (_) {}
          cleanupAndResolve(-1);
        }
      }, 30000);

      const cleanupAndResolve = (code) => {
        if (isResolved) return;
        isResolved = true;
        clearTimeout(timeoutId);
        this.activeProcess = null;
        event.sender.send('command-end', code);
        resolve({
          exitCode: code ?? 0,
          stdout: stdoutAccumulated,
          stderr: stderrAccumulated
        });
      };

      child.stdout.on('data', (chunk) => {
        const text = chunk.toString();
        stdoutAccumulated += text;
        event.sender.send('command-stdout', text);
      });

      child.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderrAccumulated += text;
        event.sender.send('command-stderr', text);
      });

      child.on('error', (err) => {
        logger.error(`Failed to start command: ${err.message}`);
        event.sender.send('command-stderr', `System Error: ${err.message}\n`);
        cleanupAndResolve(-1);
      });

      child.on('exit', (code) => {
        cleanupAndResolve(code);
      });

      child.on('close', (code) => {
        cleanupAndResolve(code);
      });
    });
  }

  registerIpc() {
    // Retained for IPC interface compatibility
    ipcMain.on('command-input', () => {});
  }
}

module.exports = CommandExecModule;