export {};

declare global {
  interface Window {
    codepilot: {
      chooseProject: () => Promise<{ path: string; name: string; kind: 'project' } | null>;
      getProject: () => Promise<{ path: string; name: string; kind: 'project' | 'workspace' } | null>;
      closeProject: () => Promise<{ path: string; name: string; kind: 'workspace' }>;
      getTree: (relativePath?: string) => Promise<TreeEntry[]>;
      readFile: (relativePath: string) => Promise<string>;
      saveFile: (relativePath: string, content: string) => Promise<boolean>;
      getSettings: () => Promise<AppSettings>;
      getAgentSettings: () => Promise<AgentSettings>;
      saveAgentSettings: (settings: AgentSettings) => Promise<AgentSettings>;
      saveSettings: (settings: SettingsInput) => Promise<AppSettings>;
      clearApiKey: () => Promise<AppSettings>;
      fetchModels: (config: { provider: string; baseUrl: string; apiKey: string }) => Promise<{ id: string; name: string }[]>;
      testProvider: (config: { provider: string; baseUrl: string; model: string; apiKey: string }) => Promise<string>;
      pickAttachments: () => Promise<ChatAttachment[]>;
      runAgent: (messages: ChatMessage[], options?: { autonomous?: boolean; fullAccess?: boolean }, attachments?: ChatAttachment[]) => Promise<{ ok: boolean; error?: string }>;
      getAppVersion: () => Promise<string>;
      startupMark: (stage: string) => void;
      checkUpdates: () => Promise<{ ok: boolean; message?: string }>;
      installUpdate: () => Promise<{ ok: boolean; message?: string }>;
      openUpdateLog: () => Promise<{ ok: boolean; message?: string }>;
      onUpdateEvent: (callback: (event: UpdateEvent) => void) => () => void;
      respondApproval: (requestId: string, approved: boolean) => Promise<boolean>;
      onAgentEvent: (callback: (event: AgentEvent) => void) => () => void;
      onApprovalRequest: (callback: (approval: ApprovalRequest) => void) => () => void;
    };
  }
}

export type TreeEntry = { name: string; path: string; type: 'file' | 'directory' };
export type ChatAttachment = { name: string; kind: 'image' | 'text'; mimeType: string; size: number; dataUrl?: string; textContent?: string };
export type ChatMessage = { role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] };
export type AgentSettings = { maxSteps: number; responseStyle: 'concise' | 'balanced' | 'detailed'; customInstructions: string; autonomousByDefault: boolean };
export type AppSettings = { provider: string; baseUrl: string; model: string; hasApiKey: boolean };
export type SettingsInput = { provider: string; baseUrl: string; model: string; apiKey: string };
export type ApprovalRequest = { requestId: string; kind: 'write' | 'command'; path?: string; reason?: string; preview?: string; contentLength?: number; command?: string };
export type AgentEvent = { type: string; [key: string]: any };

export type UpdateEvent = { state: 'unconfigured' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'current' | 'error'; message: string; version?: string; percent?: number; transferred?: number; total?: number };
