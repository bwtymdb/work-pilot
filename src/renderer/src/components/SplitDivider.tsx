import { useEffect, useRef, useState } from 'react'

type Props = {
  value: number
  side: 'left' | 'right'
  onPreview: (value: number) => void
  onCommit: (value: number) => void
}

export function SplitDivider({ value, side, onPreview, onCommit }: Props) {
  const [dragging, setDragging] = useState(false)
  const start = useRef({ x: 0, value })
  useEffect(() => setDragging(false), [side])

  function change(next: number) {
    const value = Math.max(25, Math.min(75, Math.round(next)))
    onPreview(value)
  }

  return <div
    className={`split-divider ${dragging ? 'dragging' : ''}`}
    style={{ left: `calc(${side === 'left' ? value : 100 - value}% - 5px)` }}
    role="separator"
    aria-label="调整待办与 AI 对话区域比例"
    aria-orientation="vertical"
    aria-valuemin={25}
    aria-valuemax={75}
    aria-valuenow={Math.round(value)}
    title="左右拖动调整比例，双击恢复 50%"
    tabIndex={0}
    onPointerDown={event => {
      const workspace = event.currentTarget.parentElement?.getBoundingClientRect()
      if (!workspace) return
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = { x: event.clientX, value }
      setDragging(true)
    }}
    onPointerMove={event => {
      if (!dragging) return
      const workspace = event.currentTarget.parentElement?.getBoundingClientRect()
      if (!workspace) return
      const delta = (event.clientX - start.current.x) / workspace.width * 100
      change(start.current.value + delta * (side === 'left' ? 1 : -1))
    }}
    onPointerUp={event => {
      if (!dragging) return
      event.currentTarget.releasePointerCapture(event.pointerId)
      setDragging(false)
      onCommit(Math.round(value))
    }}
    onDoubleClick={() => { onPreview(50); onCommit(50) }}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const direction = event.key === 'ArrowLeft' ? -1 : 1
        const next = Math.max(25, Math.min(75, Math.round(value + direction * (side === 'left' ? 1 : -1))))
        onPreview(next)
        onCommit(next)
      }
    }}
  ><span>⋮</span></div>
}
