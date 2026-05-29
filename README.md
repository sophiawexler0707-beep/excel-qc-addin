# Excel 翻译质检插件

中英翻译质量检查插件。本地规则 (标点/空格/标签/数字/术语) + LLM 语义检查 (语法/不自然/修正建议)。
新建一张 QC 表展示问题清单,黄色高亮严重问题,蓝色高亮一般问题(不自然表述)。

## 文档

- [INSTALL.md](./INSTALL.md) — **个人本机一次性安装**（推荐，类似 .xlam 体验）
- [DEPLOY.md](./DEPLOY.md) — 给**部署者**:打包、托管、生成 manifest
- [USER.md](./USER.md) — 给**最终用户**:如何安装和使用

## 开发

```powershell
npm install
npm start
```

`npm start` 会自动:
- 安装并信任本地 HTTPS 证书 (首次)
- 启动 webpack-dev-server (https://localhost:3000)
- 在 Excel 中 sideload 当前 `manifest.xml`

## 生产构建

```powershell
$env:ADDIN_HOST = "https://your-host.example.com/excel-qc"
$env:ADDIN_PROVIDER = "Your Company"
npm run build
```

产物在 `dist/` 目录,把它整个放到 ADDIN_HOST 对应的 https 静态托管即可。
最终用户 sideload `dist/manifest.xml`。

## 架构

```
src/
├── core/         Excel API 封装 + pipeline 编排 + 公共类型
├── checkers/     6 个本地 checker (punctuation/whitespace/tags/numbers/glossary/index)
├── llm/          Anthropic & OpenAI 兼容客户端 + batch + 代理转发
└── taskpane/     React 任务窗格 UI
```
