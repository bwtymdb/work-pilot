import type { ThemeName } from './types.ts'

const presetColors: Record<Exclude<ThemeName, 'custom'>, string> = {
  midnight: '#111820', yellow: '#fff0a6', mint: '#cdeed9',
  sky: '#cce5f6', lavender: '#e4d9f2', rose: '#f6d9dc'
}

export function normalizeHexColor(value?: string) {
  if (!value) return undefined
  const short = value.match(/^#([0-9a-f]{3})$/i)
  if (short) return `#${short[1].split('').map(char => char + char).join('')}`.toLowerCase()
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined
}

function rgb(hex: string) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
}
function hex(values: number[]) {
  return `#${values.map(value => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0')).join('')}`
}
function mix(base: string, target: string, amount: number) {
  const first = rgb(base)
  const second = rgb(target)
  return hex(first.map((value, index) => value + (second[index] - value) * amount))
}
function alpha(color: string, opacity: number) {
  return `rgba(${rgb(color).join(', ')}, ${opacity})`
}
function luminance(color: string) {
  return rgb(color).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0)
}
function contrast(first: string, second: string) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

function readableMix(base: string, text: string, preferred: number) {
  for (let amount = preferred; amount < 1; amount += 0.04) {
    const color = mix(base, text, amount)
    if (contrast(base, color) >= 4.5) return color
  }
  return text
}
function readableAccent(base: string, preferred: string, fallback: string) {
  for (let amount = 1; amount > 0; amount -= 0.04) {
    const color = mix(base, preferred, amount)
    if (contrast(base, color) >= 4.5) return color
  }
  return fallback
}

export function getThemePalette(theme: ThemeName, customColor?: string): Record<string, string> {
  const custom = normalizeHexColor(customColor)
  const base = theme === 'custom' ? custom || presetColors.midnight : presetColors[theme] || presetColors.midnight
  const text = contrast(base, '#000000') >= contrast(base, '#ffffff') ? '#000000' : '#ffffff'
  const dark = text === '#ffffff'
  const neutral = dark ? '#ffffff' : '#10232d'
  const panel = mix(base, neutral, dark ? 0.075 : 0.045)
  const raised = mix(base, neutral, dark ? 0.13 : 0.09)
  const accent = readableAccent(base, dark ? '#a9d2e8' : '#315c78', text)
  return {
    '--base': base,
    '--bg': alpha(base, 0.88),
    '--panel': alpha(panel, 0.74),
    '--panel-raised': alpha(raised, 0.84),
    '--line': alpha(text, 0.17),
    '--text': text,
    '--muted': readableMix(base, text, 0.76),
    '--faint': readableMix(base, text, 0.64),
    '--blue': accent,
    '--input': alpha(mix(base, neutral, dark ? 0.025 : 0.08), 0.72),
    '--hover': alpha(raised, 0.76),
    '--glass-highlight': alpha('#ffffff', dark ? 0.12 : 0.62),
    '--shadow': alpha('#000000', dark ? 0.32 : 0.16),
    '--color-scheme': dark ? 'dark' : 'light'
  }
}
