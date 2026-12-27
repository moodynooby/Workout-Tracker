import { render } from 'preact';
import './index.css';
import { App } from './app.tsx';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failures in unsupported contexts
    });
  });
}
