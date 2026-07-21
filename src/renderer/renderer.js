const outputArea = document.getElementById('output-area');
const terminalInput = document.getElementById('terminal-input');
const statusModel = document.getElementById('status-model');
const statusKey = document.getElementById('status-key');
const sidebar = document.getElementById('sidebar');
const sidebarCloseBtn = document.getElementById('sidebar-close-btn');

let isGenerating = false;
let isCommandActive = false;
let commandOutputContainer = null;
let activeResponseElement = null;
let activeResponseRaw = '';
let activeTokens = { prompt: 0, candidates: 0, total: 0 };
let registeredPluginCommands = [];

document.addEventListener('click', () => {
  terminalInput.focus();
});

// Sidebar close button event listener
sidebarCloseBtn.addEventListener('click', () => {
  sidebar.classList.add('collapsed');
});

// Captures mouse wheel events anywhere inside the console area and redirects them to the scrollbar
document.getElementById('main-content').addEventListener('wheel', (e) => {
  if (!outputArea.contains(e.target)) {
    outputArea.scrollTop += e.deltaY;
  }
});

// Applies configuration theme dynamically on application boot
async function applyInitialTheme() {
  try {
    const config = await window.api.config.get();
    document.body.setAttribute('data-theme', config.theme || 'dark');
  } catch (err) {
    console.error('Failed to load initial configuration theme', err);
  }
}
applyInitialTheme();

async function reloadPlugins() {
  try {
    registeredPluginCommands = await window.api.plugins.load();
  } catch (_) {}
}

async function updateStatusBar() {
  try {
    const config = await window.api.config.get();
    const workspace = await window.api.workspace.get();
    
    let wsText = 'No Workspace';
    if (workspace) {
      const parts = workspace.split(/[\\/]/);
      wsText = parts[parts.length - 1] || workspace;
    }

    const model = config.model || 'gemini-2.5-flash';
    const limit = model.toLowerCase().includes('pro') ? 2097152 : 1048576;
    
    const percentage = ((activeTokens.total / limit) * 100).toFixed(3);
    const tokenDisplay = activeTokens.total > 0 
      ? ` | Context: ${percentage}% (${(activeTokens.total / 1000).toFixed(1)}k/${(limit / 1000000).toFixed(1)}M)`
      : '';

    statusModel.textContent = `Model: ${model} | Workspace: ${wsText}${tokenDisplay}`;

    const keyStatus = await window.api.checkKeyStatus();
    if (keyStatus.hasEnv) {
      statusKey.textContent = `Key: Env Active`;
      statusKey.className = 'status-green';
    } else if (keyStatus.hasConfig) {
      statusKey.textContent = `Key: Config Active`;
      statusKey.className = 'status-green';
    } else {
      statusKey.textContent = `Key: Unconfigured`;
      statusKey.className = 'status-red';
    }
  } catch (err) {
    console.error('Failed to update status bar', err);
  }
}

// Dynamically populates file-indexes and active memory states inside the Sidebar Card
async function updateSidebarContent() {
  const filesList = document.getElementById('sidebar-files-list');
  const memoryInfo = document.getElementById('sidebar-memory-info');

  try {
    const index = await window.api.indexer.get();
    filesList.innerHTML = '';
    
    if (index && Object.keys(index.files).length > 0) {
      Object.keys(index.files).forEach(file => {
        const li = document.createElement('li');
        li.textContent = `📄 ${file} (${index.files[file].lang})`;
        li.className = 'sidebar-file-item';
        filesList.appendChild(li);
      });
    } else {
      filesList.innerHTML = '<li class="empty-msg">No files indexed yet. Run "/open".</li>';
    }

    const mem = await window.api.memory.get();
    memoryInfo.innerHTML = `
      <div class="sidebar-mem-item"><strong>Task:</strong> ${mem.currentTask}</div>
      <div class="sidebar-mem-item"><strong>Architecture:</strong> ${mem.architecture}</div>
      <div class="sidebar-mem-item"><strong>Conventions:</strong> ${mem.codingConventions}</div>
    `;
  } catch (err) {
    console.error('Failed to update sidebar panel elements', err);
  }
}

// Initial Call
updateStatusBar();

// Register streaming process hooks
window.api.command.onStart((cmd) => {
  isCommandActive = true;
  terminalInput.disabled = true;

  commandOutputContainer = document.createElement('pre');
  commandOutputContainer.className = 'command-live-output';
  outputArea.appendChild(commandOutputContainer);
  scrollToBottom(true);
});

window.api.command.onStdout((text) => {
  if (commandOutputContainer) {
    commandOutputContainer.textContent += text;
    scrollToBottom(false);
  }
});

window.api.command.onStderr((text) => {
  if (commandOutputContainer) {
    commandOutputContainer.textContent += text;
    scrollToBottom(false);
  }
});

window.api.command.onEnd((code) => {
  isCommandActive = false;
  commandOutputContainer = null;
});

// Register permission alerts from Backend
window.api.onPermissionRequest(({ requestId, operation, detail }) => {
  const permBox = document.createElement('div');
  permBox.className = 'permission-box';

  const friendlyName = {
    'readFiles': 'Read Workspace Files',
    'editFiles': 'Modify Workspace Files',
    'executeCommands': 'Execute Shell Command',
    'deleteFiles': 'Delete Workspace Files'
  }[operation] || operation;

  permBox.innerHTML = `
    <div class="permission-title">⚠️ SECURITY AUTHORIZATION REQUIRED</div>
    <div class="permission-detail">GemCode is requesting permission to: <strong>${friendlyName}</strong> (${detail || 'all matching matches'})</div>
    <div class="permission-actions">
      <button class="permission-btn allow" data-choice="allow">Allow Once</button>
      <button class="permission-btn allow" data-choice="always-allow">Always Allow</button>
      <button class="permission-btn deny" data-choice="deny">Deny Once</button>
      <button class="permission-btn deny" data-choice="always-deny">Always Deny</button>
    </div>
  `;

  outputArea.appendChild(permBox);
  scrollToBottom(true);

  terminalInput.disabled = true;

  const buttons = permBox.querySelectorAll('.permission-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const choice = btn.getAttribute('data-choice');
      window.api.respondToPermission(requestId, choice);
      
      permBox.innerHTML = `<div class="line system">Permission request resolved as: <strong>${choice}</strong></div>`;
      
      terminalInput.disabled = false;
      terminalInput.focus();
      await updateStatusBar();
    });
  });
});

// Register agent logs
window.api.agent.onLog((message) => {
  appendLine(message, 'system');
  scrollToBottom(false);
});

window.api.agent.onLogOutput((text) => {
  appendLine(text, 'system');
  scrollToBottom(false);
});

window.api.agent.onDiff(({ file, diff }) => {
  appendLine(`\n--- EDIT APPLIED TO: ${file} ---`, 'info');
  
  const lines = diff.split('\n');
  let isOriginal = false;
  let isUpdated = false;

  lines.forEach(line => {
    if (line.startsWith('<<<<<<< ORIGINAL')) {
      isOriginal = true;
      isUpdated = false;
      appendLine(line, 'error');
    } else if (line.startsWith('=======')) {
      isOriginal = false;
      isUpdated = true;
      appendLine(line, 'info');
    } else if (line.startsWith('>>>>>>> UPDATED')) {
      isOriginal = false;
      isUpdated = false;
      appendLine(line, 'user');
    } else {
      if (isOriginal) {
        appendLine(`- ${line}`, 'error');
      } else if (isUpdated) {
        appendLine(`+ ${line}`, 'user');
      } else {
        appendLine(line, 'system');
      }
    }
  });
  appendLine('----------------------------------', 'info');
  scrollToBottom(true);
});

window.api.agent.onFinished(async () => {
  finalizeGeneration();
  // Automatically refresh visual representation inside the sidebar on cycle end
  if (!sidebar.classList.contains('collapsed')) {
    await updateSidebarContent();
  }
});

// Register streaming hooks
window.api.gemini.onChunk((text) => {
  if (!activeResponseElement) {
    activeResponseElement = document.createElement('div');
    activeResponseElement.classList.add('line');
    outputArea.appendChild(activeResponseElement);
  }
  activeResponseRaw += text;
  activeResponseElement.innerHTML = parseMarkdown(activeResponseRaw);
  scrollToBottom(false);
});

window.api.gemini.onTokens((tokens) => {
  activeTokens = tokens;
  updateStatusBar();
});

window.api.gemini.onError((error) => {
  appendLine(`Error: ${error}`, 'error');
  finalizeGeneration();
});

function finalizeGeneration() {
  isGenerating = false;
  activeResponseElement = null;
  activeResponseRaw = '';
  terminalInput.disabled = false;
  terminalInput.focus();
}

terminalInput.addEventListener('keydown', async (e) => {
  // PageUp/PageDown scroll capturing when prompt input is focused
  if (e.key === 'PageUp') {
    e.preventDefault();
    outputArea.scrollBy({ top: -200, behavior: 'smooth' });
    return;
  }
  if (e.key === 'PageDown') {
    e.preventDefault();
    outputArea.scrollBy({ top: 200, behavior: 'smooth' });
    return;
  }

  if (e.key === 'Enter') {
    const rawInput = terminalInput.value;
    const input = rawInput.trim();
    terminalInput.value = '';

    if (!input || isGenerating || isCommandActive) return;

    appendLine(`gemcode> ${rawInput}`, 'user');
    await handleCommand(input);
    scrollToBottom(true);
  }
});

function appendLine(text, type = '') {
  const line = document.createElement('div');
  line.classList.add('line');
  if (type) line.classList.add(type);
  line.textContent = text;
  outputArea.appendChild(line);
}

function scrollToBottom(force = false) {
  const threshold = 60;
  const distanceToBottom = outputArea.scrollHeight - outputArea.clientHeight - outputArea.scrollTop;

  if (force || distanceToBottom < threshold) {
    outputArea.scrollTop = outputArea.scrollHeight;
  }
}

function stripToolBlocks(text) {
  let cleaned = text;
  const tags = ['write_file', 'read_file', 'search_replace', 'execute_command'];

  for (const tag of tags) {
    const completeRegex = new RegExp(`<${tag}[^>]*>[\\s\\S]*?<\\/${tag}>`, 'g');
    cleaned = cleaned.replace(completeRegex, '');

    const selfCloseRegex = new RegExp(`<${tag}[^>]*\\/?>`, 'g');
    cleaned = cleaned.replace(selfCloseRegex, '');

    const unclosedRegex = new RegExp(`<${tag}[\\s\\S]*$`, 'i');
    cleaned = cleaned.replace(unclosedRegex, '');
  }

  return cleaned;
}

function parseMarkdown(text) {
  let processedText = stripToolBlocks(text);
  const occurrence = (processedText.match(/```/g) || []).length;
  if (occurrence % 2 !== 0) {
    processedText += '\n```';
  }

  let escaped = processedText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  escaped = escaped.replace(/```([\w-]*)\n([\s\S]*?)\n```/g, (match, lang, code) => {
    return `<div class="code-block-container">
      <div class="code-header">${lang || 'code'}</div>
      <pre class="code-body"><code>${code}</code></pre>
    </div>`;
  });

  escaped = escaped.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  return escaped;
}

async function handleCommand(input) {
  if (input.startsWith('/')) {
    const parts = input.split(/\s+/);
    const command = parts[0].toLowerCase();
    const args = parts.slice(1);

    if (registeredPluginCommands.includes(command)) {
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
        appendLine('  /sidebar                 Toggle visual workspace sidebar display', 'system');
        appendLine('  /theme <light|dark>      Toggle Gemini aesthetic modes', 'system');
        appendLine('  /models                  Discover all models active on your API Key', 'system');
        appendLine('  /index                   Re-scan and index mounted files', 'system');
        appendLine('  /status                  Check configuration & index properties', 'system');
        appendLine('  /git <git-command>       Execute git actions (e.g. /git status)', 'system');
        appendLine('  /memory                  View local project rules & goal lists', 'system');
        appendLine('  /memory set <k> <v>      Update conventions or current targets', 'system');
        appendLine('  /plugins                 Hot-reload and view registered plugin tools', 'system');
        appendLine('  /permissions             View dynamic authorization levels', 'system');
        appendLine('  /permissions set <o> <v> Update authorization rules (allow, deny, ask)', 'system');
        appendLine('  /model <name>            View or switch current Gemini model', 'system');
        appendLine('  /config                  View current configuration', 'system');
        appendLine('  /config set <key> <val>  Update configuration settings', 'system');
        appendLine('  /clear                   Clear terminal screen', 'system');
        appendLine('  /history                 View total active context blocks', 'system');
        appendLine('  /history clear           Reset historical conversation turns', 'system');
        break;

      case '/clear':
        outputArea.innerHTML = '';
        break;

      case '/sidebar':
        if (sidebar.classList.contains('collapsed')) {
          sidebar.classList.remove('collapsed');
          appendLine('Workspace visual sidebar opened.', 'info');
          await updateSidebarContent();
        } else {
          sidebar.classList.add('collapsed');
          appendLine('Workspace visual sidebar collapsed.', 'info');
        }
        break;

      case '/theme':
        if (args.length === 0) {
          const config = await window.api.config.get();
          appendLine(`Current theme: ${config.theme || 'dark'}`, 'info');
        } else {
          const newTheme = args[0].toLowerCase();
          if (['light', 'dark'].includes(newTheme)) {
            await window.api.config.set('theme', newTheme);
            document.body.setAttribute('data-theme', newTheme);
            appendLine(`Switched theme color-mode to: ${newTheme}`, 'info');
            await updateStatusBar();
          } else {
            appendLine('Usage: /theme <light|dark>', 'error');
          }
        }
        break;

      case '/open':
        appendLine('Opening native system folder directory dialog...', 'system');
        try {
          const workspacePath = await window.api.workspace.open();
          if (workspacePath) {
            appendLine(`Workspace set to: ${workspacePath}`, 'info');
            await updateStatusBar();
            appendLine('Crawling directories. Generating project indexes...', 'system');
            const projectIndex = await window.api.indexer.build();
            appendLine(`Index complete! Found ${Object.keys(projectIndex.files).length} files.`, 'info');
            
            await reloadPlugins();
            if (!sidebar.classList.contains('collapsed')) {
              await updateSidebarContent();
            }
          } else {
            appendLine('Folder mounting process cancelled.', 'system');
          }
        } catch (err) {
          appendLine(`Workspace Load Error: ${err.message}`, 'error');
        }
        break;

      case '/index':
        appendLine('Scanning workspace directory to update index map...', 'system');
        try {
          const projectIndex = await window.api.indexer.build();
          appendLine(`Index updated. Files found: ${Object.keys(projectIndex.files).length}`, 'info');
          if (!sidebar.classList.contains('collapsed')) {
            await updateSidebarContent();
          }
        } catch (err) {
          appendLine(`Indexing Error: ${err.message}`, 'error');
        }
        break;

      case '/permissions':
        if (args.length === 0) {
          const rules = await window.api.permissions.get();
          appendLine('Active Policy Rules:', 'info');
          appendLine(JSON.stringify(rules, null, 2), 'system');
        } else if (args[0] === 'set' && args.length >= 3) {
          const operation = args[1];
          const choice = args[2].toLowerCase();
          if (['allow', 'deny', 'ask'].includes(choice)) {
            await window.api.permissions.set(operation, choice);
            appendLine(`Rule update: ${operation} is now set to '${choice}'`, 'info');
          } else {
            appendLine('Error: Invalid rule setting. Choose allow, deny, or ask.', 'error');
          }
        } else {
          appendLine('Usage: /permissions OR /permissions set <operation> <allow|deny|ask>', 'error');
        }
        break;

      case '/status':
        try {
          const workspace = await window.api.workspace.get();
          const config = await window.api.config.get();
          const perms = await window.api.permissions.get();
          const index = await window.api.indexer.get();

          appendLine('===== GEMCODE SESSION STATUS =====', 'info');
          appendLine(`Workspace:   ${workspace || 'None mounted (Run "/open")'}`, 'system');
          appendLine(`LLM Model:   ${config.model}`, 'system');
          appendLine(`Index Size:  ${index ? Object.keys(index.files).length : 'Not scan-indexed'} files`, 'system');
          appendLine('Active Permission Policies:', 'system');
          appendLine(JSON.stringify(perms, null, 2), 'system');
        } catch (err) {
          appendLine(`Status Request Failed: ${err.message}`, 'error');
        }
        break;

      case '/model':
        if (args.length === 0) {
          const config = await window.api.config.get();
          appendLine(`Active model: ${config.model}`, 'info');
        } else {
          const newModel = args[0];
          await window.api.config.set('model', newModel);
          appendLine(`Switched active model to: ${newModel}`, 'info');
          await updateStatusBar();
        }
        break;

      case '/history':
        if (args.length > 0 && args[0] === 'clear') {
          await window.api.conversation.clear();
          activeTokens = { prompt: 0, candidates: 0, total: 0 };
          await updateStatusBar();
          appendLine('Conversation context cleared.', 'info');
        } else {
          const count = await window.api.conversation.getCount();
          appendLine(`Active conversational history contains ${count} text blocks.`, 'info');
        }
        break;

      case '/config':
        if (args.length === 0) {
          try {
            const config = await window.api.config.get();
            appendLine('Current Config:', 'info');
            appendLine(JSON.stringify(config, null, 2), 'system');
          } catch (err) {
            appendLine(`Error getting config: ${err.message}`, 'error');
          }
        } else if (args[0] === 'set' && args.length >= 3) {
          const key = args[1];
          let val = args.slice(2).join(' ');
          
          if (val === 'true') val = true;
          else if (val === 'false') val = false;
          else if (!isNaN(val)) val = Number(val);

          try {
            await window.api.config.set(key, val);
            appendLine(`Config updated: ${key} = ${val}`, 'info');
            await updateStatusBar();
          } catch (err) {
            appendLine(`Error writing config: ${err.message}`, 'error');
          }
        } else {
          appendLine('Usage: /config OR /config set <key> <value>', 'error');
        }
        break;

      case '/models':
        appendLine('Querying available models from Google AI Studio...', 'system');
        try {
          const models = await window.api.gemini.listModels();
          
          // Formulate search word parameter if arguments are passed
          const searchWord = args.join(' ').toLowerCase().trim();
          let filteredModels = models;

          if (searchWord) {
            filteredModels = models.filter(m => 
              m.name.toLowerCase().includes(searchWord) || 
              m.displayName.toLowerCase().includes(searchWord) || 
              (m.description && m.description.toLowerCase().includes(searchWord))
            );
          }

          if (filteredModels.length === 0) {
            appendLine(`No models matched your search criteria: "${searchWord}"`, 'error');
            break;
          }

          appendLine(
            searchWord ? `Matching Gemini Models (Filter: "${searchWord}"):` : 'Available Gemini Models:', 
            'info'
          );

          filteredModels.forEach(m => {
            const isPro = m.name.toLowerCase().includes('pro');
            const isUltra = m.name.toLowerCase().includes('ultra');
            const isVeo = m.name.toLowerCase().includes('veo');
            const isPremium = isPro || isUltra || isVeo;

            const tierText = isPremium ? 'Premium' : 'Standard';
            const tierClass = isPremium ? 'premium' : 'standard';
            const tierDescription = isPremium 
              ? '(High capacity / Heavy computing)' 
              : '(Fast / Low latency / Cost-efficient)';

            const itemDiv = document.createElement('div');
            itemDiv.className = 'model-list-item';
            
            // Adjust border left color accent to highlight tiers
            if (isPremium) {
              itemDiv.style.borderLeftColor = 'var(--user-color)';
            } else {
              itemDiv.style.borderLeftColor = 'var(--prompt-color)';
            }

            itemDiv.innerHTML = `
              <div class="model-list-name">${m.name} <span style="font-weight: normal; font-size: 11px; color: var(--system-color);">(${m.displayName})</span></div>
              <div class="model-list-meta">
                Tier: <span class="model-list-tier ${tierClass}">${tierText}</span> <span>${tierDescription}</span> | 
                Context Limit: <span style="color: var(--fg-color); font-weight: bold;">${(m.inputTokenLimit / 1000).toFixed(0)}k</span> tokens
              </div>
              ${m.description ? `<div class="model-list-meta" style="margin-top: 4px; font-style: italic;">${m.description}</div>` : ''}
            `;
            outputArea.appendChild(itemDiv);
          });

          scrollToBottom(true);
        } catch (err) {
          appendLine(`Failed to list available models: ${err.message}`, 'error');
        }
        break;

      default:
        appendLine(`Unknown command: ${command}`, 'error');
    }
  } else {
    isGenerating = true;
    terminalInput.disabled = true;
    appendLine(`Sending stream request to Gemini...`, 'system');
    
    window.api.agent.query(input);
  }
}