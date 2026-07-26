const { app, BrowserWindow } = require('electron');
const path = require('path');
const ModuleManager = require('./src/main/moduleManager');

let mainWindow;
let moduleManager;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 600,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: "GemCode",
    backgroundColor: "#121212",
  });

  mainWindow.loadFile(path.join(__dirname, 'src/renderer/index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Expose the Window to the Module System
  moduleManager.setMainWindow(mainWindow);

  return mainWindow;
}

app.whenReady().then(() => {
  if (typeof app.setIcon === 'function') {
    app.setIcon(path.join(__dirname, 'icon.png'));
  }

  moduleManager = new ModuleManager();
  moduleManager.initialize();

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});