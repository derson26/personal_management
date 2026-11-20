/**
 * Menu aberto na app (um de cada vez): os submenus do menu principal
 * (`NavApp.vue`) e os menus «Ações» de `/contas` registam-se aqui. Abrir um
 * menu fecha o que estava aberto, mesmo noutro componente.
 */
const atual = ref('')

export function useMenuAberto(grupo: string, fechar: () => void) {
  // Outro menu abriu: fecha os deste grupo.
  watch(atual, (nome) => {
    if (nome && !nome.startsWith(`${grupo}:`)) fechar()
  })
  return {
    /** Regista o menu `nome` deste grupo como aberto (ou nenhum, com ''). */
    abrir(nome: string) {
      atual.value = nome ? `${grupo}:${nome}` : ''
    },
  }
}
