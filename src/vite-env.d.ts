/// <reference types="vite/client" />

import type { SjzDebugApi } from './app/debug';
import type { M0Probe } from './config';

declare global {
  interface Window {
    /** M0 只读探针类型（M1 起不再注入；保留声明以兼容旧 QA 类型引用）。 */
    __SJZ_M0__?: M0Probe;
    /** M1 测试钩子：仅当 URL 查询串含 `test=1` 时由 App 注入。 */
    __SJZ_DEBUG__?: SjzDebugApi;
  }
}

export {};
