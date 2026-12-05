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

### 查看插件列表

主人发送 `#安装插件`，云崽用自带的 Puppeteer 渲染器生成插件目录。每张图片最多 30 项，显示连续序号及当前页/总页数，并保留插件名称、作者、简介、来源和安装指令。序号仅用于阅读，安装仍使用图片上显示的 `#安装插件目录名` 指令。

单页直接发图片，多页在群聊或私聊中发一条 QQ 合并转发消息（每页一张图）。需要可用的云崽截图环境；多页还要求当前 QQ 适配器支持 `makeForwardMsg`，例如 icqq / oicq。搜索及已安装插件列表不变。

### 回归测试

```bash
node --test test/plugin-list.test.mjs
```
