import { createRequire } from "module"
import { randomBytes } from "node:crypto"
import fetch from "node-fetch"
import fs from "fs"
const require = createRequire(import.meta.url)
const { exec } = require("child_process")

let plugins_list_url = "https://raw.githubusercontent.com/HuTaoHome/plugins-update/refs/heads/main/plugins.json"
let pluginsList_temp
const listSessions = new Map()
const sessionLifetime = 30 * 60 * 1000
export class example2 extends plugin {
  constructor () {
    super({
      name: "Plugin Manager",
      dsc: "Plugin Manager @HuTao",
      event: "message",
      priority: -Infinity,
      rule: [
        {
          reg: "^#插件列表翻页\\s+[a-f0-9]{16}\\s+\\d+$",
          fnc: "pluginListPage"
        }, {
          reg: "^#(安装插件|插件市场)$",
          fnc: "pluginList"
        }, {
          reg: "^#安装(?:插件)?\\s*(.+)$",
          fnc: "installPlugin"
        }, {
          reg: "^#代理安装插件(.*)$",
          fnc: "proxyInstallPlugin"
        }, {
          reg: "^#更新依赖(?:\\s+.*)?$",
          fnc: "updatePluginDependencies"
        }, {
          reg: "^#(删除|卸载)插件(.*)$",
          fnc: "uninstallPlugin"
        }, {
          reg: "^#已安装插件(列表)?$",
          fnc: "installedPlugins"
        }, {
          reg: "^#搜索插件(.*)$",
          fnc: "searchPlugin"
        }
      ]
    })
  }

  async getplugins () {
    let timestamp = Math.floor(Date.now() / 1000)
    if (!pluginsList_temp?.time || pluginsList_temp.time + 3600 <= timestamp) {
      pluginsList_temp = await fetch(plugins_list_url)
      pluginsList_temp = await pluginsList_temp.json()
      pluginsList_temp.time = timestamp
    }
    return pluginsList_temp
  }

  async searchPlugin (e) {
    if (!e.isMaster) return false
    let commsg = e.msg.match(/^#搜索插件(.*)$/)
    if (!commsg) return false

    let plugins_list = await this.getplugins()

    let pluginList = []
    for (let item of plugins_list) {
      for (let item2 in item) {
        if (item[item2].includes(commsg[1])) {
          pluginList.push(item)
          break // 仅退出内层循环
        }
      }
    }
    if (pluginList.length == 0) {
      await e.reply("未搜索到插件！")
      return true
    }
    await this.sendPluginListAsImages(e, pluginList, "安装", `搜索到 ${pluginList.length} 个插件`)
    return true
  }

  async installedPlugins (e) {
    if (!e.isMaster) return false
    let files
    try {
      files = fs.readdirSync("./plugins", { withFileTypes: true })
    } catch (err) {
      await e.reply(`获取PathName时出错！\n${err.message}`)
      return true
    }
    let directories = files.filter(dirent => dirent.isDirectory()).map(dirent => dirent.name)
    let local_plugins_list = []
    for (let item of directories) {
      if (item !== "example" && item !== "adapter" && item !== "system" && item !== "other") {
        local_plugins_list.push(item)
      }
    }
    let cloud_plugins_list = await this.getplugins()
    let local_plugins_list_msg = []
    for (let litem of local_plugins_list) {
      local_plugins_list_msg.push(await lplm(cloud_plugins_list, litem))
    }
    await this.sendPluginListAsImages(e, local_plugins_list_msg, "卸载", `已安装插件（${local_plugins_list_msg.length} 个）`)
    return true
  }

  async uninstallPlugin (e) {
    if (!e.isMaster) return false
    let plugin_pathname = e.msg.match(/^#(删除|卸载)插件(.*)$/)[2]
    if (!plugin_pathname) {
      await e.reply("要卸载的插件名为空！")
      return true
    }
    if (!fs.existsSync(`./plugins/${plugin_pathname}`)) {
      await e.reply("要卸载的插件不存在！")
      return true
    }
    if (plugin_pathname == "adapter" || plugin_pathname == "genshin" || plugin_pathname == "system" || plugin_pathname == "example" || plugin_pathname == "other") {
      await e.reply("系统组件不支持卸载")
      return true
    }
    try {
      fs.rmSync(`./plugins/${plugin_pathname}`, { recursive: true, force: true })
    } catch (err) {
      await e.reply(`插件卸载失败！\n${err.message}`)
      return true
    }
    await e.reply("插件卸载成功！")
    return true
  }

  async installPlugin (e) {
    if (!e.isMaster) return false
    let commsg = e.msg.match(/^#安装(?:插件)?\s*(.+)$/)
    if (!commsg) return false
    let plugin_name = commsg[1].trim()
    if (fs.existsSync(`./plugins/${plugin_name}`)) {
      await e.reply(`[${plugin_name}]该插件已经安装了`)
      return true
    }
    let plugins_list = await this.getplugins()
    let plugin_onoff = []
    for (let item of plugins_list) {
      if (item.pathname == plugin_name) {
        plugin_onoff.push(item)
      }
    }
    if (plugin_onoff.length == 0) {
      // 本清单未收录的名称或仓库地址继续交给系统安装器。
      return false
    }
    await e.reply(`[${plugin_onoff[0].pluginname}]已搜索到插件，正在安装中……`)
    let com
    com = `git clone --depth=1 ${plugin_onoff[0].url}.git ./plugins/${plugin_onoff[0].pathname}/`
    let com_result = await this.execSyncc(com, { encoding: "buffer" })
    if (com_result.error) {
      await e.reply(`安装时出现错误！\n${com_result.error.message}`)
      return true
    }
    await e.reply(`[${plugin_onoff[0].pluginname}]插件下载完成！正在安装依赖……`)
    com = `cd ./plugins/${plugin_onoff[0].pathname}&& pnpm i --registry=https://registry.npmmirror.com`
    com_result = await this.execSyncc(com, { encoding: "buffer" })
    if (com_result.error) {
      await e.reply(`[${plugin_onoff[0].pluginname}]安装依赖时出现错误！`)
      console.log(com_result)
      return true
    }
    await this.sendInstallComplete(e, plugin_onoff[0])
    return true
  }

  async proxyInstallPlugin (e) {
    if (!e.isMaster) return false
    let commsg = e.msg.match(/^#代理安装插件(.*)$/)
    let plugin_name = commsg[1]
    if (fs.existsSync(`./plugins/${plugin_name}`)) {
      await e.reply(`[${plugin_name}]该插件已经安装了`)
      return true
    }
    let plugins_list = await this.getplugins()
    let plugin_onoff = []
    for (let item of plugins_list) {
      if (item.pathname == plugin_name) {
        plugin_onoff.push(item)
      }
    }
    if (plugin_onoff.length == 0) {
      await e.reply(`[${plugin_name}]插件不存在！`)
      return true
    }
    await e.reply(`[${plugin_onoff[0].pluginname}]已搜索到插件，正在安装中……`)
    let com
    com = `git clone --depth=1 https://ghproxy.521002.xyz/${plugin_onoff[0].url}.git ./plugins/${plugin_onoff[0].pathname}/`
    let com_result = await this.execSyncc(com, { encoding: "buffer" })
    if (com_result.error) {
      await e.reply(`安装时出现错误！\n${com_result.error.message}`)
      return true
    }
    await e.reply(`[${plugin_onoff[0].pluginname}]插件下载完成！正在安装依赖……`)
    com = `cd ./plugins/${plugin_onoff[0].pathname}&& pnpm i --registry=https://registry.npmmirror.com`
    com_result = await this.execSyncc(com, { encoding: "buffer" })
    if (com_result.error) {
      await e.reply(`[${plugin_onoff[0].pluginname}]安装依赖时出现错误！\n${com_result.stdout}`)
      console.log(com_result)
      return true
    }
    await this.sendInstallComplete(e, plugin_onoff[0])
    return true
  }

  async updatePluginDependencies (e) {
    if (!e.isMaster) return false
    const name = e.msg.match(/^#更新依赖(?:\s+(.*))?$/)?.[1]?.trim()
    if (!name) {
      await e.reply("用法：#更新依赖 插件目录名，例如 #更新依赖 miao-plugin")
      return true
    }
    if (!/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}._-]*$/u.test(name) || name.endsWith(".") ||
      ["adapter", "genshin", "system", "example", "other"].includes(name.toLowerCase())) {
      await e.reply("请填写第三方插件的目录名，不支持路径或系统组件。")
      return true
    }
    const dir = "./plugins/" + name
    try {
      if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ||
        !fs.lstatSync(dir + "/package.json", { throwIfNoEntry: false })?.isFile()) {
        await e.reply("没有找到该插件的目录或 package.json，未执行依赖安装。")
        return true
      }
      if (!fs.existsSync("./pnpm-workspace.yaml")) {
        await e.reply("云崽根目录缺少 pnpm-workspace.yaml，未执行依赖安装。")
        return true
      }
      const { error } = await this.execSyncc('pnpm --filter="' + dir + '" --fail-if-no-match install')
      if (error) throw error
      await e.reply("[" + name + "]依赖安装成功！")
    } catch (error) {
      console.error("[" + name + "]依赖安装失败：", error)
      await e.reply("[" + name + "]依赖安装失败，请确认插件已加入 pnpm 工作区，并查看云崽日志。")
    }
    return true
  }

  async sendInstallComplete (e, item) {
    const text = `[${item.pluginname}]插件安装成功！重启后生效`
    if (!this.isQQBot(e)) {
      await e.reply([text, { type: "button", data: [[
        { text: "重启", input: "#重启", send: true }
      ]] }])
      return
    }
    const bot = e.bot || Bot[e.self_id]
    const id = randomBytes(16).toString("hex")
    try {
      bot.callback[id] = {
        id: e.message_id, user_id: e.user_id, group_id: e.group_id,
        message: "#重启", message_id: []
      }
      const timer = setTimeout(() => delete bot.callback[id], 5 * 60 * 1000)
      timer.unref?.()
      await e.reply({ type: "raw", data: [
        { type: "markdown", content: text },
        { type: "button", buttons: [{
          id,
          render_data: { label: "重启", visited_label: "重启", style: 1 },
          action: { type: 1, permission: { type: 2 } }
        }] }
      ] })
    } catch (error) {
      if (bot.callback) delete bot.callback[id]
      logger.error("安装完成重启按钮发送失败:", error)
      await e.reply(`${text}\n发送 #重启 即可生效。`)
    }
  }

  async pluginList (e) {
    if (!e.isMaster) return false
    let plugins_list = await this.getplugins()
    await this.sendPluginListAsImages(e, plugins_list, "安装", `插件列表（${plugins_list.length} 个）`)
    return true
  }

  async sendPluginListAsImages (e, plugins, action, title) {
    if (!plugins.length) {
      await e.reply("暂无插件。")
      return
    }
    if (this.isQQBot(e)) {
      await this.startMarkdownList(e, plugins, action, title)
      return
    }
    try {
      const messages = []
      const pageSize = 20
      for (let i = 0; i < plugins.length; i += pageSize) {
        const page = plugins.slice(i, i + pageSize)
        const image = await this.renderPluginPage(page, title, i / pageSize + 1, Math.ceil(plugins.length / pageSize), action)
        messages.push({
          user_id: e.self_id || Bot.uin,
          nickname: Bot.nickname,
          message: [segment.image(image)]
        })
      }

      const forward = e.isGroup
        ? await e.group.makeForwardMsg(messages)
        : await e.friend.makeForwardMsg(messages)
      await e.reply(forward)
    } catch (error) {
      logger.error("插件列表图片渲染或合并转发失败:", error)
      await e.reply("插件列表图片生成失败，请检查 Puppeteer 配置或日志。")
    }
  }

  isQQBot (e) {
    const bot = e.bot || Bot[e.self_id]
    return [bot?.adapter?.id, bot?.adapter?.name, e.adapter?.id, e.adapter?.name]
      .some(name => typeof name === "string" && /^qqbot$/i.test(name))
  }

  listSessionOwner (e) {
    return JSON.stringify([String(e.self_id), e.isGroup ? "group" : "private",
      String(e.isGroup ? e.group_id : e.user_id), String(e.user_id)])
  }

  async startMarkdownList (e, plugins, action, title) {
    for (const [key, session] of listSessions) {
      if (session.expires <= Date.now()) listSessions.delete(key)
    }
    while (listSessions.size >= 100) listSessions.delete(listSessions.keys().next().value)
    const token = randomBytes(8).toString("hex")
    const pages = []
    for (let i = 0; i < plugins.length; i += 20) {
      pages.push(plugins.slice(i, i + 20).map(item => ({ ...item })))
    }
    listSessions.set(token, { owner: this.listSessionOwner(e), pages, title, action,
      expires: Date.now() + sessionLifetime })
    await this.sendMarkdownListPage(e, token, 1)
  }

  async pluginListPage (e) {
    if (!e.isMaster || !this.isQQBot(e)) return false
    const match = e.msg.match(/^#插件列表翻页\s+([a-f0-9]{16})\s+(\d+)$/)
    if (!match) return false
    await this.sendMarkdownListPage(e, match[1], Number(match[2]))
    return true
  }

  async sendMarkdownListPage (e, token, requestedPage) {
    const session = listSessions.get(token)
    if (!session || session.expires <= Date.now()) {
      listSessions.delete(token)
      await e.reply("列表已过期，请重新发送列表或搜索指令。")
      return
    }
    if (session.owner !== this.listSessionOwner(e)) {
      await e.reply("请在原会话中使用自己的列表按钮，或重新查询。")
      return
    }
    const total = session.pages.length
    const current = Math.max(1, Math.min(total, Number.isSafeInteger(requestedPage) ? requestedPage : 1))
    const buttons = []
    const addButton = (text, number) => buttons.push({ text, number })
    if (current > 1) {
      addButton("首页", 1)
      addButton("上一页", current - 1)
    }
    if (current < total) {
      addButton("下一页", current + 1)
      addButton("末页", total)
    }
    const bot = e.bot || Bot[e.self_id]
    const adapter = bot.adapter
    const callbackIds = []
    try {
      if (typeof adapter.makeMarkdownImage !== "function" || !bot.callback) {
        throw new Error("当前 QQBot 适配器不支持图片 Markdown 或按钮回调")
      }
      const image = await this.renderPluginPage(session.pages[current - 1], session.title, current, total, session.action)
      const markdownImage = await adapter.makeMarkdownImage(e, image, "插件列表")
      // 注册适配器回调，按钮用 type:1，内部指令只交给事件处理器，不作为群消息发出。
      const nativeButtons = buttons.map(button => {
        const id = randomBytes(16).toString("hex")
        callbackIds.push(id)
        bot.callback[id] = {
          id: e.message_id,
          user_id: e.user_id,
          group_id: e.group_id,
          message: `#插件列表翻页 ${token} ${button.number}`,
          message_id: []
        }
        const timer = setTimeout(() => delete bot.callback[id], Math.max(1, session.expires - Date.now()))
        timer.unref?.()
        return {
          id,
          render_data: { label: button.text, visited_label: button.text, style: 1 },
          action: { type: 1, permission: { type: 2 } }
        }
      })
      const inputButton = (label, command) => ({
        id: randomBytes(16).toString("hex"),
        render_data: { label, visited_label: label, style: 1 },
        action: { type: 2, permission: { type: 2 }, data: command, enter: false }
      })
      const operationButtons = [inputButton("安装", "#安装插件")]
      if (session.action === "卸载") operationButtons.push(inputButton("卸载", "#删除插件"))
      await e.reply({ type: "raw", data: [
        { type: "markdown", content: `${markdownImage.des}${markdownImage.url}` },
        ...(nativeButtons.length ? [{ type: "button", buttons: nativeButtons }] : []),
        { type: "button", buttons: operationButtons }
      ] })
    } catch (error) {
      for (const id of callbackIds) delete bot.callback[id]
      logger.error("QQBot 插件列表图片或回调按钮发送失败:", error)
      await e.reply("图片列表发送失败，请检查渲染、图片上传和 QQBot 按钮回调日志。")
    }
  }

  async renderPluginPage (plugins, title, pageNumber, pageCount, action) {
    const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[char])
    const cards = plugins.map((item, index) => `
      <article class="card">
        <div class="card-title"><span class="number">${(pageNumber - 1) * 20 + index + 1}</span>${escapeHtml(item.pluginname || item.pathname)}</div>
        <div class="author">作者：${escapeHtml(item.author || "未知")}</div>
        <div class="description">${escapeHtml(item.describe || "暂无简介")}</div>
        <div class="url">${escapeHtml(item.url || "未知")}</div>
        <div class="command">#${action === "安装" ? "安装" : "卸载插件"}${escapeHtml(item.pathname)}</div>
      </article>
    `).join("")
    const html = `<!doctype html>
      <html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box}body{margin:0;padding:28px;background:#eef1f6;color:#202735;font-family:"Microsoft YaHei",Arial,sans-serif;width:1200px}
        header{display:flex;justify-content:space-between;align-items:end;margin:0 2px 18px}
        h1{font-size:27px;margin:0;font-weight:700}header span{font-size:15px;color:#697386}
        .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        .card{height:154px;overflow:hidden;background:#fff;border:1px solid #e1e6ef;border-radius:12px;padding:12px 15px;box-shadow:0 2px 7px #2027350d}
        .card-title{font-weight:700;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:5px}
        .number{display:inline-flex;width:23px;height:23px;margin-right:7px;border-radius:7px;align-items:center;justify-content:center;background:#eaf1ff;color:#356bd8;font-size:12px;vertical-align:1px}
        .author{font-size:12px;color:#697386;margin-bottom:5px}
        .description{font-size:12px;line-height:1.45;height:35px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;color:#3e4654}
        .url{font-size:10px;color:#8290a5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:5px}
        .command{font-size:12px;font-weight:600;color:#2663d9;margin-top:5px}
        .empty{grid-column:1/-1;text-align:center;padding:70px;color:#697386}
      </style></head><body>
        <header><h1>${escapeHtml(title)}</h1><span>第 ${pageNumber}/${pageCount} 页 · 每页最多 20 个</span></header>
        <main class="grid">${cards || '<div class="empty">暂无插件</div>'}</main>
      </body></html>`

    const { default: puppeteer } = await import("puppeteer")
    const browser = await puppeteer.launch({ headless: true, args: ["--disable-gpu", "--disable-setuid-sandbox", "--no-sandbox", "--no-zygote"] })
    try {
      const page = await browser.newPage()
      await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 1.5 })
      await page.setContent(html, { waitUntil: "load" })
      return await page.screenshot({ type: "png", fullPage: true })
    } finally {
      await browser.close()
    }
  }

  async execSyncc (cmd) {
    return new Promise((resolve, reject) => {
      exec(cmd, { windowsHide: true }, (error, stdout, stderr) => {
        resolve({ error, stdout, stderr })
      })
    })
  }
}

async function lplm (c, l) {
  let a
  for (let item of c) {
    if (item.pathname == l) {
      a = item
    }
  }
  if (!a) {
    a = {
      author: "@未知",
      describe: "暂无",
      pathname: l,
      pluginname: l,
      url: "未知"
    }
  }
  return a
}
