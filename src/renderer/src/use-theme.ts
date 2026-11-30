import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ThemeName } from '../../shared/types.ts'
import { getThemePalette } from '../../shared/theme.ts'

export function useTheme() {
  const [settings, setSettings] = useState<{ theme: ThemeName; customColor?: string }>({ theme: 'midnight' })
  useEffect(() => {
    let mounted = true
    window.board.getSettings().then(next => { if (mounted) setSettings(next) }).catch(() => undefined)
    return window.board.onSettings(next => setSettings(next))
  }, [])
  const palette = useMemo(() => getThemePalette(settings.theme, settings.customColor), [settings.theme, settings.customColor])
  useEffect(() => {
    document.documentElement.style.setProperty('--base', palette['--base'])
    return () => { document.documentElement.style.removeProperty('--base') }
  }, [palette])
  return { theme: settings.theme, mode: palette['--color-scheme'], style: palette as CSSProperties }
}
