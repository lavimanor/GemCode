export const state = {
  isGenerating: false,
  isCommandActive: false,
  registeredPluginCommands: [],
  activeTokens: { prompt: 0, candidates: 0, total: 0 },
  activeResponseRaw: '',
  actionsCount: { edits: 0, commands: 0, reads: 0 },
  currentAssistantMessageElement: null,
  currentActionsContainer: null,
  currentActionsPill: null,
  currentActionsDetails: null,
  commandOutputPreElement: null,
  
  // Tracked Session State
  currentHomeSessionId: null,
  currentCodeSessionId: null,
  currentHomePrompt: '',
  currentCodePrompt: ''
};

export function resetActiveTokens() {
  state.activeTokens = { prompt: 0, candidates: 0, total: 0 };
}

export function resetActiveResponse() {
  state.activeResponseRaw = '';
}