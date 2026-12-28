/** The key of one new entry, chosen here: sent again after a lost answer, the app still enters it once. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
