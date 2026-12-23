# 部署 FlareMo

FlareMo 部署到 Cloudflare Workers。Worker 同时承载前端静态资源和 API，D1 保存主数据，R2 保存附件。

## 一键部署（社区支持）

仓库提供一份面向 [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/realchendahuang/FlareMo) 按钮的跟踪配置 `wrangler.json`（D1 `database_id` 是占位值，Cloudflare 会在部署时自动创建资源并改写 ID）。按钮流程会把仓库克隆到你的 GitHub 账号并接入 Workers Builds：按钮页的 **Repository** 选上游 `realchendahuang/FlareMo` 即可，Cloudflare 会替你 fork，不需要先手动 fork。

按钮页会按 `wrangler.json` 的 `vars` 生成表单，逐项这样填：

| 表单字段 | 填什么 |
| --- | --- |
| `FLAREMO_PUBLIC_URL` | 你的公开 origin，例如 `https://flaremo.<你的子域>.workers.dev` 或自定义域名；不能带 path、query 或 fragment |
| `FLAREMO_EMBEDDING_DIMENSIONS` | 固定填 `1024`（与默认嵌入模型 `@cf/qwen/qwen3-embedding-0.6b` 的输出维度、Vectorize 索引 `flaremo-memos` 的维度一致；填错会让语义搜索静默失效） |
| `FLAREMO_EMBEDDING_PROVIDER` / `FLAREMO_EMBEDDING_MODEL` / `FLAREMO_VECTORIZE_*` | 保持默认值 |
| `FLAREMO_SINGLE_USER_EMAIL` / `FLAREMO_SINGLE_USER_NAME` | 保持默认值；首次认证身份以 `/setup` 页面输入为准 |

`FLAREMO_TRUSTED_ORIGINS` 和 `FLAREMO_DEPLOY_REPOSITORY` 已从跟踪配置中移除：前者只在确实需要跨 origin Web 客户端时通过 Worker 变量补上，后者只在部署仓库需要显示"系统更新"入口时补上。

已知问题与注意点：

- 首次尝试可能出现 “Github API Limit Exceeded”，这是 Cloudflare 侧克隆时的临时限流，等待几分钟重试通常即可。
- 部署完成后，需要把 Worker 的 `FLAREMO_PUBLIC_URL` 变量改成你的实际 origin（workers.dev 子域名或自定义域名），并用 `wrangler secret put BETTER_AUTH_SECRET`（及可选 `FLAREMO_BOOTSTRAP_SECRET`）补上密钥，然后重试部署一次使新配置生效。
- 语义搜索依赖的 Vectorize index 与 R2/D1/Queue 一样由按钮流程自动创建；如果部署后发现语义搜索不可用，检查 `flaremo-memos` 索引是否存在且为 **1024 维 / cosine**，缺失时在 Cloudflare 控制台手动创建，或按下方手动部署执行 `pnpm provision:remote`。

手动部署仍是受支持的完整路径，按钮流程更适合快速试用。

## Cloudflare Workers Builds（原生构建）

不经过 Deploy 按钮、自己把仓库接到 Workers Builds 时，在 Worker 的
Settings → Build 里填：

- **Build command**：`pnpm run build`
- **Deploy command**：`pnpm run deploy`
- **Build variables**：
  - `FLAREMO_PUBLIC_URL`：你的公开 origin（必填，例如 `https://notes.example.com`，不要带路径）
  - `FLAREMO_D1_DATABASE_ID`：已有 D1 的 UUID；留空则保留模板里的占位 ID
  - 或者用 `WRANGLER_JSONC` 直接提供整份 `wrangler.jsonc`

仓库不跟踪 `wrangler.jsonc`，因为它带着真实的 account id 和 D1 id，干净的
checkout 里没有这个文件。`pnpm deploy` 的 preflight 会在文件缺失时用上面的
变量从 `wrangler.jsonc.example` 生成；一个变量都没设置时，它会直接列出需要
补的配置，而不是让 wrangler 报 `ENOENT: wrangler.jsonc`。

`BETTER_AUTH_SECRET` 不要放进构建变量：CI 环境里 preflight 只给出警告，
正式 secret 应在首次发布后用 `wrangler secret put BETTER_AUTH_SECRET`
写入 Worker。

## GitHub Action 手动部署（自托管 fork）

自己的 fork 或部署仓库先把模板 [`docs/templates/workflows/deploy-cloudflare.yml`](./templates/workflows/deploy-cloudflare.yml) 复制到 `.github/workflows/deploy-cloudflare.yml`，然后在 Actions 里手动 `Run workflow`：它会创建缺失的 D1 / R2 / Queue / Vectorize，发布 Worker，并把仓库 Secrets 里的 `BETTER_AUTH_SECRET`、`FLAREMO_BOOTSTRAP_SECRET` 同步到 Cloudflare。push 不会自动发布；上游 `realchendahuang/FlareMo` 不会跑这个 job。

完整步骤见 [用 GitHub Action 部署](./github-action-deploy.md)。

## 手动部署

仓库不跟踪 `wrangler.jsonc`（手动部署者的配置以本机文件形式存在）；上游仓库不通过 push 自动部署，自托管 fork 或部署仓库可以复制上一节的 GitHub Action 模板，通过受控的 `workflow_dispatch` 手动发布。先创建资源、复制配置模板并填入自己的值，再执行部署命令。

安装依赖：

```bash
pnpm install
```

复制配置模板，把 `FLAREMO_PUBLIC_URL` 设置为你的公开访问 origin，再创建 D1 和 R2：

```bash
cp wrangler.jsonc.example wrangler.jsonc
pnpm provision:remote
```

`pnpm provision:remote` 会创建缺失的 D1、R2、Queue 和 Vectorize 资源，并把 D1 的 `database_id` 自动写回 `wrangler.jsonc`；幂等，已存在的资源会跳过。

也可以手动执行等价命令：

```bash
cp wrangler.jsonc.example wrangler.jsonc
pnpm exec wrangler d1 create flaremo
pnpm exec wrangler r2 bucket create flaremo-attachments
```

手动创建时需要把 D1 输出的 `database_id` 写入 `wrangler.jsonc`；bucket、queue 和 Vectorize index 名称可以保留为建议默认值。

部署；这个命令会先构建前端并做 Worker bundle dry-run，再应用远端 migrations，最后发布 Worker：

```bash
pnpm deploy
```

部署前建议跑：

```bash
pnpm deploy:dry-run
pnpm deploy:preflight
```

（全量 `pnpm verify` 仅在维护者明确要求时运行。）

`pnpm deploy:preflight` 会确认本地发布环境提供了至少 32 个字符的
`BETTER_AUTH_SECRET`，并拒绝常见占位值。在 CI 构建环境（`CI=true`，如
Workers Builds）中 preflight 只降级为警告不阻断：
自动部署环境不携带操作者 secrets，正式 secret 存放在 Worker 的 secret
store，首次部署后由部署者用 `wrangler secret put` 配置。本地手动发布仍
强制校验。生产发布还必须确认
`flaremo-member-removal` Queue 已在目标 Cloudflare 账户创建；`pnpm deploy:dry-run`
会显示该 Queue、D1、R2、Vectorize、AI 和 Assets binding，但不会创建远程资源。

## Better Auth 原生认证

FlareMo 的应用层认证由 Better Auth 提供。当前是“单用户完整能力、多用户数据地基”模型：首次部署通过一次性 bootstrap 创建用户名、显示名、邮箱和密码，之后关闭公共 signup。浏览器使用 `HttpOnly`、`SameSite=Lax` cookie session；脚本、MCP 和 Memos-compatible 客户端使用由已登录账户创建的可撤销 `memos_pat_` PAT。PAT 默认只有笔记范围（`notes`），可访问 `/api/app/admin/*` 的令牌必须在创建时显式选择 `admin`；有效期默认 365 天（1–365 天），仅 `notes` 令牌可显式选择永久有效，`admin` 令牌最长 365 天。创建后不可再修改，过期需重新创建。

Cloudflare Access 可以作为额外的外层防线，但 Access 身份或 Access Service Token 不会自动映射为 FlareMo 用户。启用 Access 时必须同时满足外层 policy 和下面的应用层认证。

生产还应在 Cloudflare WAF/Rate Limiting 中为 `/api/auth/sign-in/*`、`/api/auth/flaremo/bootstrap`、`/api/auth/flaremo/recover` 和 `/api/auth/flaremo/recover-bootstrap` 配置按 IP/入口的失败或请求速率限制。Better Auth 的 Worker 内置限流是单 isolate 的补充，不是跨边缘位置的唯一 credential-stuffing 防护；bootstrap/recovery 自定义路由也不自动进入 Better Auth handler 的限流范围。

### 1. 配置公开变量

在 `wrangler.jsonc` 的 `vars` 中设置：

| 变量 | 要求 |
| --- | --- |
| `FLAREMO_PUBLIC_URL` | 必填；canonical origin，例如 `https://notes.example.com`，不能带 path、query 或 fragment。生产使用 HTTPS。 |
| `FLAREMO_TRUSTED_ORIGINS` | 可选；逗号分隔的额外完整 origin，只在确实需要跨 origin Web 客户端时设置（只接受 https:// 完整 origin，localhost 除外）。 |
| `FLAREMO_EMBEDDING_DIMENSIONS` | 可选；语义搜索向量维度，默认 `1024`，必须与 Vectorize `flaremo-memos` 索引维度一致。见 [语义搜索](./semantic-search.md)。 |
| `FLAREMO_SINGLE_USER_EMAIL` / `FLAREMO_SINGLE_USER_NAME` | 既有 `users/owner` domain metadata 的 legacy 公开变量，不是 Better Auth 登录凭据，也不提供初始密码；首次认证身份和 setup 时提交的 owner 资料以 `/setup` 页面输入为准。已有 `users/owner` 行不会因修改这两个变量而被自动重写。 |

`FLAREMO_PUBLIC_URL` 和 `FLAREMO_TRUSTED_ORIGINS` 不是凭据，可以写入部署配置。`FLAREMO_PUBLIC_URL` 为空或格式不合法时，Better Auth 会 fail closed，不能完成 setup。

### 2. 凭据类型与 Origin policy

应用层按凭据类型执行不同的 Origin 契约。allowlist 总是包含 `FLAREMO_PUBLIC_URL`，并在设置时加入 `FLAREMO_TRUSTED_ORIGINS` 中的逗号分隔 origin；比较使用精确 origin，不接受 wildcard，也不使用 `Referer` 或 Cloudflare Access headers 代替。

| 请求类型 | Origin 要求 | 失败行为 |
| --- | --- | --- |
| Cookie session 状态变更 | 必须携带 `Origin`，并精确匹配 `FLAREMO_PUBLIC_URL` 或 `FLAREMO_TRUSTED_ORIGINS` | 缺失或不匹配返回 `403` |
| PAT/Bearer 无 Origin | 允许，适用于桌面脚本、MCP 和其他非浏览器客户端 | 继续按 `memos_pat_` PAT 验证 |
| PAT/Bearer 携带 Origin | 必须精确匹配同一 allowlist | 不匹配返回 `403` |
| Cloudflare Access headers | 只属于可选外层 policy | 不能替代 cookie session、PAT 或 Origin 校验 |

这与 [Memos 0.30 MCP 文档](https://usememos.com/docs/integrations/mcp) 的 browser-origin 安全模型保持同一方向。当前 `/api/v1` 默认使用 current camelCase wire，并已提供 Better Auth-backed identity、Memos 风格 HS256 access JWT、轮换的 `memos_refresh` HttpOnly cookie、PAT/social 资源、UserService webhook/notification 资源子集、四类 memo 事件的 D1 outbox 投递/重试、Connect JSON/protobuf/gRPC-Web unary subset、heartbeat SSE 和根 `/mcp` 无状态 Streamable HTTP MCP 子集；完整上游 webhook 事件/egress 语义、完整 notification filter/多用户 ACL、完整 Memos Server parity、原生 protobuf/gRPC 和第三方客户端仍未全部验证或完成。

### 3. 配置 Worker secrets

使用 Wrangler 的交互式 secret 输入；命令不会把值写进仓库：

```bash
pnpm exec wrangler secret put BETTER_AUTH_SECRET --config ./wrangler.jsonc
pnpm exec wrangler secret put FLAREMO_BOOTSTRAP_SECRET --config ./wrangler.jsonc
```

`BETTER_AUTH_SECRET` 和 `FLAREMO_BOOTSTRAP_SECRET` 都至少需要 32 个字符。两者应由部署者在密码管理器或安全随机数工具中生成，不能写入 `wrangler.jsonc`、`.dev.vars.example`、Git、issue、PR、日志或聊天记录。`FLAREMO_RECOVERY_SECRET` 是可选的独立 break-glass secret，也至少需要 32 个字符；正常运行时可以不配置，只在明确批准的 operator recovery 窗口临时配置，成功后立即轮换或删除。生产 `FLAREMO_PUBLIC_URL` 必须使用 HTTPS；HTTP 只允许本地开发 origin。

Wrangler secret 是写入式配置，部署者应把值保存在自己的密码管理器中；不要尝试通过命令回读、打印或把它传给 Agent。后续只验证 secret 已使 bootstrap status 显示 `setup_available: true`，不验证或输出 secret 本身。

### 4. 应用 D1 migration 并检查 setup 状态

先应用 migration，再发布或重启使用新配置的 Worker：

```bash
pnpm migrate:remote
curl "$FLAREMO_URL/api/auth/flaremo/bootstrap/status"
```

0016 migration 会创建 `member_removal_jobs`。应用后再检查管理员页的成员移除任务，
并确认 Queue 消费者可以领取 queued job；迁移前的旧数据库只保留兼容 fallback，不能
作为正式环境的最终状态。

首次安装应看到 `state: "ready"` 和 `setup_available: true`。如果返回 `recovery_required`，不要重复提交 bootstrap 或手工创建第二个账户；这表示身份创建和 domain owner 映射之间发生了部分失败，需要先按维护流程处理 bootstrap recovery。

### 5. 一次性创建 owner（生产主路径：`/setup` 页面）

生产首装由部署者在浏览器打开 `https://<your-flaremo-origin>/setup`，并在页面中手动填写以下内容：

- Worker secret `FLAREMO_BOOTSTRAP_SECRET`。
- 初始 Better Auth 用户名、显示名和邮箱。
- 初始密码（8–128 个字符）。

如果生产实例启用了 Cloudflare Access，先通过 Access 外层 policy 再打开 `/setup`。整个输入过程应只发生在 HTTPS 页面和部署者自己的密码管理器中；不要把 secret、密码或完整表单内容放入 shell 命令、shell history、Agent 输出、issue、日志或聊天。提交成功后页面会转到 `/login`，公共 signup 关闭；之后在账户页面修改密码或撤销其他 session。

`/setup` 页面调用一次性 bootstrap，成功后 D1 状态变为 `complete`，后续访问不会创建第二个 owner。bootstrap API endpoint 保留给明确批准的受控恢复/自动化流程；本部署指南不提供把 secret 或密码放进命令行、环境变量或非交互 `curl` 的示例。

### 6. 登录并创建 Memos PAT

用户名登录入口是 `/api/auth/sign-in/username`。浏览器或客户端必须保存响应中的 cookie，并在后续私有请求中发送它。账户管理接口包括：

- `/api/auth/update-user`：修改用户名等 Better Auth 用户资料。
- `/api/auth/change-password`：修改密码；密码修改时可以撤销其他 session。
- `/api/app/account/personal-access-tokens`：在 cookie session 下创建、列出和撤销 `memos_pat_` PAT。创建体支持 `scopes`（`notes` 默认，或 `admin`）与 `expires_in_days`（缺省 365；1–365；显式 0 表示永久，仅允许 `notes`）。

当前没有配置邮件 provider，因此 Better Auth 的普通 `request-password-reset` 邮件流程保持关闭；账户页提供的是“知道当前密码时修改密码”。如需忘记密码自助找回，应先接入真实 transactional email provider，再配置 Better Auth 的 `sendResetPassword` 和 reset 页面，不要把一个假的成功提示当作恢复能力。

### Break-glass operator recovery

没有邮件 provider 时，已完成 bootstrap 的单用户实例可以使用单独的 `FLAREMO_RECOVERY_SECRET` 做受限恢复。这个入口只重置现有 owner，不创建用户、不重建 `auth_user_links`，并通过 Better Auth 的 reset-password 流程完成密码校验、哈希、一次性 verification 消费和 session 撤销；现有 `memos_pat_` 也会全部撤销。它是运维破窗能力，不是普通用户的忘记密码功能。

### Web Push 推送提醒（可选）

每日回顾与逾期日程支持浏览器 Web Push。生成 VAPID 密钥对后写入 Worker vars：

```bash
pnpm exec npx web-push generate-vapid-keys
# 两个值填入 wrangler.jsonc 的 vars：
#   FLAREMO_VAPID_PUBLIC_KEY  （公开值，非 secret）
#   FLAREMO_VAPID_PRIVATE_KEY （仅服务端使用；不放公开仓/客户端）
```

两个键都配置后，账户页「推送提醒」面板可开启/关闭订阅；每日 cron 在生成每日回顾与逾期提醒通知时同发推送。缺任一键则推送端到端关闭，站内通知不受影响。

安全边界：

- secret 只通过 Wrangler secret 或 Cloudflare 控制台输入，不能进入 URL、请求体、代码、Git、日志或聊天；
- 请求必须是 HTTPS `POST`，并带 canonical `Origin`；
- 新密码只通过 HTTPS 请求体传输，不能放进 shell history、命令参数或日志；
- recovery 成功后立即删除或轮换 `FLAREMO_RECOVERY_SECRET`，并让客户端重新创建 PAT；
- Access headers 只可作为外层门禁，不能单独调用该入口，也不能替代 Better Auth 身份。

恢复入口是：

```text
POST /api/auth/flaremo/recover
X-FlareMo-Recovery-Secret: <operator secret>
Origin: https://<your-flaremo-origin>
{"new_password":"<new password>"}
```

不要把上面的占位符替换后写进公开文档、issue、日志或聊天。完成恢复后检查 `bootstrap/status` 仍为 `complete`，用新密码登录，再重新创建 PAT；旧 session 和旧 PAT 预期全部失效。

PAT 明文只在创建响应中返回一次；list 和 revoke 响应不会返回明文或 hash。把 PAT 放入密码管理器，之后只通过环境变量或安全的客户端配置使用：

```bash
curl "$FLAREMO_URL/api/v1/memos" \
  -H "Authorization: Bearer $FLAREMO_MEMOS_PAT"
```

如果 Cloudflare Access 仍然启用，上面的请求还要附加 Access Service Token headers。Access Service Token 单独发送时，Worker 仍会返回应用层 `401`，这是预期行为。

旧的 `/api/v1/mcp` 是 FlareMo 既有 JSON-RPC MCP 子集，同样需要 cookie session 或 PAT；它继续保留给旧客户端。current Memos 风格的无状态 JSON Streamable HTTP MCP 位于根 `/mcp`，支持 `initialize`、`notifications/initialized`、`tools/list` 和 `tools/call`，但不承诺 SSE、有状态 session 或完整 method surface。

### Workers 免费套餐的可用性边界

FlareMo 是全功能应用（认证 + 全文/向量检索 + 附件 + 队列），Worker 的每请求 CPU 开销天然贴近 Cloudflare Workers **免费套餐的 10ms CPU/请求上限**。当前已将 Worker 静态启动图收紧至约 542 KiB（`zod=0`，浏览器 cookie 热路径通过轻量 HMAC-SHA256 + D1 会话校验避免冷启动加载 `better-auth`），并将前端通知轮询放宽为仅前台每 5 分钟一次，显著降低空闲标签页唤醒冷 isolate 的频率。

即便如此，Cloudflare Workers 免费套餐的 10ms CPU/请求硬上限依然很紧。它可以跑轻量单用户实例，但要清楚这些边界（issue #138 / #163 的实测）：

- **登录是全应用 CPU 最重的路径**（argon2/scrypt 密码校验），负载或冷启动叠加时最先失败，表现为偶发「密码正确但无响应」（Error 1102）。
- 长时间同时打开多个工作台标签页，或进行高频轮询、突发高并发写入时，冷 isolate 仍可能偶发 Error 1102，或把后续请求（包括 `/api/app/health`）打成 503，需要等 isolate 冷却。
- 批量操作（大批量删除/导入）在贴线状态下也可能单请求 1102，重试即可。

免费套餐的建议用法：单用户、减少长时间常驻的多个工作台标签页、低频写入、避免自动化工具高并发打接口。Workers 付费套餐（Standard 起）移除了 10ms CPU 上限，没有这些约束。如果你在免费套餐上稳定遇到 Error 1102，先确认是否属于上述场景，再考虑升级套餐——应用层配置无法绕开该硬上限。

### Cloudflare 资源用量面板（可选）

Owner 用量面板除了应用内自测的向量用量，还可以展示 Cloudflare 官方口径的本实例资源用量（Workers 请求数、D1 存储与读/写行数、R2 存储与 Class A / B 操作）。数据来自 GraphQL Analytics API（`api.cloudflare.com/client/v4/graphql`），按本部署自己的 Worker 名、D1 database id、R2 bucket 过滤，共享账号下其他项目的用量不会被计入。

启用只需一次性运行：

```bash
pnpm setup:usage
```

脚本会检测现有 secret、给出创建 API token 的指引（自定义 token 只需要 **Account → Account Analytics → Read** 一条权限）、写入 `FLAREMO_CF_ANALYTICS_TOKEN`、`FLAREMO_CF_ACCOUNT_ID`、`FLAREMO_CF_WORKER_NAME`、`FLAREMO_CF_D1_ID`、`FLAREMO_CF_R2_BUCKET` 五个 Worker secret，并当场验证 token 能读到 analytics。secret 配置一次即随实例永久生效，之后的部署无需重复任何步骤；`--reset` 可只重新录入 token。

Token 权限是账号级的（Cloudflare 不支持更细的 analytics 读取范围），但面板查询始终按资源 id 过滤。不配置 token 时该区块整体隐藏，应用其余功能不受影响。R2 存储指标约有 24 小时延迟；「本月」按 UTC 自然月对齐 Cloudflare 计费周期；最终计费以 Cloudflare Dashboard 为准。

### D1 免费套餐的每日行数预算

D1 免费套餐按 UTC 自然日重置额度，其中 `rows_read` 是 **5M 行 / 天**。FlareMo 消耗额度的大头不是写入，而是**读**：统计类查询的成本此前会随 memo 总数线性增长。

一个真实案例：某位用户的实例上有约 4700 条 memo（含批量导入回填的历史笔记），正常使用一天后 D1 面板的 `rows_read` 已达约 **4.06M / 5M**，击穿后整站统计查询报错，直到次日额度重置才恢复。根因是 `/api/app/stats` 改造前每个数字都靠扫 `memos` 得出：`counts` 一次全量聚合、`active_days` 一次全量 group by、`activity` 再把时间窗内的 `created_at` 逐行拉回应用层分桶，外加 `tags` 的一次 `memo_tags` JOIN（索引读取同样计入）。在 4700 条的规模上单次请求约消耗 **2 万 rows_read**（下界）。按这个量级粗估，**约 250 次**这样的请求就能打满当日免费额度——一天里反复打开工作台、切换视图，或让脚本 / MCP 客户端重复拉统计，都可能做到。

现在 `counts`、`active_days`、`activity` 三项改读一张聚合表 `memo_hourly_counts`（按作者 + UTC 小时 + 当前 status 分桶），成本从「随 memo 总数增长」变成「随你实际有活动的 UTC 小时数增长」。

覆盖范围如下（这张表只描述**你自己写的** memo）：

| 查询 | 走聚合表 | 说明 |
| --- | --- | --- |
| `/api/app/stats`（不带 `space`） | 是 | 工作台侧栏、Memos 兼容客户端、MCP 取到的都是这一条 |
| `/api/app/stats?space=all` | 是 | 路由层把 `all` 归一为「不带 space」，与上面同一条路径 |
| `/api/app/stats?space=personal` / `space=team` | 否 | 仍实时全表扫，见下 |
| `/api/app/stats` 的 `tags` 字段 | 否 | 仍实时扫 `memo_tags` JOIN `memos` |

**带 `space` 的查询为什么不能走快路径。** 这类查询的语料范围由 `memoReadScope` 加 space 分区共同决定。`space=personal` 的分区条件是 `team_id IS NULL`（个人 memo），`space=team` 是「本组织的 team memo」；而 `memoReadScope` 除了「我写的」，还包括**别人写的** public 正常 memo。聚合表按作者分桶，无法复现这种跨作者语料，所以 `space=personal` 和 `space=team` 保留实时查询。

正常创建路径下这个差异其实看不出来：`resolveMemoTeamId` 规定 visibility 非 private 时必须带 team_id，所以别人写的 public memo 一定有 team_id，会落进 `space=team` 而不是 `space=personal`。**例外是导入与历史行**——`importData` 不写 `team_id`，一条以 `public` 导入的 memo 会是 `team_id IS NULL`，于是它既在 `space=personal` 里、又对所有人可见。只有单用户自托管实例才天然没有这个差异。

**哪些部署形态会真的受益。**

- **单用户自托管（默认形态，主要受益方）**：侧栏和 Memos 兼容客户端的统计都落在快路径上；残下的成本主要是 `tags` 那一次 `memo_tags` 扫描，约等于「带过标签的 memo 条数」——全都不打标签的实例，这项可以忽略。
- **多租户 / 团队 SaaS**：只要用户在工作台切到 `personal` 或 `team` 分区，侧栏统计就退回全表扫，成本与改造前同量级。快路径只覆盖侧栏的 `all` 视图和无 space 的客户端调用。
- 无论哪种形态，**每日一次的定时任务都会对 `memos` 做一次全量分组扫描做校准**（既有 cron，`17 3 * * *` UTC，不新增 trigger）。这是固定的每日成本，换来的是请求侧不再重复扫表。

**怎么自己估算。** 用「单次请求读多少行 × 一天请求多少次」估：

- 改造前，快路径的单次成本约等于 **memo 条数 × 4** 这个量级（多次全量聚合加索引读取）。拿自己实例的 memo 数乘 4，再乘上一天里打开工作台的次数，就能看出会不会逼近 5M。
- 改造后，快路径的单次成本约等于 **历史上有活动的小时数**（聚合表行数）+ **带标签的 memo 条数**（`memo_tags` 行数）。批量导入回填了历史时间戳的话，前一项也可能到千级——比原来少一个量级，但不是常数。
- 带 `space` 的查询仍然是每次请求数次 `memos` 全量扫描，是最容易击穿的入口。
- 自己写脚本调 `/api/app/stats` 时，`days` 参数（默认 84，上限 366）决定 activity 窗口读多宽：值越大读的聚合行越多；带 `space` 时它还会同比拉长原始 memo 的扫描窗口。工作台为了渲染年视图会显式请求 `days=366`。

**怎么读实际用量。** Cloudflare Dashboard 里进入 D1 → 你的数据库 → Metrics，看 `rows read` 曲线；或者按上一小节配置一次 `pnpm setup:usage`，直接在账户页的用量面板看同一口径。面板数据有延迟，击穿后看到的数值未必是当时的峰值，判断余量时留出余量。付费套餐（Standard 起）没有这层限制。

**升级到含聚合表的版本需要手动做什么：不需要。** 新增一张表和一个 migration，纯新增 + 回填，向后兼容——migration 只读 `memos`，不改动任何既有表或列，所以迁移期间和迁移之后旧版本 Worker 都能正常工作。`pnpm deploy` 的执行顺序是「构建前端 → Worker bundle dry-run → 应用远端 migrations → 发布 Worker」，GitHub Action 手动部署（`Deploy to Cloudflare`）跑的是同一条命令，所以两条路径都会在发布新 Worker 之前先建好表；Workers Builds 的自动迁移见 [更新指南](./update.md)。不需要新增变量、binding 或 cron，也没有需要回填的数据——migration 已经把存量 memo 按 UTC 小时回填进聚合表，定时任务随后每天做一次全量校准。

## Cloudflare Access（可选外层防线）

第一轮生产发布建议保留 Access，作为迁移期和纵深防御边界。Access 的职责是保护网络入口，不取代 Better Auth：

- 人类访问：`Allow` identity policy。
- 脚本、MCP 和 Memos-compatible 客户端：`Service Auth` policy + Access Service Token，再使用 FlareMo PAT。
- 公开分享和静态资源：最窄路径的 `Bypass` policy。

### 1. 创建 Access application

Cloudflare Dashboard 里进入 `Zero Trust` -> `Access` -> `Applications` -> `Add an application`，选择 `Self-hosted`。

建议填写：

| 字段 | 建议值 |
| --- | --- |
| Application name | `FlareMo` |
| Application domain | 你的生产域名，例如 `notes.example.com` |
| Session duration | 个人实例可用 `24h` 或 `1 week` |

如果先使用 `workers.dev` 或 Worker Preview URL，可以在 Worker 的 `Settings` -> `Domains & Routes` 里启用 Cloudflare Access，再进入 Access 管理策略。正式使用时更推荐绑定自定义域名，再保护这个域名。

### 2. 配置人类访问 policy

给根域名配置一个 `Allow` policy，只放你自己或明确允许的人。

推荐规则：

| 项 | 建议 |
| --- | --- |
| Policy action | `Allow` |
| Include | 你的邮箱、邮箱域名、GitHub/Google/SSO identity group，或 One-time PIN 的指定邮箱 |
| Exclude | 不需要时留空；不要用 `Everyone` 保护根路径 |

这个 policy 负责外层浏览器访问。通过后，用户仍要在 FlareMo 应用层完成 Better Auth 登录；Cloudflare Access session cookie 不会代替 FlareMo cookie session。

### 3. 创建 Service Token

脚本、MCP、Memos-compatible 客户端通常没有浏览器登录流程，应该使用 Access Service Token 通过外层 policy，再使用 FlareMo PAT 通过应用层。

在 Cloudflare Dashboard 里进入 `Zero Trust` -> `Access` -> `Service Auth` -> `Service Tokens`，创建一个 token，例如：

```text
FlareMo API clients
```

保存创建时显示的 `Client ID` 和 `Client Secret`。`Client Secret` 只显示一次，写到本地密码管理器或部署环境变量里，不要提交到仓库。

本地建议使用：

```bash
export FLAREMO_ACCESS_CLIENT_ID="<client-id>"
export FLAREMO_ACCESS_CLIENT_SECRET="<client-secret>"
```

### 4. 配置机器访问 policy

回到 FlareMo Access application，新增一个 policy：

| 项 | 建议 |
| --- | --- |
| Policy action | `Service Auth` |
| Include | 刚创建的 Service Token |
| Require | 可选；固定网络可加 IP/Country 等额外限制 |

机器客户端请求时发送 Cloudflare Access 要求的两个 header，并额外发送 FlareMo PAT：

```bash
curl "$FLAREMO_URL/api/v1/memos" \
  -H "CF-Access-Client-Id: $FLAREMO_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $FLAREMO_ACCESS_CLIENT_SECRET" \
  -H "Authorization: Bearer $FLAREMO_MEMOS_PAT"
```

MCP 示例：

```bash
curl "$FLAREMO_URL/api/v1/mcp" \
  -H "content-type: application/json" \
  -H "CF-Access-Client-Id: $FLAREMO_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $FLAREMO_ACCESS_CLIENT_SECRET" \
  -H "Authorization: Bearer $FLAREMO_MEMOS_PAT" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

current Memos 风格 MCP 使用根 `/mcp`，同样需要 FlareMo PAT；它是无状态 JSON Streamable HTTP 子集：

```bash
curl "$FLAREMO_URL/mcp" \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -H "CF-Access-Client-Id: $FLAREMO_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $FLAREMO_ACCESS_CLIENT_SECRET" \
  -H "Authorization: Bearer $FLAREMO_MEMOS_PAT" \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}'
```

不要把 Access Service Token 改造成 FlareMo 应用内 token。两种凭据属于不同层：Access 只保护入口，FlareMo PAT 才映射到 D1 中的应用用户。

### 5. 配置公开分享 bypass

公开分享需要让未登录访客访问分享页和分享附件。Cloudflare Access 的路径策略会让更具体的路径覆盖根路径策略，因此给以下路径单独配置 `Bypass`：

- `/share/*`
- `/api/public/shares/*`
- `/file/*`（只为带 `share_token` 的公开附件 URL 提供外层 bypass；无 token 时仍由 FlareMo 应用层认证）
- `/assets/*`

建议做法：

| Path | Policy action | Include |
| --- | --- | --- |
| `/share/*` | `Bypass` | `Everyone` |
| `/api/public/shares/*` | `Bypass` | `Everyone` |
| `/file/*` | `Bypass` | `Everyone` |
| `/assets/*` | `Bypass` | `Everyone` |

只 bypass 这些公开路径，不要 bypass `/api/auth/*`、`/api/app/*`、`/api/v1/*`、`/openapi.json` 或根路径。`/file/*` 同时承载 Memos Web 的私有附件 URL 和带 `share_token` 的公开 URL；如果对它做 Bypass，Worker 仍必须在无 token 分支要求 Better Auth cookie/session bearer、native access JWT 或 PAT，在带 token 分支严格校验 share token、过期时间、撤销状态、memo 状态和附件归属。`Bypass` 会跳过 Access 强制认证，但不会跳过这些 FlareMo 应用层校验；需要认证和审计的机器请求应使用 `Service Auth`，不要用 `Bypass`。

Bypass 只跳过 Cloudflare Access，不跳过 FlareMo 的 share token、过期时间和 memo 状态校验。归档、回收站、删除或过期的分享仍应由 FlareMo 返回不可访问。

### 6. 验证配置

启用 Access 时，未通过外层 policy 的浏览器访问应该看到 Cloudflare Access 登录页；通过 Access 后，未通过 Better Auth 的应用请求仍应被 FlareMo 拒绝：

```bash
curl -I "$FLAREMO_URL"
```

带 Service Token 的 API 请求应该进入 FlareMo：

```bash
curl "$FLAREMO_URL/api/v1/memos" \
  -H "CF-Access-Client-Id: $FLAREMO_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $FLAREMO_ACCESS_CLIENT_SECRET"
```

公开分享路径应该不要求 Access 登录，但无效 token 仍不能读到内容：

```bash
curl -I "$FLAREMO_URL/share/not-a-real-token"
curl -I "$FLAREMO_URL/api/public/shares/not-a-real-token"
```

## Access 配置检查清单

- 根域名或 Worker URL 已创建 Cloudflare Access application。
- 人类访问使用 `Allow` policy，范围只包含允许访问的人。
- Better Auth 的 `FLAREMO_PUBLIC_URL`、`BETTER_AUTH_SECRET` 和 `FLAREMO_BOOTSTRAP_SECRET` 已配置；secret 未写入仓库。
- 已完成一次性 owner bootstrap，成功登录，并创建至少一个需要的 PAT。
- 脚本、MCP 和 Memos-compatible 客户端使用 `Service Auth` policy、Access Service Token 和 FlareMo PAT。
- `Client Secret` 没有写入仓库、issue、PR 或公开日志。
- `/share/*`、`/api/public/shares/*`、`/file/*`、`/assets/*` 有明确 `Bypass` policy；`/file/*` 的应用层 private/share 分支仍然 fail-closed。
- 没有 bypass 根路径、`/api/auth/*`、`/api/app/*`、`/api/v1/*` 或 `/openapi.json`。
- 关闭 Access 前，已在隔离环境验证 native cookie session、PAT、revoke、公开分享和无凭据 `401`。

## 本地开发

```bash
pnpm migrate:local
pnpm dev
```

默认地址：

```text
http://localhost:8787
```

## 升级

应用内左下角的“系统更新”会显示当前版本和最新稳定版本。使用 Workers Builds 的 GitHub 部署可以按 [更新指南](./update.md) 运行更新 workflow、审查升级 PR，并在合并后自动发布。若使用 [GitHub Action 手动部署](./github-action-deploy.md)，合并升级 PR 之后还要再运行一次 `Deploy to Cloudflare`。

手工升级前先看 `CHANGELOG.md` 和 release notes，然后执行：

```bash
pnpm deploy
```

## 验证

部署完成后检查：

```bash
curl -I "$FLAREMO_URL"
curl "$FLAREMO_URL/openapi.json"
```

如果生产实例启用了 Cloudflare Access，未登录访问应看到 Access 登录页；脚本请求必须带 `CF-Access-Client-Id` 和 `CF-Access-Client-Secret`。

无论 Access 是否启用，私有 API 还必须通过 Better Auth cookie session 或 `Authorization: Bearer $FLAREMO_MEMOS_PAT`。仅有 Access headers 不足以访问私有业务数据。
