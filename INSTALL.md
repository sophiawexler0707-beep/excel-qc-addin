# 一次性安装：装一次，以后开 Excel 自动加载

适合本机长期使用。装好后跟 `.xlam` 体验一致：双击 Excel → 「翻译质检」按钮就在 Home 选项卡。

整个流程分两段：**首次部署**（10 分钟，做一次） + **首次安装**（2 分钟，做一次）。之后只有升级时才需要重跑 `npm run deploy`。

---

## 一、首次部署：把代码推到 GitHub Pages

### 1. 在 GitHub 上手动创建空仓库（一次性）

浏览器打开 https://github.com/new ，按下面填：

| 字段 | 值 |
|---|---|
| Repository name | `excel-qc-addin` |
| Visibility | **Public**（GitHub Pages 免费版只支持 Public 仓库） |
| Initialize this repository with | **全部不勾**（README / .gitignore / license 都不要） |

点 "Create repository"。完成后页面会显示远程地址 `https://github.com/sophiawexler0707-beep/excel-qc-addin.git`。

### 2. 把本地代码推上去

```powershell
cd E:\tech\cursor\projects\excel-qc-addin
git remote add origin https://github.com/sophiawexler0707-beep/excel-qc-addin.git
git push -u origin main
```

> 第一次 push 会弹出 GitHub 登录窗口，用浏览器授权一次即可。

### 3. 构建并发布到 gh-pages 分支

```powershell
npm run deploy
```

这一条命令会：
1. 用 `ADDIN_HOST=https://sophiawexler0707-beep.github.io/excel-qc-addin` 跑 webpack 生产构建
2. 把 `dist/` 整个推到远程 `gh-pages` 分支（首次会自动创建该分支）

### 4. 启用 GitHub Pages（一次性）

浏览器打开 https://github.com/sophiawexler0707-beep/excel-qc-addin/settings/pages

- Source 选 **Deploy from a branch**
- Branch 选 **gh-pages** / **/ (root)** → Save

等 1-2 分钟后访问 https://sophiawexler0707-beep.github.io/excel-qc-addin/taskpane.html ，能看到任务窗格 UI 就成功了。

---

## 二、首次安装：把插件装到 Excel

```powershell
npm run install-addin
```

这条命令会启动 office-addin-debugging，把 `dist/manifest.xml` 注册到 Excel 的加载项注册区，并自动打开一次 Excel。**注册完成后命令行可以直接关掉**，注册信息已写入系统，下次开 Excel 不再依赖该命令。

打开任意 .xlsx 文件 → 看 **Home** 选项卡最右边 → 点「打开质检」即可。

---

## 三、以后的使用流程

- **打开 Excel** → Home 选项卡的「翻译质检」按钮一直在
- **代码升级**：只要在项目目录跑 `npm run deploy`，下次开 Excel 自动拿到新版（Office 有缓存，必要时清一下 `%LOCALAPPDATA%\Microsoft\Office\16.0\Wef\`）
- **彻底卸载**：Excel → 插入 → 我的加载项 → 找到「翻译质检」→ 移除

---

## 四、常见问题

**Q: 仓库必须 Public 吗？我不想代码公开。**
A: GitHub Pages 免费版仅 Public 仓库可用。如果要 Private，换 [Cloudflare Pages](https://pages.cloudflare.com/)（免费、可加 Access 限制访问）：把 `dist/` 上传到 CF Pages，把 `scripts/deploy.js` 里的 `HOST` 常量改成 CF 给的 URL，`manifest.xml` 重新跑 `npm run install-addin` 一次即可。

**Q: API Key 会被推到 GitHub 吗？**
A: 不会。代码里没有硬编码任何 Key，用户在任务窗格 UI 里填的 Key 存在浏览器 localStorage（属于本机 Excel 的 WebView 沙箱），不进构建产物。

**Q: 升级后按钮还在但功能没变？**
A: 清 Office 缓存：
```powershell
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\Microsoft\Office\16.0\Wef\"
```
然后重启 Excel。

**Q: 我想换 GitHub 用户名 / 仓库名？**
A: 改两处：`scripts/deploy.js` 里的 `HOST` 常量、`package.json` 里的 `homepage` 字段。然后 `npm run deploy` + `npm run install-addin` 重跑一次。
