import { api, ApiError, validRepo } from './api.js'
import { vault } from './vault.js'
import { lengthOf } from './format.js'
import { render } from './render.js'
import { svg } from './chart.js'
import { today } from './views/today.js'
import { daily } from './views/daily.js'
import { monthly } from './views/monthly.js'
import { chat } from './views/chat.js'
import { more } from './views/more.js'

export function el(tag, cls = '', text) {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text != null) element.textContent = text
  return element
}

export function button(text, action, cls = '') {
  const b = el('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', action)
  return b
}

export function card(title) {
  const result = el('section', 'card')
  if (title) result.append(el('h2', '', title))
  return result
}

export function row(title, value, action) {
  const r = action ? button('', action, 'row link') : el('div', 'row')
  r.append(el('span', '', title))
  if (value != null) r.append(el('span', 'value', value))
  if (action) r.append(el('span', 'arrow', '›'))
  return r
}

export const empty = (text = '暂无数据') => el('p', 'muted', text)
export const message = error => error instanceof ApiError ? error.message : '无法显示内容，请重试'
export function errorBox(error, retry) {
  const box = el('div', 'error')
  box.setAttribute('role', 'alert')
  box.append(el('span', '', message(error)), button('重试', retry, 'secondary'))
  return box
}

const tabs = [
  ['今日', today, 'M3 10L12 3L21 10V21H15V14H9V21H3Z'],
  ['简报', daily, 'M5 3H15L20 8V21H5ZM14 3V9H20M9 13H16M9 17H14'],
  ['复盘', monthly, 'M3 4V21H21M7 16V12M12 16V6M17 16V9'],
  ['对话', chat, 'M3 4H21V17H10L5 21V17H3ZM8 10H8.4M12 10H12.4M16 10H16.4'],
  ['更多', more, 'M4 12H5M11.5 12H12.5M19 12H20']
]
let store, view
const isDemo = location.hash === '#demo'

function stop() {
  view?.abort()
  view = null
  window.onpopstate = null
  document.body.replaceChildren()
}

function field(parent, title, type = 'password') {
  const label = el('label', '', title)
  const input = el('input')
  input.type = type
  input.autocomplete = 'off'
  input.autocapitalize = 'none'
  input.spellcheck = false
  label.append(input)
  parent.append(label)
  return input
}

function gate(title) {
  stop()
  const box = el('main', 'gate')
  const logo = el('img')
  logo.alt = ''
  logo.src = './icon.svg'
  box.append(logo, el('h1', '', title))
  document.body.append(box)
  return box
}

function setup(repo = '', notice = '') {
  const box = gate('连接模拟交易台')
  const address = field(box, '数据仓库', 'text')
  address.placeholder = 'owner/name'
  address.value = repo
  const token = field(box, '访问令牌')
  token.placeholder = '粘贴令牌'
  const tips = el('ol', 'tips')
  for (const line of ['创建精细化令牌（Fine-grained token）', '只选择这个数据仓库', 'Contents 只读，Issues 读写']) {
    tips.append(el('li', '', line))
  }
  box.append(tips)
  const pass = field(box, '本机口令（可选）')
  pass.placeholder = '至少六个字符'
  const confirm = field(box, '确认口令')
  const msg = el('p', 'error', notice)
  msg.setAttribute('role', 'alert')
  const connect = button('连接', async () => {
    const name = address.value.trim()
    const secret = token.value.trim()
    if (!validRepo(name)) return msg.textContent = '仓库名称格式应为 owner/name'
    if (!secret) return msg.textContent = '请粘贴访问令牌'
    if (pass.value && lengthOf(pass.value) < 6) return msg.textContent = '口令至少需要六个字符'
    if (pass.value !== confirm.value) return msg.textContent = '两次口令不一致'
    const phrase = pass.value
    for (const input of [address, token, pass, confirm]) input.readOnly = true
    connect.disabled = true
    msg.textContent = ''
    connect.textContent = '连接中…'
    try {
      await api(name, secret).check()
      await store.save(name, secret, phrase)
      token.value = pass.value = confirm.value = ''
      start(name, secret, !!phrase)
    } catch (error) {
      msg.textContent = error instanceof ApiError ? message(error) : '无法保存，请检查浏览器本地存储权限'
      for (const input of [address, token, pass, confirm]) input.readOnly = false
      connect.disabled = false
      connect.textContent = '连接'
    }
  }, 'primary')
  box.append(empty('不设口令时，令牌将以明文保存在本机。'), msg, connect)
}

function unlock(record) {
  const box = gate('解锁交易台')
  const input = field(box, '本机口令')
  const msg = el('p', 'error')
  const reset = button('退出并清除', signOut)
  reset.hidden = true
  const enter = button('解锁', async () => {
    enter.disabled = true
    try {
      const token = await store.unlock(record, input.value)
      if (box.isConnected) start(record.repo, token, true)
    } catch {
      msg.textContent = '口令不正确，请重试'
      input.value = ''
      reset.hidden = !store.offerReset
      enter.disabled = false
    }
  }, 'primary')
  input.onkeydown = e => { if (e.key === 'Enter') enter.click() }
  box.append(msg, enter, reset)
}

function signOut() {
  if (!window.confirm('退出并清除本机保存的连接信息？')) return
  if (isDemo) {
    stop()
    location.replace(location.pathname + location.search)
  } else {
    store.clear()
    setup()
  }
}

function start(repo, token, locked, sample) {
  stop()
  const expire = () => {
    store.clear()
    setup(repo, '令牌已失效或被撤销')
  }
  const lock = locked ? () => unlock(store.read()) : null
  if (sample) document.body.append(el('div', 'demo', '演示数据'))
  const main = el('main', 'desk')
  const nav = el('nav')
  nav.setAttribute('aria-label', '主导航')
  tabs.forEach(([name, , path], tab) => {
    const b = button(name, () => go(tab))
    const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': true })
    icon.append(svg('path', { d: path }))
    b.prepend(icon)
    nav.append(b)
  })
  document.body.append(main, nav)
  const stack = []
  let position = -1
  function go(tab, params = {}, replace = false) {
    if (!main.isConnected) return
    if (!replace) position++
    stack.splice(position, Infinity, { tab, params })
    const method = position === 0 || replace ? 'replaceState' : 'pushState'
    history[method]({ position }, '')
    show()
  }
  window.onpopstate = event => {
    position = stack[event.state?.position] ? event.state.position : 0
    show()
  }
  async function show() {
    view?.abort()
    view = new AbortController()
    const { signal } = view
    const client = sample || api(repo, token, expire, signal)
    const { tab, params } = stack[position]
    const [title, draw] = tabs[tab]
    Array.from(nav.children).forEach((b,i) => b.setAttribute('aria-current', i === tab ? 'page' : 'false'))
    const header = el('header')
    if (params.title) header.append(button('‹ 返回', () => position ? history.back() : go(tab)))
    else {
      const logo = el('img')
      logo.src = './icon.svg'
      logo.alt = ''
      header.append(logo)
    }
    header.append(el('h1', '', params.title || title))
    const content = el('div', 'content')
    const loader = empty('正在加载…')
    loader.setAttribute('role', 'status')
    main.replaceChildren(header, loader)
    window.scrollTo(0, 0)
    const open = path => {
      const [folder, file] = path.split('/')
      const name = file.slice(0,-3)
      const target = { daily: 1, monthly: 2, strategy: 4 }[folder]
      go(target, { path, title: target === 4 ? (name === 'F1' ? '规则手册' : '研究摘要') : name })
    }
    const ctx = { repo, client, lock, signOut, signal, params, go, open, content, retry: show }
    try {
      if (params.path) {
        const source = await client.document(params.path)
        const article = el('article', 'card markdown')
        if (source) article.append(render(source, open, params.path))
        if (!article.textContent.trim()) article.append(empty('暂无正文'))
        content.append(article)
        if (tab === 1 || tab === 2) {
          const kind = tab === 1 ? '简报' : '复盘'
          content.append(button('就这份' + kind + '提问', () =>
            go(3, { title: '新对话', draft: '关于 ' + params.title + ' 的' + kind + '：' }), 'primary'))
        }
      } else await draw(ctx)
      if (!signal.aborted) loader.replaceWith(content)
    } catch (error) {
      if (!signal.aborted) loader.replaceWith(errorBox(error, show))
    }
  }
  go(0)
}

async function boot() {
  if (isDemo) {
    const { demo } = await import('./demo.js')
    start('演示仓库', null, false, demo())
    return
  }
  const name = new URLSearchParams(location.hash.slice(1)).get('repo')
  if (name !== null) history.replaceState(null, '', location.pathname + location.search)
  try {
    store = vault()
    const record = store.read()
    if (!record) setup(name || '')
    else if (record.cipher) unlock(record)
    else start(record.repo, record.token, false)
  } catch {
    gate('无法读取本机存储').append(empty('请检查浏览器的存储权限。'), button('重试', boot))
  }
}

if (window.top === window.self) boot()
