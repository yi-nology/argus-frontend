# argus-frontend 架构基线（Archify）

> 关联 issue：argus-frontend#25 / argus-service#226（Layer 1：吃自己狗粮）。

## 文件

- `docs/architecture/argus-frontend.architecture.json` —— Archify Architecture IR（页面/组件/API/Hook 分层，对齐 `.umirc.ts` 与 `src/` 实际结构）
- `scripts/archify-check.sh` —— 可选工具封装：`archify validate architecture` + `archify code-analysis check --language ts`
- 报告默认输出到 `.archify-report/`（已 gitignore，可用 `ARCHIFY_REPORT_DIR` 覆盖）

## 运行

```bash
# 需要本机可用的 archify（或用 ARGUS_ARCHIFY_BIN 指向 archify/archify/bin/archify.mjs）
npm run check:arch           # validate IR + code-analysis check --language ts
bash scripts/archify-check.sh --validate-only
```

工具解析顺序：`ARGUS_ARCHIFY_BIN` > `PATH` 中的 `archify` > `ARGUS_ARCHIFY_HOME/archify/bin/archify.mjs`；
工具缺失时脚本打印提示并退出 0，不阻断 `npm run lint/typecheck/test/build` 等常规门禁。

## 首次 code-analysis 基线（ts，2026-12-16，Archify v3.3.5）

- 分析文件：92；findings 54（**error 0** / warning 24 / info 30），verdict = attention
- **循环依赖**（`coupling/cycle`，1）：`src → src/components → src` 构成包级依赖分量（含延迟/条件/仅类型边；不构成初始化环，作为结构信号记录）
- **耦合集中/模块体积**（`coupling/concentration`，5）：
  - `src/api/client.ts` 1915 行（阈值 1500）
  - `src/pages` 占分析源码 65%（13,521 / 20,652 行，44 文件）
  - `src/api` / `src/constants` / `src/theme` 各被 6/11 模块依赖（55%，共享内核形态）
- **高复杂度函数**（`complexity/function`，45）：TOP 热点
  - `RepoDirectoryPanel`（`src/components/workbench/RepoDirectoryPanel.tsx`）CC 61 / 527 行
  - `Findings`（`src/pages/Findings.tsx`）CC 58 / 601 行；`FixPush` CC 58 / 369 行
  - `ChatPanel`（`src/pages/Assistant/ChatPanel.tsx`）CC 50 / 470 行
  - `PRDirectoryPanel` CC 39 / 352 行；`PRListPanel` CC 37 / 337 行
  - `useAskStream` CC 36 / 255 行；`ContextPanel` CC 31 / 310 行；`request`（client.ts）CC 30 / 76 行

以上为静态结构诊断的**维护信号**（非缺陷清单），后续重构按 `impactview` / 观测工作台演进单逐步收敛。
