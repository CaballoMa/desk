import { el, card, row, button, empty, errorBox, message } from '../main.js'
import { conversation, label, limit, stateText, pollInterval, validTiers } from '../chat.js'
import { lengthOf, time } from '../format.js'
import { render } from '../render.js'

export async function chat(ctx) {
  const { client, content, params, go } = ctx
  if (params.title) return thread(ctx)
  const issues = await client.issues()
  const box = card()
  for (const issue of issues) {
    const title = issue.title.replace(/^对话 · /, '')
    box.append(row(title, time(issue.updated_at), () => go(3, { id: issue.number, title: title || '对话' })))
  }
  if (!issues.length) box.append(empty('暂无对话，开始第一个问题吧。'))
  content.append(button('新对话', () => go(3, { title: '新对话' }), 'primary'), box)
}

function bubble(item, open) {
  const box = el('div', 'bubble ' + item.type)
  if (item.type === 'answer') {
    box.classList.add('markdown')
    if (item.html) box.append(render(item.html, open))
    else box.append(el('p', '', item.text), el('sub', '', item.footer || ''))
  } else {
    if (item.type === 'note') box.append(el('small', '', '备注'))
    box.append(el('div', 'plain', item.text))
  }
  return box
}

function tierSelector(models) {
  const panel = el('div', 'tier-selector')
  const group = el('div', 'tier-options')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-label', '回答档位')
  const note = el('small', 'tier-note')
  const { tiers } = models
  let stored
  try { stored = localStorage.getItem('desk.tier') } catch {}
  let selected = tiers.findIndex(tier => tier.id === stored)
  if (selected < 0) selected = tiers.findIndex(tier => tier.id === models.default)
  const radios = tiers.map((tier, index) => {
    const radio = button(tier.label, () => select(index), 'tier-option')
    radio.setAttribute('role', 'radio')
    radio.append(el('small', 'tier-model', tier.model))
    return radio
  })
  function paint() {
    radios.forEach((radio, index) => {
      radio.setAttribute('aria-checked', String(index === selected))
      radio.tabIndex = index === selected ? 0 : -1
    })
    note.textContent = tiers[selected].note
  }
  function select(index) {
    selected = index
    try { localStorage.setItem('desk.tier', tiers[selected].id) } catch {}
    paint()
  }
  group.onkeydown = event => {
    const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
    if (!Number.isInteger(direction)) return
    event.preventDefault()
    select((selected + direction + tiers.length) % tiers.length)
    radios[selected].focus()
  }
  group.append(...radios)
  panel.append(group, note)
  paint()
  return { panel, get id() { return tiers[selected].id } }
}

async function thread({ client, params, content, open, signal }) {
  let id = params.id
  const [comments, modelData] = await Promise.all([id ? client.comments(id) : [], client.models().catch(() => null)])
  if (signal.aborted) return
  let rows = comments
  const models = validTiers(modelData)
  const selector = models && tierSelector(models)
  let timer, statusTimer, busy = false, version = 0
  const list = el('div', 'messages')
  const problem = el('div')
  const note = el('div')
  const composePanel = el('div', 'compose-panel')
  const composer = el('div', 'composer')
  const input = el('textarea')
  input.rows = 1
  input.placeholder = '写下你的问题…'
  input.setAttribute('aria-label', '问题')
  input.value = params.draft ?? ''
  const counter = el('small')
  const send = button('发送', submit, 'primary')
  const error = el('small', 'error')
  error.setAttribute('role', 'alert')
  composer.append(input, send, counter, error)
  if (selector) composePanel.append(selector.panel)
  composePanel.append(composer)
  content.append(list, note, problem, composePanel)
  function measure() {
    const size = lengthOf(input.value)
    input.rows = 1
    if (input.clientHeight) input.rows = Math.min(7, 1 + Math.ceil((input.scrollHeight-input.clientHeight)/22))
    send.disabled = busy || !input.value.trim() || size > limit
    counter.textContent = size >= 3600 ? size + ' / ' + limit : ''
  }
  input.oninput = measure
  measure()
  requestAnimationFrame(measure)

  function paint(scroll = false) {
    clearTimeout(statusTimer)
    const messages = conversation(rows)
    const nodes = []
    let next = Infinity
    // An answer sits right under its question, also when a later question came in between.
    const placed = new Set(messages.map(m => m.type === 'question' && m.answer?.id).filter(Boolean))
    for (const item of messages) {
      if (item.type === 'answer' && placed.has(item.id)) continue
      nodes.push(bubble(item, open))
      if (item.type === 'question' && item.tier && models && item.tier !== models.default) {
        const tier = models.tiers.find(tier => tier.id === item.tier)
        if (tier) nodes.push(el('small', 'tier-tag', tier.label))
      }
      if (item.type === 'question' && item.answer) nodes.push(bubble(item.answer, open))
      if (item.type === 'question' && !item.answer) {
        const elapsed = Date.now() - item.at
        const status = el('small', 'state', stateText(item.state, elapsed))
        status.setAttribute('role', 'status')
        nodes.push(status)
        if (item.state === 'waiting' && elapsed < 45000) next = Math.min(next, 45000 - elapsed)
      }
    }
    if (Number.isFinite(next)) statusTimer = setTimeout(paint, next)
    const follow = scroll || document.documentElement.scrollHeight - innerHeight - scrollY < 140
    list.replaceChildren(...(nodes.length ? nodes : [empty('写下第一个问题，或以 /skip 开头添加备注。')]))
    if (follow) requestAnimationFrame(() => {
      if (!signal.aborted) window.scrollTo(0, document.documentElement.scrollHeight)
    })
  }

  function schedule() {
    clearTimeout(timer)
    if (!id || signal.aborted || busy) return
    const pending = conversation(rows).filter(m => m.type === 'question' && !m.answer)
    const latest = pending.at(-1)
    const delay = pollInterval(Date.now() - latest?.at, pending.length > 0, !document.hidden)
    if (delay != null) timer = setTimeout(refresh, delay)
  }
  async function refresh() {
    clearTimeout(timer)
    if (!id || signal.aborted || busy || document.hidden) return
    const request = ++version
    try {
      const fresh = await client.comments(id)
      if (signal.aborted || request !== version) return
      problem.replaceChildren()
      if (JSON.stringify(fresh) !== JSON.stringify(rows)) {
        rows = fresh
        paint()
      }
    } catch (e) {
      if (!signal.aborted && request === version) problem.replaceChildren(errorBox(e, refresh))
    } finally {
      if (request === version) schedule()
    }
  }
  async function submit() {
    if (send.disabled) return
    busy = true
    version++
    clearTimeout(timer)
    input.readOnly = true
    measure()
    error.textContent = ''
    const text = input.value.trim()
    const tier = selector?.id
    try {
      if (!id) {
        const issue = await client.create(text)
        id = params.id = issue.number
        if (!issue.labels?.some(item => (item.name ?? item) === label)) {
          note.replaceChildren(empty('这个对话没有打上「' + label + '」标签，不会出现在对话列表里。请检查令牌的 Issues 读写权限。'))
        }
        if (signal.aborted) return
      }
      const comment = await client.send(id, text, tier === models?.default ? undefined : tier)
      if (signal.aborted) return
      rows.push(comment)
      input.value = params.draft = ''
      problem.replaceChildren()
      paint(true)
    } catch (e) {
      error.textContent = '发送失败，' + message(e)
    } finally {
      busy = false
      input.readOnly = false
      measure()
      schedule()
    }
  }
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    clearTimeout(statusTimer)
  }, { once: true })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer)
    else refresh()
  }, { signal })
  paint(true)
  schedule()
}
