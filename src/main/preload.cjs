const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codepilot', {
  chooseProject: () => ipcRenderer.invoke('project:choose'),
  getProject: () => ipcRenderer.invoke('project:get'),
  closeProject: () => ipcRenderer.invoke('project:close'),
  getTree: (relativePath = '') => ipcRenderer.invoke('project:tree', relativePath),
  readFile: (relativePath) => ipcRenderer.invoke('project:read-file', relativePath),
  saveFile: (relativePath, content) => ipcRenderer.invoke('project:save-file', relativePath, content),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getAgentSettings: () => ipcRenderer.invoke('agent-settings:get'),
  saveAgentSettings: (settings) => ipcRenderer.invoke('agent-settings:save', settings),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  clearApiKey: () => ipcRenderer.invoke('settings:clear-key'),
  fetchModels: (config) => ipcRenderer.invoke('provider:models', config),
  testProvider: (config) => ipcRenderer.invoke('provider:test', config),
  pickAttachments: () => ipcRenderer.invoke('attachments:pick'),
  runAgent: (messages, options, attachments) => ipcRenderer.invoke('agent:run', messages, options, attachments),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  startupMark: (stage) => ipcRenderer.send('startup:mark', stage),
  checkUpdates: () => ipcRenderer.invoke('updates:check'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  openUpdateLog: () => ipcRenderer.invoke('updates:open-log'),
  onUpdateEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('update', listener);
    return () => ipcRenderer.removeListener('update', listener);
  },
  respondApproval: (requestId, approved) => ipcRenderer.invoke('approval:respond', requestId, approved),
  onAgentEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('agent:event', listener);
    return () => ipcRenderer.removeListener('agent:event', listener);
  },
  onApprovalRequest: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('approval:request', listener);
    return () => ipcRenderer.removeListener('approval:request', listener);
  },
});
