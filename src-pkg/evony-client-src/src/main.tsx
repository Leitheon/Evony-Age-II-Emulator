import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/base.css';
import './dev/hooks';

createRoot(document.getElementById('root')!).render(<App />);
