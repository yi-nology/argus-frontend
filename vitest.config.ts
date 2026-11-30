import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 纯函数测试用 node 环境（jsdom 与 esbuild 的 TextEncoder 不变量冲突）；
    // 组件测试文件用 `// @vitest-environment jsdom` 单独声明。
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
  },
})
