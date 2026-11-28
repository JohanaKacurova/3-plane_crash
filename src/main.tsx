import React from 'react'
import ReactDOM from 'react-dom/client'
import HomePage from './pages/HomePage'
import MaterialsPage from './pages/MaterialsPage'
import { InstallPrompt } from './components/InstallPrompt'
import { useHashRoute } from './hooks/useHashRoute'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import './index.css'

function Root() {
  const route = useHashRoute()
  return (
    <>
      {route === 'materials' ? <MaterialsPage /> : <HomePage />}
      <InstallPrompt />
    </>
  )
}

registerServiceWorker()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
)
