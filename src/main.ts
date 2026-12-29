import './ui/styles.css';
import { App } from './app/App';

function showBootError(message: string): void {
  const root = document.documentElement;
  root.dataset.sjzError = 'true';
  const status = document.getElementById('boot-status');
  if (status !== null) status.textContent = message;
}

window.addEventListener('error', (event) => {
  if (document.documentElement.dataset.sjzReady === 'true') return;
  if (document.documentElement.dataset.sjzError === 'true') return;
  showBootError(`启动失败：${event.message || '未知错误'}`);
});
window.addEventListener('unhandledrejection', () => {
  if (document.documentElement.dataset.sjzReady === 'true') return;
  if (document.documentElement.dataset.sjzError === 'true') return;
  showBootError('启动失败：初始化过程出现未处理异常');
});

let created: App | null = null;
try {
  created = new App();
} catch (error) {
  showBootError(`启动失败：${error instanceof Error ? error.message : '未知错误'}`);
}

export const app = created;
