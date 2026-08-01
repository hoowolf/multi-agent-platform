"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type {
  AgentDraft,
  AgentRecord,
  ConversationRecord,
  FileRecord,
  MessageRecord,
  SearchSource,
  SkillOption,
} from "@/lib/types";

type View =
  | "home"
  | "create"
  | "result"
  | "chat"
  | "workspace"
  | "agent-settings"
  | "settings";

type Health = {
  model: string;
  deepseekConfigured: boolean;
  anysearchConfigured: boolean;
  dataDir: string;
  demoFallback: boolean;
};

type PublicFile = Omit<FileRecord, "diskPath" | "extractedText">;

const scenarios = [
  ["⌕", "研究与分析", "搜集信息、比较观点、形成洞察"],
  ["✎", "写作与内容", "构思、起草、润色不同类型内容"],
  ["▦", "数据与整理", "理解表格，提炼规律与结论"],
  ["◎", "学习与成长", "讲解知识、制定计划、陪伴练习"],
  ["⌁", "生活与规划", "行程、选择与日常事务安排"],
  ["✦", "其他用途", "从一段描述开始自由创建"],
] as const;

const tones = [
  ["专业清晰", "结论先行，结构严谨"],
  ["友好自然", "像可靠同事一样交流"],
  ["简洁直接", "减少铺垫，快速行动"],
  ["启发引导", "通过提问帮助你思考"],
] as const;

const stepContent = [
  ["01 · 使用场景", "你希望它在哪方面帮助你？", "选择最接近的一项，我们会据此调整智能体的思考方式。"],
  ["02 · 具体任务", "它具体需要为你完成什么？", "像向一位新同事交代工作一样描述，越具体，生成效果越好。"],
  ["03 · 沟通方式", "你希望它怎样与你交流？", "选择称呼与语气。创建完成后仍可随时修改。"],
  ["04 · 可用能力", "它可以使用哪些工具与 Skill？", "联网搜索与 CLI 独立授权；Skill 只展示与当前运行时兼容的项目。"],
  ["05 · 知识文件", "有资料想先交给它吗？", "这一步可以跳过。你之后随时可以在工作空间中添加文件。"],
] as const;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`);
  return payload;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function relativeTime(date: string) {
  const gap = Date.now() - new Date(date).getTime();
  if (gap < 60_000) return "刚刚";
  if (gap < 3_600_000) return `${Math.max(1, Math.floor(gap / 60_000))} 分钟前`;
  if (gap < 86_400_000) return `${Math.floor(gap / 3_600_000)} 小时前`;
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(
    new Date(date),
  );
}

function Avatar({
  src,
  size = 44,
  alt = "",
}: {
  src: string;
  size?: number;
  alt?: string;
}) {
  return (
    <span className="avatar-shell" style={{ width: size, height: size, minWidth: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} />
      ) : (
        <span className="avatar-fallback" style={{ fontSize: Math.round(size * 0.42) }} aria-hidden="true">
          {alt?.trim().slice(0, 1) || "灵"}
        </span>
      )}
    </span>
  );
}

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button type="button" aria-label={label} title={label} className="icon-button" onClick={onClick}>
      {children}
    </button>
  );
}

function SkillPicker({
  skills,
  selected,
  cliEnabled,
  onChange,
}: {
  skills: SkillOption[];
  selected: string[];
  cliEnabled: boolean;
  onChange: (skillIds: string[]) => void;
}) {
  const compatible = skills.filter((skill) => skill.compatible);
  if (!compatible.length) {
    return <div className="skills-empty">没有发现与当前运行时兼容的本机 Skill。</div>;
  }
  return (
    <div className="skill-picker">
      {compatible.map((skill) => {
        const checked = selected.includes(skill.id);
        const disabled = skill.requiresCli && !cliEnabled;
        return (
          <button
            type="button"
            key={skill.id}
            disabled={disabled}
            className={checked ? "selected" : ""}
            onClick={() => onChange(checked ? selected.filter((id) => id !== skill.id) : [...selected, skill.id])}
          >
            <span className="skill-check">{checked ? "✓" : ""}</span>
            <span><strong>{skill.name}</strong><small>{skill.description}</small></span>
            {skill.requiresCli && <em>{disabled ? "需先开启 CLI" : "使用 CLI"}</em>}
          </button>
        );
      })}
    </div>
  );
}

function Sidebar({
  view,
  agents,
  selectedId,
  onNavigate,
  onOpenAgent,
  usedBytes,
}: {
  view: View;
  agents: AgentRecord[];
  selectedId: string | null;
  onNavigate: (view: View) => void;
  onOpenAgent: (id: string) => void;
  usedBytes: number;
}) {
  return (
    <aside className="sidebar">
      <button className="brand brand-button" type="button" onClick={() => onNavigate("home")}>
        <span className="brand-mark">✦</span>
        <span><strong>灵构</strong><small>LINGGOU</small></span>
      </button>
      <button className="primary-button create-agent-button" type="button" onClick={() => onNavigate("create")}>
        <span>＋</span>创建智能体
      </button>
      <nav className="main-nav" aria-label="主要导航">
        {[
          ["home", "⌂", "我的智能体"],
          ["workspace", "◫", "工作空间"],
          ["settings", "⚙", "设置"],
        ].map(([id, icon, label]) => (
          <button
            type="button"
            key={id}
            className={
              view === id ||
              (id === "home" && ["chat", "agent-settings"].includes(view))
                ? "active"
                : ""
            }
            onClick={() => onNavigate(id as View)}
          >
            <span className="nav-icon">{icon}</span>{label}
          </button>
        ))}
      </nav>
      <div className="sidebar-rule" />
      <div className="sidebar-label"><span>最近使用</span></div>
      <div className="recent-agents">
        {agents.slice(0, 4).map((agent) => (
          <button
            type="button"
            key={agent.id}
            className={view === "chat" && selectedId === agent.id ? "selected" : ""}
            onClick={() => onOpenAgent(agent.id)}
          >
            <Avatar src={agent.avatar} size={30} />
            <span><strong>{agent.name}</strong><small>{relativeTime(agent.lastUsedAt)}</small></span>
          </button>
        ))}
      </div>
      <div className="sidebar-bottom">
        <div className="storage-summary">
          <div><span>本地空间</span><strong>{formatBytes(usedBytes)} / 200 MB</strong></div>
          <div className="storage-track">
            <span style={{ width: `${Math.min(100, (usedBytes / (200 * 1024 * 1024)) * 100)}%` }} />
          </div>
        </div>
        <button type="button" className="local-status" onClick={() => onNavigate("settings")}>
          <span className="status-dot" />数据仅保存在本机<span>›</span>
        </button>
      </div>
    </aside>
  );
}

function HomeView({
  agents,
  health,
  loading,
  onCreate,
  onOpenAgent,
}: {
  agents: AgentRecord[];
  health: Health | null;
  loading: boolean;
  onCreate: () => void;
  onOpenAgent: (id: string) => void;
}) {
  return (
    <main className="content home-view">
      <header className="page-header">
        <div>
          <p className="eyebrow">本地优先 · 无需注册</p>
          <h1>今天想创造什么？</h1>
          <p>你的智能体与工作成果，都在这里持续生长。</p>
        </div>
        <label className="search-field">
          <span>⌕</span><input aria-label="搜索智能体" placeholder="搜索智能体" />
        </label>
      </header>
      {!health?.deepseekConfigured && (
        <div className="runtime-banner">
          <span>i</span>
          <p><strong>当前为本地演示模式</strong>在 <code>.env</code> 填入 DeepSeek Key 后会自动启用 {health?.model || "deepseek-v4-flash"}。</p>
        </div>
      )}
      <section className="hero-card">
        <div className="hero-copy">
          <span className="hero-badge">✦ 从一个想法开始</span>
          <h2>描述你的目标，<br />其余交给灵构。</h2>
          <p>五个简单问题，生成一个真正懂你、会使用工具，并能持续沉淀工作成果的智能体。</p>
          <button className="hero-button" type="button" onClick={onCreate}>开始创建 <span>→</span></button>
          <small>平均用时约 3 分钟 · 数据保存在本机</small>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="orbital orbital-one" /><div className="orbital orbital-two" />
          <div className="hero-orb"><span className="hero-orb-core">✦</span></div>
          <div className="floating-chip chip-one"><span>⌕</span> AnySearch</div>
          <div className="floating-chip chip-two"><span>◫</span> 产物沉淀</div>
          <div className="floating-chip chip-three"><span>✓</span> 本地知识</div>
        </div>
      </section>
      <section className="agent-section">
        <div className="section-heading">
          <div><h2>我的智能体</h2><p>{agents.length ? `${agents.length} 个智能体` : "从第一个智能体开始"}</p></div>
        </div>
        {loading ? (
          <div className="empty-state"><div className="spinner" /><p>正在读取本地数据…</p></div>
        ) : agents.length === 0 ? (
          <div className="empty-state">
            <div className="empty-orb">✦</div>
            <h3>创建你的第一个智能体</h3>
            <p>告诉它要解决的问题，灵构会帮你完成余下设置。</p>
            <button className="primary-button" type="button" onClick={onCreate}>＋ 创建智能体</button>
          </div>
        ) : (
          <div className="agent-grid">
            {agents.map((agent, index) => (
              <article className={`agent-card ${index === 0 ? "featured" : ""}`} key={agent.id} onClick={() => onOpenAgent(agent.id)}>
                <div className="agent-card-top"><Avatar src={agent.avatar} size={64} alt={agent.name} /><span className="online-pill"><i /> 本地</span></div>
                <h3>{agent.name}</h3><p>{agent.subtitle}</p>
                <div className="agent-tags">
                  {agent.webEnabled && <span>⌕ 联网搜索</span>}
                  {agent.cliEnabled && <span>⌘ CLI</span>}
                  {agent.skillIds.length > 0 && <span>✦ {agent.skillIds.length} 个 Skill</span>}
                  <span>◫ {agent.artifactCount || 0} 个产物</span>
                </div>
                <footer><span><i className="status-dot" /> {relativeTime(agent.lastUsedAt)}</span><button type="button">继续使用 →</button></footer>
              </article>
            ))}
            <button className="new-agent-card" type="button" onClick={onCreate}>
              <span>＋</span><strong>创建新智能体</strong><small>从五个简单问题开始</small>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

type CreationState = {
  scenario: string;
  task: string;
  userTitle: string;
  tone: string;
  customTone: string;
  webEnabled: boolean;
  cliEnabled: boolean;
  skillIds: string[];
  file: File | null;
};

function CreateView({
  step,
  setStep,
  state,
  setState,
  generating,
  skills,
  onGenerate,
}: {
  step: number;
  setStep: (step: number) => void;
  state: CreationState;
  setState: React.Dispatch<React.SetStateAction<CreationState>>;
  generating: boolean;
  skills: SkillOption[];
  onGenerate: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <main className="content create-view">
      <header className="wizard-header">
        <div><p className="eyebrow">创建智能体</p><h1>把你的想法，变成一位可靠搭档</h1></div>
        <span className="draft-state">✓ 草稿保存在当前页面</span>
      </header>
      <div className="stepper" aria-label="创建进度">
        {stepContent.map((item, index) => (
          <button type="button" key={item[0]} className={index === step ? "current" : index < step ? "done" : ""} onClick={() => index <= step && setStep(index)}>
            <span>{index < step ? "✓" : index + 1}</span><small>{item[0].split("·")[1]}</small>
          </button>
        ))}
        <i style={{ width: `${(step / 4) * 100}%` }} />
      </div>
      <div className="wizard-grid">
        <section className="question-card">
          <p className="question-kicker">{stepContent[step][0]}</p>
          <h2>{stepContent[step][1]}</h2><p className="question-help">{stepContent[step][2]}</p>
          <div className="question-body">
            {step === 0 && (
              <div className="choice-grid">
                {scenarios.map((choice) => (
                  <button type="button" key={choice[1]} className={state.scenario === choice[1] ? "selected" : ""} onClick={() => setState((old) => ({ ...old, scenario: choice[1] }))}>
                    <span>{choice[0]}</span><strong>{choice[1]}</strong><small>{choice[2]}</small><i>{state.scenario === choice[1] ? "✓" : ""}</i>
                  </button>
                ))}
              </div>
            )}
            {step === 1 && (
              <div className="task-question">
                <label><span>任务描述</span>
                  <textarea value={state.task} maxLength={500} onChange={(event) => setState((old) => ({ ...old, task: event.target.value }))} />
                  <small>{state.task.length} / 500</small>
                </label>
                <div className="prompt-tips"><span>建议写清</span><button type="button">输出格式</button><button type="button">信息来源</button><button type="button">判断标准</button></div>
              </div>
            )}
            {step === 2 && (
              <div className="tone-question">
                <label className="field"><span>它应该怎样称呼你？</span><input value={state.userTitle} maxLength={20} onChange={(event) => setState((old) => ({ ...old, userTitle: event.target.value }))} /></label>
                <div className="tone-list"><span>语气风格</span>
                  {tones.map((tone) => (
                    <button type="button" key={tone[0]} className={state.tone === tone[0] ? "selected" : ""} onClick={() => setState((old) => ({ ...old, tone: tone[0] }))}>
                      <span className="radio" /><strong>{tone[0]}</strong><small>{tone[1]}</small>
                    </button>
                  ))}
                </div>
                <label className="field"><span>补充说明（可选）</span><input value={state.customTone} maxLength={300} placeholder="例如：关键数据必须说明来源" onChange={(event) => setState((old) => ({ ...old, customTone: event.target.value }))} /></label>
              </div>
            )}
            {step === 3 && (
              <div className="capabilities-question">
                <div className={`toggle-card ${state.webEnabled ? "enabled" : ""}`}>
                  <span className="capability-icon">⌕</span><div><strong>联网搜索</strong><p>按需调用 AnySearch，并在回答中标注来源。</p></div>
                  <button type="button" className={`switch ${state.webEnabled ? "on" : ""}`} aria-label="切换联网搜索" onClick={() => setState((old) => ({ ...old, webEnabled: !old.webEnabled }))}><span /></button>
                </div>
                <div className={`toggle-card ${state.cliEnabled ? "enabled" : ""}`}>
                  <span className="capability-icon">⌘</span><div><strong>CLI 命令执行</strong><p>在独立工作空间运行命令；高风险操作仍需逐次确认。</p></div>
                  <button type="button" className={`switch ${state.cliEnabled ? "on" : ""}`} aria-label="切换 CLI" onClick={() => setState((old) => {
                    const cliEnabled = !old.cliEnabled;
                    const skillIds = cliEnabled ? old.skillIds : old.skillIds.filter((id) => !skills.find((skill) => skill.id === id)?.requiresCli);
                    return { ...old, cliEnabled, skillIds };
                  })}><span /></button>
                </div>
                <div className="skills-section"><div><strong>Skill</strong><small>选择后会复制到该智能体的独立沙箱，并按任务使用。</small></div><SkillPicker skills={skills} selected={state.skillIds} cliEnabled={state.cliEnabled} onChange={(skillIds) => setState((old) => ({ ...old, skillIds }))} /></div>
                <div className="privacy-note"><span>✓</span><p>只会加载已选择且通过兼容性检查的 Skill；关闭某项能力后，运行时会强制阻止对应工具调用。</p></div>
              </div>
            )}
            {step === 4 && (
              <div className="file-question">
                <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.md,.txt" onChange={(event) => setState((old) => ({ ...old, file: event.target.files?.[0] || null }))} />
                {state.file ? (
                  <div className="uploaded-file">
                    <span className="file-type">{state.file.name.split(".").pop()?.toUpperCase()}</span>
                    <div><strong>{state.file.name}</strong><small>{formatBytes(state.file.size)} · 创建后建立索引</small></div>
                    <button type="button" className="quiet-button" onClick={() => setState((old) => ({ ...old, file: null }))}>移除</button>
                  </div>
                ) : (
                  <button type="button" className="upload-zone" onClick={() => fileRef.current?.click()}>
                    <span className="upload-icon">↑</span><strong>点击选择知识文件</strong><small>支持 PDF、Word、Markdown、TXT · 单个不超过 20 MB</small>
                  </button>
                )}
                <div className="skip-note"><span>稍后也可以添加</span><p>创建完成后，在智能体的“知识库”中随时管理资料。</p></div>
              </div>
            )}
          </div>
          <footer className="wizard-actions">
            <button type="button" className="secondary-button" disabled={step === 0 || generating} onClick={() => setStep(step - 1)}>← 上一步</button>
            {step < 4 ? (
              <button type="button" className="primary-button" disabled={(step === 1 && !state.task.trim()) || (step === 2 && !state.userTitle.trim())} onClick={() => setStep(step + 1)}>继续 →</button>
            ) : (
              <button type="button" className="primary-button generate-button" disabled={generating} onClick={onGenerate}>
                {generating ? <><span className="spinner" /> 正在生成…</> : <>✦ 生成我的智能体</>}
              </button>
            )}
          </footer>
        </section>
        <aside className="live-preview">
          <div className="preview-label"><span>实时预览</span><small>随你的选择更新</small></div>
          <div className="agent-preview-card">
            <div className="preview-glow" /><Avatar src="/avatars/research.png" size={96} />
            <span className="preview-status"><i /> 正在塑造</span>
            <h3>{state.scenario === "研究与分析" ? "你的研究助理" : `你的${state.scenario.replace("与", "")}搭档`}</h3>
            <p>{state.task || "告诉我你希望完成的任务，我会据此形成清晰的角色与工作方式。"}</p>
            <div className="preview-capabilities">{state.webEnabled && <span>⌕ 联网搜索</span>}{state.cliEnabled && <span>⌘ CLI</span>}{state.skillIds.length > 0 && <span>✦ {state.skillIds.length} 个 Skill</span>}<span>◫ 产物归档</span>{state.file && <span>▤ 知识库</span>}</div>
            <div className="preview-message"><Avatar src="/avatars/research.png" size={28} /><span>你好，我们从哪件事开始？</span></div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function GeneratingOverlay() {
  return (
    <div className="generating-overlay" role="status">
      <div className="generating-card">
        <div className="generating-orb"><span>✦</span></div>
        <p className="eyebrow">DeepSeek V4 Flash</p><h2>正在生成你的智能体</h2>
        <p>正在整理目标、角色、开场白与工作方式。</p>
        <div className="generation-steps"><div className="active"><span>✓</span>理解你的目标</div><div className="active"><span>•</span>设计人设与提示词</div><div><span />准备工作空间</div></div>
      </div>
    </div>
  );
}

function ResultView({
  draft,
  saving,
  onConfirm,
  onRegenerate,
}: {
  draft: AgentDraft;
  saving: boolean;
  onConfirm: () => void;
  onRegenerate: () => void;
}) {
  return (
    <main className="content result-view">
      <header className="result-header">
        <span className="success-ring">✓</span><p className="eyebrow">{draft.mode === "live" ? "DeepSeek 生成完成" : "本地演示生成"}</p>
        <h1>认识你的新搭档</h1><p>确认后会创建独立本地工作空间。</p>
      </header>
      <div className="result-grid">
        <section className="result-identity">
          <div className="identity-backdrop"><span className="halo halo-one" /><span className="halo halo-two" /><Avatar src={draft.avatar} size={164} alt={draft.name} /></div>
          <div className="identity-copy"><div><span className="online-pill"><i /> 已准备好</span></div><h2>{draft.name}</h2><p>{draft.subtitle}</p><div className="identity-tags"><span>{draft.tone}</span><span>称呼你为“{draft.userTitle}”</span><span>中文</span></div></div>
        </section>
        <section className="result-details">
          <article><span className="detail-icon">✦</span><div><small>开场白</small><p>{draft.greeting}</p></div></article>
          <article><span className="detail-icon">⌕</span><div><small>可用能力</small><p><strong>{[draft.webEnabled && "联网搜索", draft.cliEnabled && "CLI", draft.skillIds.length > 0 && `${draft.skillIds.length} 个 Skill`].filter(Boolean).join(" · ") || "仅本地知识"}</strong></p></div></article>
          <article><span className="detail-icon">◫</span><div><small>独立工作空间</small><p>知识文件、对话历史与生成产物会自动落盘。</p></div></article>
        </section>
      </div>
      <footer className="result-actions">
        <button type="button" className="secondary-button" disabled={saving} onClick={onRegenerate}>↻ 重新生成</button>
        <button type="button" className="primary-button" disabled={saving} onClick={onConfirm}>{saving ? "正在创建…" : "确认创建并开始对话 →"}</button>
      </footer>
    </main>
  );
}

function normalizeChineseMarkdown(text: string) {
  const normalizeStrong = (value: string) => value.replace(
    /\*\*([^*\n]+?)\*\*/gu,
    (match, content: string, offset: number, source: string) => {
      const before = source[offset - 1] ?? "";
      const after = source[offset + match.length] ?? "";
      const startsWithPunctuation = /^[\p{P}\p{S}]/u.test(content);
      const endsWithPunctuation = /[\p{P}\p{S}]$/u.test(content);
      const needsBoundary =
        (before !== "" && !/\s/u.test(before) && startsWithPunctuation)
        || (after !== "" && !/\s/u.test(after) && endsWithPunctuation);

      // CommonMark can mistake **“中文”**—— for one long emphasis span because
      // both delimiters touch punctuation. Moving the surrounding punctuation
      // outside the markers preserves the visible text and gives the parser
      // unambiguous emphasis boundaries.
      if (!needsBoundary) return match;
      const leading = content.match(/^[\p{P}\p{S}]+/u)?.[0] ?? "";
      const trailing = content.match(/[\p{P}\p{S}]+$/u)?.[0] ?? "";
      const core = content.slice(leading.length, content.length - trailing.length);
      return core ? `${leading}**${core}**${trailing}` : match;
    },
  );
  let fence: { marker: string; length: number } | null = null;

  return text.split("\n").map((line) => {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/u);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = { marker, length: fenceMatch[1].length };
      else if (marker === fence.marker && fenceMatch[1].length >= fence.length) fence = null;
      return line;
    }
    if (fence) return line;

    const codeSpan = /(`+)(.*?)\1/gu;
    let cursor = 0;
    let output = "";
    for (const match of line.matchAll(codeSpan)) {
      const index = match.index ?? cursor;
      output += normalizeStrong(line.slice(cursor, index)) + match[0];
      cursor = index + match[0].length;
    }
    return output + normalizeStrong(line.slice(cursor));
  }).join("\n");
}

function MarkdownText({ text }: { text: string }) {
  return (
    <div className="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">{children}</a>
          ),
        }}
      >
        {normalizeChineseMarkdown(text)}
      </ReactMarkdown>
    </div>
  );
}

function ChatView({
  agent,
  onWorkspace,
  onSettings,
  onFilesChanged,
  onError,
}: {
  agent: AgentRecord;
  onWorkspace: () => void;
  onSettings: () => void;
  onFilesChanged: () => void;
  onError: (message: string) => void;
}) {
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [loadedConversationId, setLoadedConversationId] = useState<string | null>(null);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [partial, setPartial] = useState("");
  const [tool, setTool] = useState<{
    status: string;
    label: string;
    sources?: SearchSource[];
    output?: string;
    runId?: string;
    kind?: "search" | "cli" | "runtime";
  } | null>(null);
  const [approval, setApproval] = useState<{
    id: string;
    command: string;
    reason: string;
    risk: string;
  } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeConversationId) || null,
    [activeConversationId, conversations],
  );

  const loadConversations = useCallback(async (preferredId?: string) => {
    try {
      let payload = await requestJson<{ conversations: ConversationRecord[] }>(
        `/api/agents/${agent.id}/conversations`,
      );
      if (!payload.conversations.length) {
        const created = await requestJson<{ conversation: ConversationRecord }>(
          `/api/agents/${agent.id}/conversations`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: "新对话" }),
          },
        );
        payload = { conversations: [created.conversation] };
      }
      setConversations(payload.conversations);
      setActiveConversationId((current) => {
        const target = preferredId || current;
        return payload.conversations.some((item) => item.id === target)
          ? target
          : payload.conversations[0].id;
      });
    } catch (error) {
      onError(error instanceof Error ? error.message : "读取对话记录失败");
    } finally {
      setLoadingConversations(false);
    }
  }, [agent.id, onError]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadConversations(), 0);
    return () => window.clearTimeout(timer);
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConversationId) return;
    let cancelled = false;
    requestJson<{ messages: MessageRecord[] }>(
      `/api/agents/${agent.id}/messages?conversationId=${encodeURIComponent(activeConversationId)}`,
    )
      .then((payload) => {
        if (!cancelled) {
          setMessages(payload.messages);
          setLoadedConversationId(activeConversationId);
        }
      })
      .catch((error: Error) => onError(error.message));
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, agent.id, onError]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, partial, tool]);

  const createConversation = async () => {
    if (sending) return;
    try {
      const payload = await requestJson<{ conversation: ConversationRecord }>(
        `/api/agents/${agent.id}/conversations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "新对话" }),
        },
      );
      setConversations((old) => [payload.conversation, ...old]);
      setActiveConversationId(payload.conversation.id);
      setLoadedConversationId(payload.conversation.id);
      setMessages([]);
      setPartial("");
      setTool(null);
      setApproval(null);
      setInput("");
    } catch (error) {
      onError(error instanceof Error ? error.message : "新建对话失败");
    }
  };

  const removeConversation = async (conversation: ConversationRecord) => {
    if (sending) return;
    if (!window.confirm(`确认删除对话“${conversation.title}”？删除后无法恢复。`)) return;
    try {
      await requestJson(
        `/api/agents/${agent.id}/conversations/${conversation.id}`,
        { method: "DELETE" },
      );
      const remaining = conversations.filter((item) => item.id !== conversation.id);
      setConversations(remaining);
      if (activeConversationId === conversation.id) {
        if (remaining[0]) {
          setActiveConversationId(remaining[0].id);
          setPartial("");
          setTool(null);
          setApproval(null);
        } else {
          const created = await requestJson<{ conversation: ConversationRecord }>(
            `/api/agents/${agent.id}/conversations`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: "新对话" }),
            },
          );
          setConversations([created.conversation]);
          setActiveConversationId(created.conversation.id);
          setLoadedConversationId(created.conversation.id);
          setMessages([]);
        }
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "删除对话失败");
    }
  };

  const consumeRuntime = async (body: Record<string, unknown>) => {
    if (!activeConversationId) return;
    const response = await fetch(`/api/agents/${agent.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, conversationId: activeConversationId }),
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error || "消息发送失败");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n"); buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as {
            type: string; content?: string; label?: string; status?: string;
            sources?: SearchSource[]; message?: MessageRecord; artifact?: PublicFile; error?: string;
            runId?: string; exitCode?: number | null;
            approval?: { id: string; command: string; reason: string; risk: string };
          };
          if (event.type === "delta" && event.content) {
            assembled += event.content; setPartial(assembled);
          } else if (event.type === "tool") {
            setTool({ status: event.status || "", label: event.label || "", sources: event.sources, kind: "search" });
          } else if (event.type === "cli") {
            setTool((current) => ({
              status: event.status || "running",
              label: event.label || (event.status === "stdout" ? "命令正在输出" : "正在执行 CLI"),
              kind: "cli",
              runId: event.runId || current?.runId,
              output:
                event.content && (event.status === "stdout" || event.status === "stderr")
                  ? `${current?.output || ""}${event.content}`.slice(-12_000)
                  : current?.output,
            }));
          } else if (event.type === "approval_required" && event.approval) {
            setApproval(event.approval);
            setTool(null);
          } else if (event.type === "status") {
            setTool((current) => current || { status: "running", label: event.label || "正在处理", kind: "runtime" });
          } else if (event.type === "done" && event.message) {
            setMessages((old) => [...old, event.message!]); setPartial("");
            setApproval(null);
            if (event.artifact) onFilesChanged();
            void loadConversations(activeConversationId);
          } else if (event.type === "error") {
            throw new Error(event.error || "对话失败");
          }
        }
      }
  };

  const send = async () => {
    const content = input.trim();
    if (
      !content ||
      sending ||
      approval ||
      !activeConversationId ||
      loadedConversationId !== activeConversationId
    ) return;
    const optimistic: MessageRecord = {
      id: crypto.randomUUID(),
      agentId: agent.id,
      conversationId: activeConversationId,
      role: "user",
      content,
      sources: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((old) => [...old, optimistic]);
    setInput(""); setSending(true); setPartial(""); setTool(null);
    try {
      await consumeRuntime({ content });
    } catch (error) {
      setPartial(""); onError(error instanceof Error ? error.message : "对话失败");
    } finally {
      setSending(false);
    }
  };

  const resolveApproval = async (approved: boolean) => {
    if (!approval || sending || !activeConversationId) return;
    const approvalId = approval.id;
    setApproval(null);
    setSending(true);
    setPartial("");
    setTool({
      status: "running",
      label: approved ? "正在恢复已批准的 LangGraph 任务" : "正在取消命令",
      kind: "runtime",
    });
    try {
      await consumeRuntime({ approvalId, approved });
    } catch (error) {
      onError(error instanceof Error ? error.message : "处理审批失败");
    } finally {
      setSending(false);
    }
  };

  const cancelCli = async () => {
    if (!tool?.runId) return;
    try {
      await requestJson(`/api/agents/${agent.id}/cli/runs/${tool.runId}`, { method: "DELETE" });
    } catch (error) {
      onError(error instanceof Error ? error.message : "取消命令失败");
    }
  };

  return (
    <main className="content chat-view">
      <header className="chat-header">
        <div className="chat-agent-title"><Avatar src={agent.avatar} size={42} /><div><h1>{agent.name}</h1><span><i className="status-dot" /> 已就绪 · {agent.webEnabled ? "联网搜索可用" : "仅本地"}</span></div></div>
        <div className="chat-header-actions"><button type="button" className="quiet-button" onClick={onSettings}>⚙ 个性化</button></div>
      </header>
      <div className="chat-layout">
        <section className="conversation">
          <div className="conversation-scroll">
            <div className="day-divider"><span>{activeConversation ? new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(new Date(activeConversation.createdAt)) : "对话"}</span></div>
            <div className="message assistant-message welcome-message">
              <Avatar src={agent.avatar} size={34} /><div className="bubble"><p>{agent.greeting}</p>
                <div className="suggestion-row">
                  <button type="button" onClick={() => setInput("帮我分析一个值得关注的新趋势")}>分析新趋势</button>
                  <button type="button" onClick={() => setInput("根据知识库总结关键结论")}>总结知识库</button>
                  <button type="button" onClick={() => setInput("生成一份工作简报文档")}>生成文档</button>
                </div>
              </div>
            </div>
            {loadedConversationId === activeConversationId && messages.map((message) => (
              <div className={`message ${message.role === "user" ? "user-message" : "assistant-message"}`} key={message.id}>
                {message.role === "assistant" && <Avatar src={agent.avatar} size={34} />}
                <div className="bubble">
                  {message.role === "assistant" ? <MarkdownText text={message.content} /> : <p>{message.content}</p>}
                  {message.sources.length > 0 && <div className="citation-row">{message.sources.slice(0, 4).map((source, index) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{index + 1} · {source.title}</a>)}</div>}
                  {message.artifactId && <button type="button" className="artifact-inline artifact-button" onClick={onWorkspace}><span className="file-type md">MD</span><div><strong>已保存工作产物</strong><small>点击在工作空间查看</small></div><span>查看</span></button>}
                </div>
                {message.role === "user" && <span className="user-avatar">你</span>}
              </div>
            ))}
            {activeConversationId && loadedConversationId !== activeConversationId && (
              <div className="conversation-loading">正在载入对话…</div>
            )}
            {approval && (
              <div className="message assistant-message">
                <Avatar src={agent.avatar} size={34} />
                <div className="bubble approval-card">
                  <div className="approval-heading"><span>⌘</span><div><strong>需要批准 CLI 命令</strong><small>仅批准下面这一条命令</small></div></div>
                  <pre><code>{approval.command}</code></pre>
                  <p>{approval.reason}</p>
                  <div className="approval-meta"><span>风险类型：{approval.risk}</span><span>工作目录：此智能体工作空间</span></div>
                  <div className="approval-actions"><button type="button" className="secondary-button" onClick={() => void resolveApproval(false)}>拒绝</button><button type="button" className="primary-button" onClick={() => void resolveApproval(true)}>批准并运行</button></div>
                </div>
              </div>
            )}
            {sending && (
              <div className="message assistant-message">
                <Avatar src={agent.avatar} size={34} />
                <div className="bubble answer-bubble">
                  {tool && <div className={`tool-call ${tool.status === "error" || tool.status === "failed" ? "tool-error" : ""}`}><span className="tool-icon">{tool.kind === "cli" ? "⌘" : "⌕"}</span><div><strong>{tool.label}</strong><small>{tool.status === "running" || tool.status === "stdout" || tool.status === "stderr" ? "请稍候…" : "过程已记录"}</small>{tool.output && <pre className="cli-output"><code>{tool.output}</code></pre>}</div>{tool.kind === "cli" && tool.runId && ["running", "stdout", "stderr"].includes(tool.status) && <button type="button" className="cli-cancel" onClick={() => void cancelCli()}>取消</button>}</div>}
                  {partial ? <MarkdownText text={partial} /> : <div className="typing-bubble"><span /><span /><span /></div>}
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <div className="composer-wrap">
            <div className="composer">
              <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder="继续提问，或让智能体在工作空间运行命令…" aria-label="发送消息" disabled={Boolean(approval)} />
              <div className="composer-toolbar"><div><div className={`tool-status ${agent.webEnabled ? "active" : ""}`} aria-label={agent.webEnabled ? "联网搜索已开启" : "联网搜索已关闭"}><span>⌕</span><span>{agent.webEnabled ? "联网搜索" : "联网已关闭"}</span></div><div className="tool-status active" aria-label="LangGraph CLI 已启用"><span>⌘</span><span>CLI 工作区</span></div></div><div><span>{approval ? "请先处理命令审批" : "Enter 发送"}</span><button type="button" className="send-button" aria-label="发送" onClick={() => void send()} disabled={!input.trim() || sending || Boolean(approval) || !activeConversationId || loadedConversationId !== activeConversationId}>↑</button></div></div>
            </div><small>灵构可能会犯错，请核对重要信息与引用来源。</small>
          </div>
        </section>
        <aside className="workspace-inspector conversation-inspector">
          <header><div><span>历史对话</span><small>{conversations.length} 个对话</small></div><IconButton label="新建对话" onClick={() => void createConversation()}>＋</IconButton></header>
          <div className="conversation-history-list">
            {loadingConversations && <p className="conversation-empty">正在读取对话记录…</p>}
            {!loadingConversations && conversations.map((conversation) => (
              <div className={`conversation-history-item ${activeConversationId === conversation.id ? "active" : ""}`} key={conversation.id}>
                <button type="button" className="conversation-history-main" disabled={sending} onClick={() => { setActiveConversationId(conversation.id); setPartial(""); setTool(null); }}>
                  <strong>{conversation.title}</strong>
                  <span>{conversation.preview}</span>
                  <small>{relativeTime(conversation.updatedAt)} · {conversation.messageCount} 条消息</small>
                </button>
                <button type="button" className="conversation-delete" aria-label={`删除对话 ${conversation.title}`} title="删除对话" disabled={sending} onClick={() => void removeConversation(conversation)}>×</button>
              </div>
            ))}
          </div>
          <footer><button type="button" className="secondary-button" onClick={onWorkspace}>打开工作空间</button></footer>
        </aside>
      </div>
    </main>
  );
}

function WorkspaceView({
  agent,
  version,
  onError,
  onChanged,
}: {
  agent: AgentRecord | null;
  version: number;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const [files, setFiles] = useState<PublicFile[]>([]);
  const [usedBytes, setUsedBytes] = useState(0);
  const [selected, setSelected] = useState<PublicFile | null>(null);
  const [preview, setPreview] = useState("");
  const [tab, setTab] = useState<"all" | "knowledge" | "artifacts" | "config">("all");
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    if (!agent) return;
    try {
      const payload = await requestJson<{ files: PublicFile[]; usedBytes: number }>(`/api/agents/${agent.id}/files`);
      setFiles(payload.files); setUsedBytes(payload.usedBytes);
      if (!selected && payload.files[0]) setSelected(payload.files[0]);
    } catch (error) { onError(error instanceof Error ? error.message : "读取文件失败"); }
  };
  useEffect(() => {
    if (!agent) return;
    let cancelled = false;
    requestJson<{ files: PublicFile[]; usedBytes: number }>(
      `/api/agents/${agent.id}/files`,
    )
      .then((payload) => {
        if (cancelled) return;
        setFiles(payload.files);
        setUsedBytes(payload.usedBytes);
        setSelected((current) => current || payload.files[0] || null);
      })
      .catch((error: Error) => onError(error.message));
    return () => {
      cancelled = true;
    };
  }, [agent, version, onError]);
  useEffect(() => {
    if (!agent || !selected) return;
    requestJson<{ file: { preview: string } }>(`/api/agents/${agent.id}/files/${selected.id}`)
      .then((payload) => setPreview(payload.file.preview))
      .catch((error: Error) => onError(error.message));
  }, [agent, selected, onError]);

  const filtered = useMemo(() => files.filter((file) => tab === "all" || file.area === tab), [files, tab]);
  const upload = async (file: File) => {
    if (!agent) return;
    setUploading(true);
    try {
      const form = new FormData(); form.append("file", file);
      const payload = await requestJson<{ file: PublicFile }>(`/api/agents/${agent.id}/files`, { method: "POST", body: form });
      setSelected(payload.file); await load(); onChanged();
    } catch (error) { onError(error instanceof Error ? error.message : "上传失败"); }
    finally { setUploading(false); }
  };
  const remove = async (file: PublicFile) => {
    if (!agent || !window.confirm(`确认删除“${file.name}”？此操作无法撤销。`)) return;
    try {
      await requestJson(`/api/agents/${agent.id}/files/${file.id}`, { method: "DELETE" });
      setSelected(null); await load(); onChanged();
    } catch (error) { onError(error instanceof Error ? error.message : "删除失败"); }
  };

  if (!agent) return <main className="content workspace-view"><div className="empty-state"><h2>还没有工作空间</h2><p>先创建或选择一个智能体。</p></div></main>;
  return (
    <main className="content workspace-view">
      <header className="page-header workspace-page-header">
        <div><p className="eyebrow">{agent.name}</p><h1>工作空间</h1><p>知识、产物与配置，按照使用过程持续沉淀。</p></div>
        <div className="header-actions">
          <input ref={inputRef} hidden type="file" accept=".pdf,.docx,.md,.txt" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ""; }} />
          <button type="button" className="primary-button" disabled={uploading} onClick={() => inputRef.current?.click()}>{uploading ? "正在解析并建立索引…" : "↑ 上传知识文件"}</button>
        </div>
      </header>
      <div className="workspace-summary">
        <div><span className="summary-icon blue">▤</span><p><small>知识库</small><strong>{files.filter((file) => file.area === "knowledge").length} 个文件</strong></p></div>
        <div><span className="summary-icon purple">◫</span><p><small>产物</small><strong>{files.filter((file) => file.area === "artifacts").length} 个文件</strong></p></div>
        <div><span className="summary-icon green">✓</span><p><small>本地同步</small><strong>已持久化</strong></p></div>
        <button type="button"><span><strong>{formatBytes(usedBytes)}</strong> / 200 MB</span><div className="storage-track"><i style={{ width: `${Math.min(100, usedBytes / (2 * 1024 * 1024))}%` }} /></div><small>当前智能体</small></button>
      </div>
      <div className="workspace-main">
        <section className="file-browser">
          <nav className="workspace-tabs">
            {[
              ["all", "全部文件", files.length],
              ["knowledge", "知识库", files.filter((file) => file.area === "knowledge").length],
              ["artifacts", "产物", files.filter((file) => file.area === "artifacts").length],
              ["config", "配置", 1],
            ].map(([id, label, count]) => <button type="button" key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id as typeof tab)}>{label} <span>{count}</span></button>)}
          </nav>
          {tab === "config" ? (
            <div className="config-readonly"><div className="readonly-banner"><span>⌾</span>配置为只读视图，请前往“个性化设置”修改。</div><dl>
              <div><dt>智能体名称</dt><dd>{agent.name}</dd></div><div><dt>语气风格</dt><dd>{agent.tone}</dd></div>
              <div><dt>默认工具</dt><dd><span className="tool-pills">{agent.webEnabled && <span className="tool-pill">⌕ AnySearch</span>}{agent.cliEnabled && <span className="tool-pill">⌘ CLI</span>}{agent.skillIds.length > 0 && <span className="tool-pill">✦ {agent.skillIds.length} 个 Skill</span>}{!agent.webEnabled && !agent.cliEnabled && !agent.skillIds.length && "未启用"}</span></dd></div><div><dt>系统角色</dt><dd>{agent.systemPrompt}</dd></div>
            </dl></div>
          ) : files.length === 0 ? (
            <div className="empty-state compact-empty"><h3>这个工作空间还是空的</h3><p>上传知识文件，或在对话中要求智能体生成文档。</p></div>
          ) : (
            <><div className="file-table-head"><span>名称</span><span>分区</span><span>大小</span><span>更新时间</span><span /></div>
            <div className="file-table">{filtered.map((file) => (
              <button type="button" key={file.id} className={selected?.id === file.id ? "selected" : ""} onClick={() => setSelected(file)}>
                <span className={`file-type ${file.name.split(".").pop()?.toLowerCase()}`}>{file.name.split(".").pop()?.toUpperCase().slice(0, 4)}</span>
                <span className="file-name"><strong>{file.name}</strong><small>{file.area === "knowledge" ? "已建立本地向量索引" : "对话生成产物"}</small></span>
                <span><i className={file.area === "knowledge" ? "area-blue" : "area-purple"} />{file.area === "knowledge" ? "知识库" : "产物"}</span>
                <span>{formatBytes(file.size)}</span><span>{relativeTime(file.updatedAt)}</span>
                <span className="row-actions"><i onClick={(event) => { event.stopPropagation(); window.location.href = `/api/agents/${agent.id}/files/${file.id}?download=1`; }}>↓</i><i onClick={(event) => { event.stopPropagation(); void remove(file); }}>⌫</i></span>
              </button>
            ))}</div></>
          )}
        </section>
        {tab !== "config" && selected && (
          <aside className="file-preview">
            <header><div><small>文本预览</small><strong>{selected.name}</strong></div><IconButton label="关闭预览" onClick={() => setSelected(null)}>×</IconButton></header>
            <article className="document-preview preview-plain"><MarkdownText text={preview || "正在读取预览…"} /></article>
            <footer><a className="secondary-button download-link" href={`/api/agents/${agent.id}/files/${selected.id}?download=1`}>↓ 下载</a></footer>
          </aside>
        )}
      </div>
    </main>
  );
}

function AgentSettingsView({
  agent,
  skills,
  onSaved,
  onDeleted,
  onBack,
  onError,
}: {
  agent: AgentRecord;
  skills: SkillOption[];
  onSaved: (agent: AgentRecord) => void;
  onDeleted: (agentId: string) => void;
  onBack: () => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(agent.name);
  const [avatar, setAvatar] = useState(agent.avatar);
  const [tone, setTone] = useState(agent.tone);
  const [customTone, setCustomTone] = useState(agent.customTone);
  const [webEnabled, setWebEnabled] = useState(agent.webEnabled);
  const [cliEnabled, setCliEnabled] = useState(agent.cliEnabled);
  const [skillIds, setSkillIds] = useState(agent.skillIds);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const uploadAvatar = (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return onError("头像不能超过 2 MB");
    const reader = new FileReader(); reader.onload = () => setAvatar(String(reader.result)); reader.readAsDataURL(file);
  };
  const save = async () => {
    setSaving(true);
    try {
      const payload = await requestJson<{ agent: AgentRecord }>(`/api/agents/${agent.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, avatar, tone, customTone, webEnabled, cliEnabled, skillIds }) });
      onSaved(payload.agent);
    } catch (error) { onError(error instanceof Error ? error.message : "保存失败"); }
    finally { setSaving(false); }
  };
  const removeAgent = async () => {
    if (!window.confirm(`删除“${agent.name}”会永久移除全部对话、文件、Skill 快照和沙箱数据。是否继续？`)) return;
    const confirmation = window.prompt(`这是不可恢复操作。请输入智能体名称“${agent.name}”确认删除：`);
    if (confirmation !== agent.name) {
      if (confirmation !== null) onError("名称不匹配，已取消删除");
      return;
    }
    setDeleting(true);
    try {
      await requestJson(`/api/agents/${agent.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      });
      onDeleted(agent.id);
    } catch (error) {
      onError(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };
  return (
    <main className="content settings-view">
      <header className="settings-header"><div><button type="button" onClick={onBack}>← 返回对话</button><p className="eyebrow">{agent.name}</p><h1>个性化设置</h1><p>修改会立即应用到下一轮对话。</p></div><button type="button" className="primary-button" disabled={saving} onClick={() => void save()}>{saving ? "保存中…" : "保存修改"}</button></header>
      <div className="settings-grid">
        <section className="settings-form">
          <article className="settings-card"><header><span>01</span><div><h2>名称与形象</h2><p>让它更容易被识别和记住。</p></div></header>
            <div className="avatar-editor"><Avatar src={avatar} size={104} /><div><label className="secondary-button upload-label">上传头像<input hidden type="file" accept="image/png,image/jpeg" onChange={(event) => uploadAvatar(event.target.files?.[0])} /></label><small>PNG 或 JPG，不超过 2 MB</small></div></div>
            <label className="field"><span>智能体名称</span><input value={name} maxLength={20} onChange={(event) => setName(event.target.value)} /><small>{name.length} / 20</small></label>
            <div className="avatar-options"><span>预设形象</span><div>{["research", "writing", "travel", "analytics", "learning", "projects"].map((item) => <button type="button" key={item} className={avatar === `/avatars/${item}.png` ? "selected" : ""} onClick={() => setAvatar(`/avatars/${item}.png`)}><Avatar src={`/avatars/${item}.png`} size={52} /></button>)}</div></div>
          </article>
          <article className="settings-card"><header><span>02</span><div><h2>沟通方式</h2><p>决定回答的节奏、语气与表达习惯。</p></div></header>
            <div className="tone-pills">{tones.map((item) => <button type="button" key={item[0]} className={tone === item[0] ? "selected" : ""} onClick={() => setTone(item[0])}>{tone === item[0] && "✓ "}{item[0]}</button>)}</div>
            <label className="field"><span>自定义说明</span><textarea value={customTone} maxLength={300} onChange={(event) => setCustomTone(event.target.value)} /><small>{customTone.length} / 300</small></label>
          </article>
          <article className="settings-card"><header><span>03</span><div><h2>可用能力</h2><p>控制何时可以使用外部信息。</p></div></header>
            <div className="capability-setting"><span className="summary-icon blue">⌕</span><div><strong>AnySearch 联网搜索</strong><p>由 DeepSeek 决定是否需要调用，并展示来源。</p></div><button type="button" className={`switch ${webEnabled ? "on" : ""}`} onClick={() => setWebEnabled(!webEnabled)}><span /></button></div>
            <div className="capability-setting"><span className="summary-icon blue">⌘</span><div><strong>CLI 命令执行</strong><p>仅在独立工作空间执行；危险操作仍需逐次批准。</p></div><button type="button" className={`switch ${cliEnabled ? "on" : ""}`} onClick={() => {
              const next = !cliEnabled;
              setCliEnabled(next);
              if (!next) setSkillIds((current) => current.filter((id) => !skills.find((skill) => skill.id === id)?.requiresCli));
            }}><span /></button></div>
            <div className="settings-skills"><strong>已授权 Skill</strong><p>修改会重新复制 Skill 快照，并从下一轮对话开始生效。</p><SkillPicker skills={skills} selected={skillIds} cliEnabled={cliEnabled} onChange={setSkillIds} /></div>
          </article>
          <article className="settings-card danger-zone"><header><span>04</span><div><h2>删除智能体</h2><p>永久删除全部对话、文件、运行记录、Skill 快照与独立沙箱。</p></div></header>
            <button type="button" className="danger-button" disabled={deleting} onClick={() => void removeAgent()}>{deleting ? "正在停止任务并删除…" : "删除这个智能体"}</button>
          </article>
        </section>
        <aside className="settings-preview"><p>效果预览</p><div className="settings-preview-card"><Avatar src={avatar} size={88} /><h3>{name}</h3><span>{tone}</span><div className="preview-chat"><p>帮我快速开始这项工作。</p><div><Avatar src={avatar} size={28} /><span><strong>先说结论：</strong>{customTone || "我会先确认目标，再给出清晰的行动建议。"}</span></div></div></div></aside>
      </div>
    </main>
  );
}

function GlobalSettingsView({
  health,
  onHealth,
  onError,
}: {
  health: Health | null;
  onHealth: (health: Health) => void;
  onError: (message: string) => void;
}) {
  const [dataDir, setDataDir] = useState("");
  const [moving, setMoving] = useState(false);
  const shownDataDir = dataDir || health?.dataDir || "";
  const move = async () => {
    setMoving(true);
    try {
      const payload = await requestJson<{ dataDir: string }>("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataDir: shownDataDir }) });
      const next = await requestJson<Health>("/api/health"); onHealth(next);
      setDataDir(payload.dataDir);
    } catch (error) { onError(error instanceof Error ? error.message : "迁移失败"); }
    finally { setMoving(false); }
  };
  return (
    <main className="content global-settings-view">
      <header className="page-header"><div><p className="eyebrow">偏好与数据</p><h1>设置</h1><p>管理本地工作目录与外部服务状态。</p></div></header>
      <div className="global-settings-layout"><nav><button type="button" className="active">◫ 本地数据</button><button type="button">ⓘ 运行状态</button></nav><section>
        <article className="global-settings-card"><header><div><h2>本地工作目录</h2><p>所有智能体、对话、索引与文件产物都保存在这里。</p></div><span className="local-badge"><i /> 仅本机</span></header>
          <div className="path-field"><span>◫</span><input value={shownDataDir} aria-label="本地数据目录" onChange={(event) => setDataDir(event.target.value)} /><button type="button" onClick={() => requestJson("/api/settings/open", { method: "POST" }).catch((error: Error) => onError(error.message))}>打开目录</button></div>
          <button type="button" className="secondary-button" disabled={moving || shownDataDir === health?.dataDir} onClick={() => void move()}>{moving ? "正在迁移…" : "迁移到新位置"}</button>
          <div className="info-banner"><span>i</span><p>目标目录必须为空。迁移会关闭数据库、移动现有数据并在新位置重新打开。</p></div>
        </article>
        <article className="global-settings-card"><header><div><h2>外部服务</h2><p>密钥只从本机环境变量读取，前端不会保存或展示。</p></div></header>
          <div className="service-status"><div><span className={health?.deepseekConfigured ? "status-dot" : "status-dot offline"} /><strong>DeepSeek V4 Flash</strong><small>{health?.deepseekConfigured ? "已配置" : "未配置 · 使用本地演示降级"}</small></div><div><span className={health?.anysearchConfigured ? "status-dot" : "status-dot offline"} /><strong>AnySearch</strong><small>{health?.anysearchConfigured ? "已配置" : "未配置 · 可使用匿名限额"}</small></div></div>
        </article>
        <article className="privacy-card"><span className="privacy-shield">✓</span><div><h3>你的数据属于你</h3><p>灵构不会创建云端账号。只有对话所需的指令、相关知识片段与搜索查询会发送给对应服务。</p></div></article>
      </section></div>
    </main>
  );
}

export function LinggouApp() {
  const [view, setView] = useState<View>("home");
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  const [toast, setToast] = useState("");
  const [fileVersion, setFileVersion] = useState(0);
  const [creation, setCreation] = useState<CreationState>({
    scenario: "研究与分析",
    task: "持续关注我指定的行业，检索最新政策、市场数据和重点企业动态，交叉验证信息，并整理成结构清晰、注明来源的研究简报。",
    userTitle: "你",
    tone: "专业清晰",
    customTone: "结论先行，关键数据必须说明来源。",
    webEnabled: true,
    cliEnabled: false,
    skillIds: [],
    file: null,
  });

  const loadAgents = async () => {
    const payload = await requestJson<{ agents: AgentRecord[] }>("/api/agents");
    setAgents(payload.agents);
    setSelectedId((current) => current || payload.agents[0]?.id || null);
  };
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      requestJson<{ agents: AgentRecord[] }>("/api/agents"),
      requestJson<Health>("/api/health"),
      requestJson<{ skills: SkillOption[] }>("/api/skills"),
    ])
      .then(([agentPayload, healthPayload, skillPayload]) => {
        if (cancelled) return;
        setAgents(agentPayload.agents);
        setSelectedId(agentPayload.agents[0]?.id || null);
        setHealth(healthPayload);
        setSkills(skillPayload.skills);
      })
      .catch((error: Error) => setToast(error.message))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const selected = agents.find((agent) => agent.id === selectedId) || null;
  const navigate = (next: View) => {
    if ((next === "chat" || next === "agent-settings") && !selectedId) return setToast("请先创建或选择智能体");
    setView(next); if (next === "create") { setStep(0); setDraft(null); }
  };
  const openAgent = (id: string) => { setSelectedId(id); setView("chat"); };
  const generate = async () => {
    setCreating(true);
    try {
      const payload = await requestJson<{ draft: AgentDraft }>("/api/agents/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: creation.scenario, task: creation.task, userTitle: creation.userTitle, tone: creation.tone, customTone: creation.customTone, webEnabled: creation.webEnabled, cliEnabled: creation.cliEnabled, skillIds: creation.skillIds }),
      });
      setDraft(payload.draft); setView("result");
      if (payload.draft.mode === "demo") setToast("未配置 DeepSeek，已使用本地演示生成");
    } catch (error) { setToast(error instanceof Error ? error.message : "生成失败"); }
    finally { setCreating(false); }
  };
  const confirm = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const payload = await requestJson<{ agent: AgentRecord }>("/api/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      if (creation.file) {
        try {
          const form = new FormData(); form.append("file", creation.file);
          await requestJson(`/api/agents/${payload.agent.id}/files`, { method: "POST", body: form });
        } catch (error) {
          setToast(
            `智能体已创建，但初始文件处理失败：${
              error instanceof Error ? error.message : "未知错误"
            }`,
          );
        }
      }
      await loadAgents(); setSelectedId(payload.agent.id); setView("chat"); setFileVersion((value) => value + 1);
    } catch (error) { setToast(error instanceof Error ? error.message : "创建失败"); }
    finally { setSaving(false); }
  };
  const updateSelected = (agent: AgentRecord) => {
    setAgents((old) => old.map((item) => item.id === agent.id ? agent : item));
    setToast("修改已保存并立即生效"); setView("chat");
  };
  const removeSelected = (agentId: string) => {
    const remaining = agents.filter((agent) => agent.id !== agentId);
    setAgents(remaining);
    setSelectedId(remaining[0]?.id || null);
    setView("home");
    setToast("智能体及其独立沙箱已永久删除");
  };
  const usedBytes = 0;
  return (
    <div className="app-shell">
      <Sidebar view={view} agents={agents} selectedId={selectedId} onNavigate={navigate} onOpenAgent={openAgent} usedBytes={usedBytes} />
      <div className="app-main">
        {view === "home" && <HomeView agents={agents} health={health} loading={loading} onCreate={() => navigate("create")} onOpenAgent={openAgent} />}
        {view === "create" && <CreateView step={step} setStep={setStep} state={creation} setState={setCreation} generating={creating} skills={skills} onGenerate={() => void generate()} />}
        {view === "result" && draft && <ResultView draft={draft} saving={saving} onConfirm={() => void confirm()} onRegenerate={() => void generate()} />}
        {view === "chat" && selected && <ChatView key={selected.id} agent={selected} onWorkspace={() => setView("workspace")} onSettings={() => setView("agent-settings")} onFilesChanged={() => { setFileVersion((value) => value + 1); void loadAgents(); }} onError={setToast} />}
        {view === "workspace" && <WorkspaceView agent={selected} version={fileVersion} onError={setToast} onChanged={() => { setFileVersion((value) => value + 1); void loadAgents(); }} />}
        {view === "agent-settings" && selected && <AgentSettingsView agent={selected} skills={skills} onSaved={updateSelected} onDeleted={removeSelected} onBack={() => setView("chat")} onError={setToast} />}
        {view === "settings" && <GlobalSettingsView health={health} onHealth={setHealth} onError={setToast} />}
      </div>
      {creating && <GeneratingOverlay />}
      {toast && <div className="toast"><span>!</span>{toast}</div>}
    </div>
  );
}
