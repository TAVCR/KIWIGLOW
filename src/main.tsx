import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { StorefrontPage } from './components/StorefrontPage';
import './style.css';

const path = window.location.pathname.toLowerCase();
const isGithubPagesHost = window.location.hostname.toLowerCase().endsWith('github.io');
const isShopRoute = isGithubPagesHost || path === '/shop' || path === '/shop/';
const LANDING_FONT_PRESET: 'a' | 'b' = 'a';

if (isShopRoute) {
  document.documentElement.setAttribute('data-font-preset', LANDING_FONT_PRESET);
} else {
  document.documentElement.removeAttribute('data-font-preset');
}

ReactDOM.createRoot(document.getElementById('app')!).render(
  <React.StrictMode>
    {isShopRoute ? <StorefrontPage /> : <App />}
  </React.StrictMode>,
);
