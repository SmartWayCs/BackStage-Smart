/**
 * Com a lista de um <select> estilizado aberta, o foco fica na opção e o Esc chega também às janelas do app.
 * Aqui o Esc só fecha a lista: o navegador cuida disso e a janela em volta continua aberta.
 */
export function protegerListaAberta() {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target instanceof HTMLOptionElement) e.stopPropagation()
  }, { capture: true })
}
