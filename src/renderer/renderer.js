const outputArea = document.getElementById('output-area');
const terminalInput = document.getElementById('terminal-input');
const statusModel = document.getElementById('status-model');
const statusKey = document.getElementById('status-key');

// View Tab Elements
const tabHome = document.getElementById('tab-home');
const tabCode = document.getElementById('tab-code');
const viewHome = document.getElementById('view-home');
const viewCode = document.getElementById('view-code');

// Dashboard Quick Prompt Launcher
const dashboardPromptInput = document.getElementById('dashboard-prompt-input');
const dashboardPromptSubmit = document.getElementById('dashboard-prompt-submit');

// Model Badge Controls & Dropdown structures
const modelSelectorBadge = document.getElementById('model-selector-badge');
const splitPopoverContainer = document.getElementById('split-popover-container');
const homeModelTrigger = document.getElementById('home-model-trigger');
const homeSplitPopover = document.getElementById('home-split-popover');
const popoverTemplate = document.getElementById('model-popover-template');
const tokenRingProgress = document.getElementById('token-ring-progress');
const tokenPercentageText = document.getElementById('token-percentage-text');
const btnNewSession = document.getElementById('new-session-btn');
const openWorkspaceTrigger = document.getElementById('open-workspace-trigger');
const codeEmptyState = document.getElementById('code-empty-state');
const listSectionTitle = document.getElementById('list-section-title');

// Permission Badge Selector
const permBadge = document.getElementById('permission-selector-badge');
const permPopover = document.getElementById('permission-popover-container');
const permLabelEl = document.getElementById('badge-permission-label');

// All badge text targets kept in sync across both selectors
const allModelNameEls = document.querySelectorAll('#badge-model, #home-badge-model');
const allModelEffortEls = document.querySelectorAll('#badge-effort, #home-badge-effort');

let isGenerating = false;
let isCommandActive = false;
let registeredPluginCommands = [];

let currentAssistantMessageElement = null;
let currentActionsContainer = null;
let currentActionsPill = null;
let currentActionsDetails = null;
let commandOutputPreElement = null;

let activeResponseRaw = '';
let activeTokens = { prompt: 0, candidates: 0, total: 0 };
let actionsCount = { edits: 0, commands: 0, reads: 0 };

// 0. Random Greetings Generator
function setRandomGreetings() {
  const homeGreetings = [
    "What's cooking, Lavi?",
    "What are we building today, Lavi?",
    "Ready to code, Lavi?",
    "Let's make something awesome, Lavi!",
    "How can I help you today, Lavi?",
    "What's on your mind, Lavi?",
    "Time to create, Lavi!"
  ];

  const codeGreetings = [
    "What's up next, Lavi?",
    "Back at it, Lavi!",
    "Let's crush some tasks, Lavi!",
    "What are we working on, Lavi?",
    "Ready for the next step, Lavi?",
    "Let's write some code, Lavi!"
  ];

  const homeElem = document.getElementById('home-welcome-message');
  const codeElem = document.getElementById('code-welcome-message');

  if (homeElem) {
    homeElem.textContent = homeGreetings[Math.floor(Math.random() * homeGreetings.length)];
  }

  if (codeElem) {
    codeElem.textContent = codeGreetings[Math.floor(Math.random() * codeGreetings.length)];
  }
}

// 1. Navigation View Switchers
function switchToCodeView() {
  tabCode.classList.add('active');
  tabHome.classList.remove('active');
  viewCode.classList.add('active');
  viewHome.classList.remove('active');
  document.body.setAttribute('data-active-view', 'code');
  if (listSectionTitle) listSectionTitle.textContent = 'Sessions';
  terminalInput.focus();
}

function switchToHomeView() {
  tabHome.classList.add('active');
  tabCode.classList.remove('active');
  viewHome.classList.add('active');
  viewCode.classList.remove('active');
  document.body.setAttribute('data-active-view', 'home');
  if (listSectionTitle) listSectionTitle.textContent = 'Recents';
}

function refreshEmptyState() {
  if (!codeEmptyState) return;
  const hasMessages = outputArea && outputArea.children.length > 0;
  codeEmptyState.classList.toggle('hidden', hasMessages);
}

document.body.setAttribute('data-active-view', 'home');

tabHome.addEventListener('click', switchToHomeView);
tabCode.addEventListener('click', switchToCodeView);

// 2. Clear / Start New Conversation
btnNewSession.addEventListener('click', async () => {
  await window.api.conversation.clear();
  activeTokens = { prompt: 0, candidates: 0, total: 0 };
  updateStatusBar();
  outputArea.innerHTML = '';
  refreshEmptyState();
  switchToCodeView();
});

// Interactive folder selection
openWorkspaceTrigger.addEventListener('click', async (e) => {
  e.stopPropagation();
  appendLine('Opening native workspace folder directory picker...', 'system');
  const path = await window.api.workspace.open();
  if (path) {
    appendLine(`Workspace loaded: ${path}`, 'info');
    await window.api.indexer.build();
    await updateStatusBar();
    await updateSidebarContent();
  }
});

// 3. Permission Presets Management (Replaces /permissions)
const permissionPresets = {
  auto: {
    label: 'Auto',
    rules: { readFiles: 'allow', editFiles: 'allow', executeCommands: 'allow', deleteFiles: 'allow' }
  },
  ask: {
    label: 'Ask',
    rules: { readFiles: 'allow', editFiles: 'ask', executeCommands: 'ask', deleteFiles: 'ask' }
  },
  strict: {
    label: 'Strict',
    rules: { readFiles: 'allow', editFiles: 'deny', executeCommands: 'deny', deleteFiles: 'deny' }
  }
};

async function setPermissionPreset(presetKey) {
  const preset = permissionPresets[presetKey];
  if (!preset) return;

  for (const [op, val] of Object.entries(preset.rules)) {
    await window.api.permissions.set(op, val);
  }

  updatePermissionBadgeUI(presetKey);
}

function updatePermissionBadgeUI(presetKey) {
  if (permLabelEl) permLabelEl.textContent = permissionPresets[presetKey]?.label || 'Auto';

  if (permPopover) {
    permPopover.querySelectorAll('.dropdown-item').forEach(item => {
      const isMatch = item.getAttribute('data-perm-preset') === presetKey;
      item.classList.toggle('checked', isMatch);
      let check = item.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          item.appendChild(check);
        }
      } else {
        if (check) check.remove();
      }
    });
  }
}

async function syncPermissionPresetUI() {
  try {
    const rules = await window.api.permissions.get();
    let detectedPreset = 'ask';

    if (rules.editFiles === 'allow' && rules.executeCommands === 'allow') {
      detectedPreset = 'auto';
    } else if (rules.editFiles === 'deny' || rules.executeCommands === 'deny') {
      detectedPreset = 'strict';
    } else {
      detectedPreset = 'ask';
    }

    updatePermissionBadgeUI(detectedPreset);
  } catch (err) {
    console.error('Failed to sync permission settings', err);
  }
}

if (permBadge && permPopover) {
  permBadge.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = permPopover.classList.contains('hidden');
    closeAllPopovers();
    if (willOpen) permPopover.classList.remove('hidden');
  });

  permPopover.addEventListener('click', (e) => e.stopPropagation());

  permPopover.querySelectorAll('.dropdown-item[data-perm-preset]').forEach(item => {
    item.addEventListener('click', async () => {
      const presetKey = item.getAttribute('data-perm-preset');
      await setPermissionPreset(presetKey);
      permPopover.classList.add('hidden');
    });
  });
}

// 4. Model + Effort selector logic
const effortMap = { 'Minimal': 3, 'Low': 6, 'Medium': 12, 'High': 25 };
const reverseEffortMap = { 3: 'Minimal', 6: 'Low', 12: 'Medium', 25: 'High' };

const modelLabels = {
  'gemini-3.5-flash-lite': '3.5 Flash Lite',
  'gemini-3.6-flash': '3.6 Flash',
  'gemini-3.1-pro-preview': '3.1 Pro',
  'gemini-3.1-flash-lite': '3.1 Flash Lite',
  'gemini-3.5-flash': '3.5 Flash',
  'gemini-2.5-flash-lite': '2.5 Flash Lite',
  'gemini-2.5-flash': '2.5 Flash',
  'gemini-2.5-pro': '2.5 Pro'
};

const popoverInstances = [];

function closeAllPopovers() {
  popoverInstances.forEach(({ popover, effortCard, moreModelsCard, gen25Card }) => {
    popover.classList.add('hidden');
    if (effortCard) effortCard.classList.add('hidden');
    if (moreModelsCard) moreModelsCard.classList.add('hidden');
    if (gen25Card) gen25Card.classList.add('hidden');
  });
  if (permPopover) permPopover.classList.add('hidden');
}

function applyModelSelection(modelId, label) {
  const displayLabel = label || modelLabels[modelId] || modelId;
  allModelNameEls.forEach(el => { el.textContent = displayLabel; });

  popoverInstances.forEach(({ popover }) => {
    popover.querySelectorAll('.dropdown-item[data-model]').forEach(el => {
      const isMatch = el.getAttribute('data-model') === modelId;
      el.classList.toggle('checked', isMatch);
      let check = el.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          el.appendChild(check);
        }
      } else {
        if (check) check.remove();
      }
    });
  });
}

function applyEffortSelection(effort) {
  allModelEffortEls.forEach(el => { el.textContent = effort; });

  popoverInstances.forEach(({ effortCard }) => {
    if (!effortCard) return;
    effortCard.querySelectorAll('.dropdown-item[data-effort]').forEach(el => {
      const isMatch = el.getAttribute('data-effort') === effort;
      el.classList.toggle('checked', isMatch);
      let check = el.querySelector('.check-symbol');
      if (isMatch) {
        if (!check) {
          check = document.createElement('span');
          check.className = 'check-symbol';
          check.textContent = '✓';
          el.appendChild(check);
        }
      } else {
        if (check) check.remove();
      }
    });
  });
}

function initModelSelector(triggerEl, containerEl) {
  if (!triggerEl || !containerEl || !popoverTemplate) return;

  const frag = popoverTemplate.content.cloneNode(true);
  containerEl.appendChild(frag);

  const modelListCard = containerEl.querySelector('.model-list-card');
  const effortCard = containerEl.querySelector('.effort-card');
  const moreModelsCard = containerEl.querySelector('.more-models-card');
  const gen25Card = containerEl.querySelector('.gen25-card');

  const effortTrigger = containerEl.querySelector('.trigger-effort-menu');
  const moreModelsTrigger = containerEl.querySelector('.trigger-more-models');
  const gen25Trigger = containerEl.querySelector('.trigger-gen25-menu');

  popoverInstances.push({ popover: containerEl, effortCard, moreModelsCard, gen25Card });

  containerEl.addEventListener('click', (e) => e.stopPropagation());

  triggerEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = containerEl.classList.contains('hidden');
    closeAllPopovers();
    if (willOpen) containerEl.classList.remove('hidden');
  });

  // Unified Submenu Hover Manager
  let masterHideTimeout = null;

  const cancelMasterHide = () => {
    if (masterHideTimeout) {
      clearTimeout(masterHideTimeout);
      masterHideTimeout = null;
    }
  };

  const scheduleMasterHide = () => {
    cancelMasterHide();
    masterHideTimeout = setTimeout(() => {
      if (effortCard) effortCard.classList.add('hidden');
      if (moreModelsCard) moreModelsCard.classList.add('hidden');
      if (gen25Card) gen25Card.classList.add('hidden');
    }, 200);
  };

  if (modelListCard) {
    modelListCard.addEventListener('mouseenter', cancelMasterHide);
    modelListCard.addEventListener('mouseleave', scheduleMasterHide);
  }

  if (effortTrigger && effortCard) {
    effortTrigger.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (moreModelsCard) moreModelsCard.classList.add('hidden');
      if (gen25Card) gen25Card.classList.add('hidden');
      effortCard.classList.remove('hidden');
    });
  }

  if (moreModelsTrigger && moreModelsCard) {
    moreModelsTrigger.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (effortCard) effortCard.classList.add('hidden');
      if (gen25Card) gen25Card.classList.add('hidden');
      moreModelsCard.classList.remove('hidden');
    });
  }

  const mainOtherItems = containerEl.querySelectorAll('.model-list-card .dropdown-item:not(.trigger-effort-menu):not(.trigger-more-models)');
  mainOtherItems.forEach(item => {
    item.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (effortCard) effortCard.classList.add('hidden');
      if (moreModelsCard) moreModelsCard.classList.add('hidden');
      if (gen25Card) gen25Card.classList.add('hidden');
    });
  });

  if (effortCard) {
    effortCard.addEventListener('mouseenter', cancelMasterHide);
    effortCard.addEventListener('mouseleave', scheduleMasterHide);
  }

  if (moreModelsCard) {
    moreModelsCard.addEventListener('mouseenter', cancelMasterHide);
    moreModelsCard.addEventListener('mouseleave', scheduleMasterHide);
  }

  if (gen25Trigger && gen25Card) {
    gen25Trigger.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (moreModelsCard) moreModelsCard.classList.remove('hidden');
      gen25Card.classList.remove('hidden');
    });
  }

  const moreModelsOtherItems = containerEl.querySelectorAll('.more-models-card .dropdown-item:not(.trigger-gen25-menu)');
  moreModelsOtherItems.forEach(item => {
    item.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (gen25Card) gen25Card.classList.add('hidden');
    });
  });

  if (gen25Card) {
    gen25Card.addEventListener('mouseenter', () => {
      cancelMasterHide();
      if (moreModelsCard) moreModelsCard.classList.remove('hidden');
      gen25Card.classList.remove('hidden');
    });
    gen25Card.addEventListener('mouseleave', scheduleMasterHide);
  }

  containerEl.querySelectorAll('.dropdown-item[data-model]').forEach(item => {
    item.addEventListener('click', async () => {
      const modelId = item.getAttribute('data-model');
      const label = item.querySelector('.item-primary').textContent;
      applyModelSelection(modelId, label);
      await window.api.config.set('model', modelId);
      await updateStatusBar();
      closeAllPopovers();
    });
  });

  containerEl.querySelectorAll('.effort-card .dropdown-item[data-effort]').forEach(item => {
    item.addEventListener('click', async () => {
      const effort = item.getAttribute('data-effort');
      applyEffortSelection(effort);
      await window.api.config.set('maxSteps', effortMap[effort] || 6);
      closeAllPopovers();
    });
  });
}

initModelSelector(modelSelectorBadge, splitPopoverContainer);
initModelSelector(homeModelTrigger, homeSplitPopover);

document.addEventListener('click', closeAllPopovers);

async function initActiveSettings() {
  try {
    const config = await window.api.config.get();
    const model = config.model || 'gemini-3.6-flash';
    applyModelSelection(model, modelLabels[model]);

    const steps = config.maxSteps || 6;
    const effort = reverseEffortMap[steps] || 'Low';
    applyEffortSelection(effort);

    await syncPermissionPresetUI();
  } catch (err) {
    console.error('Failed to sync active settings', err);
  }
}

async function applyInitialTheme() {
  try {
    const config = await window.api.config.get();
    document.body.setAttribute('data-theme', config.theme || 'light');
  } catch (err) {
    console.error('Failed to load initial configuration theme', err);
  }
}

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

    const model = config.model || 'gemini-3.6-flash';
    statusModel.textContent = `Model: ${model} | Workspace: ${wsText}`;

    const limit = model.toLowerCase().includes('pro') ? 2097152 : 1048576;
    const progressPercent = Math.min(((activeTokens.total / limit) * 100), 100);
    
    const offset = 43.98 - (progressPercent / 100) * 43.98;
    tokenRingProgress.style.strokeDashoffset = offset;
    tokenPercentageText.textContent = `${progressPercent.toFixed(0)}%`;

    const keyStatus = await window.api.checkKeyStatus();
    if (keyStatus.hasEnv || keyStatus.hasConfig) {
      statusKey.textContent = `Key: Configured`;
      statusKey.className = 'status-green';
    } else {
      statusKey.textContent = `Key: Unconfigured`;
      statusKey.className = 'status-red';
    }
  } catch (err) {
    console.error('Failed to update status bar', err);
  }
}

async function updateSidebarContent() {
  const filesList = document.getElementById('sidebar-files-list');
  const memoryInfo = document.getElementById('sidebar-memory-info');

  try {
    const index = await window.api.indexer.get();
    filesList.innerHTML = '';
    
    if (index && Object.keys(index.files).length > 0) {
      Object.keys(index.files).slice(0, 10).forEach(file => {
        const li = document.createElement('li');
        li.textContent = `📄 ${file}`;
        li.className = 'session-item';
        filesList.appendChild(li);
      });
      if (Object.keys(index.files).length > 10) {
        const li = document.createElement('li');
        li.textContent = `... and ${Object.keys(index.files).length - 10} more files`;
        li.className = 'empty-msg';
        filesList.appendChild(li);
      }
    } else {
      filesList.innerHTML = '<li class="empty-msg">No files indexed yet. Run "/open".</li>';
    }

    const mem = await window.api.memory.get();
    memoryInfo.innerHTML = `
      <div class="sidebar-mem-item"><strong>Goal:</strong> ${mem.currentTask}</div>
      <div class="sidebar-mem-item"><strong>Layout:</strong> ${mem.architecture}</div>
    `;
  } catch (err) {
    console.error('Failed to update sidebar panel elements', err);
  }
}

function generateActivityHeatmap() {
  const grid = document.getElementById('heatmap-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (let c = 0; c < 19; c++) {
    for (let r = 0; r < 7; r++) {
      const dot = document.createElement('div');
      dot.className = 'activity-dot';

      const probability = Math.random();
      if (probability > 0.86 && probability <= 0.93) {
        dot.classList.add('active-low');
      } else if (probability > 0.93 && probability <= 0.97) {
        dot.classList.add('active-medium');
      } else if (probability > 0.97) {
        dot.classList.add('active-high');
      }
      grid.appendChild(dot);
    }
  }
}

// Initial Boot calls
setRandomGreetings();
initActiveSettings();
applyInitialTheme();
reloadPlugins();
updateStatusBar();
updateSidebarContent();
generateActivityHeatmap();

// Streaming Command Log Hooks
window.api.command.onStart((cmd) => {
  isCommandActive = true;
  terminalInput.disabled = true;

  if (currentActionsDetails) {
    commandOutputPreElement = document.createElement('pre');
    commandOutputPreElement.className = 'command-live-output';
    commandOutputPreElement.textContent = `> ${cmd}\n`;
    currentActionsDetails.appendChild(commandOutputPreElement);
    scrollToBottom(false);
  }
});

window.api.command.onStdout((text) => {
  if (commandOutputPreElement) {
    commandOutputPreElement.textContent += text;
    scrollToBottom(false);
  }
});

window.api.command.onStderr((text) => {
  if (commandOutputPreElement) {
    commandOutputPreElement.textContent += text;
    scrollToBottom(false);
  }
});

window.api.command.onEnd((code) => {
  isCommandActive = false;
  if (commandOutputPreElement) {
    commandOutputPreElement.textContent += `\n[Process completed with exit code ${code}]\n`;
    commandOutputPreElement = null;
  }
});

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
    <div class="permission-detail">GemCode is requesting permission to: <strong>${friendlyName}</strong> (${detail || 'matching workspace sandbox'})</div>
    <div class="permission-actions">
      <button class="permission-btn allow" data-choice="allow">Allow Once</button>
      <button class="permission-btn allow" data-choice="always-allow">Always Allow</button>
      <button class="permission-btn deny" data-choice="deny">Deny Once</button>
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

function appendUserMessage(text) {
  const msg = document.createElement('div');
  msg.className = 'message user';
  
  const content = document.createElement('div');
  content.className = 'message-content';
  content.textContent = text;
  
  msg.appendChild(content);
  outputArea.appendChild(msg);
  refreshEmptyState();
  scrollToBottom(true);
}

function createAssistantMessage() {
  const msg = document.createElement('div');
  msg.className = 'message assistant';

  const header = document.createElement('div');
  header.className = 'assistant-header';
  header.innerHTML = `
    <svg class="sparkle-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#gem-grad)" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 1.5c.4 4.9 3.6 8.1 8.5 8.5-4.9.4-8.1 3.6-8.5 8.5-.4-4.9-3.6-8.1-8.5-8.5 4.9-.4 8.1-3.6 8.5-8.5Z" />
    </svg>
    <span class="assistant-name">GemCode</span>
  `;
  
  const content = document.createElement('div');
  content.className = 'message-content';
  content.innerHTML = `<span class="streaming-dot">...</span>`;

  const actionsContainer = document.createElement('div');
  actionsContainer.className = 'actions-summary-container';

  msg.appendChild(header);
  msg.appendChild(content);
  msg.appendChild(actionsContainer);

  outputArea.appendChild(msg);
  refreshEmptyState();
  scrollToBottom(true);

  currentAssistantMessageElement = content;
  currentActionsContainer = actionsContainer;
  currentActionsPill = null;
  currentActionsDetails = null;
  
  actionsCount = { edits: 0, commands: 0, reads: 0 };
  activeResponseRaw = '';
}

function updateActionsWidget(detailText, type) {
  if (!currentActionsContainer) return;

  if (!currentActionsPill) {
    currentActionsPill = document.createElement('div');
    currentActionsPill.className = 'action-pill';
    
    currentActionsDetails = document.createElement('div');
    currentActionsDetails.className = 'action-details';

    currentActionsContainer.appendChild(currentActionsPill);
    currentActionsContainer.appendChild(currentActionsDetails);

    currentActionsPill.addEventListener('click', () => {
      currentActionsPill.classList.toggle('expanded');
      currentActionsDetails.classList.toggle('visible');
      scrollToBottom(true);
    });
  }

  let summaryParts = [];
  if (actionsCount.edits > 0) {
    summaryParts.push(`Edited ${actionsCount.edits} file${actionsCount.edits > 1 ? 's' : ''}`);
  }
  if (actionsCount.reads > 0) {
    summaryParts.push(`Read ${actionsCount.reads} file${actionsCount.reads > 1 ? 's' : ''}`);
  }
  if (actionsCount.commands > 0) {
    summaryParts.push(`run ${actionsCount.commands} command${actionsCount.commands > 1 ? 's' : ''}`);
  }

  if (summaryParts.length === 0) {
    currentActionsPill.innerHTML = `Running agent checks... <span class="arrow-indicator">&gt;</span>`;
  } else {
    currentActionsPill.innerHTML = `${summaryParts.join(', and ')} <span class="arrow-indicator">&gt;</span>`;
  }

  const row = document.createElement('div');
  row.className = `detail-row ${type || 'status'}`;
  row.textContent = detailText;
  currentActionsDetails.appendChild(row);
  scrollToBottom(false);
}

window.api.agent.onLog((message) => {
  let type = '';
  let detail = message;

  if (message.startsWith('🔍 Reading file:')) {
    actionsCount.reads++;
    type = 'read';
  } else if (message.startsWith('✏️ Creating file:')) {
    actionsCount.edits++;
    type = 'create';
  } else if (message.startsWith('📝 Applying diff edit:')) {
    actionsCount.edits++;
    type = 'edit';
  } else if (message.startsWith('💻 Shell executing:')) {
    actionsCount.commands++;
    type = 'exec';
  }

  updateActionsWidget(detail, type);
});

window.api.agent.onLogOutput((text) => {
  updateActionsWidget(text, 'status');
});

window.api.agent.onDiff(({ file, diff }) => {
  if (!currentActionsDetails) return;

  const diffBox = document.createElement('div');
  diffBox.className = 'diff-box';

  const title = document.createElement('div');
  title.className = 'diff-title';
  title.textContent = `📝 Applied Edit Diff to ${file}`;
  diffBox.appendChild(title);

  const lines = diff.split('\n');
  let isOriginal = false;
  let isUpdated = false;

  lines.forEach(line => {
    const row = document.createElement('div');
    row.className = 'diff-row';
    if (line.startsWith('<<<<<<< ORIGINAL')) {
      isOriginal = true;
      isUpdated = false;
      row.classList.add('original-hdr');
      row.textContent = line;
    } else if (line.startsWith('=======')) {
      isOriginal = false;
      isUpdated = true;
      row.classList.add('separator');
      row.textContent = line;
    } else if (line.startsWith('>>>>>>> UPDATED')) {
      isOriginal = false;
      isUpdated = false;
      row.classList.add('updated-hdr');
      row.textContent = line;
    } else {
      if (isOriginal) {
        row.classList.add('original-line');
        row.textContent = `- ${line}`;
      } else if (isUpdated) {
        row.classList.add('updated-line');
        row.textContent = `+ ${line}`;
      } else {
        row.textContent = line;
      }
    }
    diffBox.appendChild(row);
  });

  currentActionsDetails.appendChild(diffBox);
  scrollToBottom(true);
});

window.api.agent.onFinished(async () => {
  isGenerating = false;
  terminalInput.disabled = false;
  terminalInput.focus();
  
  if (currentAssistantMessageElement) {
    const dot = currentAssistantMessageElement.querySelector('.streaming-dot');
    if (dot) dot.remove();
  }
  
  await updateSidebarContent();
  await updateStatusBar();
});

window.api.gemini.onChunk((text) => {
  if (currentAssistantMessageElement) {
    const dot = currentAssistantMessageElement.querySelector('.streaming-dot');
    if (dot) dot.remove();

    activeResponseRaw += text;
    currentAssistantMessageElement.innerHTML = parseMarkdown(activeResponseRaw);
    scrollToBottom(false);
  }
});

window.api.gemini.onTokens((tokens) => {
  activeTokens = tokens;
  updateStatusBar();
});

window.api.gemini.onEnd(() => {
  isGenerating = false;
  terminalInput.disabled = false;
  terminalInput.focus();
});

window.api.gemini.onError((error) => {
  appendLine(`Error: ${error}`, 'error');
  isGenerating = false;
  terminalInput.disabled = false;
});

function appendLine(text, type = '') {
  const line = document.createElement('div');
  line.classList.add('line');
  if (type) line.classList.add(type);
  line.textContent = text;
  outputArea.appendChild(line);
  refreshEmptyState();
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

terminalInput.addEventListener('keydown', async (e) => {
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

  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    await submitMessage();
  }
});

document.getElementById('submit-prompt-btn').addEventListener('click', async () => {
  await submitMessage();
});

async function submitMessage() {
  const rawInput = terminalInput.value;
  const input = rawInput.trim();
  terminalInput.value = '';

  if (!input || isGenerating || isCommandActive) return;

  if (input.startsWith('/')) {
    appendLine(`gemcode> ${rawInput}`, 'user');
    await handleCommand(input);
  } else {
    isGenerating = true;
    terminalInput.disabled = true;
    
    appendUserMessage(rawInput);
    createAssistantMessage();
    
    window.api.agent.query(input);
  }
  scrollToBottom(true);
}

dashboardPromptSubmit.addEventListener('click', redirectDashboardPrompt);
dashboardPromptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    redirectDashboardPrompt();
  }
});

function redirectDashboardPrompt() {
  const text = dashboardPromptInput.value.trim();
  if (!text) return;
  dashboardPromptInput.value = '';

  switchToCodeView();
  terminalInput.value = text;
  submitMessage();
}

async function handleCommand(input) {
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
      appendLine('  /theme <light|dark>      Toggle theme configurations', 'system');
      appendLine('  /index                   Re-scan and index files', 'system');
      appendLine('  /status                  Check configuration properties', 'system');
      appendLine('  /git <git-command>       Execute git actions (e.g. /git status)', 'system');
      appendLine('  /memory                  View rules and current goal lists', 'system');
      appendLine('  /memory set <k> <v>      Update memory profile variables', 'system');
      appendLine('  /permissions             View dynamic authorization levels', 'system');
      appendLine('  /permissions set <o> <v> Set rules to allow, deny, or ask', 'system');
      appendLine('  /model <name>            Switch Gemini model', 'system');
      appendLine('  /config                  View current configuration', 'system');
      appendLine('  /config set <key> <val>  Update configuration properties', 'system');
      appendLine('  /clear                   Clear terminal screen', 'system');
      break;

    case '/clear':
      outputArea.innerHTML = '';
      refreshEmptyState();
      break;

    case '/theme':
      if (args.length === 0) {
        const config = await window.api.config.get();
        appendLine(`Current theme: ${config.theme || 'light'}`, 'info');
      } else {
        const newTheme = args[0].toLowerCase();
        if (['light', 'dark'].includes(newTheme)) {
          await window.api.config.set('theme', newTheme);
          document.body.setAttribute('data-theme', newTheme);
          appendLine(`Switched theme to: ${newTheme}`, 'info');
          await updateStatusBar();
        } else {
          appendLine('Usage: /theme <light|dark>', 'error');
        }
      }
      break;

    case '/open':
      appendLine('Opening system folder directory picker...', 'system');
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
      appendLine('Rebuilding indexes...', 'system');
      try {
        await window.api.indexer.build();
        await updateSidebarContent();
        appendLine('Index scanning completed successfully.', 'info');
      } catch (err) {
        appendLine(`Error: ${err.message}`, 'error');
      }
      break;

    case '/status':
      try {
        const workspace = await window.api.workspace.get();
        const config = await window.api.config.get();
        appendLine('===== SESSION STATUS =====', 'info');
        appendLine(`Workspace:  ${workspace || 'None (run "/open")'}`, 'system');
        appendLine(`LLM Model:  ${config.model}`, 'system');
      } catch (err) {
        appendLine(`Error: ${err.message}`, 'error');
      }
      break;

    case '/git':
      if (args.length === 0) {
        appendLine('Usage: /git <git-command> (e.g. /git status)', 'error');
      } else {
        appendLine(`Running: git ${args.join(' ')}...`, 'system');
        try {
          const res = await window.api.git.exec(args);
          if (res.stdout) appendLine(res.stdout, 'info');
          if (res.stderr) appendLine(res.stderr, 'error');
        } catch (err) {
          appendLine(`Git Error: ${err.message}`, 'error');
        }
      }
      break;

    case '/memory':
      if (args.length === 0) {
        try {
          const mem = await window.api.memory.get();
          appendLine('Active Project Memory Profile:', 'info');
          appendLine(JSON.stringify(mem, null, 2), 'system');
        } catch (err) {
          appendLine(`Memory Error: ${err.message}`, 'error');
        }
      } else if (args[0] === 'set' && args.length >= 3) {
        const key = args[1];
        const val = args.slice(2).join(' ');
        try {
          await window.api.memory.set(key, val);
          appendLine(`Memory updated: ${key} = ${val}`, 'info');
          await updateSidebarContent();
        } catch (err) {
          appendLine(`Memory Write Error: ${err.message}`, 'error');
        }
      } else {
        appendLine('Usage: /memory OR /memory set <key> <value>', 'error');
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
          await syncPermissionPresetUI();
        } else {
          appendLine('Error: Invalid rule setting. Choose allow, deny, or ask.', 'error');
        }
      } else {
        appendLine('Usage: /permissions OR /permissions set <operation> <allow|deny|ask>', 'error');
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

    default:
      appendLine(`Unknown command: ${command}`, 'error');
  }
}