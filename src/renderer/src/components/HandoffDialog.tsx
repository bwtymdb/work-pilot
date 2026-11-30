import { useState } from 'react'
import { supportsNativeResume } from '../../../shared/types.ts'
import type { Platform, TaskItem } from '../../../shared/types.ts'

const platforms: { id: Platform; name: string }[] = [
  { id: 'chatgpt-codex', name: 'ChatGPT Codex' },
  { id: 'kimi-code', name: 'Kimi Code' },
  { id: 'workbuddy', name: 'WorkBuddy' },
  { id: 'kimi-work', name: 'Kimi Work' },
  { id: 'deepseek-harness', name: 'DeepSeek Harness' }
]

type Result = { ok: boolean; message: string; path?: string; link?: string; resume: boolean }

type Props = {
  task: TaskItem
  onClose: () => void
  onRun: (target: Platform) => Promise<Result>
}

export function HandoffDialog({ task, onClose, onRun }: Props) {
  const [target, setTarget] = useState<Platform>(task.platform === 'chatgpt-codex' ? 'kimi-code' : 'chatgpt-codex')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Result>()
  const same = target === task.platform
  const nativeResume = same && supportsNativeResume(target)
  const modeTitle = nativeResume ? '恢复原对话' : same ? '打开平台' : '带上下文的新任务'
  const modeDescription = nativeResume
    ? '使用已验证的平台恢复入口，不生成新会话。'
    : same
      ? '当前平台不支持直达原会话；生成上下文文件并打开平台，请手动继续。'
      : '生成包含项目路径、要求、结果和笔记的交接文件，不修改原对话。源任务运行时不会启动目标平台。'

  async function run() {
    setRunning(true)
    try { setResult(await onRun(target)) } finally { setRunning(false) }
  }

  return <div className="handoff-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="handoff-dialog" role="dialog" aria-modal="true" aria-labelledby="handoff-title">
      <header><div><span className="eyebrow">AGENT HANDOFF</span><h2 id="handoff-title">交接任务</h2></div><button className="icon-button" aria-label="关闭交接" onClick={onClose}>×</button></header>
      <div className="handoff-body">
        <p className="handoff-task-title">{task.title}</p>
        <label>目标平台<select value={target} onChange={event => { setTarget(event.target.value as Platform); setResult(undefined) }}>{platforms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="handoff-mode">
          <strong>{modeTitle}</strong>
          <p>{modeDescription}</p>
        </div>
        {result && <div className={`handoff-result ${result.ok ? 'ok' : 'error'}`}>
          <p>{result.message}</p>
          {result.path && <code>{result.path}</code>}
        </div>}
      </div>
      <footer><button onClick={onClose}>关闭</button><button className="action-primary" disabled={running} onClick={() => void run()}>{running ? '正在交接…' : nativeResume ? '恢复原对话' : same ? '打开平台' : '开始交接'}</button></footer>
    </section>
  </div>
}
