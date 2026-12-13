import { motion } from 'motion/react'
import { useEffect } from 'react'
import { useDragScroll } from '../lib/useDragScroll'
import { Icon } from './Icon'
import { Thumb } from './Thumb'
import './weekstrip.css'

export type StripItem = {
  id: string
  url: string
  label?: string
  isVideo?: boolean
  locked?: boolean
  note?: string | null
}

export function WeekStrip({
  items,
  onOpen,
  onAdd,
  size = 'md',
  emptyText,
}: {
  items: StripItem[]
  onOpen?: (index: number) => void
  onAdd?: () => void
  size?: 'sm' | 'md' | 'lg'
  emptyText?: string
}) {
  const { ref, edges, scrollBy, update } = useDragScroll<HTMLDivElement>()
  useEffect(update, [items.length, update])

  return (
    <div className={`strip-wrap strip-${size}`}>
      <div className="strip scroll-x" ref={ref}>
        <div className="strip-track">
          {items.map((it, i) => (
            <button
              key={it.id}
              aria-label={`Open ${it.isVideo ? 'video' : 'photo'} ${i + 1}${it.label ? `, ${it.label}` : ''}`}
              className="strip-tile"
              data-media-id={it.url ? it.id : undefined}
              onClick={() => onOpen?.(i)}
            >
              {it.note && !it.url ? (
                <span className="strip-note">{it.note}</span>
              ) : (
                <Thumb src={it.url} alt="" />
              )}
              {it.locked && (
                <span className="strip-lock">
                  <Icon name="key" size={14} stroke={2} />
                </span>
              )}
              {it.isVideo && (
                <span className="strip-video">
                  <Icon name="play" size={12} />
                </span>
              )}
              {it.label && <span className="strip-label">{it.label}</span>}
            </button>
          ))}
          {onAdd && (
            <motion.button
              className="strip-tile strip-add"
              onClick={onAdd}
              aria-label="Add photos" aria-keyshortcuts="N"
              whileTap={{ scale: 0.97 }}
            >
              <Icon name="plus" size={30} stroke={2} />
            </motion.button>
          )}
          {!items.length && !onAdd && emptyText && <div className="strip-empty">{emptyText}</div>}
        </div>
      </div>
      {!edges.start && (
        <button className="strip-arrow left" onClick={() => scrollBy(-1)} aria-label="Scroll left">
          <Icon name="chevron-left" size={18} stroke={2.2} />
        </button>
      )}
      {!edges.end && (
        <button className="strip-arrow right" onClick={() => scrollBy(1)} aria-label="Scroll right">
          <Icon name="chevron-right" size={18} stroke={2.2} />
        </button>
      )}
    </div>
  )
}
