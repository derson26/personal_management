/**
 * GET /api/moedas -> lista abrangente de moedas fiduciárias (ISO 4217).
 * Formato: [{ sigla: 'EUR', moeda: 'Euro' }, …].
 */
export default defineEventHandler(() => listarMoedas())
