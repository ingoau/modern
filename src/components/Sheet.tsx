import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import './sheet.css'

/**
 * Modal panel. Centered card on desktop, bottom sheet on phones.
 * Drag the grabber down (or press Esc / click the scrim) to dismiss.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  width = 480,
  dark,
  footer,
  bare,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  width?: number
  dark?: boolean
  footer?: ReactNode
  bare?: boolean
}) {
  const drag = useDragControls()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    // Only the top-most sheet reacts to Escape when sheets are stacked.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const roots = document.querySelectorAll('.sheet-root')
      if (panel.current && roots[roots.length - 1]?.contains(panel.current)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Focus moves into the sheet (unless something inside autofocused) and back out on close.
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const t = requestAnimationFrame(() => {
      if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(t)
      if (prev?.isConnected) prev.focus({ preventScroll: true })
    }
  }, [open])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-root" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
          <motion.div
            className="sheet-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            className={`sheet ${dark ? 'sheet-dark' : ''}`}
            style={{ ['--sheet-w' as string]: `${width}px` }}
            initial={{ opacity: 0, y: 60, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 60, scale: 0.97, transition: { duration: 0.2 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.9 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 120 || info.velocity.y > 600) onClose()
            }}
          >
            <div className="sheet-grab" onPointerDown={(e) => drag.start(e)}>
              <span />
            </div>
            {!bare && (
              <header className="sheet-head" onPointerDown={(e) => drag.start(e)}>
                <div className="sheet-title">{title}</div>
                <button className={`icon-btn sm ${dark ? 'dark' : 'sheet-x'}`} onClick={onClose} aria-label="Close" aria-keyshortcuts="Escape" data-shortcut="Esc">
                  <Icon name="close" size={18} stroke={2} />
                </button>
              </header>
            )}
            <div className="sheet-body scroll-y">{children}</div>
            {footer && <div className="sheet-foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function ActionList({
  actions,
}: {
  actions: { label: string; icon?: Parameters<typeof Icon>[0]['name']; onClick: () => void; danger?: boolean; hidden?: boolean }[]
}) {
  return (
    <div className="action-list">
      {actions
        .filter((a) => !a.hidden)
        .map((a) => (
          <button key={a.label} className={`action-row ${a.danger ? 'danger' : ''}`} onClick={a.onClick}>
            {a.icon && <Icon name={a.icon} size={21} />}
            <span>{a.label}</span>
          </button>
        ))}
    </div>
  )
}
