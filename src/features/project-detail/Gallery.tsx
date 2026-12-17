import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Download, FileText, ImagePlus, Play, Trash2, X } from 'lucide-react'
import { isImageName, isVideoName } from '@/lib/utils'
import { toast } from '@/lib/toast'
import { useSignedUrls } from './api'
/** O que a galeria precisa de um anexo: serve para anexos de etapa e de pedido. */
type Arquivo = { id: string; nome: string; arquivo_url: string }

const MAX_BYTES = 50 * 1024 * 1024
const isMedia = (nome: string) => isImageName(nome) || isVideoName(nome)

/** Botão que abre o seletor de arquivos (várias imagens, vídeos ou PDFs de até 50 MB). */
export function UploadButton({ onFiles, busy, label = 'Adicionar imagens ou vídeos' }: { onFiles: (files: File[]) => void; busy?: boolean; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  function pick(files: FileList | null) {
    const ok: File[] = []
    for (const f of Array.from(files ?? [])) {
      if (f.size > MAX_BYTES) toast(`“${f.name}” passa de 50 MB.`)
      else ok.push(f)
    }
    if (ok.length) onFiles(ok)
    if (input.current) input.current.value = ''
  }
  return (
    <>
      <input ref={input} type="file" multiple hidden accept="image/*,video/*,application/pdf" onChange={(e) => pick(e.target.files)} />
      <button type="button" className="btn-ghost rounded-lg border border-dashed border-slate-300 dark:border-slate-600" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus size={14} />{busy ? 'Enviando…' : label}
      </button>
    </>
  )
}

/** Tela cheia para ver a imagem ou tocar o vídeo, com setas para navegar. */
function Lightbox({ images, urls, start, onClose }: { images: Arquivo[]; urls: Record<string, string>; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  const go = (d: number) => setI((x) => (x + d + images.length) % images.length)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const cur = images[i]!
  const url = urls[cur.arquivo_url]
  return createPortal(
    <div className="fixed inset-0 z-50 grid animate-fade-in place-items-center bg-black/85 p-4" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label="Mídia ampliada">
      <button className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" onClick={onClose} aria-label="Fechar"><X size={20} /></button>
      {images.length > 1 && <>
        <button className="absolute left-1 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/40 sm:left-4 sm:bg-white/10 p-2 text-white hover:bg-white/20" onMouseDown={(e) => e.stopPropagation()} onClick={() => go(-1)} aria-label="Anterior"><ChevronLeft size={24} /></button>
        <button className="absolute right-1 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/40 sm:right-4 sm:bg-white/10 p-2 text-white hover:bg-white/20" onMouseDown={(e) => e.stopPropagation()} onClick={() => go(1)} aria-label="Próxima"><ChevronRight size={24} /></button>
      </>}
      <figure className="flex max-h-full max-w-5xl flex-col items-center gap-3" onMouseDown={(e) => e.stopPropagation()}>
        {!url ? <div className="skeleton h-64 w-[min(24rem,85vw)]" />
          : isVideoName(cur.nome)
            ? <video key={cur.id} src={url} controls autoPlay playsInline className="max-h-[80vh] max-w-full rounded-lg bg-black shadow-2xl" />
            : <img src={url} alt={cur.nome} className="max-h-[80vh] max-w-full rounded-lg object-contain shadow-2xl" />}
        <figcaption className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-white/80">
          <span className="break-all">{cur.nome}</span><span className="tabular-nums text-white/50">{i + 1}/{images.length}</span>
          {url && <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 hover:text-white"><Download size={14} />Abrir</a>}
        </figcaption>
      </figure>
    </div>,
    document.body,
  )
}

/** Grade de miniaturas (imagens e vídeos) e chips (outros arquivos). Clique abre a mídia grande. */
export function Gallery<T extends Arquivo>({ items, canEdit, onDelete, empty = 'Nenhuma imagem ainda.', compact }: { items: T[]; canEdit: boolean | ((a: T) => boolean); onDelete: (a: T) => void; empty?: string; compact?: boolean }) {
  const can = (a: T) => (typeof canEdit === 'function' ? canEdit(a) : canEdit)
  const urls = useSignedUrls(items.map((a) => a.arquivo_url)).data ?? {}
  const [open, setOpen] = useState<number | null>(null)
  const images = items.filter((a) => isMedia(a.nome))
  const files = items.filter((a) => !isMedia(a.nome))

  if (!items.length) return empty ? <p className="text-sm text-slate-500">{empty}</p> : null
  return (
    <div className="space-y-3">
      {images.length > 0 && (
        <ul className={compact ? 'grid grid-cols-3 gap-2 sm:grid-cols-4' : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4'}>
          {images.map((a, idx) => (
            <li key={a.id} className="group relative aspect-video overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              <button type="button" className="size-full" onClick={() => setOpen(idx)} aria-label={`Ampliar ${a.nome}`}>
                {!urls[a.arquivo_url] ? <span className="skeleton block size-full" />
                  : isVideoName(a.nome)
                    ? <>
                        <video src={`${urls[a.arquivo_url]}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover transition duration-300 group-hover:scale-105" />
                        <span className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-black/60 p-2.5 text-white"><Play size={18} fill="currentColor" /></span></span>
                      </>
                    : <img src={urls[a.arquivo_url]} alt={a.nome} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />}
              </button>
              {can(a) && (
                <button type="button" className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100 [@media(hover:none)]:opacity-100" aria-label={`Excluir ${a.nome}`}
                  onClick={() => { if (window.confirm(`Excluir “${a.nome}”?`)) onDelete(a) }}><Trash2 size={13} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm dark:border-slate-700">
              <FileText size={14} className="text-slate-400" />
              {urls[a.arquivo_url] ? <a className="max-w-48 truncate hover:underline" href={urls[a.arquivo_url]} target="_blank" rel="noopener">{a.nome}</a> : <span className="max-w-48 truncate">{a.nome}</span>}
              {can(a) && <button type="button" className="text-slate-400 hover:text-red-600" aria-label={`Excluir ${a.nome}`} onClick={() => { if (window.confirm(`Excluir “${a.nome}”?`)) onDelete(a) }}><Trash2 size={13} /></button>}
            </li>
          ))}
        </ul>
      )}
      {open !== null && <Lightbox images={images} urls={urls} start={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
