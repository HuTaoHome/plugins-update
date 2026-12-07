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

## 输入指令汇总

以下指令均需主人权限。`插件目录名` 使用列表中显示的目录名，例如 `miao-plugin`；输入时替换占位文字，不加括号。

| 指令 | 功能 |
| --- | --- |
| `#插件市场` / `#安装插件` | 查看可安装插件列表 |
| `#搜索插件关键词` | 按关键词搜索插件，例如 `#搜索插件喵喵` |
| `#已安装插件` / `#已安装插件列表` | 查看已安装插件 |
| `#安装插件目录名` / `#安装插件插件目录名` | 安装指定插件，例如 `#安装miao-plugin` 或 `#安装插件miao-plugin` |
| `#代理安装插件插件目录名` | 通过代理安装，例如 `#代理安装插件miao-plugin` |
| `#删除插件插件目录名` / `#卸载插件插件目录名` | 卸载指定插件，例如 `#删除插件miao-plugin` |
| `#更新依赖 插件目录名` | 在云崽工作区按目录筛选插件并安装依赖，例如 `#更新依赖 miao-plugin` 等同于 `pnpm --filter="./plugins/miao-plugin" --fail-if-no-match install` |
| `#重启` | 调用机器人系统重启，使安装的插件生效 |
