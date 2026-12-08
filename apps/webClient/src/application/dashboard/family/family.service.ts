import { HttpFamilyRepository } from "@adapters/http/family.repository";
import type { MemberSharing } from "@domain/family/family.entity";

export const getFamily = async () => {
  return await HttpFamilyRepository.getMine();
};

export const createFamily = async (name: string) => {
  return await HttpFamilyRepository.create(name);
};

export const createFamilyInvite = async () => {
  return await HttpFamilyRepository.createInvite();
};

export const uploadFamilyImage = async (dataUrl: string) => {
  return await HttpFamilyRepository.uploadImage(dataUrl);
};

export const joinFamily = async (
  code: string,
  sharing: Partial<MemberSharing>,
) => {
  return await HttpFamilyRepository.join(code, sharing);
};

export const updateMySharing = async (sharing: Partial<MemberSharing>) => {
  return await HttpFamilyRepository.updateSharing(sharing);
};

export const removeFamilyMember = async (userId: number) => {
  return await HttpFamilyRepository.removeMember(userId);
};

export const leaveFamily = async () => {
  return await HttpFamilyRepository.leave();
};
