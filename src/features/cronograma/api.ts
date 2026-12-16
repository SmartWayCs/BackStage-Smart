import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CronogramaItem, Database } from '@/types/database.types'

type Insert = Database['public']['Tables']['cronograma_itens']['Insert']
type Update = Database['public']['Tables']['cronograma_itens']['Update']

/** Itens do cronograma que tocam o intervalo [de, ate] (datas em 'YYYY-MM-DD'). */
export function useCronograma(de: string, ate: string) {
  return useQuery({
    queryKey: ['cronograma', de, ate],
    // Ao rolar a grade o período cresce: mantém os itens na tela enquanto busca o resto.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.from('cronograma_itens').select('*')
        .lte('data_inicio', ate).gte('data_fim', de).order('data_inicio')
      if (error) throw error
      return data as CronogramaItem[]
    },
  })
}

export function useCronogramaMutations() {
  const qc = useQueryClient()
  // Tarefa ligada a uma etapa muda a etapa também (datas, status, responsáveis).
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['cronograma'] })
    qc.invalidateQueries({ queryKey: ['stages'] })
    qc.invalidateQueries({ queryKey: ['stage-members'] })
    qc.invalidateQueries({ queryKey: ['projects'] })
  }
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
    // Muda na tela na hora (arrastar não pode "pular de volta" esperando o servidor).
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: ['cronograma'] })
      const prev = qc.getQueriesData<CronogramaItem[]>({ queryKey: ['cronograma'] })
      qc.setQueriesData<CronogramaItem[]>({ queryKey: ['cronograma'] }, (old) => old?.map((i) => (i.id === id ? { ...i, ...patch } as CronogramaItem : i)))
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev.forEach(([key, data]) => qc.setQueryData(key, data)),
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
