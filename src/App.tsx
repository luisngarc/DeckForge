import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  Archive,
  CalendarCheck2,
  ChartNoAxesColumn,
  ChevronRight,
  CircleCheck,
  Folder,
  HardDrive,
  Import,
  Layers2,
  LibraryBig,
  LampDesk,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react'
import { playStudioCue } from './engine/studioSound'
import { db } from './db/client'
import { scheduleVaultSync } from './engine/vaultStartup'
import type { Deck, Library, StudyStats } from './db/types'
import { translator, type Language, type Label } from './i18n/strings'
import { observeRoomDeadline } from './engine/roomBookmark'
import { saveSession } from './engine/sessionMemory'
import './styles/studyTools.css'
import Dashboard from './components/Dashboard'
import { useRoomRain } from './components/useRoomRain'
import DeckTree from './components/DeckTree'

const StudioPreferences = lazy(() => import('./components/StudioPreferences'))
const ReadingRoom = lazy(() => import('./components/ReadingRoom'))
const ExamPlanner = lazy(() => import('./components/ExamPlanner'))
const StatsView = lazy(() => import('./components/StatsView'))
const loadStudy = () => import('./components/StudyStage')
const StudyStage = lazy(loadStudy)
const DeckBook = lazy(() => import('./components/DeckBook'))
const DeckBrowser = lazy(() => import('./components/DeckBrowser'))
const CommandPalette = lazy(() => import('./components/CommandPalette'))
const CardEditorModal = lazy(() => import('./components/CardEditorModal'))
const VaultView = lazy(() => import('./components/VaultView'))
const DeckForm = lazy(() => import('./components/DeckForm'))
const Generator = lazy(() => import('./components/AiGeneratorView'))
const Anki = lazy(() => import('./components/ApkgImportModal'))

const destinations = {
  today: ['Today', CalendarCheck2],
  room: ['Reading room', LampDesk],
  browser: ['Card browser', LibraryBig],
  stats: ['Statistics', ChartNoAxesColumn],
  exam: ['Exam planner', CalendarCheck2],
  generate: ['Generate cards', Sparkles],
  anki: ['Import Anki deck', Import],
  vault: ['Markdown vault', Archive],
  settings: ['Settings', Settings2],
} as const
type Page = keyof typeof destinations | 'deck' | 'study' | 'cram' | 'practice'
function readRoute(): { page: Page; id?: string; tag?: string; fromDeck?: boolean } {
  const [page, id, tag] = location.hash.slice(1).split('/')
  if (
    page === 'deck' ||
    page === 'study' ||
    page === 'cram' ||
    page === 'practice' ||
    Object.hasOwn(destinations, page)
  )
    return {
      page: page as Page,
      id: id ? decodeURIComponent(id) : undefined,
      tag: tag ? decodeURIComponent(tag) : undefined,
    }
  return { page: 'today' }
}
export default function App({ updateApp }: { updateApp?: () => Promise<void> }) {
  const [route, setRoute] = useState(readRoute)
  const [requestedCard, setRequestedCard] = useState<string>()
  useEffect(observeRoomDeadline, [])
  const [library, setLibrary] = useState<Library | null>(null),
    [stats, setStats] = useState<StudyStats | null>(null)
  const [statsDeck, setStatsDeck] = useState('')
  const [statsScope, setStatsScope] = useState('')
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [lang, setLang] = useState<Language>(document.documentElement.lang === 'es' ? 'es' : 'en')
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [collapsed, setCollapsed] = useState(false),
    [drawer, setDrawer] = useState(false),
    [palette, setPalette] = useState(false)
  const [editor, setEditor] = useState<{ noteId?: string; draftId?: string } | null>(null),
    [form, setForm] = useState<{ deck?: Deck } | null>(null)
  const [cram, setCram] = useState(false),
    [tag, setTag] = useState(''),
    [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const serial = useRef(0),
    menuButton = useRef<HTMLButtonElement>(null),
    drawerRef = useRef<HTMLElement>(null)
  const t = translator(lang)
  const refresh = useCallback(async () => {
    const ticket = ++serial.current
    setVersion((v) => v + 1)
    try {
      const lib = await db.library()
      if (ticket === serial.current) {
        setLibrary(lib)
        setError('')
      }
    } catch (e) {
      if (ticket === serial.current) setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void refresh()
    let previous = readRoute()
    const onHash = () => {
      const next = readRoute()
      if (next.page !== 'study' || next.tag !== 'room') setRequestedCard(undefined)
      if (
        ['study', 'cram', 'practice'].includes(previous.page) &&
        !['study', 'cram', 'practice'].includes(next.page)
      )
        void refresh()
      setRoute({ ...next, fromDeck: previous.page === 'deck' && previous.id === next.id })
      previous = next
      setDrawer(false)
      setCram(false)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [refresh])
  const libraryReady = library !== null
  const needsStats = route.page === 'today' || route.page === 'stats'
  const scope = route.page === 'stats' && library?.decks.some((d) => d.id === statsDeck) ? statsDeck : ''
  useEffect(() => {
    if (!libraryReady || !needsStats) return
    let current = true
    void db
      .stats(scope || undefined)
      .then((activity) => {
        if (current) {
          setStats(activity)
          setStatsScope(scope)
        }
      })
      .catch((err) => {
        if (current) setError(String(err))
      })
    return () => {
      current = false
    }
  }, [scope, needsStats, libraryReady, version])
  useEffect(() => {
    if (libraryReady) return scheduleVaultSync(db, refresh)
  }, [libraryReady, refresh])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]:not(.palette-dialog)')
      ) {
        e.preventDefault()
        setPalette((v) => !v)
        setDrawer(false)
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'b' &&
        drawerRef.current &&
        !document.querySelector('dialog[open]') &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault()
        if (innerWidth < 768) setDrawer((v) => !v)
        else setCollapsed((v) => !v)
      }
      if (e.key === 'Escape') setDrawer(false)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  useEffect(() => {
    if (!drawer) return
    const focusable = () =>
      Array.from(
        drawerRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
      ).filter((el) => el.offsetParent !== null)
    focusable()[0]?.focus()
    function trap(e: KeyboardEvent) {
      const elements = focusable()
      if (e.key !== 'Tab' || !elements.length) return
      if (e.shiftKey && document.activeElement === elements[0]) {
        e.preventDefault()
        elements.at(-1)?.focus()
      } else if (!e.shiftKey && document.activeElement === elements.at(-1)) {
        e.preventDefault()
        elements[0].focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      menuButton.current?.focus()
    }
  }, [drawer])
  function go(page: Page, id?: string, tag?: string) {
    if (
      (page === 'deck' && (route.page !== 'deck' || route.id !== id)) ||
      (page === 'study' && id && route.page !== 'deck')
    )
      playStudioCue('book')
    location.hash =
      page +
      (id || tag ? '/' + encodeURIComponent(id ?? '') : '') +
      (tag ? '/' + encodeURIComponent(tag) : '')
    setDrawer(false)
    setPalette(false)
    setCram(false)
  }
  function startPractice(ids: string[], origin?: string) {
    if (!ids.length) return
    const id = crypto.randomUUID()
    const path = '#practice/' + id + (origin ? '/' + encodeURIComponent(origin) : '')
    saveSession({
      path, name: lang === 'es' ? 'Práctica dirigida' : 'Focused practice',
      selection: ids, remaining: ids.length, reviews: [], revealed: false, progress: 0,
      elapsed: 0, cardElapsed: 0, buried: [], target: 0, paused: false, saved: Date.now(),
    })
    go('practice', id, origin)
  }
  function exitStudy() {
    if (roomStudy) go('room')
    else if (route.page === 'practice' && route.tag === 'stats') go('stats')
    else if (route.page === 'practice' && route.tag === 'browser') go('browser')
    else if (route.page === 'practice' && route.tag?.startsWith('deck:')) go('deck', route.tag.slice(5))
    else if (deck) go('deck', deck.id)
    else go('today')
  }
  function changeTheme() {
    const next = !dark
    setDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? '#201e1b' : '#f3eddf')
    localStorage.setItem('deckforge-theme', next ? 'dark' : 'light')
  }
  function changeLang(next: Language) {
    setLang(next)
    document.documentElement.lang = next
    localStorage.setItem('deckforge-language', next)
  }
  const decks = library?.decks ?? [],
    deck = decks.find((d) => d.id === route.id)
  function newCard() {
    if (!decks.length) setForm({})
    else setEditor({})
    setPalette(false)
  }
  const loading = (
    <p role="status" className="loading">
      {t('Loading your workspace…')}
    </p>
  )
  const inStudy = ['study', 'cram', 'practice'].includes(route.page)
  const chapter = ['browser', 'vault', 'anki', 'stats', 'exam', 'settings', 'generate'].includes(route.page)
  const roomStudy = (route.page === 'study' || route.page === 'practice') && route.tag === 'room'
  const roomPractice = roomStudy && route.page === 'practice'
  const roomActive = route.page === 'room' || roomStudy
  const rain = useRoomRain(roomActive)
  const title =
    route.page === 'deck'
      ? deck?.name
      : t(inStudy ? 'Study' : destinations[route.page as keyof typeof destinations][0])
  function toggleCram() {
    setCram((value) => !value)
    setTag('')
  }
  function nav(id: keyof typeof destinations) {
    const [label, Icon] = destinations[id]
    return (
      <button
        key={id}
        className={'nav-link ' + (route.page === id ? 'active' : '')}
        aria-current={route.page === id ? 'page' : undefined}
        onClick={() => go(id)}
      >
        <Icon size={17} />
        <span>{t(label)}</span>
        {id === 'today' && library && <small>{decks.reduce((n, d) => n + d.due + d.new_count, 0)}</small>}
      </button>
    )
  }
  return (
    <div
      className={
        'app-shell ' +
        (collapsed ? 'collapsed ' : '') +
        (drawer ? 'drawer-open ' : '') +
        (inStudy ? 'studying' : '')
      }
    >
      <audio
        ref={rain.audio}
        loop
        preload="none"
        src={roomActive ? '/audio/library-rain.m4a' : undefined}
        onPlay={() => rain.setPlaying(true)}
        onPause={() => rain.setPlaying(false)}
      />
      {!inStudy && !drawer && (
        <button className="skip-navigation" onClick={() => document.getElementById('main-content')?.focus()}>
          {lang === 'es' ? 'Saltar al contenido' : 'Skip to content'}
        </button>
      )}
      {!inStudy && (
        <>
          <button
            aria-hidden={!drawer}
            tabIndex={-1}
            aria-label={t('Close')}
            className="scrim"
            onClick={() => setDrawer(false)}
          />
          <aside ref={drawerRef} className="sidebar" aria-label={t('Workspace')}>
            <div className="brand-row">
              <button className="brand" onClick={() => go('today')}>
                <img alt="" src="/icon.svg" width="32" height="32" />
                <span>DeckForge</span>
              </button>
              <button
                className="icon-btn collapse-control"
                aria-label={t('Collapse sidebar')}
                onClick={() => setCollapsed(true)}
              >
                <PanelLeftClose size={16} />
              </button>
              <button
                className="icon-btn drawer-close"
                onClick={() => setDrawer(false)}
                aria-label={t('Close')}
              >
                <X size={18} />
              </button>
            </div>
            <button
              className="search-trigger"
              onClick={() => {
                setDrawer(false)
                setPalette(true)
              }}
            >
              <Search size={16} />
              <span>{t('Find anything…')}</span>
              <kbd>⌘ K</kbd>
            </button>
            <nav>
              <h2 className="nav-heading">{t('Workspace')}</h2>
              {(['today', 'room', 'browser', 'stats'] as const).map(nav)}
              <h2 className="nav-heading">{t('Tools')}</h2>
              {(['exam', 'generate', 'anki', 'vault'] as const).map(nav)}
              <div className="nav-heading with-action">
                <h2>{t('Your decks')}</h2>
                <button
                  className="icon-btn"
                  onClick={() => {
                    setDrawer(false)
                    setForm({})
                  }}
                  aria-label={t('New deck')}
                >
                  <Plus size={15} />
                </button>
              </div>
              <DeckTree
                decks={decks}
                selected={route.page === 'deck' ? route.id : undefined}
                onSelect={(id) => go('deck', id)}
                lang={lang}
              />
            </nav>
            <div className="sidebar-foot">
              {nav('settings')}
              <div className="local-status">
                <HardDrive size={19} />
                <div>
                  <strong>{t('Local workspace')}</strong>
                  <small>
                    <i className="dot due" />
                    SQLite{library ? ' · ' + library.storage : ''}
                  </small>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}
      <main id="main-content" tabIndex={-1} className="main-pane" inert={drawer || undefined}>
        {!inStudy && (
          <header className="app-bar">
            <button
              className="icon-btn mobile-menu"
              ref={menuButton}
              onClick={() => setDrawer(true)}
              aria-label={t('Open menu')}
            >
              <Menu size={20} />
            </button>
            {collapsed && (
              <button
                className="icon-btn restore-side"
                onClick={() => setCollapsed(false)}
                aria-label={t('Expand sidebar')}
              >
                <PanelLeftOpen size={18} />
              </button>
            )}
            <span className="crumb-home">
              <Layers2 size={16} />
              {t('Workspace')}
            </span>
            <ChevronRight size={13} className="crumb-divider" />
            <span className="crumb-current">{title}</span>
            <button
              aria-label={t(dark ? 'Light' : 'Dark')}
              className="icon-btn theme-control"
              onClick={changeTheme}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </header>
        )}
        <div className={inStudy ? 'study-wrap' : 'content'} data-page={route.page} data-chapter={chapter || undefined}>
          {error && (
            <div role="alert" className="error-panel">
              {error}{' '}
              <button className="button" onClick={() => void refresh()}>
                {t('Retry')}
              </button>
            </div>
          )}
          {route.page === 'today' && (
            <Dashboard
              onChange={refresh}
              practice={(id) => startPractice([id])}
              library={library}
              stats={statsScope ? null : stats}
              lang={lang}
              study={(id, minutes) => go('study', id, minutes ? String(minutes) : undefined)}
              importDeck={() => go('anki')}
              editDraft={(noteId, draftId) => setEditor({ noteId, draftId })}
              preloadStudy={() => {
                void loadStudy().catch(() => {})
              }}
              openRoom={() => go('room')}
              browse={() => go('browser')}
              openDeck={(id) => go('deck', id)}
              newDeck={() => setForm({})}
              openStats={() => go('stats')}
              newCard={newCard}
            />
          )}
          {!library && !error && route.page !== 'today' && loading}
          <Suspense fallback={loading}>
            {library && (
              <>
                {route.page === 'room' && (
                  <ReadingRoom
                    lang={lang}
                    rain={rain}
                    decks={decks}
                    onStudy={(id) => go('study', id, 'room')}
                    onResume={(place) => {
                      setRequestedCard(place.cardId)
                      go('study', place.scope || undefined, 'room')
                    }}
                  />
                )}
                {inStudy && (
                  <StudyStage
                    key={[route.page, route.id, route.tag].join('/')}
                    roomRain={roomStudy ? rain : undefined}
                    requestedCard={roomStudy ? requestedCard : undefined}
                    roomPracticeId={roomPractice ? route.id : undefined}
                    onReadMarkedCard={(id) => go('practice', id, 'room')}
                    onContinueDeck={(id) => go('study', id, 'room')}
                    openingDeck={route.fromDeck ? undefined : deck}
                    path={location.hash}
                    minutes={
                      route.page === 'study' && ['5', '10', '20'].includes(route.tag ?? '')
                        ? Number(route.tag)
                        : 0
                    }
                    practice={route.page === 'practice'}
                    onPractice={(ids) => startPractice(ids)}
                    deckId={route.page === 'practice' ? undefined : route.id}
                    deckName={
                      roomPractice ? (lang === 'es' ? 'Marcapáginas · Práctica libre' : 'Bookmark · Free practice') :
                      route.page === 'practice'
                        ? lang === 'es'
                          ? 'Práctica dirigida'
                          : 'Focused practice'
                        : (deck?.name ?? t('All decks'))
                    }
                    decks={decks}
                    lang={lang}
                    cram={route.page !== 'study'}
                    filter={route.tag}
                    version={version}
                    onExit={exitStudy}
                  />
                )}
                {(route.page === 'browser' || route.page === 'deck') && (
                  <>
                    {deck ? (
                      <DeckBook
                        key={deck.id}
                        deck={deck}
                        lang={lang}
                        study={() => go('study', deck.id)}
                        edit={() => setForm({ deck })}
                        add={newCard}
                        freeStudy={() => go('cram', deck.id)}
                        cram={toggleCram}
                        cramOpen={cram}
                      />
                    ) : (
                      <>
                        <div className="page-title">
                          <h1>{t(route.page === 'deck' ? 'Deck library' : 'Card browser')}</h1>
                          <button className="button" onClick={newCard}>
                            <Plus size={16} />
                            {t('New card')}
                          </button>
                        </div>
                        <div className="deck-tools">
                          <button className="button" aria-expanded={cram} onClick={toggleCram}>
                            <Zap size={15} />
                            {t('Cram')}
                          </button>
                        </div>
                      </>
                    )}
                    {cram && (
                      <form
                        className="panel cram-form"
                        onSubmit={(e) => {
                          e.preventDefault()
                          go('cram', deck?.id, tag.trim().replace(/^#/, ''))
                        }}
                      >
                        <h2>{t('Cram session')}</h2>
                        <p>{t('Practice without changing your schedule.')}</p>
                        <label>
                          {t('Filter by tag (optional)')}
                          <input value={tag} onChange={(e) => setTag(e.target.value)} />
                        </label>
                        <button className="button primary">{t('Start practice')}</button>
                      </form>
                    )}
                    <DeckBrowser
                      lang={lang}
                      decks={decks}
                      deckId={route.id}
                      version={version}
                      onCreate={newCard}
                      onPractice={(ids) => startPractice(ids, route.id ? 'deck:' + route.id : 'browser')}
                      onEdit={(noteId) => setEditor({ noteId })}
                      onChange={refresh}
                    />
                  </>
                )}
                {route.page === 'exam' && <ExamPlanner lang={lang} decks={decks} />}
                {route.page === 'vault' && <VaultView lang={lang} onChange={refresh} />}
                {route.page === 'stats' &&
                  (stats ? (
                    <StatsView
                      stats={statsScope === scope ? stats : null}
                      lang={lang}
                      decks={decks}
                      deckId={scope}
                      onDeck={setStatsDeck}
                      practice={(ids) => startPractice(ids, 'stats')}
                    />
                  ) : (
                    loading
                  ))}
                {route.page === 'generate' && <Generator lang={lang} decks={decks} onChange={refresh} />}
                {route.page === 'anki' && <Anki lang={lang} onChange={refresh} />}
                {route.page === 'settings' && (
                  <>
                    <div className="page-title">
                      <h1>{t('Settings')}</h1>
                    </div>
                    <section className="panel settings">
                      <h2><Sparkles size={19}/>{lang === 'es' ? 'Mi proveedor de IA' : 'My AI provider'}</h2>
                      <button className="button" onClick={() => go('generate')}>{lang === 'es' ? 'Conectar mi IA' : 'Connect my AI'}</button>
                    </section>
                    <section className="panel settings">
                      <h2>
                        <SlidersHorizontal size={19} />
                        {t('Appearance')}
                      </h2>
                      <label>
                        {t('Language')}
                        <select value={lang} onChange={(e) => changeLang(e.target.value as Language)}>
                          <option value="en">English</option>
                          <option value="es">Español</option>
                        </select>
                      </label>
                      <label>
                        {t('Theme')}
                        <select value={dark ? 'dark' : 'light'} onChange={changeTheme}>
                          <option value="light">{t('Light')}</option>
                          <option value="dark">{t('Dark')}</option>
                        </select>
                      </label>
                    </section>
                    <StudioPreferences lang={lang} />
                    <section className="panel settings">
                      <h2>
                        <HardDrive size={19} />
                        {t('Storage and backups')}
                      </h2>
                      <p>SQLite · {library.storage}</p>
                      <p>{t('Use the Markdown vault to import or export your collection.')}</p>
                      <button className="button" onClick={() => go('vault')}>
                        <Folder size={16} />
                        {t('Markdown vault')}
                      </button>
                    </section>
                    <section className="panel settings">
                      <h2>{t('Demo decks')}</h2>
                      <button
                        className="button"
                        onClick={() =>
                          void db
                            .resetDemo()
                            .then(refresh)
                            .catch((e) => setError(String(e)))
                        }
                      >
                        <CircleCheck size={16} />
                        {t('Restore demo decks')}
                      </button>
                    </section>
                  </>
                )}
              </>
            )}
          </Suspense>
        </div>
      </main>
      {updateApp && !updateDismissed && !editor && !inStudy && (
        <aside className="update-toast" aria-label={t('Update available')}>
          <span role="status">{t('Update available')}</span>
          <button
            className="button primary"
            onClick={() => void updateApp().catch((e) => setError(String(e)))}
          >
            {t('Update')}
          </button>
          <button className="icon-btn" aria-label={t('Close')} onClick={() => setUpdateDismissed(true)}>
            <X size={16} />
          </button>
        </aside>
      )}
      <Suspense fallback={null}>
        {form && (
          <DeckForm
            decks={decks}
            deck={form.deck}
            lang={lang}
            onClose={() => setForm(null)}
            onSaved={(id) => {
              setForm(null)
              void refresh()
              go(id ? 'deck' : 'today', id)
            }}
          />
        )}
        {editor && (
          <CardEditorModal
            decks={decks}
            deckId={route.id}
            noteId={editor.noteId}
            draftId={editor.draftId}
            lang={lang}
            onClose={() => setEditor(null)}
            onSaved={(keepOpen) => {
              if (!keepOpen) setEditor(null)
              void refresh()
            }}
          />
        )}
        {palette && (
          <CommandPalette
            lang={lang}
            decks={decks}
            onClose={() => setPalette(false)}
            onDeck={(id) => go('deck', id)}
            onEdit={(noteId) => {
              setPalette(false)
              setEditor({ noteId })
            }}
            actions={[
              { label: t('New card'), run: newCard },
              ...(['today', 'room', 'browser', 'stats', 'vault', 'generate', 'anki', 'exam'] as const).map(
                (id) => ({
                  label: t(destinations[id][0] as Label),
                  run: () => go(id),
                }),
              ),
              { label: t('Theme'), run: changeTheme },
            ]}
          />
        )}
      </Suspense>
    </div>
  )
}
