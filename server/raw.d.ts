/** `import texto from './ficheiro?raw'` (ver o plugin `pm-texto` em `nuxt.config.ts`). */
declare module '*?raw' {
  const conteudo: string
  export default conteudo
}
