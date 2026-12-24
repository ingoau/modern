import { createRoot } from 'react-dom/client'
import './lib/theme'
import './styles/global.css'

// Keys for the backend aren't in the repo; they're set at build time (see .env.example).
const REQUIRED_ENV = ['VITE_FIREBASE_API_KEY', 'VITE_ALGOLIA_APP_ID', 'VITE_ALGOLIA_KEY']
const missing = REQUIRED_ENV.filter((name) => !import.meta.env[name])
const root = createRoot(document.getElementById('root')!)

if (missing.length) {
  // Firebase throws on a missing key, so the app is only loaded once they're all set.
  root.render(
    <main style={{ maxWidth: 520, margin: '15vh auto', padding: 24, lineHeight: 1.5 }}>
      <h1 style={{ fontSize: 22 }}>Missing build settings</h1>
      <p>
        Copy <code>.env.example</code> to <code>.env</code>. Set {missing.map((name, i) => (
          <span key={name}>
            {i ? ', ' : ''}
            <code>{name}</code>
          </span>
        ))} before building. See the README for details.
      </p>
    </main>,
  )
} else {
  void import('./Root').then(({ default: Root }) => root.render(<Root />))
}
