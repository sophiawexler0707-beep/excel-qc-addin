#!/usr/bin/env node
/**
 * 一键发布到 GitHub Pages
 *   1. 注入 ADDIN_HOST / ADDIN_PROVIDER
 *   2. webpack 生产构建到 dist/
 *   3. 把 dist/ 推到远程 gh-pages 分支
 *
 * 使用前提：当前 git 仓库已设置 origin 指向 github.com 上对应仓库。
 */
const { execSync } = require("child_process");
const path = require("path");

const HOST = "https://sophiawexler0707-beep.github.io/excel-qc-addin";
const PROVIDER = "Hulu";

process.env.ADDIN_HOST = HOST;
process.env.ADDIN_PROVIDER = PROVIDER;

const run = (cmd) => execSync(cmd, { stdio: "inherit", cwd: path.resolve(__dirname, "..") });

console.log(`[deploy] ADDIN_HOST = ${HOST}`);
console.log("[deploy] webpack build...");
run("npm run build");

console.log("[deploy] publishing dist/ -> gh-pages branch...");
run("npx gh-pages -d dist -b gh-pages -m \"deploy: update gh-pages\"");

console.log("\n[deploy] done.");
console.log(`访问 ${HOST}/taskpane.html 验证（首次推送后 GitHub Pages 可能要等 1~2 分钟生效）`);
