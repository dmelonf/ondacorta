import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
import flagFontUrl from 'country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url';
import './styles.css';
import App from './App';
import { APP } from './config/app';
import { ui } from './i18n';

// Text uses the device's own font (Roboto on Android, San Francisco on iPhone); nothing to download.
// Windows does not draw flag emojis; load a self-hosted flag font only there.
polyfillCountryFlagEmojis('Twemoji Country Flags', flagFontUrl);

// The page's language and title follow the interface language (index.html has the Spanish ones).
document.documentElement.lang = ui.htmlLang;
document.title = `${APP.name} · ${ui.pageTitle}`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
