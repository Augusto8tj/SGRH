import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Navegadores antigos ou modos restritos podem recusar SW sem afetar o uso do sistema
      },
    });
  } catch {
    // Segue normalmente sem Service Worker
  }
}

createRoot(document.getElementById('root')!).render(<App />);
