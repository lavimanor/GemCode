const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  config: {
    get: (key) => ipcRenderer.invoke('config-get', key),
    set: (key, value) => ipcRenderer.invoke('config-set', key, value),
  },
  checkKeyStatus: () => ipcRenderer.invoke('check-key-status'),
  gemini: {
    query: (prompt, model) => ipcRenderer.send('gemini-query', { prompt, model }),
    listModels: () => ipcRenderer.invoke('gemini-list-models'),
    onChunk: (callback) => {
      ipcRenderer.removeAllListeners('gemini-chunk');
      ipcRenderer.on('gemini-chunk', (event, text) => callback(text));
    },
    onEnd: (callback) => {
      ipcRenderer.removeAllListeners('gemini-end');
      ipcRenderer.on('gemini-end', (event) => callback());
    },
    onError: (callback) => {
      ipcRenderer.removeAllListeners('gemini-error');
      ipcRenderer.on('gemini-error', (event, error) => callback(error));
    },
    onTokens: (callback) => {
      ipcRenderer.removeAllListeners('gemini-tokens');
      ipcRenderer.on('gemini-tokens', (event, tokens) => callback(tokens));
    }
  },
  conversation: {
    getCount: () => ipcRenderer.invoke('conversation-get-count'),
    clear: () => ipcRenderer.invoke('conversation-clear'),
  },
  sessions: {
    list: (type) => ipcRenderer.invoke('sessions-list', type),
    get: (id) => ipcRenderer.invoke('sessions-get', id),
    save: (session) => ipcRenderer.invoke('sessions-save', session),
    delete: (id) => ipcRenderer.invoke('sessions-delete', id),
    generateTitle: (prompt, response) => ipcRenderer.invoke('sessions-generate-title', { prompt, response }),
  },
  workspace: {
    open: () => ipcRenderer.invoke('workspace-open'),
    get: () => ipcRenderer.invoke('workspace-get'),
  },
  indexer: {
    build: () => ipcRenderer.invoke('indexer-build'),
    get: () => ipcRenderer.invoke('indexer-get'),
  },
  permissions: {
    get: () => ipcRenderer.invoke('permissions-get'),
    set: (op, val) => ipcRenderer.invoke('permissions-set', op, val),
  },
  onPermissionRequest: (callback) => {
    ipcRenderer.removeAllListeners('permission-request');
    ipcRenderer.on('permission-request', (event, data) => callback(data));
  },
  respondToPermission: (requestId, choice) => {
    ipcRenderer.send(`permission-response-${requestId}`, choice);
  },
  agent: {
    query: (prompt) => ipcRenderer.send('agent-query', prompt),
    onLog: (callback) => {
      ipcRenderer.removeAllListeners('agent-log');
      ipcRenderer.on('agent-log', (event, message) => callback(message));
    },
    onLogOutput: (callback) => {
      ipcRenderer.removeAllListeners('agent-log-output');
      ipcRenderer.on('agent-log-output', (event, text) => callback(text));
    },
    onDiff: (callback) => {
      ipcRenderer.removeAllListeners('agent-diff');
      ipcRenderer.on('agent-diff', (event, data) => callback(data));
    },
    onFinished: (callback) => {
      ipcRenderer.removeAllListeners('agent-finished');
      ipcRenderer.on('agent-finished', (event) => callback());
    }
  },
  command: {
    write: (text) => ipcRenderer.send('command-input', text),
    onStart: (callback) => {
      ipcRenderer.removeAllListeners('command-start');
      ipcRenderer.on('command-start', (event, cmd) => callback(cmd));
    },
    onStdout: (callback) => {
      ipcRenderer.removeAllListeners('command-stdout');
      ipcRenderer.on('command-stdout', (event, text) => callback(text));
    },
    onStderr: (callback) => {
      ipcRenderer.removeAllListeners('command-stderr');
      ipcRenderer.on('command-stderr', (event, text) => callback(text));
    },
    onEnd: (callback) => {
      ipcRenderer.removeAllListeners('command-end');
      ipcRenderer.on('command-end', (event, code) => callback(code));
    }
  },
  git: {
    exec: (args) => ipcRenderer.invoke('git-exec', args),
  },
  memory: {
    get: () => ipcRenderer.invoke('memory-get'),
    set: (key, val) => ipcRenderer.invoke('memory-set', key, val),
  },
  plugins: {
    load: () => ipcRenderer.invoke('plugins-load'),
    runCommand: (command, args) => ipcRenderer.invoke('plugins-run-command', command, args),
  }
});