import { useState } from 'react'
import { X } from 'lucide-react'
import { db } from '../db/client'
import type { Deck } from '../db/types'
import { translator, type Language } from '../i18n/strings'
import { Dialog } from './studyCommon'

export default function DeckForm({
  decks,
  deck,
  lang,
  onClose,
  onSaved,
}: {
  decks: Deck[]
  deck?: Deck
  lang: Language
  onClose: () => void
  onSaved: (id?: string) => void
}) {
  const t = translator(lang)
  const [name, setName] = useState(deck?.name ?? '')
  const [description, setDescription] = useState(deck?.description ?? '')
  const [parent, setParent] = useState(deck?.parent_id ?? '')
  const [retention, setRetention] = useState(Math.round((deck?.desired_retention ?? 0.9) * 100))
  const [fresh, setFresh] = useState(deck?.new_cards_per_day ?? 20)
  const [reviews, setReviews] = useState(deck?.max_reviews_per_day ?? 200)
  const [interval, setInterval] = useState(deck?.maximum_interval ?? 36500)
  const [bury, setBury] = useState(deck?.bury_siblings ?? true)
  const [threshold, setThreshold] = useState(deck?.leech_threshold ?? 8)
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  function isChild(candidate: Deck) {
    const seen = new Set<string>()
    let current: Deck | undefined = candidate
    while (current) {
      if (current.id === deck?.id || seen.has(current.id)) return true
      seen.add(current.id)
      current = decks.find((d) => d.id === current?.parent_id)
    }
    return false
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (confirm && deck) {
        await db.deleteDeck(deck.id)
        onSaved()
        return
      }
      const id = await db.saveDeck({
        id: deck?.id,
        name: name.trim(),
        description,
        parent_id: parent || null,
        desired_retention: retention / 100,
        new_cards_per_day: fresh,
        max_reviews_per_day: reviews,
        maximum_interval: interval,
        bury_siblings: bury,
        leech_threshold: threshold,
      })
      onSaved(id)
    } catch (e) {
      setError(String(e))
      setBusy(false)
    }
  }
  return (
    <Dialog label={t(deck ? 'Edit deck' : 'New deck')} onClose={onClose}>
      <form className="simple-form" onSubmit={submit}>
        <div className="section-title">
          <h2>{t(confirm ? 'Delete this deck and its cards?' : deck ? 'Edit deck' : 'New deck')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}>
            <X size={18} />
          </button>
        </div>
        {confirm ? (
          <p>{t('This also deletes its subdecks and review history.')}</p>
        ) : (
          <>
            <label>
              {t('Deck name')}
              <input autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              {t('Description')}
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <label>
              {t('Parent deck')}
              <select value={parent} onChange={(e) => setParent(e.target.value)}>
                <option value="">{t('None')}</option>
                {decks
                  .filter((d) => !isChild(d))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="settings-fields">
              <label>
                {t('Target retention (%)')}
                <input
                  type="number"
                  min="75"
                  max="97"
                  required
                  value={retention}
                  onChange={(e) => setRetention(+e.target.value)}
                />
              </label>
              <label>
                {t('New cards per day')}
                <input
                  type="number"
                  min="0"
                  required
                  value={fresh}
                  onChange={(e) => setFresh(+e.target.value)}
                />
              </label>
              <label>
                {t('Maximum reviews per day')}
                <input
                  type="number"
                  min="0"
                  required
                  value={reviews}
                  onChange={(e) => setReviews(+e.target.value)}
                />
              </label>
            </div>
            <details className="advanced">
              <summary>{t('Advanced scheduling')}</summary>
              <div className="settings-fields">
                <label>
                  {t('Maximum interval (days)')}
                  <input
                    type="number"
                    min="1"
                    max="36500"
                    value={interval}
                    required
                    onChange={(e) => setInterval(+e.target.value)}
                  />
                </label>
                <label>
                  {t('Leech threshold (lapses)')}
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={threshold}
                    required
                    onChange={(e) => setThreshold(+e.target.value)}
                  />
                </label>
              </div>
              <label>
                <input type="checkbox" checked={bury} onChange={(e) => setBury(e.target.checked)} />{' '}
                {t('Bury sibling cards until tomorrow')}
              </label>
            </details>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="form-actions">
          {deck && !confirm && (
            <button className="text-button danger" type="button" onClick={() => setConfirm(true)}>
              {t('Delete deck')}
            </button>
          )}
          <button type="button" className="button" onClick={confirm ? () => setConfirm(false) : onClose}>
            {t('Cancel')}
          </button>
          <button
            className={'button ' + (confirm ? 'destructive' : 'primary')}
            disabled={busy || !name.trim()}
          >
            {t(confirm ? 'Delete deck' : 'Save deck')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
