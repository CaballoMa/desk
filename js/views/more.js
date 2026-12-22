import { card, row, empty } from '../main.js'

export function more({ content, repo, lock, signOut, open }) {
  const docs = card('资料')
  docs.append(row('规则手册', '', () => open('strategy/F1.md')),
    row('研究摘要', '', () => open('strategy/research.md')))
  const local = card('本机连接')
  local.append(row('数据仓库', repo))
  if (lock) local.append(row('锁定', '', lock))
  local.append(row('退出并清除', '', signOut))
  content.append(docs, local, empty('本页只读：只能查看和讨论，不能下单，也不能修改规则或账本。'))
}
