import { Icon } from './Icon'
import { useInstallPrompt } from '../hooks/useInstallPrompt'

/** Bottom banner offering the browser's "add to home screen" flow. */
export function InstallPrompt() {
  const { canInstall, install, dismiss } = useInstallPrompt()

  if (!canInstall) return null

  return (
    <aside className="install-prompt" aria-label="Add event_guide to your home screen">
      <span className="brand-t">T</span>
      <div className="install-prompt-copy">
        <strong>Keep the guide on your phone</strong>
        <small>Add event_guide to your home screen for offline access.</small>
      </div>
      <button className="btn magenta-btn" onClick={install}>Install</button>
      <button className="install-prompt-dismiss" onClick={dismiss} aria-label="Not now">
        <Icon name="close" />
      </button>
    </aside>
  )
}
