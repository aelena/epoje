import { useState } from 'react'
import { DEFAULT_TEMP, MIN_TEMP, MAX_TEMP, OracleRound } from './types'
import { ask, BYOK } from './oracle'
import { loadSettings } from './oracle/byok'
import { chooseFragments, warmUp } from './oracle/sources'
import { useTheme } from './hooks/useTheme'
import { useReservoir } from './contexts/ReservoirContext'
import EntryView from './components/EntryView'
import WisdomView from './components/WisdomView'
import ReservoirView from './components/ReservoirView'
import KeyView from './components/KeyView'

type Screen = 'oracle' | 'reservoir' | 'key'

function App() {
  const [screen, setScreen] = useState<Screen>('oracle')
  const [situation, setSituation] = useState('')
  const [rounds, setRounds] = useState<OracleRound[]>([])  // oldest first; the last one is live
  const [temperature, setTemperature] = useState(DEFAULT_TEMP)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasKey, setHasKey] = useState(() => !BYOK || !!loadSettings().apiKey)
  const { items: reservoir } = useReservoir()
  const { theme, toggle: toggleTheme } = useTheme()

  const hasStarted = isLoading || rounds.length > 0 || error !== null
  const heatOf = (t: number) => (t - MIN_TEMP) / (MAX_TEMP - MIN_TEMP)

  const handleSituationChange = (value: string) => {
    if (!situation) warmUp()  // first keystroke: start fetching the library and model
    setSituation(value)
  }

  const generate = async (nextTemperature: number) => {
    if (!situation.trim() || isLoading) return
    if (!hasKey) return setScreen('key')

    setTemperature(nextTemperature)
    setIsLoading(true)
    setError(null)
    try {
      const fragments = await chooseFragments(situation, reservoir, heatOf(nextTemperature))
      const wisdoms = await ask({
        situation,
        previous: rounds.flatMap(r => r.wisdoms),
        temperature: nextTemperature,
        fragments,
      })
      setRounds(prev => [...prev, {
        wisdoms,
        selectedIndex: Math.floor(Math.random() * wisdoms.length),
        sources: [...new Set(fragments.map(f => f.source))],
      }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The oracle is silent. Try again.')
    } finally {
      setIsLoading(false)
    }
  }

  // Uneven steps on purpose: heating is quicker than cooling
  const handleMore = () => generate(Math.min(temperature + 0.05 + Math.random() * 0.1, MAX_TEMP))
  const handleLess = () => generate(Math.max(temperature - 0.03 - Math.random() * 0.05, MIN_TEMP))

  // Flipping alternatives only applies to the live (latest) round
  const handleSliderChange = (index: number) => {
    setRounds(prev => prev.map((round, i) => (i === prev.length - 1 ? { ...round, selectedIndex: index } : round)))
  }

  // Copies "situation + phrase" (post-it / workshop format). Returns success for UI feedback.
  const handleCopy = async (roundIndex: number): Promise<boolean> => {
    const round = rounds[roundIndex]
    const wisdom = round?.wisdoms[round.selectedIndex]
    if (!wisdom) return false
    try {
      await navigator.clipboard.writeText(`${situation}\n\n${wisdom}`)
      return true
    } catch {
      return false
    }
  }

  const handleReset = () => {
    setSituation('')
    setRounds([])
    setTemperature(DEFAULT_TEMP)
    setError(null)
  }

  const closeKey = () => {
    setHasKey(!!loadSettings().apiKey)
    setScreen('oracle')
  }

  return (
    <div className="app">
      <button
        className="theme-toggle"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'light' : 'dark'}
      >
        {theme === 'dark' ? '○' : '●'}
      </button>

      {screen === 'reservoir' ? (
        <ReservoirView onClose={() => setScreen('oracle')} />
      ) : screen === 'key' ? (
        <KeyView onClose={closeKey} />
      ) : !hasStarted ? (
        <EntryView
          situation={situation}
          onSituationChange={handleSituationChange}
          onContemplate={() => generate(temperature)}
          reservoirCount={reservoir.length}
          onOpenReservoir={() => setScreen('reservoir')}
          keyStatus={BYOK ? (hasKey ? 'set' : 'needed') : null}
          onOpenKey={() => setScreen('key')}
        />
      ) : (
        <WisdomView
          situation={situation}
          rounds={rounds}
          heatLevel={heatOf(temperature)}
          isLoading={isLoading}
          error={error}
          onSliderChange={handleSliderChange}
          onMore={handleMore}
          onLess={handleLess}
          onCooldown={() => setTemperature(DEFAULT_TEMP)}
          onCopy={handleCopy}
          onReset={handleReset}
          onOpenKey={BYOK ? () => setScreen('key') : null}
        />
      )}
    </div>
  )
}

export default App
