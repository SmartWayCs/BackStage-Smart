import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, ImagePlus, Play, X } from 'lucide-react'
import clsx from 'clsx'
import { toast } from '@/lib/toast'

const MAX_BYTES = 50 * 1024 * 1024
const ACCEPT = 'image/*,video/*,application/pdf'

function filtra(list: FileList | File[] | null) {
  const ok: File[] = []
  for (const f of Array.from(list ?? [])) {
    if (f.size > MAX_BYTES) toast(`“${f.name}” passa de 50 MB.`)
    else if (!/^(image|video)\//.test(f.type) && f.type !== 'application/pdf') toast(`“${f.name}”: envie imagem, vídeo ou PDF.`)
    else ok.push(f)
  }
  return ok
}

/** Miniaturas dos arquivos escolhidos (ainda não enviados), com botão de tirar. */
function Previews({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  const urls = useMemo(() => files.map((f) => (/^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : '')), [files])
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])
  if (!files.length) return null
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="group relative aspect-video overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800" title={f.name}>
          {f.type.startsWith('image/') && <img src={urls[i]} alt={f.name} className="size-full object-cover" />}
          {f.type.startsWith('video/') && <>
            <video src={`${urls[i]}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
            <span className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-black/60 p-1.5 text-white"><Play size={14} fill="currentColor" /></span></span>
          </>}
          {!urls[i] && <span className="grid size-full place-items-center gap-1 p-2 text-center text-xs text-slate-500"><FileText size={18} /><span className="line-clamp-2 break-all">{f.name}</span></span>}
          <button type="button" onClick={() => onRemove(i)} aria-label={`Tirar ${f.name}`}
            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-red-600"><X size={12} /></button>
        </li>
      ))}
    </ul>
  )
}

/** Área para arrastar ou escolher imagens, vídeos e PDFs (até 50 MB cada). Também aceita colar print (Ctrl+V). */
export function FileDrop({ files, onChange, compact }: { files: File[]; onChange: (f: File[]) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const add = (list: FileList | File[] | null) => {
    const ok = filtra(list)
    if (ok.length) onChange([...files, ...ok])
  }

  return (
    <div className="space-y-2" onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files) } }}>
      <input ref={input} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <button type="button" onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}
        className={clsx('flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm transition',
          compact ? 'px-3 py-2' : 'flex-col px-4 py-5',
          over ? 'border-brand bg-brand/5 text-brand' : 'border-slate-300 text-slate-500 hover:border-brand hover:text-brand dark:border-slate-600')}>
        <ImagePlus size={compact ? 15 : 22} />
        <span>{compact ? 'Anexar imagem ou vídeo' : <>Arraste prints e vídeos aqui ou <strong>clique para escolher</strong></>}</span>
        {!compact && <span className="text-xs text-slate-400">Imagem, vídeo ou PDF, até 50 MB cada. Dá para colar print com Ctrl+V.</span>}
      </button>
      <Previews files={files} onRemove={(i) => onChange(files.filter((_, j) => j !== i))} />
    </div>
  )
}
