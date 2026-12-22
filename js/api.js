import { issueFor, label, marker, tierMarker } from './chat.js'
import { daysFrom } from './format.js'

const host = 'https://api.github.com'
const json = 'application/vnd.github+json'
const raw = 'application/vnd.github.raw+json'
const html = 'application/vnd.github.html+json'
const full = 'application/vnd.github.full+json'

const messages = {
  401: '令牌已失效或被撤销',
  403: '令牌没有访问权限，请检查仓库范围及读写权限',
  404: '找不到仓库，请检查仓库名称和令牌的访问范围',
  422: '提交的内容无效，请检查后重试',
  429: '请求次数过多，请稍后重试'
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message ?? messages[status] ?? '服务暂时不可用，请稍后重试')
    this.status = status
  }
}

export function validRepo(repo) {
  return /^[a-z\d][a-z\d-]*\/(?!\.{1,2}$)[a-z\d_.-]+$/i.test(repo)
}

export function api(repo, token, onExpired = () => {}, signal) {
  if (!validRepo(repo)) throw new ApiError(400, '仓库名称格式应为 owner/name')
  const base = host + '/repos/' + repo
  async function request(path, accept = json, payload) {
    let response
    try {
      response = await fetch(base + path, {
        cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal,
        method: payload ? 'POST' : 'GET',
        headers: {
          Accept: accept, Authorization: 'Bearer ' + token,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(payload && { 'Content-Type': 'application/json' })
        },
        body: payload && JSON.stringify(payload)
      })
    } catch {
      throw new ApiError(0, '网络连接失败，请检查网络后重试')
    }
    const { status, headers } = response
    if (!response.ok) {
      if (status === 401 && !signal?.aborted) onExpired()
      if (status === 403 && headers.get('x-ratelimit-remaining') === '0') throw new ApiError(429)
      if (status === 422 && path === '/issues') throw new ApiError(status, '仓库里缺少「对话」标签')
      if (status === 404 && path.startsWith('/contents/')) {
        throw new ApiError(status, '找不到数据文件，请检查发布状态和内容读取权限')
      }
      throw new ApiError(status)
    }
    try {
      const data = accept === html ? await response.text() : await response.json()
      return { data, link: headers.get('link') }
    } catch {
      throw new ApiError(0, '数据格式有误，请重试')
    }
  }

  async function pages(path, accept = json) {
    const rows = []
    let page = 1
    while (true) {
      const { data, link } = await request(path + 'per_page=100&page=' + page, accept)
      rows.push(...data)
      const next = link?.match(/<([^>]+)>\s*;\s*rel="next"/i)
      if (!next) return rows
      // Only reuse the page number, never the supplied origin or path.
      let number
      try {
        number = Number(new URL(next[1], host).searchParams.get('page'))
      } catch {
        throw new ApiError(0, '分页数据有误，请重试')
      }
      if (!Number.isSafeInteger(number) || number <= page) throw new ApiError(0, '分页数据有误，请重试')
      page = number
    }
  }

  const latest = async () => (await request('/contents/status/latest.json', raw)).data
  async function optionalStatus(path) {
    try {
      return (await request(path, raw)).data
    } catch (error) {
      if (error.status === 404) return null
      throw error
    }
  }
  const commentsPath = id => {
    if (!/^\d+$/.test(id)) throw new ApiError(400, '对话编号无效')
    return '/issues/' + id + '/comments'
  }
  return {
    async check() {
      await request('')
      await latest()
    },
    latest,
    history: () => optionalStatus('/contents/status/history.json'),
    models: () => optionalStatus('/contents/status/models.json'),
    async list(folder) {
      try {
        return daysFrom(await pages('/contents/' + folder + '?'), folder)
      } catch (error) {
        if (error.status === 404) return []
        throw error
      }
    },
    async document(path) {
      return (await request('/contents/' + path, html)).data
    },
    async issues() {
      const rows = await pages('/issues?state=all&sort=updated&direction=desc&labels=' + encodeURIComponent(label) + '&')
      return rows.filter(row => !row.pull_request)
    },
    comments: id => pages(commentsPath(id) + '?', full),
    async create(text) {
      return (await request('/issues', json, issueFor(text))).data
    },
    async send(id, text, tier) {
      return (await request(commentsPath(id), full, { body: text + marker + tierMarker(tier) })).data
    }
  }
}
