import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import type { Database } from '@/types/database.types'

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
    enabled: !!profile?.id && profile.role !== 'ti',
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
    enabled: !!projectId && !!profile && profile.role !== 'ti',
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
