"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type View =
  | "home"
  | "create"
  | "result"
  | "chat"
  | "workspace"
  | "agent-settings"
  | "settings";

type Agent = {
  id: string;
  name: string;
  subtitle: string;
  avatar: string;
  color: string;
  lastUsed: string;
  artifacts: number;
};

type FileItem = {
  name: string;
  type: "PDF" | "DOCX" | "MD" | "XLSX";
  area: "知识库" | "产物";
  size: string;
  updated: string;
};

const agents: Agent[] = [
  {
    id: "research",
    name: "行业研究助理",
    subtitle: "搜集信息、交叉验证，并沉淀为结构化研究简报",
    avatar: "/avatars/research.png",
    color: "#4f7df3",
    lastUsed: "刚刚",
    artifacts: 12,
  },
  {
    id: "writing",
    name: "写作搭档",
    subtitle: "把零散想法整理成清晰、有说服力的表达",
    avatar: "/avatars/writing.png",
    color: "#8d68c9",
    lastUsed: "昨天",
    artifacts: 8,
  },
  {
    id: "travel",
    name: "旅行规划师",
    subtitle: "按照时间、预算和偏好规划每一天",
    avatar: "/avatars/travel.png",
    color: "#5eaa92",
    lastUsed: "7 月 28 日",
    artifacts: 4,
  },
];

const baseFiles: FileItem[] = [
  {
    name: "低空经济行业研究简报.md",
    type: "MD",
    area: "产物",
    size: "148 KB",
    updated: "今天 16:42",
  },
  {
    name: "重点企业对比表.xlsx",
    type: "XLSX",
    area: "产物",
    size: "86 KB",
    updated: "今天 16:40",
  },
  {
    name: "2026低空经济政策汇编.pdf",
    type: "PDF",
    area: "知识库",
    size: "3.8 MB",
    updated: "今天 15:18",
  },
  {
    name: "研究口径与指标说明.docx",
    type: "DOCX",
    area: "知识库",
    size: "624 KB",
    updated: "7 月 30 日",
  },
];

const navItems: { id: View; icon: string; label: string }[] = [
  { id: "home", icon: "⌂", label: "我的智能体" },
  { id: "workspace", icon: "◫", label: "工作空间" },
  { id: "settings", icon: "⚙", label: "设置" },
];

function IconButton({
  label,
  children,
  onClick,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`icon-button ${className}`}
      onClick={onClick}
    >
      {children}
    </button>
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
    <span
      className="avatar-shell"
      style={{ width: size, height: size, minWidth: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
    </span>
  );
}

function Sidebar({
  view,
  onNavigate,
}: {
  view: View;
  onNavigate: (next: View) => void;
}) {
  return (
    <aside className="sidebar">
      <div className="brand" onClick={() => onNavigate("home")}>
        <span className="brand-mark" aria-hidden="true">
          ✦
        </span>
        <span>
          <strong>灵构</strong>
          <small>LINGGOU</small>
        </span>
      </div>

      <button
        className="primary-button create-agent-button"
        type="button"
        onClick={() => onNavigate("create")}
      >
        <span aria-hidden="true">＋</span>
        创建智能体
      </button>

      <nav className="main-nav" aria-label="主要导航">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={
              view === item.id ||
              (view === "chat" && item.id === "home") ||
              (view === "agent-settings" && item.id === "home")
                ? "active"
                : ""
            }
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-icon" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="sidebar-rule" />
      <div className="sidebar-label">
        <span>最近使用</span>
        <button type="button" aria-label="更多智能体">
          •••
        </button>
      </div>
      <div className="recent-agents">
        {agents.map((agent, index) => (
          <button
            type="button"
            key={agent.id}
            className={view === "chat" && index === 0 ? "selected" : ""}
            onClick={() => onNavigate("chat")}
          >
            <Avatar src={agent.avatar} size={30} alt="" />
            <span>
              <strong>{agent.name}</strong>
              <small>{agent.lastUsed}</small>
            </span>
          </button>
        ))}
      </div>

      <div className="sidebar-bottom">
        <div className="storage-summary">
          <div>
            <span>本地空间</span>
            <strong>12.4 MB / 200 MB</strong>
          </div>
          <div className="storage-track">
            <span style={{ width: "16%" }} />
          </div>
        </div>
        <button
          type="button"
          className="local-status"
          onClick={() => onNavigate("settings")}
        >
          <span className="status-dot" />
          数据仅保存在本机
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </aside>
  );
}

function HomeView({
  onCreate,
  onOpenAgent,
  onShowEmpty,
  empty,
}: {
  onCreate: () => void;
  onOpenAgent: () => void;
  onShowEmpty: () => void;
  empty: boolean;
}) {
  return (
    <main className="content home-view">
      <header className="page-header">
        <div>
          <p className="eyebrow">7 月 31 日 · 星期五</p>
          <h1>下午好，今天想创造什么？</h1>
          <p>你的智能体与工作成果，都在这里持续生长。</p>
        </div>
        <div className="header-actions">
          <label className="search-field">
            <span aria-hidden="true">⌕</span>
            <input aria-label="搜索智能体" placeholder="搜索智能体" />
            <kbd>⌘ K</kbd>
          </label>
          <IconButton label="通知">
            <span aria-hidden="true">○</span>
          </IconButton>
        </div>
      </header>

      <section className="hero-card">
        <div className="hero-copy">
          <span className="hero-badge">✦ 从一个想法开始</span>
          <h2>描述你的目标，<br />其余交给灵构。</h2>
          <p>
            五个简单问题，生成一个真正懂你、会使用工具，
            并能持续沉淀工作成果的智能体。
          </p>
          <button className="hero-button" type="button" onClick={onCreate}>
            开始创建
            <span aria-hidden="true">→</span>
          </button>
          <small>平均用时约 3 分钟 · 无需注册</small>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="orbital orbital-one" />
          <div className="orbital orbital-two" />
          <div className="hero-orb">
            <span className="hero-orb-core">✦</span>
          </div>
          <div className="floating-chip chip-one">
            <span>⌕</span> 联网检索
          </div>
          <div className="floating-chip chip-two">
            <span>◫</span> 产物沉淀
          </div>
          <div className="floating-chip chip-three">
            <span>✓</span> 自动整理
          </div>
        </div>
      </section>

      <section className="agent-section">
        <div className="section-heading">
          <div>
            <h2>我的智能体</h2>
            <p>{empty ? "从第一个智能体开始" : "3 个智能体正在为你工作"}</p>
          </div>
          <div className="section-tools">
            <button type="button" className="quiet-button" onClick={onShowEmpty}>
              {empty ? "恢复示例" : "查看空状态"}
            </button>
            <button type="button" className="quiet-button">
              最近使用⌄
            </button>
          </div>
        </div>

        {empty ? (
          <div className="empty-state">
            <div className="empty-orb">✦</div>
            <h3>创建你的第一个智能体</h3>
            <p>告诉它要解决的问题，灵构会帮你完成余下设置。</p>
            <button className="primary-button" type="button" onClick={onCreate}>
              ＋ 创建智能体
            </button>
          </div>
        ) : (
          <div className="agent-grid">
            {agents.map((agent, index) => (
              <article
                className={`agent-card ${index === 0 ? "featured" : ""}`}
                key={agent.id}
                onClick={onOpenAgent}
              >
                <div className="agent-card-top">
                  <Avatar src={agent.avatar} size={64} alt={agent.name} />
                  <IconButton label="更多操作">•••</IconButton>
                </div>
                <h3>{agent.name}</h3>
                <p>{agent.subtitle}</p>
                <div className="agent-tags">
                  {index === 0 && <span>⌕ 联网搜索</span>}
                  <span>◫ {agent.artifacts} 个产物</span>
                </div>
                <footer>
                  <span>
                    <i className="status-dot" /> {agent.lastUsed}
                  </span>
                  <button type="button" onClick={onOpenAgent}>
                    继续使用 <span>→</span>
                  </button>
                </footer>
              </article>
            ))}
            <button className="new-agent-card" type="button" onClick={onCreate}>
              <span>＋</span>
              <strong>创建新智能体</strong>
              <small>从五个简单问题开始</small>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

const stepContent = [
  {
    kicker: "01 · 使用场景",
    title: "你希望它在哪方面帮助你？",
    help: "选择最接近的一项，我们会据此调整智能体的思考方式。",
  },
  {
    kicker: "02 · 具体任务",
    title: "它具体需要为你完成什么？",
    help: "像向一位新同事交代工作一样描述，越具体，生成效果越好。",
  },
  {
    kicker: "03 · 沟通方式",
    title: "你希望它怎样与你交流？",
    help: "选择称呼与语气。创建完成后仍可随时修改。",
  },
  {
    kicker: "04 · 联网能力",
    title: "需要它查找最新信息吗？",
    help: "联网搜索适合研究、资讯与旅行规划，使用时会清晰展示来源。",
  },
  {
    kicker: "05 · 知识文件",
    title: "有资料想先交给它吗？",
    help: "这一步可以跳过。你之后随时可以在工作空间中添加文件。",
  },
];

function CreateView({
  step,
  setStep,
  onGenerate,
  generating,
}: {
  step: number;
  setStep: (step: number) => void;
  onGenerate: () => void;
  generating: boolean;
}) {
  const [uploaded, setUploaded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const beginUpload = () => {
    setUploading(true);
    window.setTimeout(() => {
      setUploading(false);
      setUploaded(true);
    }, 850);
  };

  return (
    <main className="content create-view">
      <header className="wizard-header">
        <div>
          <p className="eyebrow">创建智能体</p>
          <h1>把你的想法，变成一位可靠搭档</h1>
        </div>
        <span className="draft-state">✓ 草稿已保存</span>
      </header>

      <div className="stepper" aria-label="创建进度">
        {stepContent.map((item, index) => (
          <button
            type="button"
            key={item.kicker}
            className={index === step ? "current" : index < step ? "done" : ""}
            onClick={() => index <= step && setStep(index)}
          >
            <span>{index < step ? "✓" : index + 1}</span>
            <small>{item.kicker.split("·")[1]}</small>
          </button>
        ))}
        <i style={{ width: `${(step / 4) * 100}%` }} />
      </div>

      <div className="wizard-grid">
        <section className="question-card">
          <p className="question-kicker">{stepContent[step].kicker}</p>
          <h2>{stepContent[step].title}</h2>
          <p className="question-help">{stepContent[step].help}</p>

          <div className="question-body">
            {step === 0 && (
              <div className="choice-grid">
                {[
                  ["⌕", "研究与分析", "搜集信息、比较观点、形成洞察"],
                  ["✎", "写作与内容", "构思、起草、润色不同类型内容"],
                  ["▦", "数据与整理", "理解表格，提炼规律与结论"],
                  ["◎", "学习与成长", "讲解知识、制定计划、陪伴练习"],
                  ["⌁", "生活与规划", "行程、选择与日常事务安排"],
                  ["✦", "其他用途", "从一段描述开始自由创建"],
                ].map((choice, index) => (
                  <button
                    type="button"
                    key={choice[1]}
                    className={index === 0 ? "selected" : ""}
                  >
                    <span>{choice[0]}</span>
                    <strong>{choice[1]}</strong>
                    <small>{choice[2]}</small>
                    <i>{index === 0 ? "✓" : ""}</i>
                  </button>
                ))}
              </div>
            )}

            {step === 1 && (
              <div className="task-question">
                <label>
                  <span>任务描述</span>
                  <textarea
                    defaultValue="持续关注我指定的行业，检索最新政策、市场数据和重点企业动态，交叉验证信息，并整理成结构清晰、注明来源的研究简报。"
                  />
                  <small>74 / 500</small>
                </label>
                <div className="prompt-tips">
                  <span>可以补充</span>
                  <button type="button">＋ 输出格式</button>
                  <button type="button">＋ 信息来源</button>
                  <button type="button">＋ 判断标准</button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="tone-question">
                <label className="field">
                  <span>它应该怎样称呼你？</span>
                  <input defaultValue="你" />
                </label>
                <div className="tone-list">
                  <span>语气风格</span>
                  {[
                    ["专业清晰", "结论先行，结构严谨", true],
                    ["友好自然", "像可靠同事一样交流", false],
                    ["简洁直接", "减少铺垫，快速行动", false],
                    ["启发引导", "通过提问帮助你思考", false],
                  ].map((tone) => (
                    <button
                      type="button"
                      key={tone[0] as string}
                      className={tone[2] ? "selected" : ""}
                    >
                      <span className="radio" />
                      <strong>{tone[0]}</strong>
                      <small>{tone[1]}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="network-question">
                <div className="network-illustration">
                  <div className="network-globe">⌕</div>
                  <span className="network-ring" />
                </div>
                <div className="toggle-card enabled">
                  <div>
                    <strong>启用联网搜索</strong>
                    <p>需要最新信息时，智能体会主动搜索并标注来源。</p>
                  </div>
                  <button type="button" className="switch on" aria-label="联网搜索已开启">
                    <span />
                  </button>
                </div>
                <div className="privacy-note">
                  <span>✓</span>
                  <p>
                    只有当前任务需要时才会联网。你的本地文件不会被公开，
                    每次搜索过程都会在对话中清晰可见。
                  </p>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="file-question">
                {uploaded ? (
                  <div className="uploaded-file">
                    <span className="file-type pdf">PDF</span>
                    <div>
                      <strong>2026低空经济政策汇编.pdf</strong>
                      <small>3.8 MB · 已准备好</small>
                    </div>
                    <span className="success-check">✓</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`upload-zone ${uploading ? "uploading" : ""}`}
                    onClick={beginUpload}
                  >
                    <span className="upload-icon">{uploading ? "···" : "↑"}</span>
                    <strong>{uploading ? "正在读取文件…" : "拖入文件，或点击选择"}</strong>
                    <small>支持 PDF、Word、Markdown、TXT · 单个不超过 20 MB</small>
                    {uploading && <i><b /></i>}
                  </button>
                )}
                <div className="skip-note">
                  <span>稍后也可以添加</span>
                  <p>创建完成后，在智能体的“知识库”中随时管理资料。</p>
                </div>
              </div>
            )}
          </div>

          <footer className="wizard-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => setStep(Math.max(0, step - 1))}
              disabled={step === 0 || generating}
            >
              ← 上一步
            </button>
            {step < 4 ? (
              <button
                type="button"
                className="primary-button"
                onClick={() => setStep(step + 1)}
              >
                继续 <span>→</span>
              </button>
            ) : (
              <button
                type="button"
                className="primary-button generate-button"
                onClick={onGenerate}
                disabled={generating}
              >
                {generating ? (
                  <>
                    <span className="spinner" /> 正在生成…
                  </>
                ) : (
                  <>✦ 生成我的智能体</>
                )}
              </button>
            )}
          </footer>
        </section>

        <aside className="live-preview">
          <div className="preview-label">
            <span>实时预览</span>
            <small>随你的选择更新</small>
          </div>
          <div className="agent-preview-card">
            <div className="preview-glow" />
            <Avatar src="/avatars/research.png" size={96} alt="" />
            <span className="preview-status"><i /> 正在塑造</span>
            <h3>{step === 0 ? "你的研究助理" : "行业研究助理"}</h3>
            <p>
              {step < 2
                ? "擅长搜集、验证与整理信息，帮助你形成清晰可靠的判断。"
                : "我会先给出结论，再用数据与来源解释判断，帮你高效完成行业研究。"}
            </p>
            <div className="preview-capabilities">
              <span>⌕ 联网搜索</span>
              <span>◫ 产物归档</span>
              {step === 4 && <span>▤ 知识库</span>}
            </div>
            <div className="preview-message">
              <Avatar src="/avatars/research.png" size={28} alt="" />
              <span>你好，今天想研究哪个行业？</span>
            </div>
          </div>
          <p className="preview-footnote">
            头像、名称和语气在创建后仍可随时调整。
          </p>
        </aside>
      </div>
    </main>
  );
}

function GeneratingOverlay() {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setPhase((v) => Math.min(2, v + 1)), 520);
    return () => window.clearInterval(timer);
  }, []);
  const steps = ["理解你的目标", "设计人设与工作方式", "准备开场与工具"];
  return (
    <div className="generating-overlay" role="status">
      <div className="generating-card">
        <div className="generating-orb">
          <span>✦</span>
        </div>
        <p className="eyebrow">灵构正在工作</p>
        <h2>正在生成你的智能体</h2>
        <p>我们正在把你的选择整理成一位清晰、可靠的搭档。</p>
        <div className="generation-steps">
          {steps.map((item, index) => (
            <div key={item} className={index <= phase ? "active" : ""}>
              <span>{index < phase ? "✓" : index === phase ? "•" : ""}</span>
              {item}
            </div>
          ))}
        </div>
        <small>通常只需几秒，请不要关闭页面</small>
      </div>
    </div>
  );
}

function ResultView({
  onConfirm,
  onRegenerate,
  onEdit,
}: {
  onConfirm: () => void;
  onRegenerate: () => void;
  onEdit: () => void;
}) {
  return (
    <main className="content result-view">
      <header className="result-header">
        <span className="success-ring">✓</span>
        <p className="eyebrow">创建完成</p>
        <h1>认识你的新搭档</h1>
        <p>它已经了解目标、沟通方式与可用能力。</p>
      </header>

      <div className="result-grid">
        <section className="result-identity">
          <div className="identity-backdrop">
            <span className="halo halo-one" />
            <span className="halo halo-two" />
            <Avatar src="/avatars/research.png" size={164} alt="行业研究助理" />
          </div>
          <div className="identity-copy">
            <div>
              <span className="online-pill"><i /> 已准备好</span>
              <button type="button" className="quiet-button" onClick={onEdit}>
                ✎ 微调
              </button>
            </div>
            <h2>行业研究助理</h2>
            <p>
              一位结论先行、注重证据的研究搭档。会主动检索最新信息，
              交叉验证关键数据，并将成果沉淀为结构化文档。
            </p>
            <div className="identity-tags">
              <span>专业清晰</span>
              <span>称呼你为“你”</span>
              <span>中文</span>
            </div>
          </div>
        </section>

        <section className="result-details">
          <article>
            <span className="detail-icon">✦</span>
            <div>
              <small>开场白</small>
              <p>
                你好，我是你的行业研究助理。告诉我想了解的行业、时间范围，
                或直接把手头资料交给我，我们从关键问题开始。
              </p>
            </div>
          </article>
          <article>
            <span className="detail-icon">⌕</span>
            <div>
              <small>可用能力</small>
              <p><strong>联网搜索</strong> · 按需启用，并在回答中标注来源</p>
            </div>
          </article>
          <article>
            <span className="detail-icon">◫</span>
            <div>
              <small>独立工作空间</small>
              <p>知识文件、对话产物与配置将自动整理在本地目录中。</p>
            </div>
          </article>
          <article className="knowledge-ready">
            <span className="file-type pdf">PDF</span>
            <div>
              <small>初始知识文件</small>
              <p><strong>2026低空经济政策汇编.pdf</strong></p>
            </div>
            <span className="success-check">✓</span>
          </article>
        </section>
      </div>

      <footer className="result-actions">
        <button type="button" className="secondary-button" onClick={onRegenerate}>
          ↻ 重新生成
        </button>
        <button type="button" className="primary-button" onClick={onConfirm}>
          开始第一次对话 <span>→</span>
        </button>
      </footer>
    </main>
  );
}

type Message = {
  role: "user" | "assistant";
  text: string;
};

function ChatView({
  onWorkspace,
  onSettings,
  onToast,
}: {
  onWorkspace: () => void;
  onSettings: () => void;
  onToast: (text: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const send = () => {
    if (!input.trim() || sending) return;
    setMessages((old) => [...old, { role: "user", text: input.trim() }]);
    setInput("");
    setSending(true);
    window.setTimeout(() => {
      setSending(false);
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          text: "我会先确认研究边界，再检索最新政策与市场数据。初步建议从政策驱动、产业链结构和商业化进展三个维度展开。",
        },
      ]);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }, 1100);
  };

  return (
    <main className="content chat-view">
      <header className="chat-header">
        <div className="chat-agent-title">
          <Avatar src="/avatars/research.png" size={42} alt="" />
          <div>
            <h1>行业研究助理</h1>
            <span><i className="status-dot" /> 已就绪 · 联网搜索可用</span>
          </div>
        </div>
        <div className="chat-header-actions">
          <button type="button" className="quiet-button" onClick={onSettings}>
            ⚙ 个性化
          </button>
          <IconButton label="更多">•••</IconButton>
        </div>
      </header>

      <div className="chat-layout">
        <section className="conversation">
          <div className="conversation-scroll">
            <div className="day-divider"><span>今天</span></div>
            <div className="message assistant-message welcome-message">
              <Avatar src="/avatars/research.png" size={34} alt="" />
              <div className="bubble">
                <p>
                  你好，我是你的行业研究助理。告诉我想了解的行业、时间范围，
                  或直接把手头资料交给我，我们从关键问题开始。
                </p>
                <div className="suggestion-row">
                  <button type="button" onClick={() => setInput("分析 2026 年低空经济的政策与市场机会")}>
                    分析一个新兴行业
                  </button>
                  <button type="button" onClick={() => setInput("对比三家重点企业的竞争优势")}>
                    对比重点企业
                  </button>
                  <button type="button" onClick={() => setInput("根据知识库生成一份研究框架")}>
                    从知识库开始
                  </button>
                </div>
              </div>
            </div>

            <div className="message user-message">
              <div className="bubble">
                <p>
                  请帮我分析 2026 年中国低空经济的政策与市场机会，
                  重点关注商业化进展和产业链上的关键企业。
                </p>
              </div>
              <span className="user-avatar">你</span>
            </div>

            <div className="message assistant-message">
              <Avatar src="/avatars/research.png" size={34} alt="" />
              <div className="bubble answer-bubble">
                <div className="tool-call">
                  <span className="tool-icon">⌕</span>
                  <div>
                    <strong>已完成联网检索</strong>
                    <small>查阅 12 个来源 · 4.2 秒</small>
                  </div>
                  <button type="button">查看过程⌄</button>
                </div>
                <p>
                  <strong>核心判断：</strong>2026 年低空经济将从“政策试点”进入
                  “区域性商业化验证”阶段，基础设施与运营服务的确定性高于整机制造。
                </p>
                <h4>值得关注的三个信号</h4>
                <ol>
                  <li><strong>政策从许可走向规则细化。</strong> 多地正在补齐航路、起降点与安全责任体系。</li>
                  <li><strong>订单结构开始变化。</strong> 政府示范项目之外，物流、巡检和文旅场景出现持续性需求。</li>
                  <li><strong>产业链价值向运营侧迁移。</strong> 空域服务、起降设施和维保体系将先形成稳定收入。</li>
                </ol>
                <div className="citation-row">
                  <button type="button">1 · 民航局</button>
                  <button type="button">2 · 工信部</button>
                  <button type="button">+10 个来源</button>
                </div>
                <div className="artifact-inline">
                  <span className="file-type md">MD</span>
                  <div>
                    <strong>低空经济行业研究简报.md</strong>
                    <small>已自动保存到工作空间 · 148 KB</small>
                  </div>
                  <button type="button" onClick={onWorkspace}>查看</button>
                </div>
                <div className="message-actions">
                  <button type="button" onClick={() => onToast("已复制到剪贴板")}>▣</button>
                  <button type="button">↻</button>
                  <button type="button">♡</button>
                  <span>16:42</span>
                </div>
              </div>
            </div>

            {messages.map((message, index) => (
              <div
                className={`message ${message.role === "user" ? "user-message" : "assistant-message"}`}
                key={`${message.role}-${index}`}
              >
                {message.role === "assistant" && (
                  <Avatar src="/avatars/research.png" size={34} alt="" />
                )}
                <div className="bubble"><p>{message.text}</p></div>
                {message.role === "user" && <span className="user-avatar">你</span>}
              </div>
            ))}

            {sending && (
              <div className="message assistant-message">
                <Avatar src="/avatars/research.png" size={34} alt="" />
                <div className="bubble typing-bubble">
                  <span /><span /><span />
                  <small>正在思考并搜索相关信息…</small>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="composer-wrap">
            <div className="composer">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                placeholder="继续提问，或描述你想生成的文件…"
                aria-label="发送消息"
              />
              <div className="composer-toolbar">
                <div>
                  <button type="button" aria-label="添加文件">＋</button>
                  <button type="button" className="tool-toggle active">
                    <span>⌕</span> 联网搜索
                  </button>
                </div>
                <div>
                  <span>Enter 发送</span>
                  <button
                    type="button"
                    className="send-button"
                    aria-label="发送"
                    onClick={send}
                    disabled={!input.trim() || sending}
                  >
                    ↑
                  </button>
                </div>
              </div>
            </div>
            <small>灵构可能会犯错，请核对重要信息与引用来源。</small>
          </div>
        </section>

        <aside className="workspace-inspector">
          <header>
            <div>
              <span>工作空间</span>
              <small>自动保存于本机</small>
            </div>
            <IconButton label="展开工作空间" onClick={onWorkspace}>↗</IconButton>
          </header>
          <div className="inspector-tabs">
            <button type="button" className="active">最新</button>
            <button type="button">知识库 <span>2</span></button>
            <button type="button">产物 <span>12</span></button>
          </div>
          <div className="inspector-body">
            <div className="inspector-section-title">
              <span>今天生成</span>
              <button type="button" onClick={onWorkspace}>查看全部</button>
            </div>
            <button type="button" className="file-card selected" onClick={onWorkspace}>
              <span className="file-type md">MD</span>
              <div>
                <strong>低空经济行业研究简报</strong>
                <small>148 KB · 16:42</small>
              </div>
              <span>›</span>
            </button>
            <button type="button" className="file-card" onClick={onWorkspace}>
              <span className="file-type xlsx">XLS</span>
              <div>
                <strong>重点企业对比表</strong>
                <small>86 KB · 16:40</small>
              </div>
              <span>›</span>
            </button>
            <div className="inspector-section-title">
              <span>正在使用的知识</span>
            </div>
            <button type="button" className="knowledge-card" onClick={onWorkspace}>
              <span className="file-type pdf">PDF</span>
              <div>
                <strong>2026低空经济政策汇编</strong>
                <small>在本次回答中引用 4 次</small>
              </div>
            </button>
          </div>
          <footer>
            <div className="quota-copy">
              <span>12.4 MB / 200 MB</span>
              <small>当前智能体</small>
            </div>
            <div className="storage-track"><span style={{ width: "16%" }} /></div>
            <button type="button" className="secondary-button" onClick={onWorkspace}>
              打开完整工作空间
            </button>
          </footer>
        </aside>
      </div>
    </main>
  );
}

function WorkspaceView({
  files,
  setFiles,
  onDelete,
  onCapacity,
  onToast,
}: {
  files: FileItem[];
  setFiles: React.Dispatch<React.SetStateAction<FileItem[]>>;
  onDelete: (file: FileItem) => void;
  onCapacity: () => void;
  onToast: (text: string) => void;
}) {
  const [tab, setTab] = useState<"all" | "knowledge" | "artifacts" | "config">("all");
  const [selected, setSelected] = useState<FileItem>(files[0]);
  const [uploading, setUploading] = useState(false);

  const filtered = useMemo(() => {
    if (tab === "knowledge") return files.filter((file) => file.area === "知识库");
    if (tab === "artifacts") return files.filter((file) => file.area === "产物");
    return files;
  }, [files, tab]);

  const upload = () => {
    if (files.some((file) => file.name === "市场规模测算说明.pdf")) {
      onCapacity();
      return;
    }
    setUploading(true);
    window.setTimeout(() => {
      const file: FileItem = {
        name: "市场规模测算说明.pdf",
        type: "PDF",
        area: "知识库",
        size: "2.1 MB",
        updated: "刚刚",
      };
      setFiles((old) => [...old, file]);
      setSelected(file);
      setUploading(false);
      onToast("文件已加入知识库");
    }, 900);
  };

  return (
    <main className="content workspace-view">
      <header className="page-header workspace-page-header">
        <div>
          <p className="eyebrow">行业研究助理</p>
          <h1>工作空间</h1>
          <p>知识、产物与配置，按照使用过程持续沉淀。</p>
        </div>
        <div className="header-actions">
          <label className="search-field workspace-search">
            <span>⌕</span>
            <input placeholder="搜索文件" aria-label="搜索文件" />
          </label>
          <button
            type="button"
            className="primary-button"
            onClick={upload}
            disabled={uploading}
          >
            {uploading ? <><span className="spinner" /> 正在上传</> : "↑ 上传文件"}
          </button>
        </div>
      </header>

      <div className="workspace-summary">
        <div>
          <span className="summary-icon blue">▤</span>
          <p><small>知识库</small><strong>2 个文件</strong></p>
        </div>
        <div>
          <span className="summary-icon purple">◫</span>
          <p><small>产物</small><strong>12 个文件</strong></p>
        </div>
        <div>
          <span className="summary-icon green">✓</span>
          <p><small>本地同步</small><strong>刚刚更新</strong></p>
        </div>
        <button type="button" onClick={onCapacity}>
          <span><strong>12.4 MB</strong> / 200 MB</span>
          <div className="storage-track"><i style={{ width: "16%" }} /></div>
          <small>管理存储空间 →</small>
        </button>
      </div>

      <div className="workspace-main">
        <section className="file-browser">
          <nav className="workspace-tabs">
            {[
              ["all", "全部文件", files.length],
              ["knowledge", "知识库", files.filter((f) => f.area === "知识库").length],
              ["artifacts", "产物", files.filter((f) => f.area === "产物").length],
              ["config", "配置", 1],
            ].map((item) => (
              <button
                type="button"
                key={item[0]}
                className={tab === item[0] ? "active" : ""}
                onClick={() => setTab(item[0] as typeof tab)}
              >
                {item[1]} <span>{item[2]}</span>
              </button>
            ))}
          </nav>

          {tab === "config" ? (
            <div className="config-readonly">
              <div className="readonly-banner"><span>⌾</span> 配置为只读视图，请前往“个性化设置”修改。</div>
              <dl>
                <div><dt>智能体名称</dt><dd>行业研究助理</dd></div>
                <div><dt>语气风格</dt><dd>专业清晰 · 结论先行</dd></div>
                <div><dt>默认工具</dt><dd><span className="tool-pill">⌕ 联网搜索</span></dd></div>
                <div><dt>系统角色</dt><dd>严谨的行业研究助理，重视信息来源、交叉验证与结构化输出。</dd></div>
              </dl>
            </div>
          ) : (
            <>
              <div className="file-table-head">
                <span>名称</span><span>分区</span><span>大小</span><span>更新时间</span><span />
              </div>
              <div className="file-table">
                {filtered.map((file) => (
                  <button
                    type="button"
                    key={file.name}
                    className={selected?.name === file.name ? "selected" : ""}
                    onClick={() => setSelected(file)}
                  >
                    <span className={`file-type ${file.type.toLowerCase()}`}>
                      {file.type === "XLSX" ? "XLS" : file.type}
                    </span>
                    <span className="file-name">
                      <strong>{file.name}</strong>
                      <small>{file.type === "PDF" ? "已建立索引，可用于对话" : "本地文件"}</small>
                    </span>
                    <span><i className={file.area === "知识库" ? "area-blue" : "area-purple"} />{file.area}</span>
                    <span>{file.size}</span>
                    <span>{file.updated}</span>
                    <span className="row-actions">
                      <i onClick={(event) => { event.stopPropagation(); onToast("已开始下载"); }}>↓</i>
                      <i onClick={(event) => { event.stopPropagation(); onDelete(file); }}>⌫</i>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        {tab !== "config" && selected && (
          <aside className="file-preview">
            <header>
              <div>
                <small>文件预览</small>
                <strong>{selected.name}</strong>
              </div>
              <IconButton label="关闭预览">×</IconButton>
            </header>
            {selected.type === "XLSX" ? (
              <div className="sheet-preview">
                <div className="sheet-toolbar"><span>重点企业</span><span>市场</span><span>能力</span></div>
                <table>
                  <thead><tr><th>企业</th><th>核心环节</th><th>进展</th></tr></thead>
                  <tbody>
                    <tr><td>云翼科技</td><td>整机</td><td><b>试运营</b></td></tr>
                    <tr><td>空域智联</td><td>运营平台</td><td><b>已落地</b></td></tr>
                    <tr><td>航点基建</td><td>起降设施</td><td><b>建设中</b></td></tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <article className="document-preview">
                <div className="doc-title">
                  <span>行业研究</span>
                  <h2>中国低空经济：<br />从政策试点走向商业验证</h2>
                  <p>更新于 2026 年 7 月 31 日</p>
                </div>
                <h3>执行摘要</h3>
                <p>
                  2026 年，低空经济正进入区域性商业化验证阶段。
                  基础设施、运营服务与安全保障环节呈现更高确定性。
                </p>
                <div className="preview-highlight">
                  <strong>关键判断</strong>
                  <span>运营侧收入将早于大规模整机销售形成稳定现金流。</span>
                </div>
                <h3>一、政策环境</h3>
                <div className="text-lines"><span /><span /><span /><span /></div>
              </article>
            )}
            <footer>
              <button type="button" className="secondary-button" onClick={() => onToast("已开始下载")}>↓ 下载</button>
              <button type="button" className="primary-button" onClick={() => onToast("已在对话中引用该文件")}>在对话中使用</button>
            </footer>
          </aside>
        )}
      </div>
    </main>
  );
}

function AgentSettingsView({
  onBack,
  onSaved,
}: {
  onBack: () => void;
  onSaved: () => void;
}) {
  const [tone, setTone] = useState("专业清晰");
  const [webEnabled, setWebEnabled] = useState(true);
  return (
    <main className="content settings-view">
      <header className="settings-header">
        <div>
          <button type="button" onClick={onBack}>← 返回对话</button>
          <p className="eyebrow">行业研究助理</p>
          <h1>个性化设置</h1>
          <p>调整名称、形象与沟通方式，修改会立即应用到新对话。</p>
        </div>
        <button type="button" className="primary-button" onClick={onSaved}>保存修改</button>
      </header>

      <div className="settings-grid">
        <section className="settings-form">
          <article className="settings-card">
            <header><span>01</span><div><h2>名称与形象</h2><p>让它更容易被识别和记住。</p></div></header>
            <div className="avatar-editor">
              <Avatar src="/avatars/research.png" size={104} alt="" />
              <div>
                <button type="button" className="secondary-button">上传头像</button>
                <small>PNG 或 JPG，建议使用 1:1 图片</small>
              </div>
            </div>
            <label className="field">
              <span>智能体名称</span>
              <input defaultValue="行业研究助理" />
              <small>7 / 20</small>
            </label>
            <div className="avatar-options">
              <span>预设形象</span>
              <div>
                {["research", "writing", "travel", "analytics", "learning", "projects"].map((name, index) => (
                  <button type="button" key={name} className={index === 0 ? "selected" : ""}>
                    <Avatar src={`/avatars/${name}.png`} size={52} alt="" />
                    {index === 0 && <i>✓</i>}
                  </button>
                ))}
              </div>
            </div>
          </article>

          <article className="settings-card">
            <header><span>02</span><div><h2>沟通方式</h2><p>决定回答的节奏、语气与表达习惯。</p></div></header>
            <div className="tone-pills">
              {["专业清晰", "友好自然", "简洁直接", "启发引导"].map((item) => (
                <button
                  type="button"
                  key={item}
                  className={tone === item ? "selected" : ""}
                  onClick={() => setTone(item)}
                >
                  {tone === item && "✓ "}{item}
                </button>
              ))}
            </div>
            <label className="field">
              <span>自定义说明</span>
              <textarea defaultValue="结论先行，使用小标题组织内容。关键数据必须说明来源，不确定的信息要明确标注。" />
              <small>46 / 300</small>
            </label>
          </article>

          <article className="settings-card">
            <header><span>03</span><div><h2>可用能力</h2><p>控制智能体可以在什么时候使用外部信息。</p></div></header>
            <div className="capability-setting">
              <span className="summary-icon blue">⌕</span>
              <div><strong>联网搜索</strong><p>查找最新信息，并在回答中标注来源。</p></div>
              <button
                type="button"
                className={`switch ${webEnabled ? "on" : ""}`}
                aria-label="切换联网搜索"
                onClick={() => setWebEnabled(!webEnabled)}
              ><span /></button>
            </div>
          </article>
        </section>

        <aside className="settings-preview">
          <p>效果预览</p>
          <div className="settings-preview-card">
            <Avatar src="/avatars/research.png" size={88} alt="" />
            <h3>行业研究助理</h3>
            <span>{tone}</span>
            <div className="preview-chat">
              <p>帮我快速判断这个行业是否值得关注。</p>
              <div>
                <Avatar src="/avatars/research.png" size={28} alt="" />
                <span>
                  <strong>先说结论：</strong>值得关注，但需要区分政策热度与真实商业进展。我会从三个信号开始判断…
                </span>
              </div>
            </div>
          </div>
          <small>预览只展示表达方式，不会发起真实请求。</small>
        </aside>
      </div>
    </main>
  );
}

function GlobalSettingsView({
  onToast,
  onCapacity,
}: {
  onToast: (text: string) => void;
  onCapacity: () => void;
}) {
  return (
    <main className="content global-settings-view">
      <header className="page-header">
        <div>
          <p className="eyebrow">偏好与数据</p>
          <h1>设置</h1>
          <p>管理本地工作目录、存储空间与应用体验。</p>
        </div>
      </header>
      <div className="global-settings-layout">
        <nav>
          <button type="button" className="active">◫ 本地数据</button>
          <button type="button">⌘ 通用</button>
          <button type="button">♿ 辅助功能</button>
          <button type="button">ⓘ 关于灵构</button>
        </nav>
        <section>
          <article className="global-settings-card">
            <header>
              <div><h2>本地工作目录</h2><p>所有智能体、对话与文件产物都保存在这里。</p></div>
              <span className="local-badge"><i /> 仅本机</span>
            </header>
            <div className="path-field">
              <span>◫</span>
              <code>C:\Users\你\Documents\Linggou</code>
              <button type="button" onClick={() => onToast("已打开本地目录")}>打开目录</button>
            </div>
            <button type="button" className="secondary-button" onClick={() => onToast("请选择新的工作目录")}>更改位置</button>
            <div className="info-banner">
              <span>i</span>
              <p>更改位置时，灵构会移动现有数据。原目录不会保留副本。</p>
            </div>
          </article>
          <article className="global-settings-card">
            <header>
              <div><h2>存储空间</h2><p>查看各智能体占用，并清理不再需要的文件。</p></div>
              <button type="button" className="quiet-button" onClick={onCapacity}>管理空间</button>
            </header>
            <div className="large-storage-bar"><span style={{ width: "22%" }} /></div>
            <div className="storage-numbers"><strong>44.8 MB 已使用</strong><span>共 600 MB 软限制</span></div>
            <div className="agent-storage-list">
              {agents.map((agent, index) => (
                <div key={agent.id}>
                  <Avatar src={agent.avatar} size={36} alt="" />
                  <strong>{agent.name}</strong>
                  <div className="storage-track"><span style={{ width: `${[38, 22, 12][index]}%` }} /></div>
                  <small>{["24.3 MB", "13.2 MB", "7.3 MB"][index]}</small>
                </div>
              ))}
            </div>
          </article>
          <article className="privacy-card">
            <span className="privacy-shield">✓</span>
            <div>
              <h3>你的数据属于你</h3>
              <p>灵构不会创建云端账号，也不会上传你的工作空间。仅在你主动对话时，将必要内容发送给模型服务。</p>
            </div>
            <button type="button">查看隐私说明 →</button>
          </article>
        </section>
      </div>
    </main>
  );
}

function Modal({
  type,
  onClose,
  onConfirm,
}: {
  type: "delete" | "capacity";
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (type === "capacity") {
    return (
      <div className="modal-backdrop" onMouseDown={onClose}>
        <div className="modal capacity-modal" onMouseDown={(event) => event.stopPropagation()}>
          <button className="modal-close" type="button" onClick={onClose}>×</button>
          <span className="modal-icon warning">!</span>
          <h2>存储空间接近上限</h2>
          <p>行业研究助理已使用 188 MB / 200 MB。继续上传前，建议清理较大的旧文件。</p>
          <div className="capacity-bar"><span style={{ width: "94%" }} /></div>
          <div className="capacity-stats"><strong>剩余 12 MB</strong><span>94% 已使用</span></div>
          <div className="large-files">
            <div><span className="file-type pdf">PDF</span><strong>历史政策资料包.pdf</strong><small>42 MB</small></div>
            <div><span className="file-type xlsx">XLS</span><strong>企业数据全集.xlsx</strong><small>31 MB</small></div>
          </div>
          <footer>
            <button type="button" className="secondary-button" onClick={onClose}>稍后处理</button>
            <button type="button" className="primary-button" onClick={onConfirm}>管理大文件</button>
          </footer>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal delete-modal" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" type="button" onClick={onClose}>×</button>
        <span className="modal-icon danger">⌫</span>
        <h2>删除这个文件？</h2>
        <p>文件将从本地工作空间中移除，此操作无法撤销。</p>
        <footer>
          <button type="button" className="secondary-button" onClick={onClose}>取消</button>
          <button type="button" className="danger-button" onClick={onConfirm}>删除文件</button>
        </footer>
      </div>
    </div>
  );
}

export function LinggouPrototype() {
  const [view, setView] = useState<View>("home");
  const [step, setStep] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [files, setFiles] = useState<FileItem[]>(baseFiles);
  const [modal, setModal] = useState<"delete" | "capacity" | null>(null);
  const [deleteFile, setDeleteFile] = useState<FileItem | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = (next: View) => {
    setView(next);
    if (next === "create") setStep(0);
  };

  const generate = () => {
    setGenerating(true);
    window.setTimeout(() => {
      setGenerating(false);
      setView("result");
    }, 1900);
  };

  const askDelete = (file: FileItem) => {
    setDeleteFile(file);
    setModal("delete");
  };

  const confirmModal = () => {
    if (modal === "delete" && deleteFile) {
      setFiles((old) => old.filter((file) => file.name !== deleteFile.name));
      setToast("文件已删除");
    } else {
      setToast("已按文件大小排序");
    }
    setModal(null);
  };

  return (
    <div className="app-shell">
      <Sidebar view={view} onNavigate={navigate} />
      <div className="app-main">
        {view === "home" && (
          <HomeView
            onCreate={() => navigate("create")}
            onOpenAgent={() => navigate("chat")}
            onShowEmpty={() => setEmpty(!empty)}
            empty={empty}
          />
        )}
        {view === "create" && (
          <CreateView
            step={step}
            setStep={setStep}
            onGenerate={generate}
            generating={generating}
          />
        )}
        {view === "result" && (
          <ResultView
            onConfirm={() => navigate("chat")}
            onRegenerate={() => {
              setView("create");
              setStep(4);
            }}
            onEdit={() => navigate("agent-settings")}
          />
        )}
        {view === "chat" && (
          <ChatView
            onWorkspace={() => navigate("workspace")}
            onSettings={() => navigate("agent-settings")}
            onToast={setToast}
          />
        )}
        {view === "workspace" && (
          <WorkspaceView
            files={files}
            setFiles={setFiles}
            onDelete={askDelete}
            onCapacity={() => setModal("capacity")}
            onToast={setToast}
          />
        )}
        {view === "agent-settings" && (
          <AgentSettingsView
            onBack={() => navigate("chat")}
            onSaved={() => {
              setToast("修改已保存并立即生效");
              navigate("chat");
            }}
          />
        )}
        {view === "settings" && (
          <GlobalSettingsView
            onToast={setToast}
            onCapacity={() => setModal("capacity")}
          />
        )}
      </div>

      {generating && <GeneratingOverlay />}
      {modal && (
        <Modal type={modal} onClose={() => setModal(null)} onConfirm={confirmModal} />
      )}
      {toast && <div className="toast"><span>✓</span>{toast}</div>}
    </div>
  );
}
