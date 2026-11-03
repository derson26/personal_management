// Configuração do ESLint (flat config) com as regras recomendadas do Nuxt
// (TypeScript + Vue). Sem regras de estilo: a formatação segue o código atual.
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt({
  features: { stylistic: false, typescript: true },
})
  .append({
    rules: {
      // Vue 3 suporta vários elementos na raiz do template.
      'vue/no-multiple-template-root': 'off',
      // Estilo (auto-fecho de elementos): segue o código atual.
      'vue/html-self-closing': 'off',
      // `v-html` só é usado com textos i18n estáticos (ver AGENTS.md › Segurança).
      'vue/no-v-html': 'off',
      // Componentes com nomes de uma palavra (Avisos, Carregando) já existentes.
      'vue/multi-word-component-names': 'off',
      // Os `Record<string, T>` são usados como mapas; apagar chaves é intencional.
      '@typescript-eslint/no-dynamic-delete': 'off',
      // Variáveis/argumentos começados por `_` são ignorados de propósito.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
    },
  })
  .append({
    ignores: ['.output/**', '.nuxt/**', 'public/**', 'test-results/**', 'playwright-report/**'],
  })
