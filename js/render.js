// Rebuild rendered Markdown from scratch: only the tags and attributes listed here reach the page.
const allowed = new Set(('h1 h2 h3 h4 h5 h6 p br hr strong em del code pre blockquote ul ol li ' +
  'table thead tbody tr th td details summary sub sup a span div').split(' '))
// These go with everything inside them. Any other unknown tag is unwrapped: its text and allowed children stay.
const dropped = new Set(('script style template iframe frame frameset object embed svg math noscript select ' +
  'option textarea title head link meta base audio video canvas input button form').split(' '))
const renamed = { b: 'strong', i: 'em', s: 'del', strike: 'del' }

function localPath(href, current) {
  if (!/^(?:\.\.?\/|[\w-])/.test(href)) return
  const parts = current ? current.split('/').slice(0, -1) : []
  for (const part of href.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  const path = parts.join('/')
  const valid = /^(daily|monthly|strategy)\/[\w-]+\.md$/
  if (valid.test(path)) return path
  if (valid.test(href)) return href
}

function external(href) {
  if (!/^https:\/\//i.test(href)) return false
  try {
    new URL(href)
    return true
  } catch {
    return false
  }
}

export function render(source, navigate, current = '') {
  // Template contents have no browsing context, even during parsing.
  const inert = new DOMParser().parseFromString(
    '<template>' + source.replace(/<\/template/gi, '&lt;/template') + '</template>', 'text/html')
  const fragment = document.createDocumentFragment()
  function copy(parent, input) {
    for (const node of input.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(node.data))
        continue
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue
      if (node.namespaceURI !== document.documentElement.namespaceURI || dropped.has(node.localName)) continue
      const tag = renamed[node.localName] || node.localName
      const align = node.getAttribute('align')
      // A div or span without alignment is only a wrapper; without it the blocks sit side by side for spacing.
      if (!allowed.has(tag) || ((tag === 'div' || tag === 'span') && !align)) {
        copy(parent, node)
        continue
      }
      const el = document.createElement(tag)
      if (tag === 'a') {
        const href = (node.getAttribute('href') || '').trim()
        const path = localPath(href, current)
        if (path && navigate) {
          el.href = '#' + path
          el.addEventListener('click', event => {
            event.preventDefault()
            navigate(path)
          })
        } else if (external(href)) {
          el.href = href
          el.target = '_blank'
          el.rel = 'noopener noreferrer'
        } else {
          copy(parent, node)
          continue
        }
      }
      if (/^(left|center|right|justify)$/i.test(align)) el.setAttribute('align', align.toLowerCase())
      for (const attr of ['colspan', 'rowspan']) {
        const value = node.getAttribute(attr)
        if (/^\d{1,3}$/.test(value)) el.setAttribute(attr, value)
      }
      if (tag === 'details' && node.hasAttribute('open')) el.open = true
      copy(el, node)
      if (tag === 'table') {
        // A wide table scrolls inside its own box, so the text around it stays put.
        const box = document.createElement('div')
        box.className = 'scroll'
        box.append(el)
        parent.append(box)
      } else parent.append(el)
    }
  }
  copy(fragment, inert.querySelector('template').content)
  return fragment
}
