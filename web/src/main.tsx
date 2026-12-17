import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDownToLine, ArrowRight, Check, CheckCircle2, ChevronRight, Clock3, Code2, FileText, FolderGit2, History, HardDrive, LayoutGrid, Loader2, MoreHorizontal, Pencil, Play, Plus, RefreshCw, Save, Settings2, ShieldCheck, Square, Terminal, Trash2, Workflow, X, Zap } from 'lucide-react';
import type { Auth, Batch, Settings, Task, TaskRun, Status } from '../../shared/types';
import { defaultSettings } from '../../shared/types';
import './style.css';
import { ImageInput } from './ImageInput';
import { StoragePanel } from './StoragePanel';
import { HistoryPanel } from './HistoryPanel';
import { remainingTasks, restoreHistoryTasks } from '../../shared/task-queue';

import { Downloads } from './Downloads';
const preview = import.meta.env.VITE_PREVIEW;
type State = { settings: Settings; batches: Batch[]; activeBatch?: string; schedule: { enabled: boolean; nextRun: string | null; lastError: string; timezone: string; snapshot?: Settings | null }; token: string; platform: string };
type Selection = { batch: Batch; task: TaskRun; kind: string };
const labels: Record<Status, string> = { queued: '等待执行', running: '运行中', completed: '已完成', failed: '失败', blocked: '待处理', cancelled: '已取消', interrupted: '已中断' };
const date = (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
const short = (s: string) => s.slice(0, 8);
function App() {
  const [state, setState] = useState<State>(); const [draft, setDraft] = useState<Settings>(structuredClone(defaultSettings));
  const [imageUploading, setImageUploading] = useState(false);
  const [auth, setAuth] = useState<Auth>(); const [page, setPage] = useState('tasks'); const [busy, setBusy] = useState(''); const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Task>(); const [selection, setSelection] = useState<Selection>(); const [artifact, setArtifact] = useState({ content: '', path: '', truncated: false });
  const [project, setProject] = useState<{ baseCommit: string; dirty: boolean; checks: string[]; scripts: Record<string, string>; manager: string }>();
  const [connected, setConnected] = useState(true); const token = useRef(''); const initialized = useRef(false); const selectRef = useRef(selection); selectRef.current = selection;
  async function api<T = any>(url: string, method = 'GET', body?: unknown): Promise<T> {
    if (preview) throw Error('只读预览');
    const response = await fetch('/api' + url, { method, headers: { 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json', 'X-Auto-Work-Token': token.current, ...(body instanceof File ? { 'X-File-Name': encodeURIComponent(body.name) } : {}) }, ...(body === undefined ? {} : { body: body instanceof Blob ? body : JSON.stringify(body) }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || '请求失败'); return data;
  }
  async function action(name: string, fn: () => Promise<unknown>, success?: string) {
    setBusy(name); try { await fn(); if (success) setNotice(success); } catch (e) { setNotice((e as Error).message); } finally { setBusy(''); }
  }
  const refreshAuth = () => action('auth', async () => setAuth(await api('/auth')));
  useEffect(() => {
    if (preview) {
      setDraft({ config: { ...defaultSettings.config, projectRoot: '~/Projects/demo' }, tasks: [
        { id: '1', name: '任务列表筛选', branch: 'feat/task-filter', rawPrompt: '按执行状态筛选任务，保留上次的筛选条件。' },
        { id: '2', name: '导出运行记录', branch: 'feat/export', rawPrompt: '将选定时间范围内的运行记录导出为 CSV 文件。' },
      ] });
      return;
    }
    void api<State>('/status').then(data => { token.current = data.token; setState(data); if (!initialized.current) { initialized.current = true; setDraft(data.settings); } }).catch(e => setNotice(e.message));
    let cancelled = false; let checking = false;
    const checkLogin = async () => {
      if (checking) return; checking = true;
      try { const result = await api<Auth>('/auth'); if (!cancelled) setAuth(result); }
      catch (e) { if (!cancelled) setNotice((e as Error).message); }
      finally { checking = false; }
    };
    void checkLogin();
    const authTimer = window.setInterval(() => void checkLogin(), 30_000);
    const focusCheck = () => void checkLogin(); window.addEventListener('focus', focusCheck);
    const events = new EventSource('/api/events');
    events.onopen = () => setConnected(true); events.onerror = () => setConnected(false);
    events.addEventListener('state', event => { const data = JSON.parse(event.data); token.current = data.token; setState(data); });
    events.addEventListener('log', event => { const data = JSON.parse(event.data); const selected = selectRef.current; if (selected?.kind === 'log' && selected.batch.id === data.batchId && selected.task.id === data.taskId) setArtifact(a => ({ ...a, content: (a.content + data.text).slice(-200_000) })); });
    return () => { cancelled = true; events.close(); window.clearInterval(authTimer); window.removeEventListener('focus', focusCheck); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 7000); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    if (!selection) return; let active = true;
    setArtifact({ content: '加载中…', path: '', truncated: false });
    void api(`/artifact/${selection.batch.id}/${selection.task.id}/${selection.kind}`).then(data => { if (active) setArtifact(data); }).catch(e => { if (active) setArtifact({ content: e.message, path: '', truncated: false }); });
    return () => { active = false; };
  }, [selection]);
  const update = (key: keyof Settings['config'], value: unknown) => setDraft(d => ({ ...d, config: { ...d.config, [key]: value } }));
  const current = state?.batches.find(b => b.id === state.activeBatch);
  const completed = state?.batches.flatMap(b => b.tasks).filter(t => t.status === 'completed').length || 0;
  const pending = state?.batches.flatMap(b => b.tasks).filter(t => ['blocked', 'failed', 'interrupted'].includes(t.status)).length || 0;
  const runBlockReason = !connected ? '本地服务未连接' : !!current ? '已有批次运行中' : !!busy ? '正在处理操作，请稍候' : !draft.tasks.length ? '请先新增任务' : !draft.config.projectRoot.trim() ? '请选择目标项目' : !auth ? '正在检查 Codex 状态' : !auth.installed ? '未找到 Codex CLI' : auth.status === 'check-failed' ? 'Codex 状态检查失败，请查看下方原因' : !auth.loggedIn ? 'Codex 尚未登录' : !auth.supported ? 'Codex CLI 缺少必要参数，请升级' : '';
  const ready = !runBlockReason;
  const authTitle = !auth ? '正在检查 Codex 登录状态…' : auth.status === 'check-failed' ? 'Codex CLI 检查失败' : auth.loggedIn ? `${auth.method} 已登录` : auth.installed ? 'Codex 尚未登录' : '未检测到 Codex CLI';
  const save = () => action('save', () => api('/settings', 'PUT', draft), '运行参数和待执行任务已保存；每日定时快照不受影响');
  const run = () => action('run', async () => { const submitted = structuredClone(draft); const result = await api('/run-now', 'POST', submitted); const data = await api<State>('/status'); setState(data); setDraft(current => ({ ...current, tasks: remainingTasks(current.tasks, submitted.tasks) })); setPage('history'); setNotice(`批次 ${short(result.id)} 已启动，正在检查登录和项目环境`); });
  const restoreTasks = (batch: Batch, tasks: TaskRun[]) => action('restore', async () => {
    const next = restoreHistoryTasks(draft, batch, tasks.map(task => task.id), () => crypto.randomUUID());
    await api('/settings', 'PUT', next); setDraft(next); setPage('tasks'); setNotice(`已将 ${tasks.length} 项历史任务加入待执行队列，可编辑后点击立即运行`);
  });
  const openDirectory = (batch: Batch, task?: TaskRun) => action('directory', async () => {
    const desktop = (window as any).autoWork;
    if (desktop?.openWorktree) await desktop.openWorktree(batch.id, task?.id);
    else { const result = await api(`/batches/${batch.id}/directory${task ? '?taskId=' + task.id : ''}`); await navigator.clipboard.writeText(result.path); setNotice('目录路径已复制，请在文件管理器中打开'); }
  });
  const setDailySchedule = () => action('schedule', async () => {
    const submitted = structuredClone(draft); await api('/schedule', 'POST', submitted);
    setDraft(current => ({ ...current, tasks: remainingTasks(current.tasks, submitted.tasks) })); setNotice('每日定时已设置，任务已保存到独立定时快照');
  });
  const restoreSchedule = () => action('restore', async () => {
    const snapshot = state?.schedule.snapshot; if (!snapshot) return;
    const next = restoreHistoryTasks(draft, { ...snapshot, status: 'completed' }, snapshot.tasks.map(task => task.id), () => crypto.randomUUID());
    await api('/settings', 'PUT', next); setDraft(next); setPage('tasks'); setNotice('已把定时任务快照加入待执行队列，可编辑后重新运行或设置定时');
  });
  const inspect = () => action('project', async () => { const result = await api('/project?root=' + encodeURIComponent(draft.config.projectRoot) + '&baseRef=' + encodeURIComponent(draft.config.baseRef)); setProject(result); if (!draft.config.checks.length && result.checks.length) update('checks', result.checks); });
  const chooseProject = () => action('choose', async () => { const desktop = (window as any).autoWork; if (!desktop) return setNotice('浏览器预览中请直接填写项目绝对路径'); const root = await desktop.chooseProject(); if (root) { update('projectRoot', root); setProject(undefined); } });
  const nextIndex = draft.tasks.length + 1;
  const openNew = () => setEditing({ id: crypto.randomUUID(), name: '', branch: `ai/task-${nextIndex}`, rawPrompt: '' });
  const saveTask = (e: React.FormEvent) => {
    e.preventDefault(); if (!editing || imageUploading) return;
    if (!editing.name.trim() || !editing.rawPrompt.trim()) return setNotice('请填写任务名称和原始开发需求 Prompt');
    if (!/^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,99}$/.test(editing.branch)) return setNotice('分支名请使用英文、数字、/、- 或 _，并以英文或数字开头');
    setDraft(d => ({ ...d, tasks: d.tasks.some(t => t.id === editing.id) ? d.tasks.map(t => t.id === editing.id ? editing : t) : [...d.tasks, editing] })); setEditing(undefined); setNotice('任务已加入列表，请保存配置或立即运行。');
  };
  const cancel = (batch: Batch) => action('cancel', () => api(`/batches/${batch.id}/cancel`, 'POST'), '已发送取消请求，工作目录和修改会保留');
  const exportTasks = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })); a.download = 'auto-work-tasks.json'; a.click(); URL.revokeObjectURL(a.href); };
  const showArtifact = (batch: Batch, task: TaskRun, kind: string) => setSelection({ batch, task, kind });
  return <div className={preview ? 'app preview' : 'app'}>
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Workflow size={23}/></span><div>Auto Work<small>CODEX WORKSPACE</small></div></div>
      <div className="workspace"><span className="workspace-avatar">本</span><div>本地工作空间<small>LOCAL WORKSPACE</small></div><span className="live-dot"/></div>
      <div className="nav-label">工作台</div>
      <nav>{[{ id: 'tasks', title: '任务列表', icon: LayoutGrid }, { id: 'history', title: '运行记录', icon: History }, { id: 'schedule', title: '定时运行', icon: Clock3 }, { id: 'settings', title: '运行配置', icon: Settings2 }, { id: 'storage', title: '存储管理', icon: HardDrive }].filter(item => !preview || item.id !== 'storage').map(item => <button key={item.id} className={page === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setPage(item.id)}><item.icon size={18}/>{item.title}{item.id === 'tasks' && <span className="count">{draft.tasks.length}</span>}{item.id === 'history' && Boolean(current) && <span className="live-dot"/>}</button>)}</nav>
      <div className="autonomy-card"><ShieldCheck size={20}/><strong>自主执行，保留决策</strong><p>沿用项目规范，选择成熟做法。完成后统一查看决策和遗留事项。</p><span>独立 worktree 隔离 <Check size={12}/></span></div>
      <div className="sidebar-bottom"><span className={'live-dot ' + (!connected ? 'offline' : '')}/>{preview ? '只读预览' : connected ? '本地服务已连接' : '服务已断开'}<small>v1.0.0</small></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div>工作台 <ChevronRight size={14}/><strong>{({ tasks: '任务列表', history: '运行记录', schedule: '定时运行', settings: '运行配置', storage: '存储管理' } as Record<string, string>)[page]}</strong></div><span><span className="live-dot"/>仅本地运行 <span className="os-tag">{state?.platform === 'darwin' ? 'macOS' : state?.platform === 'win32' ? 'Windows' : 'LOCAL'}</span></span></header>
      {preview && <Downloads/>}
      <main inert={preview || undefined}>
        <div className="page-heading"><div><div className="eyebrow">BUILD WHILE YOU REST</div><h1>{page === 'tasks' ? 'Codex 批量前端开发调度面板' : page === 'history' ? '运行记录' : page === 'schedule' ? '定时运行' : page === 'storage' ? '存储管理' : '运行配置'}</h1><p>{page === 'tasks' ? '把需求交给 Codex，下一次打开时，查看代码与决策。' : page === 'history' ? '追踪每个阶段，查看方案、日志和 Review 遗留清单。' : page === 'schedule' ? '每天固定时间执行任务，窗口关闭后停止调度。' : page === 'storage' ? '查看图片、截图和执行产物占用，按需清理历史数据。' : '配置项目、执行策略与独立校验命令。'}</p></div><div className="heading-actions"><button className="button" onClick={save} title="保存当前运行参数和待执行任务，不改变已有运行记录和每日定时快照" disabled={!!busy}><Save size={16}/>保存配置</button><button className="button primary" onClick={run} title={runBlockReason || '立即运行'} disabled={!ready}>{busy === 'run' ? <Loader2 className="spin" size={16}/> : <Play size={16}/>}立即运行</button></div></div>
        <p className="queue-save-note">保存配置：保存运行参数和待执行任务。任务启动后移到运行记录，每日定时单独保存。</p>
        {!preview && runBlockReason && <p className="run-block-reason" role="status">暂不能运行：{runBlockReason}</p>}
        {!connected && <div className="alert danger">服务已停止或连接断开。请重新打开 Auto Work。</div>}
        <section className="stats-grid"><div className="stat"><div><span>待执行任务</span><strong>{String(draft.tasks.length).padStart(2, '0')}<small>个任务</small></strong></div><span className="stat-icon"><LayoutGrid size={20}/></span></div><div className="stat"><div><span>运行中</span><strong>{String(current?.tasks.filter(t => t.status === 'running').length || 0).padStart(2, '0')}<small>并发上限 {draft.config.maxConcurrency}</small></strong></div><span className="stat-icon mint"><Activity size={20}/></span></div><div className="stat"><div><span>已完成</span><strong>{String(completed).padStart(2, '0')}<small>历史任务</small></strong></div><span className="stat-icon purple"><CheckCircle2 size={20}/></span></div><div className="stat"><div><span>需要复核</span><strong>{String(pending).padStart(2, '0')}<small>失败 / 阻塞 / 中断</small></strong></div><span className="stat-icon sand"><FileText size={20}/></span></div></section>
        {!preview && <section className={'auth-bar ' + (auth?.loggedIn ? 'authenticated' : '')}><span className="auth-symbol"><ShieldCheck size={20}/></span><div><strong>{authTitle}</strong><p>{auth?.message || '复用本机 Codex 登录，不保存账号密码。'}{auth?.version && <span className="version">{auth.version}</span>}</p>{auth?.binaryPath && <small className="codex-binary-path" title={auth.binaryPath}>Codex 路径：{auth.binaryPath}</small>}{auth?.status === 'signed-out' && <code>请在终端执行 codex login</code>}</div><button className="text-button" onClick={refreshAuth} disabled={busy === 'auth'}><RefreshCw size={14} className={busy === 'auth' ? 'spin' : ''}/>检查登录</button></section>}
        {page === 'tasks' && <div className="content-grid"><section className="card task-list"><div className="card-heading"><div><h2>任务列表 <span className="small-count">{draft.tasks.length}</span></h2><p>仅显示待执行任务，已执行任务可在运行记录中查看和重新加入队列</p></div><button className="button small" onClick={openNew}><Plus size={16}/>新增任务</button></div><div className="list-head"><span>任务 / 原始需求</span><span>执行分支</span><span>操作</span></div>{draft.tasks.length ? draft.tasks.map((task, index) => <div className="task-row" key={task.id}><span className="row-number">{String(index + 1).padStart(2, '0')}</span><div className="task-copy"><strong>{task.name}</strong><p>{task.rawPrompt}</p><span className="task-mobile-branch">{task.branch}</span>{!!task.images?.length && <span className="attachment-count">{task.images.length} 张参考图片</span>}</div><code className="branch-tag"><FolderGit2 size={12}/>{task.branch}</code><div className="row-actions"><button title="编辑任务" aria-label={'编辑 ' + task.name} onClick={() => setEditing(task)}><Pencil size={15}/></button><button title="删除任务" aria-label={'删除 ' + task.name} onClick={() => setDraft(d => ({ ...d, tasks: d.tasks.filter(t => t.id !== task.id) }))}><Trash2 size={15}/></button></div></div>) : <div className="empty-state"><span className="empty-icon"><Workflow size={32}/></span><h3>{state?.batches.length ? '当前没有待执行任务' : '从第一个开发任务开始'}</h3><p>新增任务，或从运行记录中重新加入历史任务。</p><button className="button primary" onClick={openNew}><Plus size={16}/>新增任务</button>{!!state?.batches.length && <button className="button history-entry" onClick={() => setPage('history')}><History size={15}/>查看历史任务</button>}</div>}<button className="add-row" onClick={openNew}><Plus size={16}/>新增任务</button><div className="card-footer"><span><ShieldCheck size={14}/>代码保留在独立 worktree，人工审核后合入</span><button className="text-button" onClick={exportTasks}><ArrowDownToLine size={14}/>导出配置</button></div></section><aside className="right-column"><section className="card compact"><div className="section-kicker"><FolderGit2 size={16}/>目标项目<button className="text-button folder-pick" onClick={chooseProject}>选择目录</button></div><label>目标项目全路径<input placeholder="/Users/you/projects/my-app" value={draft.config.projectRoot} onChange={e => { update('projectRoot', e.target.value); setProject(undefined); }}/></label><button className="button full" disabled={!draft.config.projectRoot || !!busy} onClick={inspect}>{busy === 'project' ? <Loader2 size={15} className="spin"/> : <RefreshCw size={15}/>}检查项目</button>{project && <div className="project-result"><CheckCircle2 size={15}/><span>基准 {short(project.baseCommit)}<small>{project.dirty ? '存在未提交修改，新任务仅基于已提交代码。' : '工作目录干净'}<br/>检测到 {project.checks.length} 条校验命令</small></span></div>}<div className="divider"/><div className="mini-settings"><label>并发数量<select value={draft.config.maxConcurrency} onChange={e => update('maxConcurrency', Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} 个任务</option>)}</select></label><label>单任务超时时间<div className="input-unit"><input type="number" min={1} max={1440} value={draft.config.singleTaskTimeout / 60_000} onChange={e => update('singleTaskTimeout', Number(e.target.value) * 60_000)}/><span>分钟</span></div></label></div><button className="text-button config-link" onClick={() => setPage('settings')}>更多运行配置 <ArrowRight size={14}/></button></section><section className="card compact pipeline"><div className="section-kicker"><Workflow size={16}/>自动执行流水线</div>{[{ title: '规划方案', desc: '只读分析，输出 plan.md', icon: FileText }, { title: '编码实现', desc: '按方案开发，自主决策', icon: Code2 }, { title: '独立校验', desc: '后端执行项目校验脚本', icon: ShieldCheck }, { title: '自查与交付', desc: '输出 todo-review.md', icon: CheckCircle2 }].map((step, i) => <div className="pipeline-step" key={step.title}><span><step.icon size={15}/></span><div><strong>{step.title}</strong><p>{step.desc}</p></div><small>0{i + 1}</small></div>)}</section></aside></div>}
        {page === 'history' && <HistoryPanel batches={state?.batches || []} busy={!!busy} onCancel={cancel} onArtifact={showArtifact} onRestore={restoreTasks} onOpenDirectory={openDirectory}/>}
        {page === 'schedule' && <div className="settings-grid"><section className="card settings-card"><div className="card-heading"><div><h2>设置每日定时</h2><p>每日运行独立任务快照，不受待执行队列清空影响</p></div><Clock3 size={22}/></div><div className="settings-body"><label>每天固定时间<input className="time-input" type="time" value={draft.config.scheduleTime} onChange={e => update('scheduleTime', e.target.value)}/></label><p className="muted">时区：{state?.schedule.timezone || '本机时区'}</p><div className="schedule-state"><span className={'live-dot ' + (!state?.schedule.enabled ? 'offline' : '')}/>{state?.schedule.enabled ? '定时任务已启用' : '定时任务未启用'}<p>下次执行：{date(state?.schedule.nextRun)}</p></div>{state?.schedule.snapshot && <div className="schedule-snapshot"><strong>已保存的定时任务 · {state.schedule.snapshot.tasks.length} 项</strong><p>每天 {state.schedule.snapshot.config.scheduleTime} · {state.schedule.snapshot.config.projectRoot}</p>{state.schedule.snapshot.tasks.map(task => <span key={task.id}>{task.name}</span>)}<button className="button small" disabled={!!busy} onClick={restoreSchedule}>加入待执行队列</button></div>}{state?.schedule.lastError && <div className="alert danger">上次定时未执行：{state.schedule.lastError}</div>}<div className="button-row"><button className="button primary" disabled={!ready || !!busy} onClick={setDailySchedule}><Clock3 size={16}/>设置每日定时</button><button className="button" disabled={!state?.schedule.enabled || !!busy} onClick={() => action('schedule', () => api('/schedule', 'DELETE'), '定时任务已取消')}>取消定时</button></div></div></section><section className="card compact notes"><h2>定时执行规则</h2><p>电脑必须保持开机、唤醒，应用窗口保持打开。</p><p>关闭窗口会停止服务和正在运行的任务；重新打开后恢复定时配置，不补跑错过的任务。</p><p>上一批次未完成时，不会重复启动；跳过原因会记录在这里。</p><p>每次触发都会重新检查 Codex 登录状态。</p></section></div>}
        {page === 'settings' && <div className="settings-grid"><section className="card settings-card"><div className="card-heading"><div><h2>运行配置</h2><p>保存后用于后续批次，当前运行不受影响</p></div><Settings2 size={22}/></div><div className="settings-body"><label>目标项目全路径<input value={draft.config.projectRoot} onChange={e => { update('projectRoot', e.target.value); setProject(undefined); }} placeholder="Git 仓库根目录"/></label><div className="two-col"><label>基准分支 / 提交<input value={draft.config.baseRef} onChange={e => update('baseRef', e.target.value)}/></label><label>模型<input value={draft.config.model} onChange={e => update('model', e.target.value)} placeholder="留空沿用 Codex 配置"/></label></div><div className="two-col"><label>并发数量<input type="number" min={1} max={5} value={draft.config.maxConcurrency} onChange={e => update('maxConcurrency', Number(e.target.value))}/></label><label>单任务超时时间（分钟）<input type="number" min={1} max={1440} value={draft.config.singleTaskTimeout / 60_000} onChange={e => update('singleTaskTimeout', Number(e.target.value) * 60_000)}/></label></div><label>校验命令<textarea rows={4} value={draft.config.checks.join('\n')} onChange={e => update('checks', e.target.value.split('\n'))} onBlur={() => update('checks', draft.config.checks.filter(s => s.trim()))} placeholder={'pnpm run typecheck\npnpm run lint'}/><small>每行一条，在任务 worktree 中执行。留空自动检测项目脚本；未检测到则标记校验失败。</small></label><label className="checkbox-label"><input type="checkbox" checked={draft.config.installDependencies} onChange={e => update('installDependencies', e.target.checked)}/><span>自动准备依赖<small>按锁文件选择包管理器，安装时禁用生命周期脚本。</small></span></label><div className="button-row"><button className="button primary" onClick={save} disabled={!!busy}><Save size={16}/>保存配置</button><button className="button" onClick={inspect} disabled={!draft.config.projectRoot || !!busy}><RefreshCw size={16}/>检查项目</button></div>{project && <div className="alert">基准：{project.baseCommit}<br/>{project.dirty ? '原工作目录存在未提交修改，新任务不会包含这些修改。' : '原工作目录干净。'}<br/>包管理器：{project.manager}；检测到 {project.checks.length} 条校验命令。</div>}</div></section><section className="card compact notes"><h2>自主执行规则</h2><p>优先沿用项目规范，其次采用官方推荐和成熟常见做法。普通细节自主选择，不中途提问。</p><p>具体文案严格保留；缺失、模糊或冲突的文案记录为待确认，不自行编造。</p><p>最终报告区分已实现待复核决策、未完成事项和未验证内容。</p><div className="divider"/><h2>Git 隔离规则</h2><p>每次批次固定基准提交。分支名自动附加批次与任务 ID，避免重复运行冲突。</p><p>保留修改，不自动提交、推送或合并。原目录的修改和暂存区不受影响。</p></section></div>}
        {page === 'storage' && <StoragePanel api={api} draft={draft} running={!!current} notify={setNotice}/>}
        <footer className="page-footer"><span><ShieldCheck size={13}/>本地执行 · 复用 Codex 登录 · 独立分支</span><span>关闭应用窗口，停止服务和运行任务</span></footer>
      </main>
    </div>
    {notice && <div className="toast" role="status"><span>{notice}</span><button aria-label="关闭提示" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {editing && <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !imageUploading) setEditing(undefined); }}><form className="modal" onSubmit={saveTask}><div className="modal-header"><div><div className="eyebrow">DEVELOPMENT TASK</div><h2>{draft.tasks.some(t => t.id === editing.id) ? '编辑任务' : '新增任务'}</h2></div><button type="button" className="icon-button" aria-label="关闭" disabled={imageUploading} onClick={() => setEditing(undefined)}><X size={20}/></button></div><label>任务名称<input autoFocus required maxLength={100} placeholder="例如：实现用户列表筛选" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })}/></label><label>Git 分支名<input required maxLength={100} value={editing.branch} onChange={e => setEditing({ ...editing, branch: e.target.value })}/><small>实际分支会附加批次与任务 ID，确保每次运行独立。</small></label><ImageInput images={editing.images || []} onChange={images => setEditing(task => task ? { ...task, images } : task)} onUploading={setImageUploading} upload={file => api('/attachments', 'POST', file)} notify={setNotice}><label>原始开发需求 Prompt<textarea required rows={9} maxLength={100000} placeholder="描述要实现的功能、交互与边界。具体文案会严格按原文保留。" value={editing.rawPrompt} onChange={e => setEditing({ ...editing, rawPrompt: e.target.value })}/></label></ImageInput><div className="modal-footer"><span><Zap size={14}/>普通技术选择由 Codex 自主决策</span><button type="button" className="button" disabled={imageUploading} onClick={() => setEditing(undefined)}>取消</button><button className="button primary" type="submit" disabled={imageUploading}>保存任务</button></div></form></div>}
    {selection && <div className="overlay artifact-overlay"><section className="artifact-panel"><div className="modal-header"><div><div className="eyebrow">TASK ARTIFACTS</div><h2>{selection.task.name}</h2><small className="path-text">{artifact.path}</small></div><button className="icon-button" aria-label="关闭" onClick={() => setSelection(undefined)}><X size={20}/></button></div><div className="artifact-tabs">{[{ id: 'plan', title: '方案文档' }, { id: 'review', title: 'Review 遗留清单' }, { id: 'log', title: '实时日志' }, { id: 'error', title: '错误信息' }].map(tab => <button key={tab.id} className={selection.kind === tab.id ? 'selected' : ''} onClick={() => setSelection({ ...selection, kind: tab.id })}>{tab.title}</button>)}<button onClick={() => setSelection({ ...selection })}><RefreshCw size={14}/></button></div>{artifact.truncated && <div className="alert">内容较长，仅显示末尾部分，完整文件已保存在上述路径。</div>}<pre className={selection.kind === 'log' ? 'artifact-content terminal-content' : 'artifact-content'}>{artifact.content}</pre></section></div>}
  </div>;
}
function Badge({ status }: { status: Status }) { return <span className={'badge ' + status}><span/>{labels[status]}</span>; }
createRoot(document.getElementById('root')!).render(<App/>);
