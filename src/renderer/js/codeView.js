import { state, resetActiveResponse } from './state.js';
import { setupCopyButtonListener } from './markdown.js';
import { updateStatusBar } from './statusBar.js';
import { handleCommand } from './commands.js';
import { saveCurrentSession } from './sessionsUI.js';

export function setupCodeAgentView() {
  const terminalInput = document.getElementById('terminal-input');
  const submitPromptBtn = document.getElementById('submit-prompt-btn');
  const outputArea = document.getElementById('output-area');
  const codeEmptyState = document.getElementById('code-empty-state');

  if (outputArea) {
    setupCopyButtonListener(outputArea);
  }

  const refreshEmptyState = () => {
    if (codeEmptyState) {
      codeEmptyState.classList.toggle('hidden', outputArea && outputArea.children.length > 0);
    }
  };

  const scrollToBottom = (force = false) => {
    const threshold = 60;
    const dist = outputArea.scrollHeight - outputArea.clientHeight - outputArea.scrollTop;
    if (force || dist < threshold) {
      outputArea.scrollTop = outputArea.scrollHeight;
    }
  };

  const submitMessage = async () => {
    const rawInput = terminalInput.value;
    const input = rawInput.trim();
    terminalInput.value = '';

    if (!input || state.isGenerating || state.isCommandActive) return;

    if (input.startsWith('/')) {
      const line = document.createElement('div');
      line.className = 'line user';
      line.textContent = `gemcode> ${rawInput}`;
      outputArea.appendChild(line);
      refreshEmptyState();
      await handleCommand(input);
    } else {
      state.isGenerating = true;
      terminalInput.disabled = true;
      state.currentCodePrompt = input;

      const userMsg = document.createElement('div');
      userMsg.className = 'message user';
      const userContent = document.createElement('div');
      userContent.className = 'message-content';
      userContent.textContent = input;
      userMsg.appendChild(userContent);
      outputArea.appendChild(userMsg);

      const msg = document.createElement('div');
      msg.className = 'message assistant';
      msg.innerHTML = `
        <div class="assistant-header">
          <svg class="sparkle-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#gem-grad)">
            <path d="M12 1.5c.4 4.9 3.6 8.1 8.5 8.5-4.9.4-8.1 3.6-8.5 8.5-.4-4.9-3.6-8.1-8.5-8.5 4.9-.4 8.1-3.6 8.5-8.5Z" />
          </svg>
          <span class="assistant-name">GemCode Agent</span>
        </div>
        <div class="message-content"><span class="streaming-dot">...</span></div>
        <div class="actions-summary-container"></div>
      `;
      outputArea.appendChild(msg);
      refreshEmptyState();
      scrollToBottom(true);

      state.currentAssistantMessageElement = msg.querySelector('.message-content');
      state.currentActionsContainer = msg.querySelector('.actions-summary-container');
      state.currentActionsPill = null;
      state.currentActionsDetails = null;
      state.actionsCount = { edits: 0, commands: 0, reads: 0 };
      resetActiveResponse();

      window.api.agent.query(input);
    }
    scrollToBottom(true);
  };

  if (submitPromptBtn) submitPromptBtn.addEventListener('click', submitMessage);

  if (terminalInput) {
    terminalInput.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        await submitMessage();
      }
    });
  }

  window.api.agent.onLog((message) => {
    updateActionsWidget(message);
  });

  window.api.agent.onDiff(({ file, diff }) => {
    if (!state.currentActionsDetails) return;
    const diffBox = document.createElement('div');
    diffBox.className = 'diff-box';
    diffBox.innerHTML = `<div class="diff-title">📝 Applied Edit Diff to ${file}</div>`;

    diff.split('\n').forEach(line => {
      const row = document.createElement('div');
      row.className = 'diff-row';
      if (line.startsWith('<<<<<<< ORIGINAL')) row.classList.add('original-hdr');
      else if (line.startsWith('=======')) row.classList.add('separator');
      else if (line.startsWith('>>>>>>> UPDATED')) row.classList.add('updated-hdr');
      row.textContent = line;
      diffBox.appendChild(row);
    });

    state.currentActionsDetails.appendChild(diffBox);
    scrollToBottom(true);
  });

  window.api.agent.onFinished(async () => {
    state.isGenerating = false;
    if (terminalInput) {
      terminalInput.disabled = false;
      terminalInput.focus();
    }
    if (state.currentAssistantMessageElement) {
      const dot = state.currentAssistantMessageElement.querySelector('.streaming-dot');
      if (dot) dot.remove();
    }

    // Save Code Session
    if (state.currentCodePrompt && state.activeResponseRaw) {
      await saveCurrentSession('code', state.currentCodePrompt, state.activeResponseRaw);
    }

    await updateSidebarContent();
    await updateStatusBar();
  });

  // Shell execution logs
  window.api.command.onStart((cmd) => {
    state.isCommandActive = true;
    if (terminalInput) terminalInput.disabled = true;
    if (state.currentActionsDetails) {
      state.commandOutputPreElement = document.createElement('pre');
      state.commandOutputPreElement.className = 'command-live-output';
      state.commandOutputPreElement.textContent = `> ${cmd}\n`;
      state.currentActionsDetails.appendChild(state.commandOutputPreElement);
      scrollToBottom(false);
    }
  });

  window.api.command.onStdout((text) => {
    if (state.commandOutputPreElement) {
      state.commandOutputPreElement.textContent += text;
      scrollToBottom(false);
    }
  });

  window.api.command.onStderr((text) => {
    if (state.commandOutputPreElement) {
      state.commandOutputPreElement.textContent += text;
      scrollToBottom(false);
    }
  });

  window.api.command.onEnd((code) => {
    state.isCommandActive = false;
    if (state.commandOutputPreElement) {
      state.commandOutputPreElement.textContent += `\n[Process completed with exit code ${code}]\n`;
      state.commandOutputPreElement = null;
    }
  });
}

function updateActionsWidget(detailText) {
  if (!state.currentActionsContainer) return;

  if (detailText.startsWith('🔍 Reading file:')) state.actionsCount.reads++;
  else if (detailText.startsWith('✏️ Creating file:') || detailText.startsWith('📝 Applying diff edit:')) state.actionsCount.edits++;
  else if (detailText.startsWith('💻 Shell executing:')) state.actionsCount.commands++;

  if (!state.currentActionsPill) {
    state.currentActionsPill = document.createElement('div');
    state.currentActionsPill.className = 'action-pill';
    state.currentActionsDetails = document.createElement('div');
    state.currentActionsDetails.className = 'action-details';

    state.currentActionsContainer.appendChild(state.currentActionsPill);
    state.currentActionsContainer.appendChild(state.currentActionsDetails);

    state.currentActionsPill.addEventListener('click', () => {
      state.currentActionsPill.classList.toggle('expanded');
      state.currentActionsDetails.classList.toggle('visible');
    });
  }

  let summaryParts = [];
  if (state.actionsCount.edits > 0) summaryParts.push(`Edited ${state.actionsCount.edits} file(s)`);
  if (state.actionsCount.reads > 0) summaryParts.push(`Read ${state.actionsCount.reads} file(s)`);
  if (state.actionsCount.commands > 0) summaryParts.push(`Run ${state.actionsCount.commands} command(s)`);

  state.currentActionsPill.innerHTML = summaryParts.length === 0
    ? `Running agent checks... <span class="arrow-indicator">&gt;</span>`
    : `${summaryParts.join(', and ')} <span class="arrow-indicator">&gt;</span>`;

  const row = document.createElement('div');
  row.className = 'detail-row status';
  row.textContent = detailText;
  state.currentActionsDetails.appendChild(row);
}

export async function updateSidebarContent() {
  const filesList = document.getElementById('sidebar-files-list');
  const memoryInfo = document.getElementById('sidebar-memory-info');
  if (!filesList) return;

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
    } else {
      filesList.innerHTML = '<li class="empty-msg">No files indexed yet. Run "/open".</li>';
    }

    if (memoryInfo) {
      const mem = await window.api.memory.get();
      memoryInfo.innerHTML = `
        <div class="sidebar-mem-item"><strong>Goal:</strong> ${mem.currentTask}</div>
        <div class="sidebar-mem-item"><strong>Layout:</strong> ${mem.architecture}</div>
      `;
    }
  } catch (err) {
    console.error('Failed to update sidebar panel elements', err);
  }
}