import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Portal no <body>: nenhum ancestral com transform/animação pode prender o position:fixed.
  return createPortal(
    <div className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-black/50 p-2 sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`card max-h-[calc(100dvh-1rem)] w-full sm:max-h-[90vh] animate-fade-up ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto p-4 sm:p-5`}
        onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-2">
          <h2 className="min-w-0 break-words pt-1 font-semibold">{title}</h2>
          <button className="btn-ghost -mr-1 shrink-0 p-2" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
