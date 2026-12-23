import { issueFor, marker, tierMarker } from './chat.js'

const models = {
  default: 'standard',
  tiers: [
    { id: 'standard', label: '标准', model: 'demo-fast', note: '日常问答' },
    { id: 'deep', label: '深入', model: 'demo-deep', note: '复杂分析' }
  ]
}

const date = n => new Date(Date.UTC(2030, 2, n)).toISOString().slice(0, 10)
const days = Array.from({ length: 40 }, (_, i) => {
  const trend = i * 0.14 + Math.sin(i / 2.7) + Math.sin(i * 1.7) * 0.38
  return {
    day: date(i + 1), mechanical: trend, ai: trend * 0.83 + Math.sin(i / 4),
    SPY: trend * 0.6 + Math.sin(i * 0.65), QQQ: trend * 0.42 - Math.sin(i / 3)
  }
})
const last = days.at(-1)
const latest = {
  day: last.day, built_at: last.day + 'T23:05:00Z',
  headline: '指数重回均线上方，明天按计划增持 AAA。',
  actions: [{ kind: '买入', symbol: 'AAA', target_pct: 30, when: '明天开盘', reason: '趋势转强，分批增加仓位' }],
  index: { state: 'in', distance_pct: 1.82, next_check: '2030-04-30' },
  macro: {
    cell: 'down_down', label: '收益率下行、美元走弱',
    y10: 3.87, y10_d20: -0.21, dxy: 99.42, dxy_r20: -0.0182,
    corr: -0.33, corr_label: 'inverse', treasury_asof: last.day, ecb_asof: last.day
  },
  holdings: [{ symbol: 'AAA', weight_pct: 26 }, { symbol: 'BBB', weight_pct: 21.5 }, { symbol: 'CCC', weight_pct: 14 }],
  cash_pct: 38.5, nav: { mechanical: 100000 + last.mechanical * 1000, ai: 100000 + last.ai * 1000 },
  since_open: last, regime: '震荡上行', p_lower_60: 0.34, watch: ['BBB', 'CCC'],
  missed: false, run: { outcome: 'frozen' }
}

const docs = {
  'strategy/F1.md': '<h1>规则手册</h1><p>每月检查指数与均线的距离，根据趋势调整仓位。</p><h2>仓位管理</h2><p>保留部分现金，分批调整持仓。规则账独立记录每次变化。</p><a href="research.md">查看研究摘要</a>',
  'strategy/research.md': '<h1>研究摘要</h1><p>本期对照了不同检查频率下的换手情况。</p><blockquote>较长的观察期减少了短期波动带来的调整。</blockquote>',
  'monthly/2030-03.md': '<h1>三月复盘</h1><p>本月经历两次回撤，月末指数回升。</p><h2>下月关注</h2><ul><li>均线附近的波动</li><li>持仓集中度</li></ul>',
  'daily/2030-04-09.md': '<h1>收盘简报</h1><p>指数重回均线上方，持仓整体走强。</p><h2>明天的计划</h2><p>开盘时将 <strong>AAA</strong> 调整至 30%。其余持仓不变。</p><a href="../monthly/2030-03.md">上月复盘</a>',
  'daily/2030-04-08.md': '<h1>收盘简报</h1><p>指数在均线附近整理。今天没有新的买卖。</p>',
  'daily/2030-04-07.md': '<h1>收盘简报</h1><p>BBB 小幅回升，继续观察趋势。</p>'
}

export function demo() {
  let sequence = 0
  const threads = new Map()
  const pending = new Map()
  const stamp = () => last.day + 'T23:' + String(10 + sequence % 50).padStart(2, '0') + ':00Z'
  function create(text) {
    const issue = { ...issueFor(text), number: ++sequence, updated_at: stamp() }
    threads.set(issue.number, { issue, comments: [] })
    return issue
  }
  function send(number, text, tier) {
    const thread = threads.get(number)
    const item = { id: ++sequence, body: text + marker + tierMarker(tier), created_at: stamp(),
                   reactions: {}, started: Date.now() }
    thread.comments.push(item)
    thread.issue.updated_at = stamp()
    if (!text.startsWith('/skip')) pending.set(item, thread)
    return item
  }
  function answer(item, thread) {
    const text = '指数目前<strong>在场内</strong>，高于均线 1.82%。下一次检查是 2030-04-30。'
    const tier = models.tiers.find(tier => item.body.endsWith(tierMarker(tier.id))) ?? models.tiers[0]
    const footer = '<sub>' + tier.model + ' · 演示回答</sub>'
    thread.comments.push({
      id: ++sequence, created_at: stamp(),
      body: '<!-- desk-answer -->\n<!-- desk-question:comment:' + item.id + ' -->\n\n' + text + '\n' + footer,
      body_html: '<p>' + text + '</p><p>' + footer + '</p>'
    })
    thread.issue.updated_at = stamp()
    pending.delete(item)
  }
  function update() {
    for (const [item, thread] of pending) {
      if (!item.started) continue
      const elapsed = Date.now() - item.started
      if (elapsed >= 2600) item.reactions.eyes = 1
      if (elapsed >= 5600) answer(item, thread)
    }
  }
  const first = send(create('指数部分现在是什么状态？').number, '指数部分现在是什么状态？')
  answer(first, threads.get(1))
  send(1, '/skip 下次复盘时再对照一次。')
  const second = send(create('下一次指数检查是哪天？').number, '下一次指数检查是哪天？')
  second.started = null
  return {
    async check() {},
    async latest() { return latest },
    async history() { return { days, opened: days[0].day, capital: 100000 } },
    async models() { return models },
    async list(folder) {
      return Object.keys(docs).filter(k => k.startsWith(folder + '/')).map(k => k.split('/')[1].slice(0, -3))
    },
    async document(path) { return docs[path] || '' },
    async issues() {
      update()
      return [...threads.values()].map(t => t.issue).sort((a,b) => b.updated_at.localeCompare(a.updated_at))
    },
    async comments(id) {
      if (threads.get(id) === pending.get(second) && !second.started) second.started = Date.now()
      update()
      return structuredClone(threads.get(id).comments)
    },
    async create(text) { return create(text) },
    async send(id, text, tier) { return send(id, text, tier) }
  }
}
