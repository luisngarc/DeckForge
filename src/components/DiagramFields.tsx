import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { rectStyle, type Bounds, type Diagram, type Mask } from '../engine/diagram'

interface Props {
  diagram: Diagram
  update: (d: Diagram) => void
  es: boolean
  disabled: boolean
  resolve: (file: string) => Promise<string | undefined>
  attach: (file: File) => Promise<string>
  report: (s: string) => void
}
export default function DiagramFields({ diagram: d, update, es, disabled, resolve, attach, report }: Props) {
  const [url, setUrl] = useState<string>()
  const [selected, select] = useState<number>()
  const [draft, setDraft] = useState<Bounds>()
  const frame = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ x: number; y: number; mask?: Mask } | undefined>(undefined)
  const mask = d.masks.find((m) => m.id === selected) ?? d.masks.at(-1)
  useEffect(() => {
    let active = true
    setUrl(undefined)
    if (d.file)
      void resolve(d.file)
        .then((v) => {
          if (active) setUrl(v)
        })
        .catch((e) => {
          if (active) report(String(e))
        })
    return () => {
      active = false
    }
  }, [d.file, resolve])
  async function pick(file?: File) {
    if (!file || disabled) return
    try {
      const name = await attach(file)
      update({ ...d, file: name })
      report('')
    } catch (e) {
      report(String(e))
    }
  }
  function add(bounds: Bounds) {
    const id = d.next
    update({ ...d, next: id + 1, masks: [...d.masks, { ...bounds, id, label: '' }] })
    select(id)
  }
  function change(m: Mask) {
    update({ ...d, masks: d.masks.map((item) => (item.id === m.id ? m : item)) })
  }
  function point(e: PointerEvent) {
    const r = frame.current!.getBoundingClientRect()
    return {
      x: Math.min(100, Math.max(0, ((e.clientX - r.left) * 100) / r.width)),
      y: Math.min(100, Math.max(0, ((e.clientY - r.top) * 100) / r.height)),
    }
  }
  function bounds(e: PointerEvent): Bounds | undefined {
    const start = anchor.current
    if (!start) return
    const end = point(e),
      m = start.mask
    if (m)
      return {
        x: Math.max(0, Math.min(100 - m.w, m.x + end.x - start.x)),
        y: Math.max(0, Math.min(100 - m.h, m.y + end.y - start.y)),
        w: m.w,
        h: m.h,
      }
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      w: Math.abs(start.x - end.x),
      h: Math.abs(start.y - end.y),
    }
  }
  return (
    <fieldset
      className="diagram-fields"
      disabled={disabled}
      onPaste={(e) => {
        const f = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
        if (f) {
          e.preventDefault()
          void pick(f)
        }
      }}
    >
      <label className="df-field">
        {es ? 'Imagen del diagrama' : 'Diagram image'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </label>
      <label className="df-field">
        {es ? 'Pregunta del diagrama' : 'Diagram prompt'}
        <input
          value={d.title}
          placeholder={es ? '¿Qué elemento está oculto?' : 'Which element is hidden?'}
          onChange={(e) => update({ ...d, title: e.target.value })}
        />
      </label>
      {url && (
        <>
          <p className="df-muted">
            {es
              ? 'Arrastra para tapar una zona. También puedes añadirla y ajustar sus medidas.'
              : 'Drag to cover a region, or add one and adjust its dimensions.'}
          </p>
          <div
            ref={frame}
            className="mask-canvas"
            onPointerDown={(e) => {
              if (disabled || e.button !== 0) return
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              const id = (e.target as HTMLElement).closest<HTMLElement>('[data-mask]')?.dataset.mask
              const moving = d.masks.find((m) => m.id === Number(id))
              if (moving) select(moving.id)
              anchor.current = { ...point(e), mask: moving }
            }}
            onPointerMove={(e) => {
              if (anchor.current) setDraft(bounds(e))
            }}
            onPointerCancel={() => {
              anchor.current = undefined
              setDraft(undefined)
            }}
            onPointerUp={(e) => {
              const b = bounds(e),
                m = anchor.current?.mask
              if (b) {
                if (m) change({ ...m, ...b })
                else if (b.w >= 1 && b.h >= 1) add(b)
              }
              anchor.current = undefined
              setDraft(undefined)
            }}
          >
            <img src={url} draggable={false} alt={d.title || (es ? 'Diagrama' : 'Diagram')} />
            {d.masks.map((m) => (
              <span
                className={'drawn-mask ' + (mask?.id === m.id ? 'selected' : '')}
                key={m.id}
                data-mask={m.id}
                style={rectStyle(m)}
              >
                {m.id}
              </span>
            ))}
            {draft && <i className="mask-drag" style={rectStyle(draft)} />}
          </div>
          <button type="button" className="button" onClick={() => add({ x: 35, y: 35, w: 30, h: 18 })}>
            {es ? 'Añadir zona' : 'Add region'}
          </button>
          {mask && (
            <>
              <label className="df-field">
                {es ? 'Zona seleccionada' : 'Selected region'}
                <select value={mask.id} onChange={(e) => select(Number(e.target.value))}>
                  {d.masks.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="df-field">
                {es ? 'Respuesta de la zona' : 'Region answer'}
                <input value={mask.label} onChange={(e) => change({ ...mask, label: e.target.value })} />
              </label>
              <div className="mask-dimensions">
                {(['x', 'y', 'w', 'h'] as const).map((field, i) => (
                  <label key={field}>
                    {(es ? ['X %', 'Y %', 'Ancho %', 'Alto %'] : ['X %', 'Y %', 'Width %', 'Height %'])[i]}
                    <input
                      type="number"
                      step="1"
                      value={Math.round(mask[field])}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        const limit = { x: 100 - mask.w, y: 100 - mask.h, w: 100 - mask.x, h: 100 - mask.y }
                        change({
                          ...mask,
                          [field]: Math.min(
                            limit[field],
                            Math.max(field === 'w' || field === 'h' ? 1 : 0, n),
                          ),
                        })
                      }}
                    />
                  </label>
                ))}
              </div>
              <button
                className="text-button"
                type="button"
                onClick={() => update({ ...d, masks: d.masks.filter((m) => m.id !== mask.id) })}
              >
                {es ? 'Eliminar zona' : 'Remove region'}
              </button>
            </>
          )}
        </>
      )}
    </fieldset>
  )
}
