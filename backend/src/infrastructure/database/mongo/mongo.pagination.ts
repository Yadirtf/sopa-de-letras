import { Filter } from "mongodb";

type SortField = { field: string; direction: 1 | -1 };

/**
 * Paginacion por cursor (el id del ultimo elemento de la pagina anterior),
 * igual que hacia Prisma con `cursor + skip: 1`. Devuelve el filtro que deja
 * solo los documentos que van DESPUES del cursor en el orden indicado.
 */
export function afterCursor<T>(cursorDoc: Record<string, unknown> | null, sort: SortField[]): Filter<T> {
  if (!cursorDoc) return {};
  const branches = sort.map((current, index) => {
    const condition: Record<string, unknown> = {};
    for (const previous of sort.slice(0, index)) condition[previous.field] = cursorDoc[previous.field];
    condition[current.field] = { [current.direction === -1 ? "$lt" : "$gt"]: cursorDoc[current.field] };
    return condition;
  });
  return { $or: branches } as Filter<T>;
}

/** Convierte la lista de orden al formato `sort` de MongoDB. */
export function sortSpec(sort: SortField[]): Record<string, 1 | -1> {
  return Object.fromEntries(sort.map((s) => [s.field, s.direction]));
}
