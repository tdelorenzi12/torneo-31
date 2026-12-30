/** Recuerdos de este teléfono. En navegación privada pueden no guardarse, y no pasa nada. */
export const recall = (key: string) => { try { return localStorage.getItem(key) ?? '' } catch { return '' } }
export const remember = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* navegación privada */ } }
