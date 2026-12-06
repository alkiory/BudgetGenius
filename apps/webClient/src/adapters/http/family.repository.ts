import type {
  Family,
  FamilyInvite,
  MemberSharing,
} from "@domain/family/family.entity";
import type { FamilyRepository } from "@domain/family/family.repository";
import api from "@infrastructure/api.config";

export const HttpFamilyRepository: FamilyRepository = {
  async getMine() {
    const response = await api.get<Family | null>("/groups/me");
    return response.data;
  },

  async create(name: string) {
    const response = await api.post<Family>("/groups", { name });
    return response.data;
  },

  async createInvite() {
    const response = await api.post<FamilyInvite>("/groups/invites");
    return response.data;
  },

  async uploadImage(dataUrl: string) {
    const response = await api.post<Family>("/groups/image", { dataUrl });
    return response.data;
  },

  async join(code: string, sharing: Partial<MemberSharing> = {}) {
    const response = await api.post<Family>("/groups/join", {
      code,
      sharesTransactions: sharing.transactions,
      sharesBudgets: sharing.budgets,
    });
    return response.data;
  },

  async updateSharing(sharing: Partial<MemberSharing>) {
    const response = await api.patch<MemberSharing>(
      "/groups/membership/sharing",
      sharing,
    );
    return response.data;
  },

  async removeMember(userId: number) {
    const response = await api.delete<Family>(`/groups/members/${userId}`);
    return response.data;
  },

  async leave() {
    await api.delete("/groups/membership");
  },
};
