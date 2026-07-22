const { ipcMain } = require('electron');

class GeminiModule {
  constructor(manager) {
    this.manager = manager;
  }

  init() {
    this.registerIpc();
  }

  getApiKey() {
    if (process.env.GEMINI_API_KEY) {
      return process.env.GEMINI_API_KEY;
    }
    const configModule = this.manager.getModule('config');
    return configModule?.config?.apiKey || null;
  }

  async generateStream(prompt, modelOverride, event, systemInstruction = null) {
    const configModule = this.manager.getModule('config');
    const conversationModule = this.manager.getModule('conversation');
    const logger = this.manager.getModule('logger');

    const apiKey = this.getApiKey();
    if (!apiKey) {
      event.sender.send('gemini-error', 'API Key not found. Set GEMINI_API_KEY in environment or run "/config set apiKey <key>".');
      return;
    }

    const model = modelOverride || configModule?.config?.model || 'gemini-1.5-flash';
    const temperature = configModule?.config?.temperature ?? 0.2;

    conversationModule.addMessage('user', prompt);
    const contents = conversationModule.getHistory();

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

    const requestBody = {
      contents,
      generationConfig: {
        temperature
      }
    };

    // Modern REST structure to guide model system behaviors natively without history pollution
    if (systemInstruction) {
      requestBody.systemInstruction = {
        parts: [{ text: systemInstruction }]
      };
    }

    try {
      logger.info(`Starting stream request to ${model}`);
      
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        let errMsg = `HTTP Error ${response.status} (${response.statusText})`;
        try {
          const errData = await response.json();
          if (errData.error) {
            errMsg = `Gemini API Error: [${errData.error.status}] ${errData.error.message}`;
          }
        } catch (_) {}
        
        logger.error(errMsg);
        event.sender.send('gemini-error', errMsg);
        conversationModule.history.pop(); // Remove the failed message
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completeResponse = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Save incomplete line in the buffer

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            const jsonStr = trimmed.slice(6).trim();
            if (jsonStr === '[DONE]') continue;

            try {
              const data = JSON.parse(jsonStr);
              const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
              if (text) {
                completeResponse += text;
                event.sender.send('gemini-chunk', text);
              }
              
              if (data.usageMetadata) {
                const tokenStats = {
                  prompt: data.usageMetadata.promptTokenCount || 0,
                  candidates: data.usageMetadata.candidatesTokenCount || 0,
                  total: data.usageMetadata.totalTokenCount || 0
                };
                event.sender.send('gemini-tokens', tokenStats);
              }
            } catch (err) {
              logger.warn(`Failed to parse SSE JSON chunk: ${err.message}`);
            }
          }
        }
      }

      if (buffer.trim()) {
        const trimmed = buffer.trim();
        if (trimmed.startsWith('data: ')) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) {
              completeResponse += text;
              event.sender.send('gemini-chunk', text);
            }
            if (data.usageMetadata) {
              const tokenStats = {
                prompt: data.usageMetadata.promptTokenCount || 0,
                candidates: data.usageMetadata.candidatesTokenCount || 0,
                total: data.usageMetadata.totalTokenCount || 0
              };
              event.sender.send('gemini-tokens', tokenStats);
            }
          } catch (_) {}
        }
      }

      conversationModule.addMessage('assistant', completeResponse);
      event.sender.send('gemini-end');
      logger.info(`Stream operation complete.`);

    } catch (err) {
      logger.error('Stream failure', err);
      event.sender.send('gemini-error', `System Error: ${err.message}`);
      conversationModule.history.pop();
    }
  }

  async listModels() {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('API Key not found. Please set GEMINI_API_KEY or configure apiKey first.');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch models: HTTP ${response.status} ${response.statusText}`);
      }
      const data = await response.json();
      
      return (data.models || []).map(m => ({
        name: m.name.replace('models/', ''),
        displayName: m.displayName,
        description: m.description,
        inputTokenLimit: m.inputTokenLimit,
        outputTokenLimit: m.outputTokenLimit
      }));
    } catch (err) {
      this.manager.getModule('logger')?.error('Failed to list Gemini models', err);
      throw err;
    }
  }

  registerIpc() {
    ipcMain.on('gemini-query', async (event, { prompt, model }) => {
      await this.generateStream(prompt, model, event);
    });

    ipcMain.handle('check-key-status', () => {
      const hasEnv = !!process.env.GEMINI_API_KEY;
      const configModule = this.manager.getModule('config');
      const hasConfig = !!configModule?.config?.apiKey;
      return { hasEnv, hasConfig };
    });

    ipcMain.handle('gemini-list-models', async () => {
      return await this.listModels();
    });
  }
}

module.exports = GeminiModule;