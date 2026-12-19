# Mac 接续入口

## 这是什么

项目：**Forum Image Collector**。版本：**2.1.0 public edition**（2.0.0 之后新增文件夹页模板）。

目标是准备一个中性、可在 GitHub 公开的论坛与图床图片收集扩展。当前任务随后增加了“在 Mac 上继续工作”的要求，因此本包同时包含源码、开发文档、安装包和可直接粘贴给新任务的上下文。

这是整理好的接续工作包，**还没有上传 GitHub、发布 Release 或上架商店**。MIT 是准备发布时采用的默认许可证草案；用户尚未单独答复许可证偏好，正式公开前可调整。

## 在 Mac 上打开

1. 解压接续 ZIP 到长期保留的位置。包内 `forum-image-collector` 就是项目根目录，`install` 是预先打好的扩展包。
2. 在开发工具中打开 **forum-image-collector** 文件夹。不要打开整个下载目录。
3. 在项目目录打开终端。已安装 Node.js 22+、npm 和 Python 3.11+ 时，运行：

```sh
bash tools/mac-check.sh
```

脚本只检查本机环境、恢复开发依赖、执行测试与打包，不自动安装 Node/Python，不修改 Chrome 设置，也不上传文件。首次 `npm ci` 需要网络。

若只想使用插件，不必运行开发脚本：打开 Chrome 的 `chrome://extensions`，开启开发者模式，加载本项目的 `extension/` 文件夹。

## 当前工作已完成

- 独立公开源码树，中性项目名及示例域名，不携带私有网站历史、原截图或个人路径。
- 基于布局的论坛与图床读取，非指定域名白名单。兼容 XenForo 结构的整帖采集；phpBB/Discourse 风格当前已加载正文采集。
- 保留预览选择、Command/Ctrl/Shift 多选、原文件指纹去重、1～4 路并发、停止及整帖续扫。
- 按用户点击申请所需 HTTPS origin 权限；后台读取和图片 fetch 前检查访问权限。
- README、许可证草案、隐私说明、适配说明、贡献和安全说明、GitHub Actions 与 issue/PR 模板。
- 可安装扩展、干净源码及本 Mac 接续包的可重复打包脚本。

## 验证与尚未验证

接续包附带回归测试；移交前在 Windows 本地运行的结果见 `docs/VALIDATION.md`。测试使用合成页面和 API 替身，不依赖真实网站。

**尚未做 Mac 实机验证，也未验证真实 Chrome 权限弹窗、跨域登录会话及任意生产网站整帖下载。** `.nvmrc`/CI 选择 Node 22；原开发机的测试环境与 Mac 可能不同，先执行上面的脚本确认。

## 下一步建议

1. 在 Mac 运行完整检查，确认 Node/Python 环境和测试结果。
2. 加载公开版扩展，用你有权访问的普通论坛或自建测试页面验证：首次扫描、拒绝/允许站点权限、图床原图解析、CDN 权限、下载完成、整帖停止续扫、Command/Shift 多选。
3. 不兼容页面按 `docs/ADAPTERS.md` 增加合成 fixture 和适配，不能改为抓整个网页的所有图片。
4. 核对 README 的支持范围和许可证选择，再按 `docs/PUBLISHING.md` 发布。用户还没有提供 GitHub 仓库地址，也没有授权实际推送。

浏览器会话、正在扫描的任务和面板缓存不会随 ZIP 转移。Mac 上需重新加载扩展并正常登录所需网站。这个包不包含 Cookie、密码、下载照片或第三方 `node_modules`，开发依赖由锁文件恢复。

## 给 Mac 上新任务的接续提示词

复制下面这段，作为打开项目后的第一条消息：

> 请接手这个 Forum Image Collector 项目。先读 AGENTS.md、docs/MAC_HANDOFF.md、docs/VALIDATION.md、README.md 和 docs/ADAPTERS.md。用户的目标是把浏览器图片收集扩展整理成可公开到 GitHub 的中性通用项目，并在 Mac 上继续开发。当前为 2.1.0 public edition，尚未实际发布。保留“先收集全部页，在预览界面筛选后下载”的流程、多选、SHA-256 完全相同文件去重、停止续扫与有限并发。可选站点权限必须来自明确的用户操作。不要恢复特定私有站点品牌、截图、个人路径或历史包，不要声称任意网站都支持。请先运行 bash tools/mac-check.sh，再检查 Mac Chrome 实机的权限和下载流程，报告本地测试与浏览器实测的区别。MIT 许可证目前是默认草案，发布前需要确认选择。没有 GitHub 远程地址，不要自行推送或发布；根据我接下来补充的要求继续。

## 文件导航

代码入口：`extension/panel.js`。提取规则：`extension/core.js`。临时标签：`extension/workflow.js`。整帖任务：`extension/thread.js`。权限：`extension/permissions.js`。指纹：`extension/dedup.js`。构建：`tools/package.py`。

若接续 ZIP 已经解压，在本项目内继续修改即可，不需要旧电脑的原工程或其他私人归档。
