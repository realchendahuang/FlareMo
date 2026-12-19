import type { SupportedLocale } from "@/lib/seo";

export const ECOSYSTEM_CONTENT: Record<
  SupportedLocale,
  {
    heading: string;
    clients: Array<{
      title: string;
      desc: string;
    }>;
  }
> = {
  zh: {
    heading: "把 FlareMo 接进你的日常",
    clients: [
      {
        title: "AI Agents",
        desc: "Claude、Cursor、Codex 通过 MCP 或 Skill 搜索、读取和写入你的记录。",
      },
      {
        title: "Notes Skill",
        desc: "教 Agent 先搜索再写入、保留你的原文，并回报它改动的记录 ID。",
      },
      {
        title: "Telegram Bot",
        desc: "仓库自带示例机器人：把想法发给 Bot，直接收进知识库。",
      },
      {
        title: "Open API & PAT",
        desc: "可撤销的个人访问令牌，接进你自己的脚本与定时任务。",
      },
    ],
  },
  en: {
    heading: "Wire FlareMo Into Your Daily Flow",
    clients: [
      {
        title: "AI Agents",
        desc: "Claude, Cursor and Codex search, read and write your notes over MCP or a skill.",
      },
      {
        title: "Notes Skill",
        desc: "Teaches an agent to search before writing, keep your wording, and report the note ID it changed.",
      },
      {
        title: "Telegram Bot",
        desc: "A bundled example bot that files what you send straight into your knowledge base.",
      },
      {
        title: "Open API & PAT",
        desc: "Revocable personal access tokens for your own scripts and scheduled jobs.",
      },
    ],
  },
  ja: {
    heading: "日常のワークフローに組み込む",
    clients: [
      {
        title: "AI Agents",
        desc: "Claude、Cursor、Codex が MCP または Skill 経由でノートを検索・読み取り・書き込みします。",
      },
      {
        title: "Notes Skill",
        desc: "書く前に検索し、原文を保ち、変更したノートIDを返す規約を Agent に教えます。",
      },
      {
        title: "Telegram Bot",
        desc: "同梱のサンプル Bot に送るだけで、そのままナレッジベースに記録されます。",
      },
      {
        title: "Open API & PAT",
        desc: "失効可能な個人アクセストークンで、自分のスクリプトや定期実行につなげます。",
      },
    ],
  },
  fr: {
    heading: "Branchez FlareMo sur votre quotidien",
    clients: [
      {
        title: "Agents IA",
        desc: "Claude, Cursor et Codex cherchent, lisent et écrivent vos notes via MCP ou un skill.",
      },
      {
        title: "Skill Notes",
        desc: "Apprend à l'agent à chercher avant d'écrire, à respecter votre formulation et à renvoyer l'ID modifié.",
      },
      {
        title: "Bot Telegram",
        desc: "Un bot d'exemple fourni : ce que vous lui envoyez arrive directement dans votre base de connaissances.",
      },
      {
        title: "API ouverte et PAT",
        desc: "Des jetons personnels révocables pour vos scripts et vos tâches planifiées.",
      },
    ],
  },
  es: {
    heading: "Conecta FlareMo con tu día a día",
    clients: [
      {
        title: "Agentes de IA",
        desc: "Claude, Cursor y Codex buscan, leen y escriben tus notas mediante MCP o un skill.",
      },
      {
        title: "Skill de notas",
        desc: "Enseña al agente a buscar antes de escribir, respetar tu redacción y devolver el ID modificado.",
      },
      {
        title: "Bot de Telegram",
        desc: "Un bot de ejemplo incluido: lo que le envíes llega directo a tu base de conocimiento.",
      },
      {
        title: "API abierta y PAT",
        desc: "Tokens personales revocables para tus scripts y tareas programadas.",
      },
    ],
  },
  ko: {
    heading: "일상 워크플로에 연결하세요",
    clients: [
      {
        title: "AI Agents",
        desc: "Claude, Cursor, Codex가 MCP 또는 스킬로 노트를 검색·읽기·쓰기합니다.",
      },
      {
        title: "Notes Skill",
        desc: "쓰기 전 검색, 원문 유지, 변경한 노트 ID 반환을 Agent에 가르칩니다.",
      },
      {
        title: "Telegram Bot",
        desc: "함께 제공되는 예제 봇에 보내면 바로 지식 베이스에 저장됩니다.",
      },
      {
        title: "Open API & PAT",
        desc: "폐기 가능한 개인 액세스 토큰으로 내 스크립트와 예약 작업에 연결합니다.",
      },
    ],
  },
  ru: {
    heading: "Встройте FlareMo в свой день",
    clients: [
      {
        title: "ИИ-агенты",
        desc: "Claude, Cursor и Codex ищут, читают и записывают ваши заметки через MCP или skill.",
      },
      {
        title: "Навык заметок",
        desc: "Учит агента сначала искать, сохранять вашу формулировку и возвращать ID изменённой заметки.",
      },
      {
        title: "Telegram Bot",
        desc: "Пример бота в комплекте: отправленное сразу попадает в базу знаний.",
      },
      {
        title: "Открытый API и PAT",
        desc: "Отзываемые персональные токены для ваших скриптов и задач по расписанию.",
      },
    ],
  },
  ar: {
    heading: "اربط FlareMo بيومك",
    clients: [
      {
        title: "AI Agents",
        desc: "يبحث Claude وCursor وCodex في ملاحظاتك ويقرؤونها ويكتبونها عبر MCP أو مهارة.",
      },
      {
        title: "مهارة الملاحظات",
        desc: "تعلّم الوكيل البحث قبل الكتابة، والحفاظ على صياغتك، وإرجاع معرّف الملاحظة المعدّلة.",
      },
      {
        title: "Telegram Bot",
        desc: "روبوت تجريبي مرفق: ما ترسله يصل مباشرة إلى قاعدة معرفتك.",
      },
      {
        title: "API مفتوح وPAT",
        desc: "رموز وصول شخصية قابلة للإلغاء لسكربتك ومهامك المجدولة.",
      },
    ],
  },
};
