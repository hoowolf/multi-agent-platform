import type { AgentDraft, CreateAnswers } from "./types";

export const DEEPSEEK_MODEL = "deepseek-v4-flash";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

function endpoint() {
  return `${(process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1").replace(/\/$/, "")}/chat/completions`;
}

function apiKey() {
  return process.env.DEEPSEEK_API_KEY?.trim();
}

export function deepSeekConfigured() {
  return Boolean(apiKey());
}

async function request(body: Record<string, unknown>) {
  if (!apiKey()) throw new Error("尚未配置 DEEPSEEK_API_KEY");
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: DEEPSEEK_MODEL, ...body }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`DeepSeek 请求失败（${response.status}）：${detail.slice(0, 240)}`);
  }
  return response;
}

function localDraft(answers: CreateAnswers): AgentDraft {
  const scenarioNames: Record<string, string> = {
    "研究与分析": "行业研究助理",
    "写作与内容": "写作搭档",
    "数据与整理": "数据整理助手",
    "学习与成长": "学习教练",
    "生活与规划": "生活规划师",
    "其他用途": "专属智能体",
  };
  const name = scenarioNames[answers.scenario] || "专属智能体";
  return {
    name,
    subtitle: answers.task.slice(0, 72),
    avatar: "/avatars/research.png",
    color: "#4f7df3",
    greeting: `你好，我是${name}。告诉我你现在想完成的任务，我们从最关键的一步开始。`,
    systemPrompt: [
      `你是${name}。`,
      `核心任务：${answers.task}`,
      `以${answers.tone}的方式交流，称呼用户为“${answers.userTitle}”。`,
      answers.customTone ? `额外表达要求：${answers.customTone}` : "",
      "结论必须基于证据；不确定时明确说明；引用知识文件或联网来源时标注出处。",
      "当用户明确要求文档、报告、清单或表格时，产出可直接保存的完整内容。",
    ]
      .filter(Boolean)
      .join("\n"),
    tone: answers.tone,
    customTone: answers.customTone || "",
    userTitle: answers.userTitle,
    webEnabled: answers.webEnabled,
    cliEnabled: answers.cliEnabled,
    skillIds: answers.skillIds,
    mode: "demo",
  };
}

export async function generateAgentDraft(answers: CreateAnswers) {
  if (!deepSeekConfigured()) {
    if (process.env.LINGGOU_DEMO_FALLBACK === "false") {
      throw new Error("尚未配置 DEEPSEEK_API_KEY");
    }
    return localDraft(answers);
  }
  const response = await request({
    messages: [
      {
        role: "system",
        content:
          "你是智能体产品设计器。只输出 JSON 对象，字段必须为 name、subtitle、greeting、systemPrompt、avatar、color。name 2-10 个汉字；subtitle 一句话；systemPrompt 是可直接使用的中文系统提示词。avatar 只能从 /avatars/research.png、/avatars/writing.png、/avatars/travel.png、/avatars/analytics.png、/avatars/learning.png、/avatars/projects.png 中选择；color 使用十六进制颜色。",
      },
      {
        role: "user",
        content: JSON.stringify(answers),
      },
    ],
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    temperature: 0.7,
    max_tokens: 1200,
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("DeepSeek 未返回智能体配置");
  const parsed = JSON.parse(content) as Partial<AgentDraft>;
  return {
    ...localDraft(answers),
    ...parsed,
    tone: answers.tone,
    customTone: answers.customTone || "",
    userTitle: answers.userTitle,
    webEnabled: answers.webEnabled,
    cliEnabled: answers.cliEnabled,
    skillIds: answers.skillIds,
    mode: "live",
  } satisfies AgentDraft;
}

export type AgentDecision = {
  needsSearch: boolean;
  searchQuery: string;
  createArtifact: boolean;
  artifactName: string;
  needsCli: boolean;
  cliCommand: string;
  cliReason: string;
};

type DecisionContext = {
  systemPrompt?: string;
  isFirstTurn?: boolean;
  skillInstructions?: string;
};

function explicitlyDisablesSearch(input: string) {
  return /(不要|无需|不需要|不用|禁止).{0,8}(联网|搜索|检索|查网)|仅(?:使用)?(?:本地|知识库)/i.test(
    input,
  );
}

function localDecision(
  input: string,
  webEnabled: boolean,
  cliEnabled: boolean,
  context: DecisionContext = {},
): AgentDecision {
  const createArtifact = /(生成|整理|写|制作).*(报告|简报|文档|清单|表格|方案|大纲)/i.test(input);
  const fencedCommand = input.match(/```(?:bash|sh|shell|powershell|pwsh|cmd)?\s*\n?([^\n`]+)[\s\S]*?```/i)?.[1]?.trim();
  const inlineCommand = input.match(/(?:运行|执行|在命令行运行|run)[:：\s]+[`“\"]?([^`”\"\n]{2,240})/i)?.[1]?.trim();
  const cliCommand = fencedCommand || inlineCommand || "";
  const asksForCurrentFacts =
    /(最新|今天|当前|实时|新闻|政策|市场|价格|趋势|动态|进展|现状|202[5-9]|联网|搜索|检索|查找|核实|验证|来源|官网|论文|公开资料)/i.test(
      input,
    );
  const researchAgent =
    /(研究|分析|调研|检索|搜索|政策|市场|数据|行业|企业|资讯|技术文档)/i.test(
      context.systemPrompt || "",
    );
  const isSmallTalk = /^(你好|您好|嗨|hello|hi|在吗|谢谢|感谢)[！!。.？?\s]*$/i.test(
    input,
  );
  const firstTurnResearchTopic =
    Boolean(context.isFirstTurn) && researchAgent && !isSmallTalk && !createArtifact;
  const needsSearch =
    webEnabled &&
    !explicitlyDisablesSearch(input) &&
    (asksForCurrentFacts || firstTurnResearchTopic);
  return {
    needsSearch,
    searchQuery: needsSearch ? input.slice(0, 180) : "",
    createArtifact,
    artifactName: createArtifact
      ? `${input.match(/(报告|简报|文档|清单|表格|方案|大纲)/)?.[1] || "工作产物"}.md`
      : "",
    needsCli: cliEnabled && Boolean(cliCommand),
    cliCommand: cliEnabled ? cliCommand : "",
    cliReason: cliCommand ? "用户明确要求在工作空间执行命令" : "",
  };
}

export async function decideAgentAction(
  input: string,
  webEnabled: boolean,
  cliEnabled: boolean,
  context: DecisionContext = {},
) {
  const local = localDecision(input, webEnabled, cliEnabled, context);
  if (!deepSeekConfigured()) return local;
  const response = await request({
    messages: [
      {
        role: "system",
        content:
          "你是智能体的行动决策层。只要公开网页、最新资料、官方文档或事实核验能明显提高回答质量，就应联网；研究/分析类智能体面对主题式首问默认搜索。闲聊、纯写作改写、仅依赖本地知识或用户明确要求不联网时不要搜索。判断用户是否明确要求生成可落盘的文件产物，或明确要求在本地工作空间运行 CLI 命令。不得为了普通问答擅自运行命令。只输出 JSON：needsSearch(boolean)、searchQuery(string)、createArtifact(boolean)、artifactName(string，使用 .md 或 .csv)、needsCli(boolean)、cliCommand(string)、cliReason(string)。未要求文件或 CLI 时对应字段必须为空。cliCommand 只能包含一条非交互命令，不要使用绝对路径。",
      },
      {
        role: "user",
        content: JSON.stringify({
          input,
          webEnabled,
          cliEnabled,
          isFirstTurn: Boolean(context.isFirstTurn),
          agentRole: context.systemPrompt?.slice(0, 2_000) || "",
          selectedSkills: context.skillInstructions?.slice(0, 8_000) || "未配置 Skill。",
        }),
      },
    ],
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    temperature: 0.1,
    max_tokens: 300,
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const parsed = JSON.parse(payload.choices?.[0]?.message?.content || "{}") as AgentDecision;
  const needsSearch =
    webEnabled &&
    !explicitlyDisablesSearch(input) &&
    (local.needsSearch || parsed.needsSearch === true);
  const createArtifact = parsed.createArtifact === true || local.createArtifact;
  const cliCommand = (local.cliCommand || parsed.cliCommand || "").trim().slice(0, 4_000);
  const needsCli =
    cliEnabled && Boolean(cliCommand) && (local.needsCli || parsed.needsCli === true);
  return {
    ...local,
    ...parsed,
    needsSearch,
    searchQuery: needsSearch
      ? parsed.searchQuery?.trim() || local.searchQuery || input.slice(0, 180)
      : "",
    createArtifact,
    artifactName: createArtifact
      ? parsed.artifactName?.trim() || local.artifactName || "工作产物.md"
      : "",
    needsCli,
    cliCommand: needsCli ? cliCommand : "",
    cliReason: needsCli
      ? parsed.cliReason?.trim() || local.cliReason || "完成用户要求需要执行工作空间命令"
      : "",
  };
}

export async function* streamDeepSeek(messages: ChatMessage[]) {
  if (!deepSeekConfigured()) {
    const fallback =
      "当前尚未配置 DeepSeek API Key，因此这是一条本地演示回复。配置完成后，我会基于你的智能体人设、历史对话、知识库与联网结果生成正式回答。";
    for (const part of fallback.match(/.{1,8}/g) ?? [fallback]) yield part;
    return;
  }
  const response = await request({
    messages,
    stream: true,
    thinking: { type: "disabled" },
    temperature: 0.6,
    max_tokens: 3000,
  });
  if (!response.body) throw new Error("DeepSeek 流式响应不可用");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:") || trimmed === "data: [DONE]") continue;
      const data = JSON.parse(trimmed.slice(5).trim()) as {
        choices?: Array<{ delta?: { content?: string } }>;
      };
      const delta = data.choices?.[0]?.delta?.content;
      if (delta) yield delta;
    }
  }
}
