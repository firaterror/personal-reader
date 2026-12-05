import '@fontsource-variable/literata'
import '@fontsource-variable/literata/wght-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/opendyslexic/400.css'
import '@fontsource/opendyslexic/700.css'
import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import './lib/settings.svelte'

mount(App, { target: document.getElementById('app')! })

// The service worker caches the app so it opens with no connection.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error))
}
