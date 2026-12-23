import { el, button, card, row, empty, errorBox } from '../main.js'
import { dollars, percent, known, time, series, formatMacro } from '../format.js'
import { chart, allocation } from '../chart.js'

function macroRow(name, value, change) {
  const result = row(name, value)
  if (change != null) result.lastElementChild.append(el('small', '', change))
  return result
}

function macroCard(macro) {
  const result = card()
  result.classList.add('macro-card')
  const heading = el('div', 'macro-heading')
  heading.append(el('h2', '', '美元与美债'))
  if (macro.label != null) heading.append(el('b', 'badge', macro.label))
  result.append(heading,
    macroRow('10 年期收益率', macro.yieldValue, macro.yieldChange),
    macroRow('美元指数（推算）', macro.dollarValue, macro.dollarChange),
    row('股市和收益率', macro.relationship),
    el('p', 'muted', '背景信息，不改变规则和委托。详见当日简报。'))
  return result
}

export async function today({ client, content, signal, open, retry }) {
  const [data, history, briefs] = await Promise.all([
    client.latest(), client.history().catch(error => ({ error })), client.list('daily').catch(error => ({ error }))
  ])
  if (signal.aborted) return
  if (!data || !Object.keys(data).length) {
    content.append(empty('暂无收盘数据'))
    return
  }
  const summary = el('div', 'summary')
  summary.append(el('p', 'muted', (data.day ?? '—') + ' 收盘 · 生成于 ' + time(data.built_at)))
  if (data.missed || !['frozen', 'already_frozen'].includes(data.run?.outcome)) {
    const warning = el('p', 'warning')
    warning.append(el('b', '', '⚠︎'), data.missed ? '复盘有遗漏' : '复盘未正常完成')
    if (data.run?.reason) warning.append(' · ' + data.run.reason)
    summary.append(warning)
  }
  summary.append(el('p', 'headline', data.headline || '暂无收盘摘要'))
  const actions = card('明天要做的')
  if (!data.actions?.length) actions.append(el('p', '', '今天没有新的买卖。'))
  for (const item of data.actions ?? []) {
    const action = el('div', 'action')
    action.append(el('strong', '', (item.kind || item.side || '—') + '  ' + (item.symbol || '—')),
      el('span', '', '目标占比 ' + percent(item.target_pct, false)),
      el('small', '', [item.when, item.reason].filter(Boolean).join(' · ')))
    actions.append(action)
  }
  const index = card('指数部分')
  const state = data.index?.state
  index.append(el('b', 'badge', state === 'in' ? '在场内' : state === 'out' ? '在场外' : '未知'),
    row('距均线', percent(data.index?.distance_pct)), row('下次检查', data.index?.next_check || '每月最后一个交易日'))
  if (data.index_note) index.append(empty(data.index_note))

  const holdings = card('持仓分布')
  const positions = [...data.holdings ?? [], { symbol: '现金', weight_pct: data.cash_pct }]
  const weights = positions.map(item => item.weight_pct)
  if (weights.some(n => known(n) && n > 0)) holdings.append(allocation(weights))
  const labels = el('div', 'positions')
  for (const { symbol, weight_pct } of positions) labels.append(row(symbol, percent(weight_pct, false)))
  holdings.append(labels)

  const accounts = card('开户以来')
  const table = el('table', 'accounts')
  const head = table.insertRow()
  for (const title of ['账户 / 基准', '净值', '收益率']) head.append(el('th', '', title))
  series.forEach(([key,name],i) => {
    const tr = table.insertRow()
    tr.insertCell().append(el('i', 's' + i), name)
    tr.insertCell().textContent = dollars(data.nav?.[key])
    tr.insertCell().textContent = percent(data.since_open?.[key])
  })
  accounts.append(table)
  if (history?.error) accounts.append(errorBox(history.error, retry))
  else if (history?.days?.length >= 2) accounts.append(chart(history.days, signal))

  const ai = card('AI 意见（仅供参考）')
  ai.append(row('市场状态', data.regime ?? '—'),
    row('60 日后走低概率', percent(known(data.p_lower_60) ? data.p_lower_60 * 100 : null, false)))
  const watch = card('观察名单')
  if (data.watch?.length) watch.append(el('p', 'symbols', data.watch.join('　')))
  else watch.append(empty('暂无观察对象'))
  content.append(summary, actions, index)
  const macro = formatMacro(data.macro)
  if (macro) content.append(macroCard(macro))
  content.append(holdings, accounts, ai, watch)
  if (briefs.error) content.append(errorBox(briefs.error, retry))
  else if (briefs.length) content.append(button('查看最新简报　›', () => open('daily/' + briefs[0] + '.md'), 'primary'))
  else content.append(empty('暂无简报'))
}
