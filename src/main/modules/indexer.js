const { ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

class IndexerModule {
  constructor(manager) {
    this.manager = manager;
    this.index = null;
  }

  init() {
    this.registerIpc();
  }

  clearIndex() {
    this.index = null;
  }

  getLanguage(ext) {
    const map = {
      '.js': 'javascript',
      '.jsx': 'javascript',
      '.ts': 'typescript',
      '.tsx': 'typescript',
      '.html': 'html',
      '.css': 'css',
      '.json': 'json',
      '.md': 'markdown',
      '.py': 'python',
      '.rs': 'rust',
      '.go': 'go',
      '.cpp': 'cpp',
      '.h': 'cpp',
      '.cs': 'csharp',
      '.java': 'java',
      '.sh': 'shell'
    };
    return map[ext.toLowerCase()] || 'plaintext';
  }

  async buildIndex() {
    const fsModule = this.manager.getModule('fileSystem');
    const configModule = this.manager.getModule('config');
    const logger = this.manager.getModule('logger');

    const workspace = fsModule.getWorkspace();
    if (!workspace) {
      throw new Error('No workspace mounted. Run "/open" to load a project.');
    }

    const excludes = configModule?.config?.indexing?.exclude || ['node_modules', '.git', 'dist'];
    const indexResults = {
      timestamp: Date.now(),
      workspace,
      files: {}
    };

    logger.info(`Starting indexing scan inside: ${workspace}`);

    const walk = (dir) => {
      const list = fs.readdirSync(dir);
      for (const file of list) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);

        if (excludes.includes(file)) continue;

        if (stat.isDirectory()) {
          walk(fullPath);
        } else {
          const relPath = path.relative(workspace, fullPath);
          const ext = path.extname(file);
          
          indexResults.files[relPath] = {
            size: stat.size,
            mtime: stat.mtimeMs,
            lang: this.getLanguage(ext)
          };
        }
      }
    };

    try {
      walk(workspace);
      this.index = indexResults;
      logger.info(`Scan finished. Cataloged ${Object.keys(indexResults.files).length} files.`);
      return indexResults;
    } catch (err) {
      logger.error('Index pass aborted', err);
      throw err;
    }
  }

  registerIpc() {
    ipcMain.handle('indexer-build', async () => {
      return await this.buildIndex();
    });

    ipcMain.handle('indexer-get', () => {
      return this.index;
    });
  }
}

module.exports = IndexerModule;