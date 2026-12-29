import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

/**
 * SJZ 构建 / 测试统一配置。
 *
 * - 生产构建：Vite 8（Rolldown）+ vite-plugin-singlefile，把全部 JS/CSS 内联进唯一 HTML，
 *   输出文件名固定为 dist/game.html，可 file:// 双击离线打开，0 外链。
 * - 测试：Vitest 5（node 环境；M0 的单测只覆盖纯 TS 模块，不依赖 Phaser / DOM）。
 */
export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile({
      outputFileName: 'game.html',
      removeViteModuleLoader: true,
    }),
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    reportCompressedSize: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tools/tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['e2e/**', 'tests/e2e/**', 'node_modules/**', 'dist/**', 'playwright-report/**'],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/main.ts', 'src/scenes/**'],
    },
  },
});
