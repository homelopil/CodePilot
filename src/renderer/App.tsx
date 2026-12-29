import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity, AlertTriangle, ArrowDown, ArrowUp, Bot, Check, CheckCircle2, ChevronDown,
  ChevronRight, Circle, Code2, Command, File, FileCode2, FilePlus2, Folder, FolderOpen,
  Gauge, GitBranch, Loader2, MessageSquare, MoreHorizontal, PanelLeftClose, Paperclip, Play,
  Plus, RefreshCw, Search, Settings, ShieldCheck, Sparkles, Terminal, X, Zap,
} from 'lucide-react';
import type { AgentEvent, AppSettings, ApprovalRequest, AgentSettings, ChatAttachment, ChatMessage, TreeEntry, UpdateEvent } from './types';

const initialAgentSettings: AgentSettings = { maxSteps: 30, responseStyle: 'balanced', customInstructions: '', autonomousByDefault: false };
const initialSettings: AppSettings = { provider: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', hasApiKey: false };

function FileNode({ entry, depth, onOpen, expanded, children, onToggle }: {
  entry: TreeEntry; depth: number; onOpen: (entry: TreeEntry) => void;
  expanded: boolean; children?: React.ReactNode; onToggle: () => void;
}) {
  const isDir = entry.type === 'directory';
  return <>
    <button className={`tree-row ${isDir ? 'is-folder' : ''}`} style={{ paddingLeft: 10 + depth * 14 }} onClick={() => isDir ? onToggle() : onOpen(entry)}>
      {isDir ? (expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <span className="tree-spacer" />}
      {isDir ? (expanded ? <FolderOpen size={15} /> : <Folder size={15} />) : <FileCode2 size={14} />}
      <span>{entry.name}</span>
    </button>
    {isDir && expanded ? children : null}
  </>;
}

function TreeBranch({ entry, depth, onOpen, refreshKey }: { entry: TreeEntry; depth: number; onOpen: (entry: TreeEntry) => void; refreshKey: number }) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<TreeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => { if (expanded) load(); }, [expanded, refreshKey]);
  async function load() {
    setLoading(true);
    try { setChildren(await window.codepilot.getTree(entry.path)); } catch { setChildren([]); }
    setLoading(false);
  }
  return <FileNode entry={entry} depth={depth} onOpen={onOpen} expanded={expanded} onToggle={() => setExpanded(v => !v)}>
    {loading ? <div className="tree-loading">Загрузка…</div> : children.map(child => <TreeBranch key={child.path} entry={child} depth={depth + 1} onOpen={onOpen} refreshKey={refreshKey} />)}
  </FileNode>;
}

function SettingsModal({ initial, agentInitial, version, updateStatus, onClose, onSaved, onAgentSaved }: {
  initial: AppSettings; agentInitial: AgentSettings; version: string; updateStatus: UpdateEvent | null;
  onClose: () => void; onSaved: (settings: AppSettings) => void; onAgentSaved: (settings: AgentSettings) => void;
}) {
  const [tab, setTab] = useState<'model' | 'agent' | 'updates' | 'about'>('model');
  const [provider, setProvider] = useState(initial.provider || 'OpenRouter');
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl || 'https://openrouter.ai/api/v1');
  const [model, setModel] = useState(initial.model || '');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [agent, setAgent] = useState<AgentSettings>(agentInitial);
  const [busy, setBusy] = useState<'save' | 'models' | 'test' | 'agent' | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const presets: Record<string, string> = {
    OpenRouter: 'https://openrouter.ai/api/v1',
    OpenAI: 'https://api.openai.com/v1',
    Groq: 'https://api.groq.com/openai/v1',
    'Совместимый API': 'https://your-provider.example/v1',
  };
  const handleProvider = (value: string) => { setProvider(value); setBaseUrl(presets[value] || ''); setModels([]); };
  async function loadModels() {
    setBusy('models'); setError(''); setNote('');
    try { const list = await window.codepilot.fetchModels({ provider, baseUrl, apiKey }); setModels(list); setNote(`Получено моделей: ${list.length}`); }
    catch (e: any) { setError(e.message || 'Не удалось получить список моделей.'); }
    finally { setBusy(''); }
  }
  async function test() {
    setBusy('test'); setError(''); setNote('');
    try { setNote(await window.codepilot.testProvider({ provider, baseUrl, model, apiKey })); }
    catch (e: any) { setError(e.message || 'Ошибка соединения.'); }
    finally { setBusy(''); }
  }
  async function save() {
    setBusy('save'); setError(''); setNote('');
    try { const result = await window.codepilot.saveSettings({ provider, baseUrl, model, apiKey }); onSaved(result); setNote('Подключение модели сохранено.'); }
    catch (e: any) { setError(e.message || 'Не удалось сохранить настройки.'); }
    finally { setBusy(''); }
  }
  async function saveAgent() {
    setBusy('agent'); setError(''); setNote('');
    try { const saved = await window.codepilot.saveAgentSettings(agent); onAgentSaved(saved); setNote('Настройки агента сохранены.'); }
    catch (e: any) { setError(e.message || 'Не удалось сохранить настройки агента.'); }
    finally { setBusy(''); }
  }
  async function clearKey() {
    try { const result = await window.codepilot.clearApiKey(); onSaved(result); setApiKey(''); setNote('Сохранённый ключ удалён.'); }
    catch (e: any) { setError(e.message || 'Не удалось удалить ключ.'); }
  }
  const updateText = updateStatus?.message || 'Проверка ещё не запускалась в этой сессии.';
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal settings-modal settings-hub">
      <div className="modal-head"><div><div className="eyebrow">ЦЕНТР УПРАВЛЕНИЯ</div><h2>Настройки CodePilot</h2></div><button className="icon-btn" onClick={onClose}><X size={18}/></button></div>
      <div className="settings-tabs">
        <button className={tab === 'model' ? 'active' : ''} onClick={() => { setTab('model'); setError(''); setNote(''); }}><Zap size={14}/> Модель</button>
        <button className={tab === 'agent' ? 'active' : ''} onClick={() => { setTab('agent'); setError(''); setNote(''); }}><Bot size={14}/> Агент</button>
        <button className={tab === 'updates' ? 'active' : ''} onClick={() => { setTab('updates'); setError(''); setNote(''); }}><RefreshCw size={14}/> Обновления</button>
        <button className={tab === 'about' ? 'active' : ''} onClick={() => { setTab('about'); setError(''); setNote(''); }}><Settings size={14}/> О приложении</button>
      </div>
      <div className="settings-content">
      {tab === 'model' && <>
        <p className="modal-desc">Выбери API-провайдера, укажи ключ и модель. Ключ хранится локально в защищённом хранилище Windows.</p>
        <label className="field-label">Провайдер</label>
        <select value={provider} onChange={e => handleProvider(e.target.value)} className="text-input"><option>OpenRouter</option><option>OpenAI</option><option>Groq</option><option>Совместимый API</option></select>
        <label className="field-label">Адрес API</label><input className="text-input" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://openrouter.ai/api/v1"/>
        <label className="field-label">API-ключ {initial.hasApiKey && <span className="field-hint">Пустое поле оставит сохранённый ключ без изменений</span>}</label>
        <input className="text-input" type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={initial.hasApiKey ? 'Ключ уже сохранён' : 'Вставь API-ключ'} autoComplete="off"/>
        <label className="field-label">Модель</label>
        <div className="model-row"><input className="text-input" value={model} onChange={e => setModel(e.target.value)} placeholder="Например: deepseek/..." list="available-models"/><datalist id="available-models">{models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist><button className="secondary-btn" onClick={loadModels} disabled={!!busy}>{busy === 'models' ? <Loader2 className="spin" size={15}/> : <RefreshCw size={15}/>} Загрузить модели</button></div>
        <div className="settings-actions"><button className="secondary-btn" onClick={test} disabled={!!busy || (!initial.hasApiKey && !apiKey.trim())}>{busy === 'test' ? <Loader2 className="spin" size={15}/> : <Zap size={15}/>} Проверить соединение</button><button className="primary-btn" onClick={save} disabled={!!busy || !model.trim() || (!initial.hasApiKey && !apiKey.trim())}>{busy === 'save' ? <Loader2 className="spin" size={15}/> : <Check size={16}/>} Сохранить</button></div>
        {initial.hasApiKey && <button className="danger-link" onClick={clearKey}>Удалить сохранённый API-ключ</button>}
      </>}
      {tab === 'agent' && <>
        <p className="modal-desc">Управляй качеством ответов и глубиной выполнения задач. Эти параметры не меняют подключённую модель.</p>
        <label className="field-label">Стиль ответов</label>
        <select className="text-input" value={agent.responseStyle} onChange={e => setAgent(v => ({ ...v, responseStyle: e.target.value as AgentSettings['responseStyle'] }))}><option value="concise">Краткий — только главное</option><option value="balanced">Сбалансированный</option><option value="detailed">Подробный — больше объяснений</option></select>
        <label className="field-label">Максимум шагов агента: {agent.maxSteps}</label><input className="agent-range" type="range" min="5" max="50" value={agent.maxSteps} onChange={e => setAgent(v => ({ ...v, maxSteps: Number(e.target.value) }))}/>
        <div className="field-hint">Больше шагов полезно для крупных задач, но увеличивает расход API.</div>
        <label className="agent-check"><input type="checkbox" checked={agent.autonomousByDefault} onChange={e => setAgent(v => ({ ...v, autonomousByDefault: e.target.checked }))}/> Включать автономный режим при запуске</label>
        <label className="field-label">Пользовательские инструкции</label><textarea className="text-input agent-instructions" value={agent.customInstructions} onChange={e => setAgent(v => ({ ...v, customInstructions: e.target.value }))} placeholder="Например: сначала изучай проект, затем составляй план, вноси точечные изменения и запускай тесты…"/>
        <div className="settings-actions"><button className="primary-btn" onClick={saveAgent} disabled={!!busy}>{busy === 'agent' ? <Loader2 className="spin" size={15}/> : <Check size={15}/>} Сохранить настройки агента</button></div>
      </>}
      {tab === 'updates' && <>
        <p className="modal-desc">CodePilot автоматически проверяет GitHub при запуске и затем периодически. Здесь можно запустить проверку вручную и установить подготовленное обновление.</p>
        <div className="settings-info-card"><span className="field-hint">УСТАНОВЛЕННАЯ ВЕРСИЯ</span><strong>v{version}</strong><span className="settings-status-text">{updateText}</span></div>
        {updateStatus?.state === 'downloading' && <div className="update-progress"><div style={{width: `${updateStatus.percent || 0}%`}}/></div>}
        <div className="settings-actions"><button className="secondary-btn" onClick={() => window.codepilot.checkUpdates()} disabled={updateStatus?.state === 'checking' || updateStatus?.state === 'downloading'}><RefreshCw size={15} className={updateStatus?.state === 'checking' ? 'spin' : ''}/> Проверить сейчас</button>{updateStatus?.state === 'downloaded' && <button className="primary-btn" onClick={() => window.codepilot.installUpdate()}><Check size={15}/> Установить v{updateStatus.version}</button>}</div>
        {updateStatus?.state === 'error' && <div className="notice error-notice"><AlertTriangle size={15}/>{updateStatus.message}</div>}
        {updateStatus?.state === 'current' && <div className="notice success-notice"><CheckCircle2 size={15}/>Установлена последняя версия.</div>}
      </>}
      {tab === 'about' && <>
        <p className="modal-desc">Информация о приложении и текущем подключении.</p>
        <div className="settings-info-card"><span className="field-hint">CODEPILOT DESKTOP</span><strong>Версия {version}</strong><span className="settings-status-text">Настольный AI-агент для работы с кодом и файлами.</span></div>
        <div className="settings-info-card"><span className="field-hint">ПОДКЛЮЧЕНИЕ</span><strong>{initial.hasApiKey && initial.model ? initial.provider : 'Не настроено'}</strong><span className="settings-status-text">{initial.model || 'Выбери провайдера и модель во вкладке «Модель».'}</span></div>
        <div className="privacy-note"><ShieldCheck size={16}/><span>API-ключ хранится в защищённом хранилище Windows. Не отправляй ключ в чат и не добавляй его в инструкции агенту.</span></div>
      </>}
      {note && <div className="notice success-notice"><CheckCircle2 size={15}/>{note}</div>}
      {error && <div className="notice error-notice"><AlertTriangle size={15}/>{error}</div>}
      </div>
    </div>
  </div>;
}
function ApprovalModal({ request, onDecision }: { request: ApprovalRequest; onDecision: (approved: boolean) => void }) {
  const isWrite = request.kind === 'write';
  return <div className="modal-backdrop approval-backdrop"><div className="modal approval-modal">
    <div className="approval-icon">{isWrite ? <FilePlus2 size={20}/> : <Terminal size={20}/>}</div>
    <div className="eyebrow">ТРЕБУЕТСЯ ПОДТВЕРЖДЕНИЕ</div>
    <h2>{isWrite ? 'Записать изменения в файл?' : 'Запустить команду?'}</h2>
    <p className="modal-desc">{request.reason || 'Агент запросил выполнение действия.'}</p>
    {isWrite ? <><div className="approval-path"><FileCode2 size={15}/>{request.path}</div><pre className="preview-code">{request.preview}{(request.contentLength || 0) > 12000 ? '\n… предварительный просмотр обрезан' : ''}</pre><div className="field-hint">Размер содержимого: {request.contentLength} символов</div></> : <><div className="approval-path"><Terminal size={15}/>Команда в папке проекта</div><pre className="command-preview">{request.command}</pre></>}
    <div className="approval-actions"><button className="secondary-btn" onClick={() => onDecision(false)}>Отклонить</button><button className="primary-btn" onClick={() => onDecision(true)}><Check size={15}/> Разрешить</button></div>
    <div className="privacy-note"><ShieldCheck size={15}/><span>Каждое изменение и каждая команда требуют отдельного подтверждения.</span></div>
  </div></div>;
}

function AgentSettingsModal({ initial, onClose, onSaved }: { initial: AgentSettings; onClose: () => void; onSaved: (settings: AgentSettings) => void }) {
  const [value, setValue] = useState<AgentSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save() { setBusy(true); setError(''); try { const saved = await window.codepilot.saveAgentSettings(value); onSaved(saved); onClose(); } catch (e: any) { setError(e.message || 'Не удалось сохранить настройки агента.'); } finally { setBusy(false); } }
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal agent-settings-modal"><div className="modal-head"><div><div className="eyebrow">ПОВЕДЕНИЕ И ИНСТРУМЕНТЫ</div><h2>Настройки агента</h2></div><button className="icon-btn" onClick={onClose}><X size={18}/></button></div><p className="modal-desc">Эти параметры управляют тем, как CodePilot выполняет задачи. Настройки сохраняются отдельно от подключения модели.</p><label className="field-label">Стиль ответов</label><select className="text-input" value={value.responseStyle} onChange={e => setValue(v => ({ ...v, responseStyle: e.target.value as AgentSettings['responseStyle'] }))}><option value="concise">Краткий</option><option value="balanced">Сбалансированный</option><option value="detailed">Подробный</option></select><label className="field-label">Максимум шагов агента: {value.maxSteps}</label><input className="agent-range" type="range" min="5" max="50" step="1" value={value.maxSteps} onChange={e => setValue(v => ({ ...v, maxSteps: Number(e.target.value) }))}/><div className="field-hint">Ограничивает длину многошаговой работы, чтобы агент не зацикливался.</div><label className="agent-check"><input type="checkbox" checked={value.autonomousByDefault} onChange={e => setValue(v => ({ ...v, autonomousByDefault: e.target.checked }))}/> Включать автономный режим по умолчанию</label><label className="field-label">Дополнительные инструкции агенту</label><textarea className="text-input agent-instructions" value={value.customInstructions} onChange={e => setValue(v => ({ ...v, customInstructions: e.target.value }))} placeholder="Например: сначала изучай структуру проекта, делай небольшие изменения и запускай подходящие тесты…"/><div className="field-hint">Не добавляй сюда пароли, API-ключи и другие секреты.</div>{error && <div className="notice error-notice">{error}</div>}<div className="settings-actions"><button className="secondary-btn" onClick={onClose}>Отмена</button><button className="primary-btn" onClick={save} disabled={busy}>{busy ? <Loader2 className="spin" size={15}/> : <Check size={15}/>} Сохранить настройки агента</button></div></div></div>;
}

export default function App() {
  const [project, setProject] = useState<{ path: string; name: string; kind: 'project' | 'workspace' } | null>(null);
  const [tree, setTree] = useState<TreeEntry[]>([]);
  const [treeRevision, setTreeRevision] = useState(0);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [showAgentSettings, setShowAgentSettings] = useState(false);
  const [agentSettings, setAgentSettings] = useState<AgentSettings>(initialAgentSettings);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);
  const [working, setWorking] = useState(false);
  const [autonomous, setAutonomous] = useState(false);
  const [fullAccess, setFullAccess] = useState(false);
  const [status, setStatus] = useState('Готов к работе');
  const [updateStatus, setUpdateStatus] = useState<UpdateEvent | null>(null);
  const [appVersion, setAppVersion] = useState('…');
  const [activities, setActivities] = useState<{ id: number; text: string; detail?: string; kind: string }[]>([]);
  const [activeTab, setActiveTab] = useState<'chat' | 'terminal'>('chat');
  const [showExplorer, setShowExplorer] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');
  const [projectQuery, setProjectQuery] = useState('');
  const [manualEdit, setManualEdit] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nextActivityId = useRef(0);
  const isDirty = fileContent !== savedContent;

  const addActivity = useCallback((kind: string, text: string, detail?: string) => {
    setActivities(prev => [...prev.slice(-39), { id: ++nextActivityId.current, kind, text, detail }]);
  }, []);

  const refreshTree = useCallback(async () => {
    try { setTree(await window.codepilot.getTree('')); setTreeRevision(v => v + 1); }
    catch (e: any) { setErrorBanner(e.message || 'Не удалось прочитать папку.'); }
  }, [project]);

  useEffect(() => {
    window.codepilot.getAppVersion().then(setAppVersion).catch(() => setAppVersion('неизвестно'));
    window.codepilot.getProject().then(setProject);
    window.codepilot.getSettings().then(setSettings).catch(() => undefined);
    window.codepilot.getAgentSettings().then(value => { setAgentSettings(value); setAutonomous(value.autonomousByDefault); }).catch(() => undefined);
  }, []);
  useEffect(() => { refreshTree(); }, [refreshTree]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, activities]);

  useEffect(() => {
    const offEvents = window.codepilot.onAgentEvent((event: AgentEvent) => {
      if (event.type === 'assistant_delta') setMessages(prev => {
        if (!prev.length || prev[prev.length - 1].role !== 'assistant') return [...prev, { role: 'assistant', content: event.content || '' }];
        const copy = [...prev]; copy[copy.length - 1] = { ...copy[copy.length - 1], content: copy[copy.length - 1].content + (event.content || '') }; return copy;
      });
      if (event.type === 'status') { setStatus(event.message || event.status); if (event.status === 'done' || event.status === 'error') setWorking(false); }
      if (event.type === 'tool') addActivity('tool', `Инструмент: ${event.name}`, JSON.stringify(event.args));
      if (event.type === 'command_started') addActivity('command', 'Запущена команда', event.command);
      if (event.type === 'command_finished') addActivity(event.exitCode === 0 ? 'success' : 'error', `Команда завершилась с кодом ${event.exitCode}`, `${event.stdout || ''}${event.stderr || ''}`.trim());
      if (event.type === 'file_changed') { addActivity('success', 'Файл обновлён', event.path); refreshTree(); }
      if (event.type === 'error') setErrorBanner(event.message || 'Ошибка агента');
    });
    const offApproval = window.codepilot.onApprovalRequest((request: ApprovalRequest) => setApproval(request));
    const offUpdates = window.codepilot.onUpdateEvent((event: UpdateEvent) => setUpdateStatus(event));
    return () => { offEvents(); offApproval(); offUpdates(); };
  }, [addActivity, refreshTree]);

  const openProject = async () => {
    try { const chosen = await window.codepilot.chooseProject(); if (!chosen) return; setProject(chosen); setSelectedFile(null); setFileContent(''); setSavedContent(''); setActivities([]); setErrorBanner(''); }
    catch (e: any) { setErrorBanner(e.message || 'Не удалось открыть проект.'); }
  };
  const closeProject = async () => {
    try { const workspace = await window.codepilot.closeProject(); setProject(workspace); setSelectedFile(null); setFileContent(''); setSavedContent(''); setActivities([]); setErrorBanner(''); }
    catch (e: any) { setErrorBanner(e.message || 'Не удалось вернуться в рабочую область.'); }
  };
  const openFile = async (entry: TreeEntry) => {
    try { const content = await window.codepilot.readFile(entry.path); setSelectedFile(entry.path); setFileContent(content); setSavedContent(content); setManualEdit(false); }
    catch (e: any) { setErrorBanner(e.message || 'Не удалось открыть файл.'); }
  };
  const saveManualFile = async () => {
    if (!selectedFile) return;
    try { await window.codepilot.saveFile(selectedFile, fileContent); setSavedContent(fileContent); setManualEdit(false); addActivity('success', 'Файл сохранён', selectedFile); }
    catch (e: any) { setErrorBanner(e.message || 'Ошибка сохранения файла.'); }
  };
  const addAttachments = async () => {
    try {
      const picked = await window.codepilot.pickAttachments();
      if (!picked.length) return;
      setAttachments(current => [...current, ...picked].slice(0, 8));
      setErrorBanner('');
    } catch (e: any) { setErrorBanner(e.message || 'Не удалось прикрепить файлы.'); }
  };
  const sendMessage = async () => {
    const text = input.trim();
    if ((!text && !attachments.length) || working) return;
    if (!settings.hasApiKey || !settings.model) { setShowSettings(true); setErrorBanner('Сначала настрой подключение к модели.'); return; }
    const messageText = text || 'Проанализируй прикреплённые файлы.';
    const selectedAttachments = attachments;
    const next = [...messages, { role: 'user' as const, content: messageText, attachments: selectedAttachments }];
    setMessages([...next, { role: 'assistant', content: '' }]);
    setInput(''); setAttachments([]); setWorking(true); setStatus('Агент работает…'); setErrorBanner(''); setActivities([]);
    await window.codepilot.runAgent(next, { autonomous, fullAccess }, selectedAttachments);
  };
  const decideApproval = async (approved: boolean) => {
    if (!approval) return;
    await window.codepilot.respondApproval(approval.requestId, approved);
    addActivity(approved ? 'success' : 'warning', approved ? 'Действие разрешено' : 'Действие отклонено', approval.kind === 'write' ? approval.path : approval.command);
    setApproval(null);
  };
  const filteredTree = useMemo(() => tree.filter(item => item.name.toLowerCase().includes(projectQuery.toLowerCase())), [tree, projectQuery]);

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Code2 size={18}/></div><span>Code<span className="brand-accent">Pilot</span></span><span className="version-tag" title="Установленная версия приложения">v{appVersion}</span></div>
      <div className="topbar-center"><div className="project-crumb"><Folder size={14}/><span>{project?.name || 'Рабочая область'}</span><ChevronDown size={13}/></div></div>
      <div className="topbar-actions">{updateStatus && <button className={`update-pill update-${updateStatus.state}`} title={updateStatus.message} onClick={() => updateStatus.state === 'downloaded' ? window.codepilot.installUpdate() : window.codepilot.checkUpdates()} disabled={updateStatus.state === 'checking' || updateStatus.state === 'downloading' || updateStatus.state === 'current'}><RefreshCw size={12} className={updateStatus.state === 'checking' || updateStatus.state === 'downloading' ? 'spin' : ''}/><span>{updateStatus.state === 'available' ? `Найдена версия ${updateStatus.version || ''}` : updateStatus.state === 'downloading' ? `Загрузка ${updateStatus.percent || 0}%` : updateStatus.state === 'downloaded' ? `Установить v${updateStatus.version || ''}` : updateStatus.state === 'error' ? 'Ошибка обновления' : updateStatus.state === 'current' ? `Актуальная v${appVersion}` : updateStatus.state === 'unconfigured' ? 'Обновления не настроены' : 'Проверка обновлений'}</span></button>}<div className={`connection-pill ${settings.hasApiKey && settings.model ? 'connected' : ''}`}><span className="connection-dot"/>{settings.hasApiKey && settings.model ? settings.model : 'Модель не подключена'}</div><button className="icon-btn" title="Проверить обновления" onClick={() => window.codepilot.checkUpdates()}><RefreshCw size={15}/></button><button className="icon-btn" title="Настройки" onClick={() => setShowSettings(true)}><Settings size={17}/></button><button className="avatar-btn">CP</button></div>
    </header>
    <div className="workspace">
      {showExplorer && <aside className="explorer">
        <div className="pane-heading"><div className="pane-title">РАБОЧАЯ ОБЛАСТЬ</div><div className="pane-controls"><button className="tiny-icon" title="Открыть проект" onClick={openProject}><FolderOpen size={15}/></button>{project?.kind === 'project' && <button className="tiny-icon" title="Закрыть проект и вернуться в личную рабочую область" onClick={closeProject}><X size={14}/></button>}<button className="tiny-icon" title="Обновить" onClick={refreshTree}><RefreshCw size={14}/></button></div></div>
        <button className="open-project-card" onClick={openProject}><FolderOpen size={16}/><span>{project?.kind === 'project' ? 'Сменить проект' : 'Подключить папку проекта'}</span><ChevronRight size={14}/></button>
        {project && <><div className="explorer-search"><Search size={14}/><input placeholder="Найти файл…" value={projectQuery} onChange={e => setProjectQuery(e.target.value)}/></div><div className="tree-root-label"><ChevronDown size={13}/>{project.name.toUpperCase()}</div><div className="file-tree">{filteredTree.map(entry => <TreeBranch key={entry.path} entry={entry} depth={0} onOpen={openFile} refreshKey={treeRevision}/>)}</div></>}
        <div className="explorer-bottom"><div className="side-status"><span className="tiny-status-dot"/>Рабочая область изолирована</div><button className="side-link" onClick={() => setShowSettings(true)}><Settings size={14}/>Провайдеры и модели</button></div>
      </aside>}
      <main className="editor-pane">
        <div className="editor-tabs"><button className="tiny-icon" onClick={() => setShowExplorer(v => !v)} title="Показать/скрыть проводник"><PanelLeftClose size={15}/></button>{selectedFile ? <div className="file-tab"><FileCode2 size={14}/>{selectedFile}{isDirty && <span className="dirty-dot"/>}<button className="tab-close" onClick={() => { setSelectedFile(null); setFileContent(''); setSavedContent(''); }}><X size={13}/></button></div> : <div className="empty-tab">Рабочая область</div>}<div className="editor-spacer"/>{selectedFile && <><button className="tiny-icon" onClick={() => setManualEdit(v => !v)} title="Редактировать"><Code2 size={14}/></button><button className="save-file-btn" disabled={!isDirty} onClick={saveManualFile}>Сохранить</button></>}</div>
        {selectedFile ? <div className="code-editor"><div className="code-editor-top"><span>{selectedFile}</span><span>{fileContent.split('\n').length} строк</span></div><textarea spellCheck={false} value={fileContent} readOnly={!manualEdit} onChange={e => setFileContent(e.target.value)} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveManualFile(); } }}/><div className="editor-footer"><span>{manualEdit ? 'Режим редактирования' : 'Только просмотр · нажми значок кода для ручного редактирования'}</span><span>UTF-8</span></div></div> : <div className="welcome-pane">
          <div className="welcome-symbol"><Code2 size={28}/></div><div className="eyebrow">AI DEVELOPMENT WORKSPACE</div><h1>Создавай быстрее<br/><span>вместе с CodePilot.</span></h1><p>Задавай вопросы, изучай код и поручай задачи агенту — CodePilot поможет пройти путь от идеи до результата.</p>
          <div className="welcome-cards"><button onClick={openProject}><FolderOpen size={18}/><span><b>Подключить проект</b><small></small></span><ChevronRight size={15}/></button><button onClick={() => setShowSettings(true)}><Zap size={18}/><span><b>Подключить модель</b><small>Настроить облачный API</small></span><ChevronRight size={15}/></button></div>
          <div className="feature-row"><span><ShieldCheck size={14}/> Подтверждение действий</span><span><GitBranch size={14}/> Работа с проектом</span><span><Activity size={14}/> Проверка команд</span></div>
        </div>}
      </main>
      <section className="agent-pane">
        <div className="agent-header"><div className="agent-title-wrap"><div className="agent-icon"><Sparkles size={16}/></div><div><div className="agent-title">CodePilot Agent</div><div className="agent-subtitle">{project?.name || 'Личная рабочая область'}</div></div></div><div className="agent-head-actions"><button className="tiny-icon" title="Новая сессия" onClick={() => { setMessages([]); setActivities([]); setErrorBanner(''); }}><Plus size={16}/></button><button className="tiny-icon" title="Настройки агента" onClick={() => setShowAgentSettings(true)}><MoreHorizontal size={17}/></button></div></div>
        <div className="agent-mode-row"><button className="mode-chip active" onClick={() => setShowAgentSettings(true)} title="Открыть настройки поведения агента"><Bot size={13}/> Agent</button><button className={`mode-chip autonomous-toggle ${autonomous ? 'active' : ''}`} onClick={() => setAutonomous(v => !v)} title="Автономно выполняет многошаговые задачи; опасные команды по-прежнему требуют подтверждения"><Zap size={13}/>{autonomous ? 'Автономно: ВКЛ' : 'Автономный режим'}</button><button className={`mode-chip full-access-toggle ${fullAccess ? 'active' : ''}`} onClick={() => { if (fullAccess) { setFullAccess(false); return; } if (window.confirm('Разрешить CodePilot запускать команды Windows за пределами папки проекта? Агент сможет запускать программы и изменять системные файлы. Опасные операции всё равно потребуют отдельного подтверждения. Разрешение действует до закрытия приложения или отключения кнопки.')) setFullAccess(true); }} title="Разрешить системные команды Windows на время этой сессии"><ShieldCheck size={13}/>{fullAccess ? 'Полный доступ: ВКЛ' : 'Полный доступ'}</button><div className="model-short" title={settings.model}>{settings.model ? settings.model.split('/').pop() : 'Нет модели'}</div></div>
        <div className="chat-scroll">
          {messages.length === 0 ? <div className="chat-empty"><div className="chat-empty-icon"><Bot size={24}/></div><h3>Что будем создавать?</h3><p>Можно задать обычный вопрос или поручить задачу. Для работы с файлами агент использует текущую рабочую область.</p><div className="prompt-suggestions"><button onClick={() => setInput('Изучи структуру проекта и расскажи, как он устроен.')}>Изучи структуру проекта <ArrowUpRightIcon/></button><button onClick={() => setInput('Найди потенциальные ошибки и предложи план исправления.')}>Найди ошибки в коде <ArrowUpRightIcon/></button><button onClick={() => setInput('Объясни, как запустить и протестировать этот проект.')}>Как запустить проект? <ArrowUpRightIcon/></button></div></div> : <div className="messages-list">{messages.map((message, index) => <div className={`message ${message.role}`} key={index}><div className="message-avatar">{message.role === 'assistant' ? <Sparkles size={14}/> : 'Я'}</div><div className="message-body"><div className="message-author">{message.role === 'assistant' ? 'CodePilot' : 'Вы'}</div>{message.attachments?.length ? <div className="message-attachments">{message.attachments.map((file, fileIndex) => <div className="message-attachment" key={file.name + fileIndex}>{file.kind === 'image' && file.dataUrl ? <img src={file.dataUrl} alt={file.name}/> : <File size={14}/>}<span>{file.name}</span></div>)}</div> : null}{message.content ? <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown></div> : message.role === 'assistant' && working ? <div className="thinking"><span/><span/><span/> <em>Агент думает…</em></div> : null}</div></div>)}
            {activities.length > 0 && <div className="activity-feed"><div className="activity-feed-head"><Activity size={13}/> ХОД РАБОТЫ</div>{activities.slice(-8).map(item => <div className={`activity-item ${item.kind}`} key={item.id}><span className="activity-symbol">{item.kind === 'success' ? <CheckCircle2 size={13}/> : item.kind === 'command' ? <Terminal size={13}/> : item.kind === 'error' ? <AlertTriangle size={13}/> : <Circle size={8}/>}</span><div><div>{item.text}</div>{item.detail && <pre>{item.detail.slice(0, 900)}</pre>}</div></div>)}</div>}
            <div ref={bottomRef}/></div>}
        </div>
        {errorBanner && <div className="inline-error"><AlertTriangle size={14}/><span>{errorBanner}</span><button onClick={() => setErrorBanner('')}><X size={13}/></button></div>}
        <div className="composer-wrap">{attachments.length > 0 && <div className="attachment-strip">{attachments.map((file, index) => <div className="attachment-chip" key={file.name + index}>{file.kind === 'image' && file.dataUrl ? <img src={file.dataUrl} alt=""/> : <File size={14}/>}<span title={file.name}>{file.name}</span><button onClick={() => setAttachments(current => current.filter((_, itemIndex) => itemIndex !== index))} disabled={working} title="Убрать файл"><X size={12}/></button></div>)}</div>}<div className="composer"><textarea value={input} onChange={e => setInput(e.target.value)} placeholder={'Задай вопрос или опиши задачу…'} disabled={working} rows={3} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}/><div className="composer-bottom"><div className="composer-hints"><button className="attach-btn" onClick={addAttachments} disabled={working} title="Прикрепить файлы"><Paperclip size={14}/> Прикрепить</button><span>·</span><span><Command size={11}/> Enter</span><span>·</span><span>Shift + Enter — новая строка</span></div><button className="send-btn" onClick={sendMessage} disabled={(!input.trim() && !attachments.length) || working} title="Отправить задачу">{working ? <Loader2 className="spin" size={16}/> : <ArrowUp size={17}/>}</button></div></div><div className="composer-foot"><span><span className="secure-mini-dot"/> {fullAccess ? 'Доступ к Windows разрешён; опасные операции — с подтверждением' : autonomous ? 'Файлы — автоматически; опасные команды — с подтверждением' : 'Изменения и команды требуют разрешения'}</span><span>{status}</span></div></div>
      </section>
    </div>
    {showSettings && <SettingsModal initial={settings} agentInitial={agentSettings} version={appVersion} updateStatus={updateStatus} onClose={() => setShowSettings(false)} onSaved={setSettings} onAgentSaved={value => { setAgentSettings(value); setAutonomous(value.autonomousByDefault); }}/>}
    {showAgentSettings && <AgentSettingsModal initial={agentSettings} onClose={() => setShowAgentSettings(false)} onSaved={setAgentSettings}/>}
    {approval && <ApprovalModal request={approval} onDecision={decideApproval}/>}
  </div>;
}

function ArrowUpRightIcon() { return <ChevronRight size={13}/>; }
