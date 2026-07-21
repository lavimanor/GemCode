const { ipcMain } = require('electron');
const path = require('path');

class AgentLoopModule {
  constructor(manager) {
    this.manager = manager;
    this.maxSteps = 6; // Safety cap to prevent runaway API loops
  }

  init() {
    this.registerIpc();
  }

  parseActions(text) {
    const actions = [];

    // 1. Read File XML block
    const readRegex = /<read_file\s+path="([^"]+)"\s*\/?>/g;
    let match;
    while ((match = readRegex.exec(text)) !== null) {
      actions.push({ type: 'read', path: match[1] });
    }

    // 2. Write File XML block
    const writeRegex = /<write_file\s+path="([^"]+)">([\s\S]*?)<\/write_file>/g;
    while ((match = writeRegex.exec(text)) !== null) {
      actions.push({ type: 'write', path: match[1], content: match[2] });
    }

    // 3. Search & Replace Diff block
    const editRegex = /<search_replace\s+path="([^"]+)">([\s\S]*?)<\/search_replace>/g;
    while ((match = editRegex.exec(text)) !== null) {
      actions.push({ type: 'edit', path: match[1], rawBlocks: match[2] });
    }

    // 4. Shell Command block
    const execRegex = /<execute_command\s+command="([^"]+)"\s*\/?>/g;
    while ((match = execRegex.exec(text)) !== null) {
      actions.push({ type: 'exec', command: match[1] });
    }

    return actions;
  }

  async runEditBlock(filePath, rawBlocks) {
    const fsModule = this.manager.getModule('fileSystem');
    const workspace = fsModule.getWorkspace();
    const fullPath = path.join(workspace, filePath);

    const currentContent = await fsModule.readFile(fullPath);

    const searchMatch = /<search>([\s\S]*?)<\/search>/i.exec(rawBlocks);
    const replaceMatch = /<replace>([\s\S]*?)<\/replace>/i.exec(rawBlocks);

    if (!searchMatch || !replaceMatch) {
      throw new Error(`Invalid search_replace blocks in ${filePath}.`);
    }

    const searchStr = searchMatch[1];
    const replaceStr = replaceMatch[1];

    // Normalize formatting for comparison
    const normSearch = searchStr.replace(/\r\n/g, '\n').trim();
    const normContent = currentContent.replace(/\r\n/g, '\n');

    const index = normContent.indexOf(normSearch);
    if (index === -1) {
      throw new Error(`Could not find search block inside ${filePath}. Verify code block references.`);
    }

    const normReplace = replaceStr.replace(/\r\n/g, '\n');
    const updatedContent = normContent.replace(normSearch, normReplace);

    await fsModule.writeFile(fullPath, updatedContent);

    return {
      success: true,
      diff: `<<<<<<< ORIGINAL\n${searchStr}\n=======\n${replaceStr}\n>>>>>>> UPDATED`
    };
  }

  async executeActions(actions, event) {
    const fsModule = this.manager.getModule('fileSystem');
    const cmdModule = this.manager.getModule('commandExec');
    const indexer = this.manager.getModule('indexer');
    const logger = this.manager.getModule('logger');

    const results = [];

    for (const action of actions) {
      try {
        if (action.type === 'read') {
          logger.info(`Running action: read ${action.path}`);
          event.sender.send('agent-log', `🔍 Reading file: ${action.path}`);
          
          const fullPath = path.join(fsModule.getWorkspace(), action.path);
          const data = await fsModule.readFile(fullPath);
          results.push({
            action: `read ${action.path}`,
            status: 'success',
            content: data
          });
        } 
        else if (action.type === 'write') {
          logger.info(`Running action: write ${action.path}`);
          event.sender.send('agent-log', `✏️ Creating file: ${action.path}`);

          const fullPath = path.join(fsModule.getWorkspace(), action.path);
          await fsModule.writeFile(fullPath, action.content);
          
          results.push({
            action: `write ${action.path}`,
            status: 'success'
          });

          await indexer.buildIndex();
        } 
        else if (action.type === 'edit') {
          logger.info(`Running action: edit ${action.path}`);
          event.sender.send('agent-log', `📝 Applying diff edit: ${action.path}`);

          const editRes = await this.runEditBlock(action.path, action.rawBlocks);
          event.sender.send('agent-diff', { file: action.path, diff: editRes.diff });

          results.push({
            action: `edit ${action.path}`,
            status: 'success',
            diff: editRes.diff
          });

          await indexer.buildIndex();
        } 
        else if (action.type === 'exec') {
          logger.info(`Running command: ${action.command}`);
          event.sender.send('agent-log', `💻 Shell executing: ${action.command}`);

          // Passes the original IPC 'event' to allow real-time stdin/stdout piping
          const cmdRes = await cmdModule.execute(action.command, event); 

          results.push({
            action: `execute ${action.command}`,
            status: 'success',
            exitCode: cmdRes.exitCode,
            stdout: cmdRes.stdout,
            stderr: cmdRes.stderr
          });
        }
      } catch (err) {
        logger.error(`Action loop error: ${err.message}`);
        event.sender.send('agent-log', `❌ Action failed: ${err.message}`);
        results.push({
          action: action.type,
          status: 'error',
          message: err.message
        });
      }
    }

    return results;
  }

  async runAgentLoop(userPrompt, event) {
    const gemini = this.manager.getModule('gemini');
    const conversation = this.manager.getModule('conversation');
    const fsModule = this.manager.getModule('fileSystem');
    const indexer = this.manager.getModule('indexer');
    const logger = this.manager.getModule('logger');

    let currentPrompt = userPrompt;
    let stepCount = 0;

    // 1. Process active workspace memory attributes
    const memoryModule = this.manager.getModule('memory');
    let memoryStr = '';
    if (memoryModule && fsModule.getWorkspace()) {
      const mem = memoryModule.getMemory();
      memoryStr = `
Workspace Memory Profile:
- Current Target Task: ${mem.currentTask}
- Architecture Layout: ${mem.architecture}
- Conventions & Style: ${mem.codingConventions}
- Entry Points List:   ${JSON.stringify(mem.importantFiles)}
- Edit Execution Logs: ${JSON.stringify(mem.recentEdits.slice(-5))}
`;
    }

    // 2. Process active plugin prompt modifications
    const pluginsModule = this.manager.getModule('plugins');
    if (pluginsModule) {
      currentPrompt = pluginsModule.getPromptModifiers(currentPrompt);
    }

    let workspaceIndex = indexer.index;
    if (!workspaceIndex && fsModule.getWorkspace()) {
      try {
        workspaceIndex = await indexer.buildIndex();
      } catch (_) {}
    }

    let indexContext = '';
    if (workspaceIndex) {
      indexContext = `\nActive Workspace Folder Structure & Files:\n`;
      indexContext += JSON.stringify(Object.keys(workspaceIndex.files), null, 2);
    } else {
      indexContext = `\nNo active workspace mounted currently. Inform user they can run "/open" to load a project folder.`;
    }

    const systemPrompt = `You are GemCode, an elite, highly efficient, safe autonomous terminal AI coding agent.
You have native access to inspect directories, view workspace metadata, perform file edits, and run commands.
${indexContext}
${memoryStr}

Instructions to call Tools:
1. To inspect file contents, output: <read_file path="relative/path/to/file.js" />
2. To create or replace a file entirely, output: <write_file path="relative/path/to/file.js">file content</write_file>
3. To edit an existing file partially, always use search_replace blocks:
   <search_replace path="relative/path/to/file.js">
   <search>
   exact match of original code block to replace
   </search>
   <replace>
   new updated code substitute
   </replace>
   </search_replace>
4. To run command line scripts inside the workspace directory, output: <execute_command command="npm run test" />

Rules:
- CRITICAL: When outputting tool tags, DO NOT claim success or summarize the results of those actions in the same turn (e.g. do not say "The file was successfully created" or "Task completed" before the tool has run!). You must wait for the tool execution feedback in the next turn to confirm the actual outcome.
- When calling a tool, explain what you intend to do (e.g. "I will now create test.js to perform the check..."), output the tool block, and stop writing.
- Minimize tokens. Only read files that are strictly relevant to satisfy the user request.
- Be concise. Speak directly inside terminal context. Do not write lengthy boilerplate files unless requested.
- You can run multiple tool instructions in a single response turn.
- If you have completed the task and verified the tool execution feedback, output a clear summary directly without tool tags.
`;

    while (stepCount < this.maxSteps) {
      stepCount++;
      logger.info(`Running agent loop step: ${stepCount}/${this.maxSteps}`);

      let responseText = '';

      await new Promise((resolve) => {
        const originalSend = event.sender.send.bind(event.sender);
        const geminiRef = this.manager.getModule('gemini');

        if (conversation.getHistory().length === 0 || stepCount === 1) {
          currentPrompt = `${systemPrompt}\n\nUser request:\n${currentPrompt}`;
        }

        geminiRef.generateStream(currentPrompt, null, {
          sender: {
            send: (channel, data) => {
              if (channel === 'gemini-chunk') {
                responseText += data;
                originalSend('gemini-chunk', data);
              } else if (channel === 'gemini-tokens') { // Added to resolve Context display issues
                originalSend('gemini-tokens', data);
              } else if (channel === 'gemini-end') {
                resolve();
              } else if (channel === 'gemini-error') {
                originalSend('gemini-error', data);
                resolve();
              }
            }
          }
        }).catch((err) => {
          originalSend('gemini-error', err.message);
          resolve();
        });
      });

      const actions = this.parseActions(responseText);
      if (actions.length === 0) {
        logger.info('No actions detected. Resolving agent sequence.');
        event.sender.send('agent-finished');
        break;
      }

      event.sender.send('agent-log', `⚙️ Processing ${actions.length} action(s)...`);
      const actionResults = await this.executeActions(actions, event);

      // Construct systemic tool feedback context array
      let feedback = `Tool Execution results:\n`;
      actionResults.forEach(res => {
        if (res.status === 'success') {
          feedback += `Action '${res.action}' completed successfully.\n`;
          if (res.content) {
            feedback += `Content of read file:\n${res.content}\n`;
          }
          if (res.stdout || res.stderr) {
            feedback += `Stdout:\n${res.stdout}\nStderr:\n${res.stderr}\n`;
          }
        } else {
          feedback += `Action '${res.action}' failed with error: ${res.message}\n`;
        }
      });

      currentPrompt = feedback;
    }

    if (stepCount >= this.maxSteps) {
      event.sender.send('agent-log', `⚠️ Reached step safety limits (${this.maxSteps}).`);
      event.sender.send('agent-finished');
    }
  }

  registerIpc() {
    ipcMain.on('agent-query', async (event, prompt) => {
      await this.runAgentLoop(prompt, event);
    });
  }
}

module.exports = AgentLoopModule;