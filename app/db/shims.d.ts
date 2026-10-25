declare module '*.sql?raw' {
  const conteudo: string
  export default conteudo
}

declare module '*.wasm?url' {
  const url: string
  export default url
}

declare module '*?worker' {
  const Construtor: new () => Worker
  export default Construtor
}
