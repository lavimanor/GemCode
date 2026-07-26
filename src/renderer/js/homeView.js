import { state, resetActiveResponse } from './state.js';
import { setupCopyButtonListener } from './markdown.js';
import { saveCurrentSession } from './sessionsUI.js';

export function setupHomeChatView() {
  const homeInput = document.getElementById('dashboard-prompt-input');
  const homeSubmitBtn = document.getElementById('home-submit-btn');
  const homeOutputArea = document.getElementById('home-output-area');
  const homeLayout = document.querySelector('.home-layout');

  if (homeOutputArea) {
    setupCopyButtonListener(homeOutputArea);
  }

  const scrollHomeToBottom = () => {
    if (homeOutputArea) homeOutputArea.scrollTop = homeOutputArea.scrollHeight;
  };

  const sendHomeMessage = async () => {
    const input = homeInput.value.trim();
    if (!input || state.isGenerating) return;

    homeInput.value = '';
    state.isGenerating = true;
    state.currentHomePrompt = input; // Store prompt for session saving

    if (homeLayout) homeLayout.classList.add('has-chat');

    const userMsg = document.createElement('div');
    userMsg.className = 'message user';
    const userContent = document.createElement('div');
    userContent.className = 'message-content';
    userContent.textContent = input;
    userMsg.appendChild(userContent);
    homeOutputArea.appendChild(userMsg);

    const msg = document.createElement('div');
    msg.className = 'message assistant';
    msg.innerHTML = `
      <div class="assistant-header">
        <svg class="sparkle-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#gem-grad)">
          <path d="M12 1.5c.4 4.9 3.6 8.1 8.5 8.5-4.9.4-8.1 3.6-8.5 8.5-.4-4.9-3.6-8.1-8.5-8.5 4.9-.4 8.1-3.6 8.5-8.5Z" />
        </svg>
        <span class="assistant-name">Gemini</span>
      </div>
      <div class="message-content"><span class="streaming-dot">...</span></div>
    `;
    homeOutputArea.appendChild(msg);
    scrollHomeToBottom();

    state.currentAssistantMessageElement = msg.querySelector('.message-content');
    resetActiveResponse();

    const config = await window.api.config.get();
    const model = config.model || 'gemini-3.6-flash';

    window.api.gemini.query(input, model);
  };

  if (homeSubmitBtn) homeSubmitBtn.addEventListener('click', sendHomeMessage);

  if (homeInput) {
    homeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendHomeMessage();
      }
    });
  }
}