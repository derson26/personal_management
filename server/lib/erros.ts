/** Erro com código HTTP (os handlers traduzem-no em `createError`). */
export class ErroHttp extends Error {
  constructor(
    public statusCode: number,
    mensagem: string,
  ) {
    super(mensagem)
  }
}
