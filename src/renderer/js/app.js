import { state, resetActiveTokens } from './state.js';
import { parseMarkdown } from './markdown.js';
import { setRandomGreetings, updateStatusBar, generateActivityHeatmap } from './statusBar.js';
import { initModelSelectors, closeAllPopovers, applyModelSelection, applyEffortSelection, modelLabels, reverseEffortMap } from './modelSelector.js';
import { setupPermissionsUI, syncPermissionPresetUI } from './permissionsUI.js';
import { setupHomeChatView } from './homeView.js';
import { setupCodeAgentView, updateSidebarContent } from './codeView.js';
import { loadSidebarSessions, saveCurrentSession } from './sessionsUI.js';

function setupGlobalStreamListeners() {
  window.api.gemini.onChunk((text) => {
    if (state.currentAssistantMessageElement) {
      const dot = state.currentAssistantMessageElement.querySelector('.streaming-dot');
      if (dot) dot.remove();

      state.activeResponseRaw += text;
      state.currentAssistantMessageElement.innerHTML = parseMarkdown(state.activeResponseRaw);

      const activeView = document.body.getAttribute('data-active-view');
      if (activeView === 'code') {
        const outputArea = document.getElementById('output-area');
        if (outputArea) outputArea.scrollTop = outputArea.scrollHeight;
      } else if (activeView === 'home') {
        const homeOutput = document.getElementById('home-output-area');
        if (homeOutput) homeOutput.scrollTop = homeOutput.scrollHeight;
      }
    }
  });

  window.api.gemini.onTokens((tokens) => {
    state.activeTokens = tokens;
    updateStatusBar();
  });

  window.api.gemini.onEnd(async () => {
    state.isGenerating = false;
    const terminalInput = document.getElementById('terminal-input');
    if (terminalInput) terminalInput.disabled = false;

    // Save Home Recent Chat Session
    const activeView = document.body.getAttribute('data-active-view');
    if (activeView === 'home' && state.currentHomePrompt && state.activeResponseRaw) {
      await saveCurrentSession('home', state.currentHomePrompt, state.activeResponseRaw);
    }
  });

  window.api.gemini.onError((err) => {
    state.isGenerating = false;
    const terminalInput = document.getElementById('terminal-input');
    if (terminalInput) terminalInput.disabled = false;
    if (state.currentAssistantMessageElement) {
      state.currentAssistantMessageElement.innerHTML += `<div class="line error">Error: ${err}</div>`;
    }
  });
}

function setupNavigation() {
  const tabHome = document.getElementById('tab-home');
  const tabCode = document.getElementById('tab-code');
  const viewHome = document.getElementById('view-home');
  const viewCode = document.getElementById('view-code');
  const listSectionTitle = document.getElementById('list-section-title');

  tabHome.addEventListener('click', () => {
    tabHome.classList.add('active');
    tabCode.classList.remove('active');
    viewHome.classList.add('active');
    viewCode.classList.remove('active');
    document.body.setAttribute('data-active-view', 'home');
    if (listSectionTitle) listSectionTitle.textContent = 'Recents';
  });

  tabCode.addEventListener('click', () => {
    tabCode.classList.add('active');
    tabHome.classList.remove('active');
    viewCode.classList.add('active');
    viewHome.classList.remove('active');
    document.body.setAttribute('data-active-view', 'code');
    if (listSectionTitle) listSectionTitle.textContent = 'Sessions';
  });

  const btnNewSession = document.getElementById('new-session-btn');
  if (btnNewSession) {
    btnNewSession.addEventListener('click', async () => {
      await window.api.conversation.clear();
      resetActiveTokens();
      
      const activeView = document.body.getAttribute('data-active-view');
      if (activeView === 'home') {
        state.currentHomeSessionId = null;
        const homeOutputArea = document.getElementById('home-output-area');
        const homeLayout = document.querySelector('.home-layout');
        if (homeOutputArea) homeOutputArea.innerHTML = '';
        if (homeLayout) homeLayout.classList.remove('has-chat');
      } else {
        state.currentCodeSessionId = null;
        const outputArea = document.getElementById('output-area');
        const codeEmptyState = document.getElementById('code-empty-state');
        if (outputArea) outputArea.innerHTML = '';
        if (codeEmptyState) codeEmptyState.classList.remove('hidden');
      }

      await updateStatusBar();
      await loadSidebarSessions();
    });
  }

  const openWorkspaceTrigger = document.getElementById('open-workspace-trigger');
  if (openWorkspaceTrigger) {
    openWorkspaceTrigger.addEventListener('click', async (e) => {
      e.stopPropagation();
      const path = await window.api.workspace.open();
      if (path) {
        await window.api.indexer.build();
        await updateStatusBar();
        await updateSidebarContent();
      }
    });
  }
}

async function init() {
  document.addEventListener('click', closeAllPopovers);

  setRandomGreetings();
  setupNavigation();
  initModelSelectors();
  setupPermissionsUI();
  setupHomeChatView();
  setupCodeAgentView();
  setupGlobalStreamListeners();
  generateActivityHeatmap();

  try {
    const config = await window.api.config.get();
    const model = config.model || 'gemini-3.6-flash';
    applyModelSelection(model, modelLabels[model]);

    const steps = config.maxSteps || 6;
    const effort = reverseEffortMap[steps] || 'Low';
    applyEffortSelection(effort);

    document.body.setAttribute('data-theme', config.theme || 'light');
    await syncPermissionPresetUI();

    state.registeredPluginCommands = await window.api.plugins.load();
  } catch (err) {
    console.error('Initialization error:', err);
  }

  await updateStatusBar();
  await updateSidebarContent();
  await loadSidebarSessions(); // Load saved chats into sidebar lists
}

document.addEventListener('DOMContentLoaded', init);