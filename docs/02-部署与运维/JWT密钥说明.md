# JWT 密钥配置说明（运维必读）

## 为什么重要
服务端签发/校验登录 token 使用的密钥来自环境变量 `NUXT_JWT_SECRET`。
若未设置，代码会退回一个**固定的默认值**（见 `web-server/nuxt.config.ts` 与 `server/utils/jwt.ts`）。
固定默认密钥意味着任何知道源码的人都能伪造合法 token，属**严重安全隐患**。

## 生产环境必须做
在部署平台（Cloudflare Worker Secrets / VPS 环境变量）中显式设置：

```
NUXT_JWT_SECRET=<一段足够长的随机字符串>
DATABASE_URL=<Neon / Postgres 连接串>
```

生成随机密钥示例：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 本地开发
本地 `pnpm dev` 不加环境变量即可，会使用默认密钥，仅限本机调试，切勿用于线上。
`.dev.vars` 中可放本地变量（已在 `.gitignore` 中忽略，不要提交）。

> 本文件为运维提醒，源自《2026-12-02-Code-Review整改报告》P1#5 项，该项尚未改代码，部署前必须人工确认。
