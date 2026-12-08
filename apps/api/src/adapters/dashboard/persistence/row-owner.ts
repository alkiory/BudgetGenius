/**
 * The account a family list row belongs to.
 *
 * A member who publishes transactions or budgets sees their relatives' rows in
 * the same list, so every line has to say whose it is. `userId` is kept beside
 * the label so the client can tell its own rows from the rest.
 */
export interface RowOwner {
  userId: number | null;
  name: string;
}

/**
 * Builds the label from the relation loaded by the repository.
 *
 * Only `id`, `name` and `surname` are ever selected for this purpose: loading
 * the whole user would serialize the password hash and the refresh token in a
 * list response.
 */
/** A list row whose owning account is exposed instead of its entity. */
export type OwnedRow<T> = Omit<T, 'user'> & { owner: RowOwner };

export const rowOwner = (
  user?:
    | { id?: number | null; name?: string | null; surname?: string | null }
    | null,
): RowOwner => ({
  userId: user?.id ?? null,
  name: [user?.name, user?.surname]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .trim(),
});
