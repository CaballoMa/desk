export const label = '对话'
export const marker = '\n\n<!-- desk-web -->'
export const limit = 4000
export const issueFor = text => ({
  title: '对话 · ' + Array.from(text).slice(0, 30).join(''),
  body: '<!-- desk-web-conversation -->', labels: [label]
})

const prefix = /^<!-- desk-answer -->\r?\n<!-- desk-question:comment:(\d+) -->\r?\n\r?\n/
const footer = /\r?\n<sub>([^]*?)<\/sub>\s*$/

export function conversation(comments) {
  const answers = new Map()
  const messages = comments.map(comment => {
    const { id, body = '', created_at } = comment
    const at = comment.started ?? Date.parse(created_at)
    const match = body.match(prefix)
    if (match) {
      const answer = {
        type: 'answer', id, at, question: match[1],
        html: comment.body_html, text: body.slice(match[0].length).replace(footer, ''),
        footer: body.match(footer)?.[1]
      }
      answers.set(answer.question, answer)
      return answer
    }
    const text = body.replace(/\r?\n\r?\n<!-- desk-web -->\s*$/, '')
    if (text.startsWith('/skip')) return { type: 'note', text: text.slice(5).trim(), id, at }
    const state = comment.reactions?.eyes > 0 ? 'received' : 'waiting'
    return { type: 'question', id, at, text, state }
  })
  for (const msg of messages) {
    if (msg.type !== 'question') continue
    msg.answer = answers.get(String(msg.id))
    if (msg.answer) msg.state = 'answered'
  }
  return messages
}

export function stateText(state, elapsed) {
  if (state === 'received') return '已收到，正在回答…'
  if (state !== 'waiting') return ''
  return elapsed >= 45000
    ? '电脑还没有响应。可能没开机，或正在做夜间复盘（约一小时）。问题已保存，电脑恢复后会回答。'
    : '已发送'
}

export function pollInterval(elapsed, pending, visible) {
  if (!visible) return null
  return pending ? elapsed < 120000 ? 3000 : 15000 : 60000
}
