import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import type { CargoNivel, Database } from '@/types/database.types'

export type Area = Database['public']['Tables']['areas']['Row']
export type Acesso = Database['public']['Tables']['acessos']['Row']
/** Um acesso a gravar: uma área inteira ou um projeto avulso, só ver ou também editar. */
export type AcessoNovo = { area_id: string | null; project_id: string | null; pode_editar: boolean }

export function useAreas() {
  return useQuery({
    queryKey: ['areas'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('areas').select('*').order('nome')
      if (error) throw error
      return data
    },
  })
}

/** Os acessos de todo mundo (só a TI consegue ler os dos outros). */
export function useTodosAcessos(enabled = true) {
  return useQuery({
    queryKey: ['acessos', 'todos'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('acessos').select('*')
      if (error) throw error
      return data
    },
  })
}

/** Os acessos de quem está logado. */
export function useMeusAcessos() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['acessos', 'meus', profile?.id],
    enabled: !!profile?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from('acessos').select('*').eq('user_id', profile!.id)
      if (error) throw error
      return data
    },
  })
}

/** Se quem está logado pode editar o projeto: pergunta ao banco, que aplica a mesma regra do RLS. */
export function usePodeEditarProjeto(projectId: string | undefined) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['acessos', 'pode-editar', profile?.id, projectId],
    enabled: !!projectId && !!profile,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pode_editar_projeto', { p_project: projectId! })
      if (error) throw error
      return data
    },
  })
}

/** Troca todos os acessos de uma pessoa pela lista nova. */
export function useSalvarAcessos() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, acessos }: { userId: string; acessos: AcessoNovo[] }) => {
      const { error: delError } = await supabase.from('acessos').delete().eq('user_id', userId)
      if (delError) throw delError
      if (acessos.length) {
        const { error } = await supabase.from('acessos').insert(acessos.map((a) => ({ ...a, user_id: userId })))
        if (error) throw error
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['acessos'] }),
  })
}

export type Cargo = { area_id: string; nivel: CargoNivel }
/** Os 4 cargos, na ordem em que aparecem nas telas. */
export const CARGOS: (Cargo & { label: string; ajuda: string })[] = [
  { area_id: 'ti', nivel: 'membro', label: 'TI', ajuda: 'Trabalha no app da TI: projetos, cronograma e pedidos' },
  { area_id: 'ti', nivel: 'supervisor', label: 'Supervisor TI', ajuda: 'Vê o app da TI e abre pedidos' },
  { area_id: 'comercial', nivel: 'membro', label: 'Comercial', ajuda: 'Trabalha no app do Comercial' },
  { area_id: 'comercial', nivel: 'supervisor', label: 'Supervisor Comercial', ajuda: 'Vê o app do Comercial e gerencia os usuários do Comercial' },
]
export const nomeCargo = (c: Cargo) => CARGOS.find((x) => x.area_id === c.area_id && x.nivel === c.nivel)?.label ?? `${c.area_id} (${c.nivel})`
export const mesmoCargo = (a: Cargo, b: Cargo) => a.area_id === b.area_id && a.nivel === b.nivel

/** Cargos de todo mundo (leitura liberada: são só os papéis de cada pessoa). */
export function useCargos() {
  return useQuery({
    queryKey: ['cargos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('cargos').select('user_id, area_id, nivel')
      if (error) throw error
      return data
    },
  })
}

/** Os cargos de quem está logado. */
export function useMeusCargos(): Cargo[] {
  const { profile } = useAuth()
  const todos = useCargos()
  return (todos.data ?? []).filter((c) => c.user_id === profile?.id)
}
