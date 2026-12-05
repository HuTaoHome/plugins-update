import assert from "node:assert/strict"
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import test from "node:test"

test("云崽插件列表命令", async t => {
  const root = await mkdtemp(join(tmpdir(), "plugins-update-test-"))
  const cwd = process.cwd()
  t.after(async () => {
    process.chdir(cwd)
    delete globalThis.plugin
    delete globalThis.capturePluginPage
    await rm(root, { recursive: true, force: true })
  })
  await Promise.all(["plugins/example", "lib/puppeteer", "node_modules/node-fetch"].map(path =>
    mkdir(join(root, path), { recursive: true })
  ))
  await Promise.all([
    writeFile(join(root, "package.json"), '{"type":"module"}'),
    writeFile(join(root, "node_modules/node-fetch/package.json"), '{"type":"module","exports":"./index.js"}'),
    writeFile(join(root, "node_modules/node-fetch/index.js"), "export default globalThis.fetch"),
    writeFile(join(root, "lib/puppeteer/puppeteer.js"),
      "export default { screenshot: (...args) => globalThis.capturePluginPage(...args) }"),
    copyFile(new URL("../install.js", import.meta.url), join(root, "plugins/example/update.js"))
  ])
  globalThis.plugin = class {
    constructor (config) { this.rule = config.rule }
  }
  process.chdir(root)
  const { example2: Installer } = await import(pathToFileURL(join(root, "plugins/example/update.js")))

  function setup (count, { group = false, isMaster = true } = {}) {
    const installer = new Installer()
    installer.getplugins = async () => Array.from({ length: count }, (_, index) => ({
      pluginname: `插件 <${index + 1}>`, author: "作者", describe: "简介 & 说明",
      url: "https://example.org", pathname: `demo-${index + 1}`
    }))
    const pages = []
    const replies = []
    const forwards = []
    globalThis.capturePluginPage = async (_, data) => {
      pages.push(data)
      const template = await readFile(data.tplFile, "utf8")
      assert.match(template, /第 {{page}} \/ {{pages}} 页/)
      assert.match(template, /{{item.number}}/)
      assert.match(template, /#安装{{item.pathname}}/)
      return { type: "image", file: `page-${data.page}` }
    }
    function contact (kind) {
      return { async makeForwardMsg (nodes) {
        forwards.push({ kind, nodes })
        return { type: "forward", nodes }
      } }
    }
    const e = {
      isMaster, isGroup: group, self_id: 12345, msg: "#安装插件",
      group: contact("group"), friend: contact("friend"),
      reply: async message => replies.push(message)
    }
    const command = installer.rule.find(rule => new RegExp(rule.reg).test(e.msg))
    return { pages, replies, forwards, e, run: () => installer[command.fnc](e) }
  }

  await t.test("非主人不读取或发送列表", async () => {
    const s = setup(31, { isMaster: false })
    assert.equal(await s.run(), false)
    assert.deepEqual([s.pages.length, s.replies.length], [0, 0])
  })
  await t.test("空目录不截图", async () => {
    const s = setup(0)
    await s.run()
    assert.equal(s.pages.length, 0)
    assert.deepEqual(s.replies, ["插件列表为空。"])
  })
  await t.test("30 项直接发单张图", async () => {
    const s = setup(30, { group: true })
    await s.run()
    assert.deepEqual(s.pages.map(p => [p.page, p.pages, p.rows.length]), [[1, 1, 30]])
    assert.deepEqual(s.replies, [{ type: "image", file: "page-1" }])
    assert.equal(s.forwards.length, 0)
  })
  for (const [count, group, sizes] of [[31, false, [30, 1]], [61, true, [30, 30, 1]]]) {
    await t.test(`${count} 项通过${group ? "群聊" : "私聊"}有序合并转发`, async () => {
      const s = setup(count, { group })
      await s.run()
      assert.deepEqual(s.pages.map(p => p.rows.length), sizes)
      assert.deepEqual(s.pages.map(p => [p.page, p.pages]), sizes.map((_, i) => [i + 1, sizes.length]))
      assert.deepEqual(s.pages.flatMap(p => p.rows.map(r => r.number)),
        Array.from({ length: count }, (_, index) => index + 1))
      assert.equal(s.pages[1].rows[0].pathname, "demo-31")
      assert.equal(s.replies.length, 1)
      assert.equal(s.replies[0].type, "forward")
      assert.deepEqual(s.forwards, [{
        kind: group ? "group" : "friend",
        nodes: sizes.map((_, i) => ({
          user_id: 12345, nickname: "插件安装器", message: [{ type: "image", file: `page-${i + 1}` }]
        }))
      }])
    })
  }
  await t.test("适配器不支持合并转发时不逐张刷屏", async () => {
    const s = setup(31, { group: true })
    s.e.group = {}
    await s.run()
    assert.equal(s.forwards.length, 0)
    assert.deepEqual(s.replies, ["当前 QQ 适配器不支持合并转发插件列表。"])
  })
  await t.test("第二页渲染失败时不发送半套图片，下一次可重试", async () => {
    const s = setup(31)
    const capture = globalThis.capturePluginPage
    globalThis.capturePluginPage = (name, data) => data.page === 2 ? false : capture(name, data)
    t.mock.method(console, "error", () => {})
    await s.run()
    assert.equal(s.forwards.length, 0)
    assert.deepEqual(s.replies, ["插件列表生成失败，请稍后重试。"])
    globalThis.capturePluginPage = capture
    await s.run()
    assert.equal(s.forwards.length, 1)
  })
})
