import * as React from "react";
import { readSelection, SelectionInfo } from "../core/excel";
import { runPipeline, PipelineProgress, PipelineSummary, SemanticToggles } from "../core/pipeline";
import { CheckerToggles } from "../checkers";
import { testApiKey, TestKeyResult, LlmProvider, LlmConfig } from "../llm/client";

const DEFAULT_TOGGLES: CheckerToggles = {
  punct: true, space: true, tag: true, number: true, glossary: true
};

const DEFAULT_SEMANTIC: SemanticToggles = {
  grammar: false, unnatural: false, numberAiReview: false, suggestion: false
};

interface ProviderPreset {
  label: string;
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  models: string[]; // 下拉建议
}

const PRESETS: ProviderPreset[] = [
  {
    label: "Anthropic 官方", provider: "anthropic",
    baseUrl: "https://api.anthropic.com", model: "claude-sonnet-4-6",
    models: [
      "claude-opus-4-7", "claude-opus-4-6", "claude-opus-4-5",
      "claude-sonnet-4-6", "claude-sonnet-4-5",
      "claude-haiku-4-5-20251001", "claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022"
    ]
  },
  {
    label: "DeepSeek", provider: "openai",
    baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat",
    models: ["deepseek-chat", "deepseek-reasoner", "deepseek-coder"]
  },
  {
    label: "Moonshot/Kimi", provider: "openai",
    baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k",
    models: [
      "moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k",
      "moonshot-v1-auto", "kimi-latest"
    ]
  },
  {
    label: "智谱 GLM", provider: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-plus",
    models: [
      "glm-4-plus", "glm-4-air", "glm-4-airx", "glm-4-flash",
      "glm-4-long", "glm-4v-plus", "glm-zero-preview"
    ]
  },
  {
    label: "OpenAI 官方", provider: "openai",
    baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini",
    models: [
      "gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-4",
      "gpt-3.5-turbo", "o1-preview", "o1-mini"
    ]
  },
  {
    label: "自定义 (OpenAI 兼容)", provider: "openai", baseUrl: "", model: "",
    models: [
      // OpenAI
      "gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-4", "gpt-3.5-turbo",
      // Claude 系列(中转常见命名)
      "claude-opus-4-7", "claude-sonnet-4-6", "claude-3-5-sonnet", "claude-3-5-haiku",
      // DeepSeek
      "deepseek-chat", "deepseek-reasoner", "deepseek-v3", "deepseek-r1",
      // Moonshot
      "moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k", "kimi-latest",
      // 智谱
      "glm-4-plus", "glm-4-air", "glm-4-flash",
      // 阿里通义
      "qwen-plus", "qwen-max", "qwen-turbo", "qwen2.5-72b-instruct", "qwen2.5-coder-32b-instruct",
      // 百川/零一/MiniMax
      "Baichuan4", "yi-large", "abab6.5s-chat",
      // 字节豆包
      "doubao-pro-32k", "doubao-pro-128k", "doubao-lite-32k",
      // 谷歌 Gemini(部分网关支持)
      "gemini-2.0-flash", "gemini-1.5-pro", "gemini-1.5-flash",
      // Meta Llama
      "llama-3.3-70b-instruct", "llama-3.1-405b-instruct",
      // Mistral
      "mistral-large-latest", "mixtral-8x7b-instruct",
      // 本地常见
      "qwen2.5:7b", "llama3.1:8b"
    ]
  },
  {
    label: "自定义 (Anthropic 兼容)", provider: "anthropic", baseUrl: "", model: "",
    models: [
      "claude-opus-4-7", "claude-opus-4-6", "claude-opus-4-5",
      "claude-sonnet-4-6", "claude-sonnet-4-5",
      "claude-haiku-4-5-20251001", "claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022"
    ]
  }
];

const storage = {
  async get(key: string): Promise<string | null> {
    try {
      // @ts-ignore
      if (typeof OfficeRuntime !== "undefined" && OfficeRuntime.storage) {
        // @ts-ignore
        return await OfficeRuntime.storage.getItem(key);
      }
    } catch {}
    return localStorage.getItem(key);
  },
  async set(key: string, val: string): Promise<void> {
    try {
      // @ts-ignore
      if (typeof OfficeRuntime !== "undefined" && OfficeRuntime.storage) {
        // @ts-ignore
        await OfficeRuntime.storage.setItem(key, val);
        return;
      }
    } catch {}
    localStorage.setItem(key, val);
  }
};

export const App: React.FC = () => {
  const [sel, setSel] = React.useState<SelectionInfo | null>(null);
  const [toggles, setToggles] = React.useState<CheckerToggles>(DEFAULT_TOGGLES);
  const [semantic, setSemantic] = React.useState<SemanticToggles>(DEFAULT_SEMANTIC);
  const [glossarySheet, setGlossarySheet] = React.useState("Glossary");

  const [presetIdx, setPresetIdx] = React.useState(0);
  const [provider, setProvider] = React.useState<LlmProvider>(PRESETS[0].provider);
  const [baseUrl, setBaseUrl] = React.useState(PRESETS[0].baseUrl);
  const [model, setModel] = React.useState(PRESETS[0].model);
  const [apiKey, setApiKey] = React.useState("");
  const [showKey, setShowKey] = React.useState(false);
  const [proxyUrl, setProxyUrl] = React.useState("");

  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<TestKeyResult | null>(null);
  const [modelFilter, setModelFilter] = React.useState("");
  const [progress, setProgress] = React.useState<PipelineProgress | null>(null);
  const [summary, setSummary] = React.useState<PipelineSummary | null>(null);
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    (async () => {
      const k = await storage.get("qc.apiKey"); if (k) setApiKey(k);
      const pi = await storage.get("qc.presetIdx");
      if (pi !== null) {
        const idx = parseInt(pi, 10);
        if (!isNaN(idx) && PRESETS[idx]) applyPreset(idx, false);
      }
      const b = await storage.get("qc.baseUrl"); if (b) setBaseUrl(b);
      const m = await storage.get("qc.model"); if (m) setModel(m);
      const p = await storage.get("qc.provider");
      if (p === "anthropic" || p === "openai") setProvider(p);
      const lp = await storage.get("qc.proxyUrl");
      if (lp) setProxyUrl(lp);
      else {
        // 开发环境默认填 dev-server 自带代理,生产环境留空
        if (location.hostname === "localhost") setProxyUrl("https://localhost:3000/llm-proxy");
      }
    })();
  }, []);

  const applyPreset = (idx: number, persist = true) => {
    const p = PRESETS[idx];
    setPresetIdx(idx);
    setProvider(p.provider);
    setBaseUrl(p.baseUrl);
    setModel(p.model);
    if (persist) {
      storage.set("qc.presetIdx", String(idx));
      storage.set("qc.provider", p.provider);
      storage.set("qc.baseUrl", p.baseUrl);
      storage.set("qc.model", p.model);
    }
  };

  const saveKey = (v: string) => { setApiKey(v); storage.set("qc.apiKey", v.trim()); };
  const saveBaseUrl = (v: string) => { setBaseUrl(v); storage.set("qc.baseUrl", v); };
  const saveModel = (v: string) => { setModel(v); storage.set("qc.model", v); };

  const llmConfig = (): LlmConfig => ({ provider, apiKey, model, baseUrl, proxyUrl });

  const saveProxy = (v: string) => {
    setProxyUrl(v);
    storage.set("qc.proxyUrl", v);
  };

  const handleTestKey = async () => {
    setTesting(true); setTestResult(null);
    try { setTestResult(await testApiKey(llmConfig())); }
    finally { setTesting(false); }
  };

  const readSel = async () => {
    setErr("");
    try { setSel(await readSelection()); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };

  const run = async () => {
    setErr(""); setSummary(null); setBusy(true); setProgress(null);
    try {
      const needLlm = semantic.grammar || semantic.unnatural || semantic.numberAiReview || semantic.suggestion;
      const sum = await runPipeline({
        toggles, glossarySheet, semantic,
        llm: needLlm ? llmConfig() : undefined,
        onProgress: setProgress
      });
      setSummary(sum);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = <T extends object>(setter: React.Dispatch<React.SetStateAction<T>>) =>
    (k: keyof T) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setter((t) => ({ ...t, [k]: e.target.checked }) as T);

  const togL = toggle(setToggles);
  const togS = toggle(setSemantic);

  return (
    <div>
      <h2>翻译质检</h2>

      <div className="section">
        <div className="section-title">数据源</div>
        <div className="row">
          <button onClick={readSel} disabled={busy} className="secondary">读取当前选区</button>
          {sel && (
            <span className="muted">
              {sel.sheetName}!{sel.address} · {sel.rowCount}×{sel.columnCount}
            </span>
          )}
        </div>
        <div className="row">
          <span className="label">术语表:</span>
          <input value={glossarySheet} onChange={(e) => setGlossarySheet(e.target.value)} style={{ width: 120 }} />
          <span className="muted">A=中文 B=英文</span>
        </div>
      </div>

      <div className="section">
        <div className="section-title">本地检查 <span className="muted" style={{ fontWeight: "normal" }}>(免费/快)</span></div>
        <div className="check-grid">
          <label><input type="checkbox" checked={toggles.punct} onChange={togL("punct")}/> 半角标点</label>
          <label><input type="checkbox" checked={toggles.space} onChange={togL("space")}/> 多余空格</label>
          <label><input type="checkbox" checked={toggles.tag} onChange={togL("tag")}/> 中英标签/符号匹配 <span className="muted">(含 | / \ * # 等)</span></label>
          <label><input type="checkbox" checked={toggles.number} onChange={togL("number")}/> 数字一致性</label>
          {toggles.number && (
            <div className="indent">
              <label><input type="checkbox" checked={semantic.numberAiReview} onChange={togS("numberAiReview")}/> 用 AI 复核数字翻译合理性</label>
            </div>
          )}
          <label><input type="checkbox" checked={toggles.glossary} onChange={togL("glossary")}/> 术语一致性</label>
        </div>
      </div>

      <div className="section">
        <div className="section-title">语义检查 <span className="muted" style={{ fontWeight: "normal" }}>(走 LLM)</span></div>
        <div className="check-grid">
          <label><input type="checkbox" checked={semantic.grammar} onChange={togS("grammar")}/> 语法/拼写错误</label>
          <label><input type="checkbox" checked={semantic.unnatural} onChange={togS("unnatural")}/> 不自然英文表述 <span className="muted">(蓝色)</span></label>
          <label><input type="checkbox" checked={semantic.suggestion} onChange={togS("suggestion")}/> 生成修正建议</label>
        </div>
      </div>

      <div className="section">
        <details open>
          <summary><span style={{ fontWeight: 600 }}>LLM 设置</span></summary>
          <div className="row">
            <span className="label">服务:</span>
            <select value={presetIdx} onChange={(e) => applyPreset(parseInt(e.target.value, 10))}>
              {PRESETS.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
            </select>
            <span className="muted">协议: {provider}</span>
          </div>
          <div className="row">
            <span className="label">Base URL:</span>
            <input value={baseUrl} onChange={(e) => saveBaseUrl(e.target.value)}
              placeholder={provider === "anthropic" ? "https://api.anthropic.com" : "https://api.xxx.com/v1"}
              style={{ width: 240 }} />
          </div>
          <div className="row">
            <span className="label">Model:</span>
            <input
              value={model}
              onChange={(e) => saveModel(e.target.value)}
              placeholder="手动填入模型名"
              style={{ width: 200 }}
            />
          </div>
          {PRESETS[presetIdx].models.length > 0 && (
            <div style={{ marginLeft: 70, marginTop: 4 }}>
              <div className="row" style={{ marginBottom: 4 }}>
                <input
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  placeholder={`搜索推荐模型 (${PRESETS[presetIdx].models.length} 个)`}
                  style={{ width: 200, padding: "2px 6px", fontSize: 11 }}
                />
                {modelFilter && (
                  <button
                    className="secondary"
                    onClick={() => setModelFilter("")}
                    style={{ padding: "1px 6px", fontSize: 11 }}
                  >清除</button>
                )}
              </div>
              {modelFilter && (() => {
                const matched = PRESETS[presetIdx].models.filter((m) =>
                  m.toLowerCase().includes(modelFilter.toLowerCase())
                );
                if (matched.length === 0) {
                  return <div className="muted" style={{ fontSize: 11 }}>无匹配项</div>;
                }
                return (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                    {matched.map((m) => (
                      <button
                        key={m}
                        className="secondary"
                        onClick={() => { saveModel(m); setModelFilter(""); }}
                        style={{
                          padding: "2px 6px",
                          fontSize: 11,
                          background: m === model ? "var(--primary)" : "#fff",
                          color: m === model ? "#fff" : "#333"
                        }}
                        title={`点击填入 ${m}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
          <div className="row">
            <span className="label">API Key:</span>
            <input type={showKey ? "text" : "password"} value={apiKey}
              onChange={(e) => saveKey(e.target.value)} placeholder="sk-..."
              style={{ width: 180 }} />
            <button className="secondary" onClick={() => setShowKey((s) => !s)} style={{ padding: "3px 8px" }}>
              {showKey ? "隐藏" : "显示"}
            </button>
            <button className="secondary" onClick={handleTestKey} disabled={testing} style={{ padding: "3px 8px" }}>
              {testing ? "测试中..." : "测试"}
            </button>
          </div>
          <div className="row">
            <span className="label">代理 URL:</span>
            <input
              value={proxyUrl}
              onChange={(e) => saveProxy(e.target.value)}
              placeholder="留空 = 直连;有 CORS 问题时填入代理地址"
              style={{ width: 280 }}
            />
          </div>
          <div className="muted" style={{ marginLeft: 70 }}>
            原理: 浏览器 POST 到代理, body={`{upstream,headers,body}`}, 代理转发并返回原响应
          </div>
          {testResult && (
            <div className="row" style={{
              fontSize: 12, padding: 6, borderRadius: 3,
              background: testResult.ok ? "var(--ok-bg)" : "var(--err-bg)",
              color: testResult.ok ? "#185a36" : "#c00",
              display: "block"
            }}>
              <div><b>{testResult.ok ? "✓ Key 有效" : "✗ 失败"}</b> (HTTP {testResult.status})</div>
              <div>Key 预览: <code>{testResult.keyPreview}</code></div>
              <div style={{ wordBreak: "break-all" }}>{testResult.message}</div>
            </div>
          )}
        </details>
      </div>

      <button onClick={run} disabled={busy} className="run-btn">
        {busy ? "运行中..." : "开始质检"}
      </button>

      {progress && (
        <div className="muted" style={{ marginTop: 8, textAlign: "center" }}>
          {progress.stage} {progress.total > 1 ? `${progress.done}/${progress.total}` : ""}
        </div>
      )}

      {err && <div className="section err" style={{ background: "var(--err-bg)" }}>错误: {err}</div>}

      {summary && (
        <div className="section" style={{ background: "var(--ok-bg)", borderColor: "#c3e6cb" }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>✓ 完成</div>
          <div>新表: <span className="value">{summary.qcSheetName}</span></div>
          <div>总行: {summary.rowCount} · 问题行: {summary.issueRowCount} · 术语: {summary.glossaryCount}</div>
          {summary.llmStats && (
            <div className="muted" style={{ marginTop: 4 }}>
              LLM: {summary.llmStats.batches}批 · in={summary.llmStats.inputTokens} out={summary.llmStats.outputTokens}
              {summary.llmStats.errors.length > 0 && (
                <div className="err">LLM 错误: {summary.llmStats.errors.slice(0, 3).join("; ")}</div>
              )}
            </div>
          )}
          <div className="muted" style={{ marginTop: 4 }}>
            上色 {summary.diag.fillApplied}成功/{summary.diag.fillFailed}失败
          </div>
          {summary.diag.firstError && (
            <div className="err muted" style={{ marginTop: 4 }}>首个错误: {summary.diag.firstError}</div>
          )}
          {summary.glossaryCount > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="muted">查看已加载术语 (debug)</summary>
              <pre style={{ fontSize: 11, background: "#fff", padding: 6, marginTop: 4, maxHeight: 160, overflow: "auto", border: "1px solid #ddd", borderRadius: 3 }}>
                {summary.glossaryPreview.join("\n")}
              </pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
};
