import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/fonts.css';
import './styles/reset.css';
import './styles/tokens.css';
import './styles/utilities.css';
import './styles/app.css';
import './styles/data.css';
import './styles/polish.css';
import './styles/components-v2.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Physia root element was not found.');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
