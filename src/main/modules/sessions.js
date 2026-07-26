const { ipcMain, app } = require('electron');
const path = require('path');
const fs = require('fs');

class SessionsModule {
  constructor(manager) {
    this.manager = manager;
    this.sessionsDir = path.join(app.getPath('userData'), 'sessions');
  }

  init() {
    if (!fs.existsSync(this.sessionsDir)) {
      fs.mkdirSync(this.sessionsDir, { recursive: true });
    }
    this.registerIpc();
  }

  listSessions(type) {
    try {
      if (!fs.existsSync(this.sessionsDir)) return [];
      const files = fs.readdirSync(this.sessionsDir);
      const sessions = [];

      for (const file of files) {
        if (file.endsWith('.json')) {
          const filePath = path.join(this.sessionsDir, file);
          const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          if (!type || data.type === type) {
            sessions.push({
              id: data.id,
              type: data.type,
              title: data.title || 'Untitled Session',
              updatedAt: data.updatedAt || Date.now()
            });
          }
        }
      }

      return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to list sessions', err);
      return [];
    }
  }

  getSession(id) {
    try {
      const filePath = path.join(this.sessionsDir, `${id}.json`);
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      }
      return null;
    } catch (err) {
      this.manager.getModule('logger')?.error(`Failed to get session ${id}`, err);
      return null;
    }
  }

  saveSession(sessionData) {
    try {
      if (!sessionData.id) return false;
      const filePath = path.join(this.sessionsDir, `${sessionData.id}.json`);
      sessionData.updatedAt = Date.now();
      fs.writeFileSync(filePath, JSON.stringify(sessionData, null, 2), 'utf8');
      return true;
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to save session', err);
      return false;
    }
  }

  deleteSession(id) {
    try {
      const filePath = path.join(this.sessionsDir, `${id}.json`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }
      return false;
    } catch (err) {
      this.manager.getModule('logger')?.error(`Failed to delete session ${id}`, err);
      return false;
    }
  }

  // Ultra token-efficient title generation (max 15 output tokens)
  async generateTitle(userPrompt, responseText) {
    const configModule = this.manager.getModule('config');
    const geminiModule = this.manager.getModule('gemini');
    const apiKey = geminiModule?.getApiKey();

    const fallbackTitle = userPrompt.length > 30 ? userPrompt.slice(0, 30) + '...' : userPrompt;

    if (!apiKey) return fallbackTitle;

    const model = 'gemini-3.5-flash-lite'; // Use fastest, lowest-cost model for titling
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const truncatedPrompt = userPrompt.slice(0, 300);

    const body = {
      contents: [{
        parts: [{
          text: `Summarize this user request into a 3-5 word title. Return ONLY the title text, no quotes:\nUser: ${truncatedPrompt}`
        }]
      }],
      generationConfig: {
        maxOutputTokens: 15, // Hard cap to minimize output tokens
        temperature: 0.2
      }
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) return fallbackTitle;

      const data = await res.json();
      const generated = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return generated ? generated.replace(/^["']|["']$/g, '') : fallbackTitle;
    } catch (_) {
      return fallbackTitle;
    }
  }

  registerIpc() {
    ipcMain.handle('sessions-list', (event, type) => this.listSessions(type));
    ipcMain.handle('sessions-get', (event, id) => this.getSession(id));
    ipcMain.handle('sessions-save', (event, sessionData) => this.saveSession(sessionData));
    ipcMain.handle('sessions-delete', (event, id) => this.deleteSession(id));
    ipcMain.handle('sessions-generate-title', (event, { prompt, response }) => this.generateTitle(prompt, response));
  }
}

module.exports = SessionsModule;