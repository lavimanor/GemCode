import { state } from './state.js';

export function setRandomGreetings() {
  const homeGreetings = [
    "What's cooking, Lavi?",
    "What are we building today, Lavi?",
    "Ready to chat, Lavi!",
    "How can I help you today, Lavi?",
    "What's on your mind, Lavi?"
  ];

  const codeGreetings = [
    "What's up next, Lavi?",
    "Back at it, Lavi!",
    "Let's crush some tasks, Lavi!",
    "Ready for the next agent task, Lavi?"
  ];

  const homeElem = document.getElementById('home-welcome-message');
  const codeElem = document.getElementById('code-welcome-message');

  if (homeElem) homeElem.textContent = homeGreetings[Math.floor(Math.random() * homeGreetings.length)];
  if (codeElem) codeElem.textContent = codeGreetings[Math.floor(Math.random() * codeGreetings.length)];
}

export async function updateStatusBar() {
  const statusModel = document.getElementById('status-model');
  const statusKey = document.getElementById('status-key');
  const tokenRingProgress = document.getElementById('token-ring-progress');
  const tokenPercentageText = document.getElementById('token-percentage-text');

  try {
    const config = await window.api.config.get();
    const workspace = await window.api.workspace.get();

    let wsText = 'No Workspace';
    if (workspace) {
      const parts = workspace.split(/[\\/]/);
      wsText = parts[parts.length - 1] || workspace;
    }

    const model = config.model || 'gemini-3.6-flash';
    if (statusModel) statusModel.textContent = `Model: ${model} | Workspace: ${wsText}`;

    const limit = model.toLowerCase().includes('pro') ? 2097152 : 1048576;
    const totalTokens = state.activeTokens.total || 0;
    const rawPercent = (totalTokens / limit) * 100;
    const progressPercent = Math.min(rawPercent, 100);

    const circumference = 50.27;
    const visualPercent = totalTokens > 0 ? Math.max(progressPercent, 2.5) : 0;
    const offset = circumference - (visualPercent / 100) * circumference;

    if (tokenRingProgress) {
      tokenRingProgress.style.strokeDashoffset = offset.toFixed(2);
      if (progressPercent > 90) {
        tokenRingProgress.style.stroke = 'var(--error-color)';
      } else if (progressPercent > 75) {
        tokenRingProgress.style.stroke = 'var(--permission-accent)';
      } else {
        tokenRingProgress.style.stroke = 'var(--prompt-color)';
      }
    }

    let displayPercentText = '0%';
    if (totalTokens > 0) {
      if (progressPercent < 0.1) displayPercentText = '<0.1%';
      else if (progressPercent < 1) displayPercentText = `${progressPercent.toFixed(1)}%`;
      else displayPercentText = `${progressPercent.toFixed(0)}%`;
    }

    if (tokenPercentageText) tokenPercentageText.textContent = displayPercentText;

    const ringContainer = document.querySelector('.token-capacity-ring');
    if (ringContainer) {
      ringContainer.title = `Context Usage: ${totalTokens.toLocaleString()} / ${limit.toLocaleString()} tokens (${progressPercent.toFixed(2)}%)`;
    }

    const valTokensEl = document.getElementById('val-tokens');
    if (valTokensEl) {
      if (totalTokens >= 1000000) valTokensEl.textContent = `${(totalTokens / 1000000).toFixed(2)}M`;
      else if (totalTokens >= 1000) valTokensEl.textContent = `${(totalTokens / 1000).toFixed(1)}k`;
      else valTokensEl.textContent = totalTokens.toString();
    }

    const keyStatus = await window.api.checkKeyStatus();
    if (statusKey) {
      if (keyStatus.hasEnv || keyStatus.hasConfig) {
        statusKey.textContent = `Key: Configured`;
        statusKey.className = 'status-green';
      } else {
        statusKey.textContent = `Key: Unconfigured`;
        statusKey.className = 'status-red';
      }
    }
  } catch (err) {
    console.error('Failed to update status bar', err);
  }
}

export function generateActivityHeatmap() {
  const grid = document.getElementById('heatmap-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (let c = 0; c < 19; c++) {
    for (let r = 0; r < 7; r++) {
      const dot = document.createElement('div');
      dot.className = 'activity-dot';
      const prob = Math.random();
      if (prob > 0.86 && prob <= 0.93) dot.classList.add('active-low');
      else if (prob > 0.93 && prob <= 0.97) dot.classList.add('active-medium');
      else if (prob > 0.97) dot.classList.add('active-high');
      grid.appendChild(dot);
    }
  }
}