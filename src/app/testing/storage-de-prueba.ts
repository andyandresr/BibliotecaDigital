import type { Provider } from '@angular/core';
import { Storage } from '@ionic/storage-angular';

export function provideStorageDePrueba(): Provider {
  const valores = new Map<string, unknown>();
  const storage = {
    create: async () => storage,
    get: async (clave: string) => structuredClone(valores.get(clave) ?? null),
    set: async (clave: string, valor: unknown) => {
      valores.set(clave, structuredClone(valor));
      return valor;
    },
    remove: async (clave: string) => {
      valores.delete(clave);
    },
  };

  return { provide: Storage, useValue: storage };
}
