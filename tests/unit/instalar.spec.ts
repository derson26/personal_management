import { expect, it } from 'vitest'
import { plataformaDeInstalacao } from '../../app/utils/instalar'

it.each([
  ['Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/140', 5, 'android'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'iphone'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'iphone'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'computador'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'computador'],
])('%s', (ua, toques, esperado) => expect(plataformaDeInstalacao(ua, toques)).toBe(esperado))
