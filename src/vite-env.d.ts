/// <reference types="vite/client" />

import type { M0Probe } from './config';

declare global {
  interface Window {
    /** M0 只读状态探针，供 QA / 离线 smoke 断言；不属于游戏玩法 API。 */
    __SJZ_M0__?: M0Probe;
  }
}

export {};
