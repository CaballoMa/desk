export const series = [
  ['mechanical', '规则账'], ['ai', 'AI 调整账'], ['SPY', 'SPY'], ['QQQ', 'QQQ']
]

export const lengthOf = text => Array.from(text).length
export const known = Number.isFinite
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function dollars(value) {
  return known(value) ? (value < 0 ? '−' : '') + '$' + money.format(Math.abs(value)) : '—'
}

export function percent(value, signed = true) {
  if (!known(value)) return '—'
  const sign = value < 0 ? '−' : value > 0 && signed ? '+' : ''
  return sign + Math.abs(value).toFixed(2) + '%'
}

export function time(value) {
  const date = new Date(value)
  if (!value || !known(date.getTime())) return '—'
  const pad = n => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

export function daysFrom(files, folder) {
  const match = folder === 'daily' ? /^\d{4}-\d\d-\d\d\.md$/ : /^\d{4}-\d\d\.md$/
  return files.filter(f => f.type === 'file' && match.test(f.name))
    .map(f => f.name.slice(0, -3)).sort().reverse()
}
