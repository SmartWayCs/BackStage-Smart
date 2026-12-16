import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CronogramaItem, Database } from '@/types/database.types'

type Insert = Database['public']['Tables']['cronograma_itens']['Insert']
type Update = Database['public']['Tables']['cronograma_itens']['Update']

/** Itens do cronograma que tocam o intervalo [de, ate] (semanas em 'YYYY-MM-DD'). */
export function useCronograma(de: string, ate: string) {
  return useQuery({
    queryKey: ['cronograma', de, ate],
    queryFn: async () => {
      const { data, error } = await supabase.from('cronograma_itens').select('*')
        .lte('semana_inicio', ate).gte('semana_fim', de).order('semana_inicio')
      if (error) throw error
      return data as CronogramaItem[]
    },
  })
}

export function useCronogramaMutations() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['cronograma'] })
  const create = useMutation({
    mutationFn: async (v: Insert) => {
      const { error } = await supabase.from('cronograma_itens').insert(v)
      if (error) throw error
    },
    onSettled: refresh,
  })
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Update }) => {
      const { error } = await supabase.from('cronograma_itens').update(patch).eq('id', id)
      if (error) throw error
    },
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('cronograma_itens').delete().eq('id', id)
      if (error) throw error
    },
    onSettled: refresh,
  })
  return { create, update, remove }
}
