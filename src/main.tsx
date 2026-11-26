import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let rafId = 0;
  let lastX = 50;
  let lastY = 24;

  const commitPointer = () => {
    rafId = 0;
    const root = document.documentElement.style;
    root.setProperty('--glass-x', `${lastX.toFixed(2)}%`);
    root.setProperty('--glass-y', `${lastY.toFixed(2)}%`);
  };

  window.addEventListener(
    'pointermove',
    (ev) => {
      if (ev.pointerType === 'touch') return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      lastX = Math.max(0, Math.min(100, (ev.clientX / w) * 100));
      lastY = Math.max(0, Math.min(100, (ev.clientY / h) * 100));
      if (!rafId) rafId = window.requestAnimationFrame(commitPointer);
    },
    {passive: true},
  );
}

createRoot(document.getElementById('root')!).render(<App />);
