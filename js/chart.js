import { percent, known, series } from './format.js'

export function svg(name, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v)
  if (text != null) node.textContent = text
  return node
}

export function allocation(weights) {
  const bar = svg('svg', { class: 'allocation', 'aria-hidden': true })
  let offset = 0
  const total = weights.reduce((sum,n) => n > 0 ? sum + n : sum, 0)
  weights.forEach((n,i) => {
    if (!(n > 0)) return
    const width = n / total * 100
    bar.append(svg('rect', {
      x: offset + '%', width: width + '%', height: '100%',
      class: i === weights.length - 1 ? 'cash' : 'holding'
    }))
    offset += width
  })
  return bar
}

function scale(rows) {
  let low = 0, high = 0
  for (const row of rows) for (const [key] of series) {
    if (known(row[key])) {
      low = Math.min(low, row[key])
      high = Math.max(high, row[key])
    }
  }
  const raw = (high - low || 5) / 5
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  for (const multiplier of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    const step = multiplier * magnitude
    const first = Math.floor(low / step)
    const last = Math.ceil(high / step)
    if (last - first <= 5) {
      const count = Math.max(3, last - first + 1)
      return Array.from({ length: count }, (_, i) => Number(((first+i)*step).toPrecision(8)))
    }
  }
}

function plot(rows, width) {
  const ticks = scale(rows)
  const left = 12 + 7 * Math.max(...ticks.map(t => String(t).length + 1))
  const right = width - 7, top = 12, bottom = 186
  const x = i => left + i * (right-left) / (rows.length-1)
  const y = v => bottom - (v-ticks[0]) / (ticks.at(-1)-ticks[0]) * (bottom-top)
  const chart = svg('svg', { class: 'plot', viewBox: '0 0 ' + width + ' 220', 'aria-label': '开户以来收益率' })
  for (const t of ticks) {
    chart.append(svg('line', { x1: left, x2: right, y1: y(t), y2: y(t), class: t ? 'gridline' : 'baseline' }),
      svg('text', { x: left-7, y: y(t)+4, 'text-anchor': 'end' }, String(t).replace('-', '−') + '%'))
  }
  chart.append(svg('text', { x: left, y: 210 }, rows[0].day),
    svg('text', { x: right, y: 210, 'text-anchor': 'end' }, rows.at(-1).day))
  const dots = []
  series.forEach(([key], index) => {
    let d = '', move = true, last
    rows.forEach((row,i) => {
      if (!known(row[key])) { move = true; return }
      last = { cx: x(i), cy: y(row[key]) }
      d += (move ? 'M' : 'L') + last.cx + ' ' + last.cy
      move = false
    })
    const cls = 's' + index
    if (last) {
      chart.append(svg('path', { class: cls, d }))
      dots.push(svg('circle', { class: cls, ...last, r: 5 }))
    }
  })
  chart.append(...dots)
  const cross = svg('g', { visibility: 'hidden' })
  const line = svg('line', { y1: top, y2: bottom, class: 'cross' })
  const panel = svg('g', {})
  cross.append(line, panel)
  chart.append(cross)
  function inspect(event) {
    const px = event.clientX - chart.getBoundingClientRect().left
    const index = Math.round(Math.max(0, Math.min(1, (px-left)/(right-left))) * (rows.length-1))
    const pos = x(index), row = rows[index]
    line.setAttribute('x1', pos)
    line.setAttribute('x2', pos)
    const start = pos > (left+right)/2 ? Math.max(left, pos-154) : Math.min(right-146, pos+8)
    panel.setAttribute('transform', 'translate(' + start + ',25)')
    panel.replaceChildren(svg('rect', { width: 146, height: 120, rx: 8 }), svg('text', { x: 10, y: 20 }, row.day))
    series.forEach(([key,name],i) => {
      const y = 43 + i * 21
      panel.append(svg('text', { x: 10, y }, name), svg('text', { x: 136, y, 'text-anchor': 'end' }, percent(row[key])))
    })
    cross.setAttribute('visibility', 'visible')
  }
  chart.onpointerdown = e => { chart.setPointerCapture(e.pointerId); inspect(e) }
  chart.onpointermove = e => { if (chart.hasPointerCapture(e.pointerId)) inspect(e) }
  chart.onlostpointercapture = chart.onpointerup = chart.onpointercancel = () => cross.setAttribute('visibility', 'hidden')
  return chart
}

export function chart(rows, signal) {
  const host = document.createElement('div')
  const toggle = document.createElement('button')
  toggle.className = 'secondary switch'
  const body = document.createElement('div')
  const legend = document.createElement('div')
  legend.className = 'legend'
  series.forEach(([key,name],i) => {
    const item = document.createElement('span')
    const mark = document.createElement('i')
    mark.className = 's' + i
    item.append(mark, name, document.createElement('br'), percent(rows.at(-1)[key]))
    legend.append(item)
  })
  const resize = new ResizeObserver(() => {
    if (body.clientWidth) body.replaceChildren(plot(rows, body.clientWidth))
  })
  signal.addEventListener('abort', () => resize.disconnect(), { once: true })
  let tableMode = rows.length < 2
  function update() {
    resize.disconnect()
    toggle.textContent = tableMode ? '折线图' : '表格'
    legend.hidden = tableMode
    body.replaceChildren()
    if (tableMode) {
      const table = document.createElement('table')
      const head = table.insertRow()
      for (const name of ['日期', ...series.map(s => s[1])]) {
        const th = document.createElement('th')
        th.textContent = name
        head.append(th)
      }
      for (const row of rows) {
        const tr = table.insertRow()
        tr.insertCell().textContent = row.day
        for (const [key] of series) tr.insertCell().textContent = percent(row[key])
      }
      body.append(table)
    } else resize.observe(body)
  }
  body.className = 'scroll'
  toggle.onclick = () => { tableMode = !tableMode; update() }
  if (rows.length >= 2) host.append(toggle)
  host.append(legend, body)
  update()
  return host
}
