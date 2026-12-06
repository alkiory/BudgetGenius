import type { Family, FamilyInvite, MemberSharing } from "./family.entity";

export interface FamilyRepository {
  /** The caller's family, or null when they have not joined one. */
  getMine: () => Promise<Family | null>;
  create: (name: string) => Promise<Family>;
  createInvite: () => Promise<FamilyInvite>;
  /** Owner only; the API answers 403 for anyone else. */
  uploadImage: (dataUrl: string) => Promise<Family>;
  join: (code: string, sharing?: Partial<MemberSharing>) => Promise<Family>;
  /** Only ever changes the caller's own row. */
  updateSharing: (sharing: Partial<MemberSharing>) => Promise<MemberSharing>;
  /** Owner only; the API answers 403 for anyone else. */
  removeMember: (userId: number) => Promise<Family>;
  leave: () => Promise<void>;
}
