import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../fonts.css';
import '../index.css';
import '../theme.css';
import { fontsReady } from '@/lib/fonts-ready';
import { PlatformApp } from './PlatformApp';

void fontsReady().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <PlatformApp />
    </StrictMode>,
  ),
);
