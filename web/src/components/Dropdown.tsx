import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * The one dropdown for the whole app: a select (Dropdown) and an actions menu (MenuButton) share this popup.
 * It is drawn in a portal on <body>, so no card can clip it, and it sits above everything (z-index 1000).
 * It measures itself: it opens below the trigger, flips above when there is no room, and scrolls inside when it is taller than the space.
 * Open/close takes 120ms. Keys: arrows, Home/End, Enter/Space, Esc, Tab, and type-ahead. Focus goes back to the trigger on close.
 */
export interface Option { value: string; label: string; hint?: string; disabled?: boolean }
type Item = { key: string; label: string; hint?: string; disabled?: boolean; danger?: boolean; href?: string }

const MS = 120, GAP = 6, EDGE = 8

function useAnimatedOpen() {
  const [open, setOpen] = useState(false), [mounted, setMounted] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback(() => { clearTimeout(timer.current); setMounted(true); requestAnimationFrame(() => setOpen(true)) }, [])
  const hide = useCallback(() => { setOpen(false); clearTimeout(timer.current); timer.current = setTimeout(() => setMounted(false), MS) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return { open, mounted, show, hide }
}

function Popup({ trigger, items, mode, selected, onPick, header, label, width, align = 'left', children }: {
  trigger: (p: { ref: React.RefObject<HTMLButtonElement | null>; open: boolean; id: string; listId: string; onKeyDown: (e: React.KeyboardEvent) => void; onClick: () => void }) => ReactNode
  items: Item[]; mode: 'listbox' | 'menu'; selected?: string; onPick: (key: string) => void; header?: ReactNode; label: string; width?: 'trigger' | number; align?: 'left' | 'right'; children?: never
}) {
  const id = useId(), listId = id + '-list'
  const btn = useRef<HTMLButtonElement | null>(null), list = useRef<HTMLDivElement | null>(null)
  const { open, mounted, show, hide } = useAnimatedOpen()
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; minWidth: number; maxHeight: number; up: boolean } | null>(null)
  const typed = useRef({ s: '', t: 0 })
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter(i => i >= 0)

  const close = useCallback((refocus = true) => { hide(); if (refocus) btn.current?.focus() }, [hide])
  const openMenu = useCallback((to?: number) => {
    const at = to ?? Math.max(0, items.findIndex(i => i.key === selected && !i.disabled))
    setActive(items[at] && !items[at].disabled ? at : enabled[0] ?? 0); show()
  }, [items, selected, show]) // eslint-disable-line react-hooks/exhaustive-deps

  // Place it: below if it fits, else above if there is more room there; never outside the window; scroll inside if taller.
  const place = useCallback(() => {
    const b = btn.current, l = list.current; if (!b || !l) return
    const r = b.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight
    const natural = l.scrollHeight + 2
    const below = vh - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE
    const up = natural > below && above > below
    const maxHeight = Math.max(80, Math.min(natural, up ? above : below))
    const w = width === 'trigger' || width === undefined ? r.width : width
    const minWidth = Math.min(Math.max(w, 160), vw - 2 * EDGE)
    let left = align === 'right' ? r.right - minWidth : r.left
    left = Math.min(Math.max(EDGE, left), vw - minWidth - EDGE)
    const top = up ? Math.max(EDGE, r.top - GAP - maxHeight) : r.bottom + GAP
    setPos({ left, top, minWidth, maxHeight, up })
  }, [width, align])
  useLayoutEffect(() => { if (mounted) place() }, [mounted, place, items.length])
  useEffect(() => {
    if (!mounted) return
    const h = () => place(); window.addEventListener('resize', h); window.addEventListener('scroll', h, true)
    return () => { window.removeEventListener('resize', h); window.removeEventListener('scroll', h, true) }
  }, [mounted, place])
  useEffect(() => { if (open) list.current?.focus({ preventScroll: true }) }, [open])
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active, open])
  useEffect(() => {
    if (!mounted) return
    const out = (e: MouseEvent) => { const t = e.target as Node; if (!list.current?.contains(t) && !btn.current?.contains(t)) close(false) }
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out)
  }, [mounted, close])

  const move = (dir: 1 | -1 | 'first' | 'last') => {
    if (!enabled.length) return
    const pos0 = enabled.indexOf(active)
    const next = dir === 'first' ? enabled[0] : dir === 'last' ? enabled[enabled.length - 1] : enabled[(pos0 + dir + enabled.length) % enabled.length]
    setActive(next)
  }
  const pick = (i: number) => { const it = items[i]; if (!it || it.disabled) return; onPick(it.key); close(true) }
  const typeAhead = (ch: string) => {
    const now = Date.now(), t = typed.current
    t.s = now - t.t > 600 ? ch : t.s + ch; t.t = now
    const q = t.s.toLowerCase()
    const from = t.s.length === 1 ? enabled.indexOf(active) + 1 : enabled.indexOf(active)
    const order = [...enabled.slice(from), ...enabled.slice(0, from)]
    const hit = order.find(i => items[i].label.toLowerCase().startsWith(q))
    if (hit !== undefined) setActive(hit)
  }
  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!mounted) openMenu(e.key === 'ArrowUp' ? enabled[enabled.length - 1] : undefined) }
    else if (e.key.length === 1 && mode === 'listbox' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openMenu(); typeAhead(e.key) }
  }
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    else if (e.key === 'Home') { e.preventDefault(); move('first') }
    else if (e.key === 'End') { e.preventDefault(); move('last') }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) }
    else if (e.key === 'Tab') { close(false) }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); typeAhead(e.key) }
  }
  return (<>
    {trigger({ ref: btn, open: mounted, id, listId, onKeyDown: onTriggerKey, onClick: () => (mounted ? close(true) : openMenu()) })}
    {mounted && createPortal(
      <div ref={list} id={listId} role={mode} aria-label={label} tabIndex={-1} aria-activedescendant={`${id}-o${active}`}
        className={'dd-list' + (open ? ' on' : '') + (pos?.up ? ' up' : '')} onKeyDown={onListKey}
        style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, minWidth: pos?.minWidth, maxHeight: pos?.maxHeight, visibility: pos ? 'visible' : 'hidden' }}>
        {header && <div className="dd-head" role="presentation">{header}</div>}
        {items.map((it, i) => {
          const common = { id: `${id}-o${i}`, 'data-i': i, className: 'dd-opt' + (i === active ? ' act' : '') + (it.danger ? ' danger' : '') + (it.key === selected ? ' sel' : ''), 'aria-disabled': it.disabled || undefined, onMouseMove: () => !it.disabled && setActive(i) }
          const body = <><span className="dd-label">{it.label}</span>{it.hint && <span className="dd-hint">{it.hint}</span>}{mode === 'listbox' && it.key === selected && <span className="dd-check" aria-hidden="true">✓</span>}</>
          return mode === 'listbox'
            ? <div key={it.key} role="option" aria-selected={it.key === selected} {...common} onClick={() => pick(i)}>{body}</div>
            : it.href
              ? <a key={it.key} role="menuitem" href={it.href} {...common} onClick={() => { close(false) }}>{body}</a>
              : <div key={it.key} role="menuitem" {...common} onClick={() => pick(i)}>{body}</div>
        })}
      </div>, btn.current?.closest('dialog') ?? document.body)}
  </>)
}

/** A select. `id` goes on the trigger so a <label htmlFor> works. Value is the option's `value`. */
export function Dropdown({ id, value, onChange, options, label, placeholder = 'Choose…', disabled }: {
  id?: string; value: string; onChange: (v: string) => void; options: Option[]; label: string; placeholder?: string; disabled?: boolean
}) {
  const cur = options.find(o => o.value === value)
  return (
    <Popup mode="listbox" label={label} selected={value} items={options.map(o => ({ key: o.value, label: o.label, hint: o.hint, disabled: o.disabled }))} onPick={onChange}
      trigger={t => (
        <button type="button" ref={t.ref} id={id ?? t.id} className="in dd-trigger" aria-haspopup="listbox" aria-expanded={t.open} aria-controls={t.open ? t.listId : undefined} aria-label={undefined} disabled={disabled}
          onKeyDown={t.onKeyDown} onClick={t.onClick}>
          <span className={cur ? '' : 'dd-ph'}>{cur?.label ?? placeholder}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>)} />
  )
}

export interface MenuAction { key: string; label: string; onSelect?: () => void; href?: string; danger?: boolean; disabled?: boolean; hint?: string }
/** An actions menu (account menu and the like). `header` is plain information at the top; it is not an item. */
export function MenuButton({ label, actions, header, children, className = 'theme', align = 'left', style }: {
  label: string; actions: MenuAction[]; header?: ReactNode; children: ReactNode; className?: string; align?: 'left' | 'right'; style?: React.CSSProperties
}) {
  return (
    <Popup mode="menu" label={label} align={align} width="trigger" header={header} items={actions.map(a => ({ key: a.key, label: a.label, hint: a.hint, href: a.href, danger: a.danger, disabled: a.disabled }))}
      onPick={k => actions.find(a => a.key === k)?.onSelect?.()}
      trigger={t => (
        <button type="button" ref={t.ref} id={t.id} className={className} style={style} aria-haspopup="menu" aria-expanded={t.open} aria-controls={t.open ? t.listId : undefined} onKeyDown={t.onKeyDown} onClick={t.onClick}>{children}</button>)} />
  )
}
