const path = require("path");
const fs = require("fs");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const CopyWebpackPlugin = require("copy-webpack-plugin");
const devCerts = require("office-addin-dev-certs");

module.exports = async (env, options) => {
  const dev = options.mode !== "production";
  const host = (process.env.ADDIN_HOST || (dev ? "https://localhost:3000" : "")).replace(/\/+$/, "");
  const provider = process.env.ADDIN_PROVIDER || "Internal";

  if (!dev && !host) {
    throw new Error("生产构建必须设置环境变量 ADDIN_HOST,例如: $env:ADDIN_HOST='https://you.github.io/excel-qc'");
  }

  const httpsOptions = dev ? await devCerts.getHttpsServerOptions() : null;

  // 渲染 manifest: 用 dev 时用 manifest.xml(已有localhost值); prod 用模板替换
  const manifestSource = dev ? "manifest.xml" : "manifest.template.xml";
  const manifestOut = path.resolve(__dirname, "dist/manifest.xml");

  return {
    devtool: dev ? "source-map" : false,
    entry: {
      taskpane: "./src/taskpane/index.tsx"
    },
    output: {
      filename: "[name].[contenthash:8].js",
      path: path.resolve(__dirname, "dist"),
      clean: true
    },
    resolve: {
      extensions: [".ts", ".tsx", ".js"]
    },
    module: {
      rules: [
        { test: /\.tsx?$/, loader: "ts-loader", exclude: /node_modules/ }
      ]
    },
    plugins: [
      new HtmlWebpackPlugin({
        filename: "taskpane.html",
        template: "./src/taskpane/taskpane.html",
        chunks: ["taskpane"]
      }),
      new CopyWebpackPlugin({
        patterns: [
          { from: "assets", to: "assets" },
          {
            from: manifestSource,
            to: "manifest.xml",
            transform(content) {
              return content
                .toString("utf8")
                .replace(/__HOST__/g, host)
                .replace(/__PROVIDER__/g, provider);
            }
          }
        ]
      }),
      {
        // 构建完成后打印部署提示
        apply(compiler) {
          compiler.hooks.afterEmit.tap("PrintDeployHint", () => {
            if (!dev) {
              console.log("\n===== 生产构建完成 =====");
              console.log(`ADDIN_HOST = ${host}`);
              console.log(`产物目录: ${path.resolve(__dirname, "dist")}`);
              console.log("把整个 dist/ 上传到上述 HOST 对应的 https 静态托管即可。");
              console.log("manifest.xml 单独发给最终用户,他们 sideload 该文件。\n");
            }
          });
        }
      }
    ],
    devServer: {
      port: 3000,
      hot: true,
      server: { type: "https", options: httpsOptions },
      headers: { "Access-Control-Allow-Origin": "*" },
      setupMiddlewares: (middlewares, devServer) => {
        console.log("[webpack.config] setupMiddlewares CALLED ✓");

        middlewares.unshift(function llmProxy(req, res, next) {
          const p = (req.url || "").split("?")[0];
          if (p !== "/llm-proxy") return next();

          if (req.method === "GET") {
            res.statusCode = 200;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ ok: true, hint: "POST with {upstream,headers,body}" }));
            return;
          }
          if (req.method !== "POST") {
            res.statusCode = 405;
            res.end("method not allowed");
            return;
          }

          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", async () => {
            try {
              const raw = Buffer.concat(chunks).toString("utf8");
              const payload = JSON.parse(raw);
              const { upstream, headers, body } = payload;
              if (!upstream) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: "missing upstream" }));
                return;
              }
              console.log(`[llm-proxy] -> ${upstream}`);
              const r = await fetch(upstream, {
                method: "POST",
                headers: headers || {},
                body: typeof body === "string" ? body : JSON.stringify(body)
              });
              const text = await r.text();
              res.statusCode = r.status;
              const ct = r.headers.get("content-type");
              if (ct) res.setHeader("content-type", ct);
              console.log(`[llm-proxy] <- ${r.status} ${text.length}B`);
              res.end(text);
            } catch (e) {
              console.error("[llm-proxy] error:", e);
              if (!res.headersSent) {
                res.statusCode = 502;
                res.setHeader("content-type", "application/json");
                res.end(JSON.stringify({ error: String((e && e.message) || e) }));
              }
            }
          });
          req.on("error", (e) => {
            console.error("[llm-proxy] req error:", e);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.end(String(e));
            }
          });
        });

        console.log("[webpack.config] llm-proxy middleware registered ✓");
        return middlewares;
      }
    }
  };
};
