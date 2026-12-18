import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/lib/toast'
import { useProjects } from '@/features/projects/api'
import { useAreas, useSalvarAcessos, useTodosAcessos, type AcessoNovo } from '@/features/acessos/api'
import type { Profile } from '@/types/database.types'

type Nivel = 'nenhum' | 'ver' | 'editar'
const nivelDe = (pode_editar: boolean): Nivel => (pode_editar ? 'editar' : 'ver')

/** O que a pessoa vê e edita: áreas inteiras e projetos avulsos. */
export function AcessosDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const areas = useAreas()
  const projetos = useProjects({ todos: true })
  const todos = useTodosAcessos()
  const salvar = useSalvarAcessos()
  const atuais = useMemo(() => (todos.data ?? []).filter((a) => a.user_id === user.id), [todos.data, user.id])

  const [porArea, setPorArea] = useState<Record<string, Nivel> | null>(null)
  const [avulsos, setAvulsos] = useState<{ project_id: string; nivel: Exclude<Nivel, 'nenhum'> }[] | null>(null)
  const [novoProjeto, setNovoProjeto] = useState('')

  // Começa com o que está gravado, assim que os acessos carregam.
  const areaState = porArea ?? Object.fromEntries(atuais.filter((a) => a.area_id).map((a) => [a.area_id as string, nivelDe(a.pode_editar)]))
  const avulsoState = avulsos ?? atuais.filter((a) => a.project_id).map((a) => ({ project_id: a.project_id as string, nivel: nivelDe(a.pode_editar) as 'ver' | 'editar' }))

  const nomeArea = (id: string) => areas.data?.find((a) => a.id === id)?.nome ?? id
  const listaProjetos = projetos.data ?? []
  const disponiveis = listaProjetos.filter((p) => !avulsoState.some((a) => a.project_id === p.id) && !areaState[p.area_id])

  function salvarTudo() {
    const lista: AcessoNovo[] = [
      ...Object.entries(areaState).filter(([, n]) => n !== 'nenhum').map(([area_id, n]) => ({ area_id, project_id: null, pode_editar: n === 'editar' })),
      ...avulsoState.map((a) => ({ area_id: null, project_id: a.project_id, pode_editar: a.nivel === 'editar' })),
    ]
    salvar.mutate({ userId: user.id, acessos: lista }, {
      onSuccess: () => { toast(`Acessos de ${user.nome} salvos.`); onClose() },
      onError: (e) => toast(`Não foi possível salvar: ${(e as Error).message}`),
    })
  }

  const nivelSelect = (value: Nivel, onChange: (n: Nivel) => void, semNenhum = false) => (
    <select className="input h-9 w-auto rounded-lg py-1" value={value} onChange={(e) => onChange(e.target.value as Nivel)}>
      {!semNenhum && <option value="nenhum">Sem acesso</option>}
      <option value="ver">Só ver</option>
      <option value="editar">Ver e editar</option>
    </select>
  )

  return (
    <Dialog title={`Acessos de ${user.nome}`} onClose={onClose}>
      <div className="space-y-5">
        {(user.role === 'ti' || user.role === 'comercial') && (
          <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
            O perfil {user.role === 'ti' ? 'TI já trabalha no app da TI' : 'Comercial já trabalha no app do Comercial'}. Aqui você libera o outro app ou projetos avulsos.
          </p>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Áreas</h3>
          <p className="text-xs text-slate-500">Libera todos os projetos da área, inclusive os criados depois.</p>
          {(areas.data ?? []).map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
              <span className="text-sm">{a.nome}</span>
              {nivelSelect(areaState[a.id] ?? 'nenhum', (n) => setPorArea({ ...areaState, [a.id]: n }))}
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Projetos avulsos</h3>
          <p className="text-xs text-slate-500">Para liberar só alguns projetos de uma área, sem a área inteira.</p>
          {avulsoState.map((a) => {
            const p = listaProjetos.find((x) => x.id === a.project_id)
            return (
              <div key={a.project_id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
                <span className="min-w-0 truncate text-sm">{p?.nome ?? 'Projeto'}{p && <span className="ml-2 text-xs text-slate-500">{nomeArea(p.area_id)}</span>}</span>
                <div className="flex items-center gap-1">
                  {nivelSelect(a.nivel, (n) => setAvulsos(avulsoState.map((x) => x.project_id === a.project_id ? { ...x, nivel: n as 'ver' | 'editar' } : x)), true)}
                  <button className="btn-ghost px-2 text-red-600" aria-label="Remover projeto" onClick={() => setAvulsos(avulsoState.filter((x) => x.project_id !== a.project_id))}><Trash2 size={14} /></button>
                </div>
              </div>
            )
          })}
          <div className="flex gap-2">
            <select className="input h-9 flex-1 rounded-lg py-1" value={novoProjeto} onChange={(e) => setNovoProjeto(e.target.value)}>
              <option value="">Escolher projeto…</option>
              {disponiveis.map((p) => <option key={p.id} value={p.id}>{p.nome} ({nomeArea(p.area_id)})</option>)}
            </select>
            <button className="btn-ghost rounded-lg border border-slate-200 dark:border-slate-700" disabled={!novoProjeto}
              onClick={() => { setAvulsos([...avulsoState, { project_id: novoProjeto, nivel: 'ver' }]); setNovoProjeto('') }}><Plus size={14} />Adicionar</button>
          </div>
        </section>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={salvar.isPending || todos.isLoading} onClick={salvarTudo}>{salvar.isPending ? 'Salvando…' : 'Salvar acessos'}</button>
        </div>
      </div>
    </Dialog>
  )
}
