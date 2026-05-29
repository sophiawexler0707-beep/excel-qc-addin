# 部署指南 (给负责打包/分发的人)

## 一、为什么需要 https 托管?

Office Add-in 的 manifest 里指向的 taskpane.html 必须是 **https** URL。
所以你需要先把构建产物 `dist/` 部署到任意支持 https 的静态托管,然后把 URL 写进 manifest。

## 二、推荐托管方案 (二选一)

### 方案 A: GitHub Pages (免费,公开)

1. 在 GitHub 创建一个仓库,例如 `your-name/excel-qc`
2. 启用 GitHub Pages: Settings → Pages → Source 选 `main` 分支 `/ (root)`
3. Pages URL 会是 `https://your-name.github.io/excel-qc`
4. 本地构建:
   ```powershell
   $env:ADDIN_HOST = "https://your-name.github.io/excel-qc"
   $env:ADDIN_PROVIDER = "Your Name"
   npm run build
   ```
5. 把 `dist/` 里全部文件 (taskpane.html, taskpane.*.js, assets/, manifest.xml) commit 推到仓库根目录
6. 等 ~1 分钟 Pages 生效
7. 验证: 浏览器访问 `https://your-name.github.io/excel-qc/taskpane.html` 应能看到任务窗格 UI

### 方案 B: Cloudflare Pages (免费,可设私有)

1. 登录 https://dash.cloudflare.com → Pages → Create a project → Direct upload
2. 项目名例如 `excel-qc`,创建后获得 URL `https://excel-qc.pages.dev`
3. 本地构建:
   ```powershell
   $env:ADDIN_HOST = "https://excel-qc.pages.dev"
   npm run build
   ```
4. 在 Cloudflare Pages 项目页 Upload assets → 拖入 `dist/` 整个目录里的文件
5. 等部署完成,访问 `https://excel-qc.pages.dev/taskpane.html` 验证

> Cloudflare Pages 可以加 Access 控制只让公司邮箱登录后访问,适合内部分发。

## 三、构建的环境变量

| 变量 | 说明 |
|---|---|
| `ADDIN_HOST` | **必填**。生产构建必须设置。例如 `https://you.github.io/excel-qc` |
| `ADDIN_PROVIDER` | 选填。manifest 里的 ProviderName 字段,显示给用户。默认 "Internal" |

## 四、产物结构

```
dist/
├── taskpane.html              ← 主入口 (HtmlWebpackPlugin 自动注入 js)
├── taskpane.<hash>.js         ← 应用 bundle (含 React)
├── taskpane.<hash>.js.LICENSE.txt
├── assets/
│   ├── icon-16.png
│   ├── icon-32.png
│   └── icon-80.png
└── manifest.xml               ← Office 加载项清单 (sideload 用这个)
```

托管时**全部文件**都要上传到 `ADDIN_HOST` 对应的根目录。

## 五、分发给用户

把 **dist/manifest.xml** 单独发给用户 (邮件附件、企微/钉钉、共享盘均可),配上 [USER.md](./USER.md) 让他们 sideload。
其他文件不用发,他们的 Excel 会从你的 ADDIN_HOST 加载。

## 六、版本升级

修改代码后:

1. 改 `package.json` 的 version
2. 改 `manifest.template.xml` 里的 `<Version>` (例如 `1.0.1.0`)
3. 重新 build + 重新上传 dist
4. 已安装的用户 **下次打开 Excel 自动更新**(因为他们 sideload 的 manifest 指向的是你的 host,host 上的文件已更新)
5. 如果你改了 manifest 结构 (例如新增 AppDomain),需要把新 manifest.xml 也发给用户重新 sideload

## 七、LLM 代理 (可选)

插件本身**不强制需要代理**。用户可以选择:

- 直连 Anthropic 官方 / DeepSeek 等支持 CORS 的服务 → 留空"代理 URL"即可
- 用不支持 CORS 的中转网关 → 用户自己填一个代理 URL (Cloudflare Worker / 公司内网代理等)

如果你想为团队统一提供一个代理:

```js
// 部署到 Cloudflare Worker
export default {
  async fetch(request) {
    if (request.method !== "POST") return new Response("only POST", { status: 405 });
    const { upstream, headers, body } = await request.json();
    const resp = await fetch(upstream, {
      method: "POST",
      headers: headers || {},
      body: typeof body === "string" ? body : JSON.stringify(body)
    });
    return new Response(await resp.text(), {
      status: resp.status,
      headers: {
        "content-type": resp.headers.get("content-type") || "application/json",
        "access-control-allow-origin": "*"
      }
    });
  }
};
```

部署后把 Worker URL 告诉用户填入插件的"代理 URL"字段。
