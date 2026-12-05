import assert from "node:assert/strict"
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import test from "node:test"

test("图片插件列表与 QQBot 操作", async t => {
  const root = await mkdtemp(join(tmpdir(), "plugins-update-test-"))
  const cwd = process.cwd()
  const globals = ["plugin", "Bot", "segment", "logger", "capturePluginPage"]
  const saved = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  t.after(async () => {
    process.chdir(cwd)
    for (const key of globals) {
      if (saved.get(key)) Object.defineProperty(globalThis, key, saved.get(key))
      else delete globalThis[key]
    }
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all(["plugins/example", "node_modules/puppeteer", "node_modules/node-fetch"].map(path => mkdir(join(root, path), { recursive: true })))
  await Promise.all([
    writeFile(join(root, "package.json"), '{"type":"module"}'),
    writeFile(join(root, "node_modules/node-fetch/package.json"), '{"type":"module","exports":"./index.js"}'),
    writeFile(join(root, "node_modules/node-fetch/index.js"), "export default () => { throw Error('测试不得访问网络') }"),
    writeFile(join(root, "node_modules/puppeteer/package.json"), '{"type":"module","exports":"./index.js"}'),
    writeFile(join(root, "node_modules/puppeteer/index.js"), `export default {launch: async () => ({newPage: async () => ({setViewport: async () => {}, setContent: async html => globalThis.capturePluginPage(html), screenshot: async () => Buffer.from('image')}), close: async () => {}})}`),
    copyFile(new URL("../install.js", import.meta.url), join(root, "plugins/example/update.js"))
  ])
  globalThis.plugin = class { constructor(config) { Object.assign(this, config) } }
  globalThis.Bot = {uin: 12345, nickname: "Bot"}
  globalThis.segment = {image: file => ({type: "image", file})}
  globalThis.logger = {error() {}}
  process.chdir(root)
  const {example2: Installer} = await import(pathToFileURL(join(root, "plugins/example/update.js")))
  function setup(count, qqbot = false, group = true) {
    const installer = new Installer(), pages = [], replies = [], forwards = []
    const items = Array.from({length: count}, (_, i) => ({pathname: `demo-${i}`, pluginname: `插件 <${i}>`, author: "作者", describe: "简介", url: "https://example.org/demo"}))
    installer.getplugins = async () => items
    globalThis.capturePluginPage = html => pages.push(html)
    const bot = {adapter: {id: qqbot ? "QQBot" : "OneBot", makeMarkdownImage: async () => ({des: "![列表 #1200px #1800px]", url: "(https://example.org/list.png)"})}, callback: {}}
    const contact = {makeForwardMsg: async nodes => {forwards.push(nodes); return {type: "forward", nodes}}}
    const e = {bot, self_id:12345, user_id:456, group_id:789, message_id:"message", isMaster:true, isGroup:group, msg:"#插件市场", group:contact, friend:contact, reply:async msg => replies.push(msg)}
    const rows = () => replies.at(-1).data.filter(x => x.type === "button")
    const click = async label => {
      const button = rows().flatMap(x => x.buttons).find(x => x.render_data.label === label)
      assert.equal(button.action.type, 1)
      await installer.pluginListPage({...e, msg:bot.callback[button.id].message, sub_type:"callback"})
    }
    return {installer, pages, replies, forwards, items, e, rows, click}
  }
  await t.test("非主人与空列表不截图", async () => {
    const s = setup(0)
    assert.equal(await s.installer.pluginList({...s.e, isMaster:false}), false)
    await s.installer.pluginList(s.e)
    assert.deepEqual(s.replies, ["暂无插件。"])
    assert.equal(s.pages.length, 0)
  })
  for (const group of [true, false]) await t.test(`${group ? "群聊" : "私聊"}每页20项并合并转发`, async () => {
    const s = setup(41, false, group)
    await s.installer.pluginList(s.e)
    assert.deepEqual(s.pages.map(html => (html.match(/<article/g) || []).length), [20,20,1])
    assert.match(s.pages[0], /插件 &lt;0&gt;/)
    assert.match(s.pages[2], /第 3\/3 页/)
    assert.equal(s.replies.length, 1)
    assert.equal(s.forwards[0].length, 3)
  })
  await t.test("QQBot首发一页、回调翻页且消息不含内部指令", async () => {
    const s = setup(41, true)
    await s.installer.pluginList(s.e)
    assert.equal(s.pages.length, 1)
    assert.equal(s.replies.length, 1)
    assert.match(s.replies[0].data[0].content, /^!\[/)
    assert(!JSON.stringify(s.replies[0]).includes("#插件列表翻页"))
    await s.click("下一页")
    assert.match(s.pages.at(-1), /第 2\/3 页/)
    await s.click("末页")
    assert.match(s.pages.at(-1), /第 3\/3 页/)
    assert(!s.rows().flatMap(x => x.buttons).some(x => x.render_data.label === "下一页"))
    await s.click("首页")
    assert.match(s.pages.at(-1), /第 1\/3 页/)
  })
  await t.test("已安装列表同时保留安装/卸载输入按钮", async () => {
    const s = setup(41, true)
    await s.installer.sendPluginListAsImages(s.e, s.items, "卸载", "已安装插件")
    await s.click("下一页")
    const rows = s.rows(), operations = rows.at(-1).buttons
    assert(rows.every(x => x.buttons.length <= 5))
    assert.deepEqual(operations.map(x => x.render_data.label), ["安装", "卸载"])
    assert.deepEqual(operations.map(x => x.action.data), ["#安装插件", "#删除插件"])
    assert(operations.every(x => x.action.type === 2 && x.action.enter === false))
    assert(!rows.flatMap(x => x.buttons).some(x => x.render_data.label === "刷新本页"))
  })
  await t.test("回调限制原用户与原会话", async () => {
    const s = setup(41, true)
    await s.installer.pluginList(s.e)
    const button = s.rows()[0].buttons[0], msg = s.e.bot.callback[button.id].message
    for (const override of [{user_id:999}, {group_id:999}]) {
      await s.installer.pluginListPage({...s.e, ...override, msg})
      assert.match(s.replies.at(-1), /自己的列表/)
    }
    assert.equal(s.pages.length, 1)
  })
  await t.test("两种安装路径成功后提供回调重启按钮", async () => {
    const s = setup(1, true)
    const commands = []
    s.installer.execSyncc = async cmd => {commands.push(cmd); return {error:null}}
    for (const [fnc, msg] of [["installPlugin", "#安装插件demo-0"], ["proxyInstallPlugin", "#代理安装插件demo-0"]]) {
      await s.installer[fnc]({...s.e, msg})
      const button = s.rows()[0].buttons[0]
      assert.equal(button.render_data.label, "重启")
      assert.equal(button.action.type, 1)
      assert.equal(s.e.bot.callback[button.id].message, "#重启")
    }
    assert.equal(commands.length, 4)
    assert.equal(await s.installer.installPlugin({...s.e, msg:"#安装unknown"}), false)
  })
})
