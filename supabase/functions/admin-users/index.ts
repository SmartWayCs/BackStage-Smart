// Edge Function: gestão de usuários (criar, editar, redefinir senha, excluir).
// Roda no servidor do Supabase com a service role (que nunca vai para o navegador).
// Administrador gerencia todo mundo; o Supervisor Comercial gerencia só quem é do Comercial.
// Cada pessoa tem cargos (área + nível): TI, Supervisor TI, Comercial, Supervisor Comercial.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (error: string, status = 400) => json({ error }, status)

const AREAS = ['ti', 'comercial']
const NIVEIS = ['membro', 'supervisor']
type Cargo = { area_id: string; nivel: string }
// deno-lint-ignore no-explicit-any
const lerCargos = (v: any): Cargo[] | null => {
  if (!Array.isArray(v)) return null
  const out: Cargo[] = []
  for (const c of v) {
    if (!AREAS.includes(c?.area_id) || !NIVEIS.includes(c?.nivel)) return null
    if (!out.some((x) => x.area_id === c.area_id && x.nivel === c.nivel)) out.push({ area_id: c.area_id, nivel: c.nivel })
  }
  return out
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME = /^[a-z0-9._-]{3,30}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('Método não permitido', 405)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  // 1) Quem está chamando? Precisa ser da TI (a TI administra o app).
  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!token) return fail('Não autenticado', 401)
  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller.user) return fail('Sessão inválida', 401)
  const { data: me } = await admin.from('profiles').select('administrador').eq('id', caller.user.id).single()
  const ehAdmin = me?.administrador === true
  const { data: meusCargos } = await admin.from('cargos').select('area_id, nivel').eq('user_id', caller.user.id)
  const supervisorComercial = (meusCargos ?? []).some((c) => c.area_id === 'comercial' && c.nivel === 'supervisor')
  if (!ehAdmin && !supervisorComercial) return fail('Sem permissão para gerenciar usuários', 403)

  // Supervisor Comercial: só mexe em quem tem apenas cargos do Comercial (e não é administrador),
  // e só dá cargos do Comercial.
  const soComercial = (cs: Cargo[]) => cs.every((c) => c.area_id === 'comercial')
  const podeMexer = async (alvoId: string | null, novos: Cargo[] | null) => {
    if (ehAdmin) return true
    if (novos !== null && !soComercial(novos)) return false
    if (alvoId !== null) {
      const { data: alvo } = await admin.from('profiles').select('administrador').eq('id', alvoId).maybeSingle()
      if (!alvo || alvo.administrador) return false
      const { data: cs } = await admin.from('cargos').select('area_id, nivel').eq('user_id', alvoId)
      if (!soComercial(cs ?? [])) return false
    }
    return true
  }
  const semPermissao = () => fail('O Supervisor Comercial só gerencia usuários do Comercial', 403)
  const gravarCargos = async (id: string, cargos: Cargo[]) => {
    const { error: delErr } = await admin.from('cargos').delete().eq('user_id', id)
    if (delErr) return delErr.message
    if (cargos.length) {
      const { error } = await admin.from('cargos').insert(cargos.map((c) => ({ ...c, user_id: id })))
      if (error) return error.message
    }
    return null
  }

  // 2) O que ele quer fazer?
  // deno-lint-ignore no-explicit-any
  let body: any
  try { body = await req.json() } catch { return fail('Corpo inválido') }

  const usernameTaken = async (username: string, exceptId?: string) => {
    let q = admin.from('profiles').select('id').eq('username', username)
    if (exceptId) q = q.neq('id', exceptId)
    const { data } = await q.maybeSingle()
    return Boolean(data)
  }

  // ---------- criar ----------
  if (body.action === 'create') {
    const nome = String(body.nome ?? '').trim()
    const email = String(body.email ?? '').trim().toLowerCase()
    const username = String(body.username ?? '').trim().toLowerCase()
    const senha = String(body.senha ?? '')
    const cargos = lerCargos(body.cargos)
    const administrador = body.administrador === true
    if (!nome) return fail('Informe o nome')
    if (!EMAIL.test(email)) return fail('E-mail inválido')
    if (!USERNAME.test(username)) return fail('Usuário inválido: use de 3 a 30 letras minúsculas, números, ponto, hífen ou _')
    if (await usernameTaken(username)) return fail('Esse nome de usuário já está em uso')
    if (senha.length < 8) return fail('A senha precisa ter ao menos 8 caracteres')
    if (!cargos || !cargos.length) return fail('Escolha ao menos um cargo')
    if (!(await podeMexer(null, cargos)) || (administrador && !ehAdmin)) return semPermissao()

    const { data, error } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true, user_metadata: { nome, username },
    })
    if (error) return fail(/already|registered|exists/i.test(error.message) ? 'Já existe um usuário com esse e-mail' : error.message)

    // O trigger cria o profile; aqui ajustamos os dados, os cargos (que definem o perfil)
    // e exigimos a troca de senha no 1º acesso
    const { error: upErr } = await admin.from('profiles')
      .update({ nome, username, administrador, must_change_password: true }).eq('id', data.user.id)
    if (upErr) return fail(upErr.message, 500)
    const cargoErr = await gravarCargos(data.user.id, cargos)
    if (cargoErr) return fail(cargoErr, 500)
    return json({ id: data.user.id })
  }

  // ---------- editar ----------
  if (body.action === 'update') {
    const id = String(body.id ?? '')
    const nome = String(body.nome ?? '').trim()
    const email = String(body.email ?? '').trim().toLowerCase()
    const username = String(body.username ?? '').trim().toLowerCase()
    const cargos = lerCargos(body.cargos)
    const administrador = body.administrador === true
    if (!id) return fail('Usuário não informado')
    if (!nome) return fail('Informe o nome')
    if (!EMAIL.test(email)) return fail('E-mail inválido')
    if (!USERNAME.test(username)) return fail('Usuário inválido: use de 3 a 30 letras minúsculas, números, ponto, hífen ou _')
    if (!cargos) return fail('Cargos inválidos')
    if (!(await podeMexer(id, cargos))) return semPermissao()
    if (ehAdmin && id === caller.user.id && !administrador) return fail('Você não pode tirar o seu próprio acesso de administrador')
    if (await usernameTaken(username, id)) return fail('Esse nome de usuário já está em uso')

    const { error } = await admin.auth.admin.updateUserById(id, {
      email, email_confirm: true, user_metadata: { nome, username },
    })
    if (error) return fail(/already|registered|exists/i.test(error.message) ? 'Já existe um usuário com esse e-mail' : error.message)

    const patch: Record<string, unknown> = { nome, username, email }
    if (ehAdmin) patch.administrador = administrador
    const { error: upErr } = await admin.from('profiles').update(patch).eq('id', id)
    if (upErr) return fail(upErr.message, 500)
    const cargoErr = await gravarCargos(id, cargos)
    if (cargoErr) return fail(cargoErr, 500)
    return json({ id })
  }

  // ---------- redefinir senha ----------
  if (body.action === 'reset_password') {
    const id = String(body.id ?? '')
    const senha = String(body.senha ?? '')
    if (!id) return fail('Usuário não informado')
    if (senha.length < 8) return fail('A senha precisa ter ao menos 8 caracteres')
    if (!(await podeMexer(id, null))) return semPermissao()

    const { error } = await admin.auth.admin.updateUserById(id, { password: senha })
    if (error) return fail(error.message)
    // A pessoa precisa escolher a própria senha no próximo acesso
    const { error: upErr } = await admin.from('profiles').update({ must_change_password: true }).eq('id', id)
    if (upErr) return fail(upErr.message, 500)
    return json({ id })
  }

  // ---------- excluir ----------
  if (body.action === 'delete') {
    const id = String(body.id ?? '')
    if (!id) return fail('Usuário não informado')
    if (id === caller.user.id) return fail('Você não pode excluir a sua própria conta')
    if (!(await podeMexer(id, null))) return semPermissao()
    const { data: alvo } = await admin.from('profiles').select('administrador').eq('id', id).maybeSingle()
    if (!alvo) return fail('Usuário não encontrado', 404)
    if (alvo.administrador) {
      const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('administrador', true)
      if ((count ?? 0) <= 1) return fail('Não é possível excluir o último administrador')
    }
    // Apagar no Auth apaga o profile (cascade); o que aponta para ele fica sem autor ou some junto.
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) return fail(/foreign key|violates/i.test(error.message) ? 'Esse usuário ainda está ligado a registros que impedem a exclusão. Rode a migration 0029 no Supabase.' : error.message, 500)
    return json({ id })
  }

  return fail('Ação desconhecida')
})
