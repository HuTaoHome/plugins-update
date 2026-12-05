# plugins-update
云崽插件安装器
## 使用说明
```bash
curl -o "./plugins/example/update.js" "https://raw.githubusercontent.com/HuTaoHome/plugins-update/refs/heads/main/install.js"
```
### 国内源
```bash
curl -o "./plugins/example/update.js" "https://raw.gitcode.com/HuTao777/plugins-update/raw/main/install.js"
```

## 列表消息

`#插件市场`（或 `#安装插件`）、`#搜索插件关键词`、`#已安装插件` 均支持自动识别 TRSS QQBot 适配器。

- QQBot：通过 Markdown 发送列表图片，每页最多 20 项，两列各 10 项，首次只发送第一页。提供首页、上一页、下一页和末页回调按钮，点击后由机器人发送对应页图片，群内不会发送翻页指令。“安装”按钮会在输入框预填 `#安装插件`，不会自动发送。
- 其他协议：每张图片最多 20 项，两列各 10 项，所有图片合并转发。

翻页列表在内存中保留 30 分钟，重启后失效；仅原查询用户在原会话中可翻页，仍需主人权限。搜索和已安装列表翻页时保留各自的查询结果。

QQBot 使用适配器的图片上传接口、回调注册表和 raw 消息段，翻页按钮类型为回调（type 1），“安装”为输入按钮（type 2，enter false）。机器人需要具备 Markdown、图片上传及按钮权限，QQBot 适配器必须能接收按钮互动事件；发送失败时请查看日志。接口依据：[TRSS QQBot 适配器源码](https://github.com/TimeRainStarSky/Yunzai-QQBot-Plugin/blob/main/index.js)。

图片渲染时加载 Puppeteer，QQBot 与其他协议均需要可用的 Puppeteer 环境。

QQBot 的已安装列表同时显示“安装”和“卸载”按钮，分别在输入框预填 `#安装插件` 和 `#删除插件`，不会自动发送；翻页后保留两个按钮。操作按钮独立成一行，翻页按钮另占一行。其他列表继续显示“安装”。

普通安装和代理安装成功后附带“重启”按钮。QQBot 使用回调按钮，点击交给系统 `#重启` 指令处理，仍受系统主人权限检查，按钮有效期 5 分钟。安装依赖失败时不会发送成功提示或重启按钮。

## 回归测试

```bash
node --test test/plugin-list.test.mjs
```
