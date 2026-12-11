import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Database, PedidoAnexo } from '@/types/database.types'

type RequestInsert = Database['public']['Tables']['requests']['Insert']
type RequestUpdate = Database['public']['Tables']['requests']['Update']

/** Dados que quem abre preenche (criar e editar). */
export type PedidoForm = Pick<RequestInsert, 'titulo' | 'urgencia'> & Pick<RequestUpdate,
  'descricao' | 'setor' | 'tipo' | 'sistema_id' | 'sistema_outro' | 'para_trabalho' | 'afetados' | 'data_desejada' | 'passos'>

export function useRequests() {
  return useQuery({
    queryKey: ['requests'],
    queryFn: async () => {
      const { data, error } = await supabase.from('requests').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })
}

/** Quantas mensagens e anexos cada pedido tem (o primeiro anexo de imagem/vídeo vira a miniatura do cartão). */
export function useRequestCounts() {
  return useQuery({
    queryKey: ['requests', 'contagens'],
    queryFn: async () => {
      const [c, a] = await Promise.all([
        supabase.from('request_comments').select('request_id'),
        supabase.from('request_attachments').select('id, request_id, nome, arquivo_url, created_at').order('created_at'),
      ])
      if (c.error) throw c.error
      if (a.error) throw a.error
      const out = new Map<string, { mensagens: number; anexos: Pick<PedidoAnexo, 'id' | 'nome' | 'arquivo_url'>[] }>()
      const get = (id: string) => {
        let v = out.get(id)
        if (!v) { v = { mensagens: 0, anexos: [] }; out.set(id, v) }
        return v
      }
      for (const r of c.data) get(r.request_id).mensagens++
      for (const r of a.data) get(r.request_id).anexos.push(r)
      return out
    },
  })
}

export function useRequest(id: string) {
  return useQuery({
    queryKey: ['requests', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('requests').select('*').eq('id', id).maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export function useRequestComments(id: string) {
  return useQuery({
    queryKey: ['request-comments', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('request_comments').select('*').eq('request_id', id).order('created_at')
      if (error) throw error
      return data
    },
  })
}

export function useRequestAttachments(id: string) {
  return useQuery({
    queryKey: ['request-attachments', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('request_attachments').select('*').eq('request_id', id).order('created_at')
      if (error) throw error
      return data
    },
  })
}

export function useRequestEvents(id: string) {
  return useQuery({
    queryKey: ['request-events', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('request_events').select('*').eq('request_id', id).order('created_at')
      if (error) throw error
      return data
    },
  })
}

/** Envia o arquivo para pedidos/{id}/ e registra; se o registro falhar, apaga o arquivo. */
async function uploadFile(requestId: string, file: File, userId: string, commentId: string | null = null) {
  const safe = file.name.replace(/[^\w.\-]+/g, '_')
  const path = `pedidos/${requestId}/${crypto.randomUUID()}-${safe}`
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || undefined })
  if (up.error) throw up.error
  const { error } = await supabase.from('request_attachments').insert({
    request_id: requestId, comment_id: commentId, arquivo_url: path, nome: file.name, enviado_por: userId,
  })
  if (error) {
    await supabase.storage.from('attachments').remove([path])
    throw error
  }
}

export function useRequestMutations(userId: string | undefined) {
  const qc = useQueryClient()
  const refresh = (id?: string) => {
    qc.invalidateQueries({ queryKey: ['requests'] })
    if (id) {
      qc.invalidateQueries({ queryKey: ['request-comments', id] })
      qc.invalidateQueries({ queryKey: ['request-attachments', id] })
      qc.invalidateQueries({ queryKey: ['request-events', id] })
    }
  }
  const uid = () => { if (!userId) throw new Error('Sessão inválida'); return userId }

  /** Cria o pedido e sobe os anexos. Devolve o id e quantos arquivos falharam. */
  const create = useMutation({
    mutationFn: async ({ form, files }: { form: PedidoForm; files: File[] }) => {
      const me = uid()
      const { data, error } = await supabase.from('requests').insert({ ...form, solicitante_id: me }).select('id').single()
      if (error) throw error
      const res = await Promise.allSettled(files.map((f) => uploadFile(data.id, f, me)))
      return { id: data.id, falhas: res.filter((r) => r.status === 'rejected').length }
    },
    onSettled: (d) => refresh(d?.id),
  })
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: RequestUpdate }) => {
      const { error } = await supabase.from('requests').update(patch).eq('id', id)
      if (error) throw error
    },
    onSettled: (_d, _e, v) => refresh(v.id),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data: files } = await supabase.from('request_attachments').select('arquivo_url').eq('request_id', id)
      const { error } = await supabase.from('requests').delete().eq('id', id)
      if (error) throw error
      if (files?.length) await supabase.storage.from('attachments').remove(files.map((f) => f.arquivo_url))
    },
    onSettled: () => refresh(),
  })
  const toProject = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('convert_request_to_project', { p_request_id: id })
      if (error) throw error
      return data as string
    },
    onSettled: (_d, _e, id) => { refresh(id); qc.invalidateQueries({ queryKey: ['projects'] }) },
  })
  const toStage = useMutation({
    mutationFn: async ({ id, projectId }: { id: string; projectId: string }) => {
      const { data, error } = await supabase.rpc('convert_request_to_stage', { p_request_id: id, p_project_id: projectId })
      if (error) throw error
      return data as string
    },
    onSettled: (_d, _e, v) => { refresh(v.id); qc.invalidateQueries({ queryKey: ['stages'] }); qc.invalidateQueries({ queryKey: ['projects'] }) },
  })
  /** Mensagem na conversa, com anexos opcionais; `status` muda a situação junto (ex.: pedir informação). */
  const comment = useMutation({
    mutationFn: async ({ id, conteudo, files = [], status }: { id: string; conteudo: string; files?: File[]; status?: RequestUpdate['status'] }) => {
      const me = uid()
      const { data, error } = await supabase.from('request_comments').insert({ request_id: id, autor_id: me, conteudo }).select('id').single()
      if (error) throw error
      const res = await Promise.allSettled(files.map((f) => uploadFile(id, f, me, data.id)))
      if (status) {
        const u = await supabase.from('requests').update({ status }).eq('id', id)
        if (u.error) throw u.error
      }
      const falhas = res.filter((r) => r.status === 'rejected').length
      if (falhas) throw new Error(`${falhas} arquivo(s) não foram enviados.`)
    },
    onSettled: (_d, _e, v) => refresh(v.id),
  })
  const removeComment = useMutation({
    mutationFn: async ({ commentId }: { id: string; commentId: string }) => {
      const { error } = await supabase.from('request_comments').delete().eq('id', commentId)
      if (error) throw error
    },
    onSettled: (_d, _e, v) => refresh(v.id),
  })
  const upload = useMutation({
    mutationFn: async ({ id, file }: { id: string; file: File }) => uploadFile(id, file, uid()),
    onSettled: (_d, _e, v) => refresh(v.id),
  })
  const removeFile = useMutation({
    mutationFn: async (a: PedidoAnexo) => {
      const { error } = await supabase.from('request_attachments').delete().eq('id', a.id)
      if (error) throw error
      await supabase.storage.from('attachments').remove([a.arquivo_url])
    },
    onSettled: (_d, _e, a) => refresh(a.request_id),
  })
  return { create, update, remove, toProject, toStage, comment, removeComment, upload, removeFile }
}

/** Histórico de todos os pedidos (para as métricas de atendimento do Dashboard). */
export function useAllRequestEvents() {
  return useQuery({
    queryKey: ['request-events', 'todos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('request_events').select('request_id, acao, detalhes, created_at').order('created_at')
      if (error) throw error
      return data
    },
  })
}
