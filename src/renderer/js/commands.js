import { state } from './state.js';
import { updateStatusBar } from './statusBar.js';
import { syncPermissionPresetUI } from './permissionsUI.js';
import { updateSidebarContent } from './codeView.js';

function appendLine(text, type = '') {
  const outputArea = document.getElementById('output-area');
  if (!outputArea) return;
  const line = document.createElement('div');
  line.classList.add('line');
  if (type) line.classList.add(type);
  line.textContent = text;
  outputArea.appendChild(line);
}

export async function handleCommand(input) {
  const parts = input.split(/\s+/);
  const command = parts[0].toLowerCase();
  const args = parts.slice(1);

  if (state.registeredPluginCommands.includes(command)) {
    appendLine(`Executing workspace plugin command: ${command}...`, 'system');
    try {
      const res = await window.api.plugins.runCommand(command, args);
      appendLine(res, 'info');
    } catch (err) {
      appendLine(`Plugin execution failed: ${err.message}`, 'error');
    }
    return;
  }

  switch (command) {
    case '/help':
      appendLine('Available Commands:', 'info');
      appendLine('  /help                    Show this message', 'system');
      appendLine('  /open                    Open folder picker to mount workspace', 'system');
      appendLine('  /theme <light|dark>      Toggle theme configurations', 'system');
      appendLine('  /index                   Re-scan and index files', 'system');
      appendLine('  /status                  Check configuration properties', 'system');
      appendLine('  /git <git-command>       Execute git actions', 'system');
      appendLine('  /model <name>            Switch Gemini model', 'system');
      appendLine('  /clear                   Clear screen', 'system');
      break;

    case '/clear':
      const outputArea = document.getElementById('output-area');
      if (outputArea) outputArea.innerHTML = '';
      break;

    case '/theme':
      if (args.length > 0) {
        const newTheme = args[0].toLowerCase();
        if (['light', 'dark'].includes(newTheme)) {
          await window.api.config.set('theme', newTheme);
          document.body.setAttribute('data-theme', newTheme);
          appendLine(`Switched theme to: ${newTheme}`, 'info');
          await updateStatusBar();
        }
      }
      break;

    case '/open':
      try {
        const workspacePath = await window.api.workspace.open();
        if (workspacePath) {
          appendLine(`Workspace set: ${workspacePath}`, 'info');
          await window.api.indexer.build();
          await updateSidebarContent();
          await updateStatusBar();
        }
      } catch (err) {
        appendLine(`Load Error: ${err.message}`, 'error');
      }
      break;

    case '/index':
      try {
        await window.api.indexer.build();
        await updateSidebarContent();
        appendLine('Index scanning completed successfully.', 'info');
      } catch (err) {
        appendLine(`Error: ${err.message}`, 'error');
      }
      break;

    case '/model':
      if (args.length > 0) {
        await window.api.config.set('model', args[0]);
        appendLine(`Switched active model to: ${args[0]}`, 'info');
        await updateStatusBar();
      }
      break;

    default:
      appendLine(`Unknown command: ${command}`, 'error');
  }
}