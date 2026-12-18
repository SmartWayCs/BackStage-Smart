// Apito de pedido novo, gerado pelo navegador (sem arquivo de áudio).
// O navegador só libera som depois do primeiro clique ou tecla na página:
// por isso o contexto de áudio é criado/retomado no primeiro gesto.

let ctx: AudioContext | null = null

function contexto(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  ctx ??= new AudioContext()
  return ctx
}

function liberar() {
  void contexto()?.resume()
  window.removeEventListener('pointerdown', liberar)
  window.removeEventListener('keydown', liberar)
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', liberar)
  window.addEventListener('keydown', liberar)
}

function nota(c: AudioContext, freq: number, inicio: number, duracao: number) {
  const osc = c.createOscillator()
  const ganho = c.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  ganho.gain.setValueAtTime(0.0001, inicio)
  ganho.gain.exponentialRampToValueAtTime(0.35, inicio + 0.02)
  ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao)
  osc.connect(ganho).connect(c.destination)
  osc.start(inicio)
  osc.stop(inicio + duracao + 0.05)
}

/** "Plim-plim" curto, em duas notas. Não faz nada se o navegador ainda não liberou o som. */
export function apitar() {
  const c = contexto()
  if (!c || c.state !== 'running') return
  const t = c.currentTime
  nota(c, 880, t, 0.25)
  nota(c, 1320, t + 0.18, 0.35)
}

const CHAVE = 'som-pedidos'

export function somLigado(): boolean {
  try { return localStorage.getItem(CHAVE) !== 'desligado' } catch { return true }
}

export function salvarSom(ligado: boolean) {
  try { localStorage.setItem(CHAVE, ligado ? 'ligado' : 'desligado') } catch { /* ignore */ }
}
