import { Tip } from './Tip';
import { createRoot } from 'react-dom/client';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import { App } from './App';
import { startOffline } from './install';
import './styles.css';

startOffline();
/* asks the browser not to clear saved work when the disk runs low */
void navigator.storage?.persist?.().catch(() => {});
createRoot(document.getElementById('root')!).render(<><App /><Tip /></>);
