import { useState } from 'react'
import { DEFAULT_SETTINGS, forgetSettings, loadSettings, saveSettings } from '../oracle/byok'

interface KeyViewProps {
  onClose: () => void
}

// Only in the bring-your-own-key build: this page has no server, so the
// visitor's key talks to the model provider straight from the browser.
export default function KeyView({ onClose }: KeyViewProps) {
  const [settings, setSettings] = useState(loadSettings)
  const [notice, setNotice] = useState('')

  const set = (field: keyof typeof settings) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setSettings(prev => ({ ...prev, [field]: e.target.value.trim() }))

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    const saved = saveSettings({
      apiKey: settings.apiKey,
      baseUrl: settings.baseUrl || DEFAULT_SETTINGS.baseUrl,
      model: settings.model || DEFAULT_SETTINGS.model,
    })
    if (saved) onClose()
    else setNotice('This browser would not store the key (private mode?)')
  }

  const handleForget = () => {
    forgetSettings()
    setSettings(DEFAULT_SETTINGS)
    setNotice('Key forgotten')
  }

  return (
    <form className="key-view" onSubmit={handleSave}>
      <h1 className="title">Key</h1>
      <p className="subtitle">the oracle speaks through your own model account</p>

      <label className="field">
        <span>API key</span>
        <input
          className="input"
          type="password"
          value={settings.apiKey}
          onChange={set('apiKey')}
          placeholder="sk-..."
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      </label>

      <details className="key-advanced">
        <summary>another provider or model</summary>
        <label className="field">
          <span>Endpoint (OpenAI-compatible)</span>
          <input className="input" type="url" value={settings.baseUrl} onChange={set('baseUrl')} spellCheck={false} />
        </label>
        <label className="field">
          <span>Model</span>
          <input className="input" type="text" value={settings.model} onChange={set('model')} spellCheck={false} />
        </label>
      </details>

      <p className="key-note">
        The key stays in this browser and is sent only to the endpoint above,
        together with your situation. There is no server in between. Use a key
        with a spending limit, and forget it here on a shared computer.
      </p>

      {notice && <p className="reservoir-notice">{notice}</p>}

      <div className="reservoir-actions">
        <button className="btn-link" type="submit" disabled={!settings.apiKey}>keep</button>
        <button className="btn-link" type="button" onClick={handleForget}>forget</button>
        <button className="btn-link" type="button" onClick={onClose}>back</button>
      </div>
    </form>
  )
}
