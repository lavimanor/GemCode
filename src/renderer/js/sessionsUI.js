import { state } from './state.js';
import { parseMarkdown } from './markdown.js';

export async function loadSidebarSessions() {
  const recentsList = document.getElementById('sidebar-recents-list');
  const sessionsList = document.getElementById('sidebar-sessions-list');

  try {
    // Load Home Recents
    if (recentsList) {
      const recents = await window.api.sessions.list('home');
      recentsList.innerHTML = '';

      if (recents.length === 0) {
        recentsList.innerHTML = '<li class="empty-msg">No recent chats</li>';
      } else {
        recents.forEach(s => {
          const li = createSessionItem(s, 'home');
          recentsList.appendChild(li);
        });
      }
    }

    // Load Code Sessions
    if (sessionsList) {
      const sessions = await window.api.sessions.list('code');
      sessionsList.innerHTML = '';

      if (sessions.length === 0) {
        sessionsList.innerHTML = '<li class="empty-msg">No active sessions</li>';
      } else {
        sessions.forEach(s => {
          const li = createSessionItem(s, 'code');
          sessionsList.appendChild(li);
        });
      }
    }
  } catch (err) {
    console.error('Failed to load sidebar sessions', err);
  }
}

function createSessionItem(session, type) {
  const li = document.createElement('li');
  const isCurrent = type === 'home' 
    ? state.currentHomeSessionId === session.id 
    : state.currentCodeSessionId === session.id;

  li.className = `recent-item ${isCurrent ? 'active' : ''}`;
  li.setAttribute('data-id', session.id);

  li.innerHTML = `
    <svg class="icon-chat" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
    </svg>
    <span class="session-title">${session.title}</span>
    <button class="delete-session-btn" title="Delete session">×</button>
  `;

  // Load Session on Click
  li.addEventListener('click', async (e) => {
    if (e.target.classList.contains('delete-session-btn')) return;
    await openSession(session.id, type);
  });

  // Delete Session
  const deleteBtn = li.querySelector('.delete-session-btn');
  deleteBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await window.api.sessions.delete(session.id);

    if (type === 'home' && state.currentHomeSessionId === session.id) {
      state.currentHomeSessionId = null;
      const homeOutput = document.getElementById('home-output-area');
      const homeLayout = document.querySelector('.home-layout');
      if (homeOutput) homeOutput.innerHTML = '';
      if (homeLayout) homeLayout.classList.remove('has-chat');
    } else if (type === 'code' && state.currentCodeSessionId === session.id) {
      state.currentCodeSessionId = null;
      const outputArea = document.getElementById('output-area');
      if (outputArea) outputArea.innerHTML = '';
    }

    await loadSidebarSessions();
  });

  return li;
}

export async function openSession(id, type) {
  const sessionData = await window.api.sessions.get(id);
  if (!sessionData) return;

  if (type === 'home') {
    state.currentHomeSessionId = id;
    const homeOutputArea = document.getElementById('home-output-area');
    const homeLayout = document.querySelector('.home-layout');

    if (homeLayout) homeLayout.classList.add('has-chat');
    if (homeOutputArea) {
      homeOutputArea.innerHTML = '';
      (sessionData.messages || []).forEach(msg => {
        const div = document.createElement('div');
        div.className = `message ${msg.role}`;
        if (msg.role === 'user') {
          div.innerHTML = `<div class="message-content">${msg.content}</div>`;
        } else {
          div.innerHTML = `
            <div class="assistant-header">
              <svg class="sparkle-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#gem-grad)">
                <path d="M12 1.5c.4 4.9 3.6 8.1 8.5 8.5-4.9.4-8.1 3.6-8.5 8.5-.4-4.9-3.6-8.1-8.5-8.5 4.9-.4 8.1-3.6 8.5-8.5Z" />
              </svg>
              <span class="assistant-name">Gemini</span>
            </div>
            <div class="message-content">${parseMarkdown(msg.content)}</div>
          `;
        }
        homeOutputArea.appendChild(div);
      });
      homeOutputArea.scrollTop = homeOutputArea.scrollHeight;
    }
  } else if (type === 'code') {
    state.currentCodeSessionId = id;
    const outputArea = document.getElementById('output-area');
    const codeEmptyState = document.getElementById('code-empty-state');

    if (codeEmptyState) codeEmptyState.classList.add('hidden');
    if (outputArea) {
      outputArea.innerHTML = '';
      (sessionData.messages || []).forEach(msg => {
        const div = document.createElement('div');
        div.className = `message ${msg.role}`;
        if (msg.role === 'user') {
          div.innerHTML = `<div class="message-content">${msg.content}</div>`;
        } else {
          div.innerHTML = `
            <div class="assistant-header">
              <svg class="sparkle-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#gem-grad)">
                <path d="M12 1.5c.4 4.9 3.6 8.1 8.5 8.5-4.9.4-8.1 3.6-8.5 8.5-.4-4.9-3.6-8.1-8.5-8.5 4.9-.4 8.1-3.6 8.5-8.5Z" />
              </svg>
              <span class="assistant-name">GemCode Agent</span>
            </div>
            <div class="message-content">${parseMarkdown(msg.content)}</div>
          `;
        }
        outputArea.appendChild(div);
      });
      outputArea.scrollTop = outputArea.scrollHeight;
    }
  }

  await loadSidebarSessions();
}

export async function saveCurrentSession(type, userPrompt, assistantResponse) {
  const sessionId = type === 'home' 
    ? (state.currentHomeSessionId || `rec_${Date.now()}`)
    : (state.currentCodeSessionId || `ses_${Date.now()}`);

  if (type === 'home') state.currentHomeSessionId = sessionId;
  else state.currentCodeSessionId = sessionId;

  let session = await window.api.sessions.get(sessionId);

  if (!session) {
    // Generate token-efficient short title asynchronously
    const initialTitle = userPrompt.length > 30 ? userPrompt.slice(0, 30) + '...' : userPrompt;
    session = {
      id: sessionId,
      type,
      title: initialTitle,
      createdAt: Date.now(),
      messages: []
    };

    // Asynchronous token-optimized titling
    window.api.sessions.generateTitle(userPrompt, assistantResponse).then(async (genTitle) => {
      if (genTitle) {
        const active = await window.api.sessions.get(sessionId);
        if (active) {
          active.title = genTitle;
          await window.api.sessions.save(active);
          await loadSidebarSessions();
        }
      }
    });
  }

  session.messages.push({ role: 'user', content: userPrompt });
  session.messages.push({ role: 'assistant', content: assistantResponse });

  await window.api.sessions.save(session);
  await loadSidebarSessions();
}