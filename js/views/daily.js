import { card, row, empty } from '../main.js'

export async function reports({ client, content, open }, folder, name) {
  const list = await client.list(folder)
  const box = card()
  for (const date of list) box.append(row(date, name, () => open(folder + '/' + date + '.md')))
  if (!list.length) box.append(empty('暂无' + name))
  content.append(box)
}

export const daily = ctx => reports(ctx, 'daily', '收盘简报')
