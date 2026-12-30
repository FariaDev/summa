/* Uma fonte só para o teste de objeto simples (#43 fase 2): vinte módulos do
   main tinham a mesma linha copiada. Arrays e null ficam de fora. */

/**
 * Diz se o valor é um objeto simples (não null, não array).
 * @example isPlainObject({a: 1}) // true; isPlainObject([1]) // false
 */
export const isPlainObject = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
