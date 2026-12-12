import { User, UserRepository } from "@domain/index";
import {
  AccountExportFile,
  AccountExportParams,
} from "@domain/user/UserRepository";
import { UserSettings } from "@domain/user/userSettings";
import api, { LONG_REQUEST_TIMEOUT_MS } from "@infrastructure/api.config";
import type { AxiosRequestConfig } from "axios";

export const userRepository: UserRepository = {
  async getById(id: number) {
    const response = await api.get(`/users/${id}`);
    return response.data;
  },

  async getByEmail(email: string) {
    const response = await api.get(`/users/email/${email}`);
    return response.data;
  },

  async getCurrentUser() {
    const response = await api.get("/user/profile");
    return response.data;
  },

  async createUser(user: Omit<User, "id">) {
    const response = await api.post("/auth/signup", user);
    return response.data;
  },

  async updateUser(id: number, user: Partial<User>) {
    const response = await api.put(`/user/${id}`, user);
    return response.data;
  },

  async uploadAvatar(dataUrl: string) {
    // A base64 photo can take longer than a normal request, and replaying it
    // from the offline queue would keep a large body in storage for no gain:
    // the user can pick the file again.
    const response = await api.post<User>("/user/avatar", { dataUrl }, {
      timeout: LONG_REQUEST_TIMEOUT_MS,
      skipOfflineQueue: true,
    } as AxiosRequestConfig & { skipOfflineQueue?: boolean });
    return response.data;
  },

  async deleteUser(id: number) {
    await api.delete(`/user/${id}`);
  },

  async getUserSettings() {
    const response = await api.get("/user-settings");
    return response.data;
  },
  async updateUserSettings(settings: UserSettings) {
    const response = await api.patch(`/user-settings`, settings);
    return response.data;
  },

  async setAiConsent(granted: boolean) {
    const response = await api.patch(`/ai/consent`, { granted });
    return response.data;
  },

  async exportAccountData({
    from,
    to,
    format,
    locale,
  }: AccountExportParams): Promise<AccountExportFile> {
    const response = await api.get("/account/export", {
      params: { from, to, format, locale },
      responseType: "blob",
      timeout: LONG_REQUEST_TIMEOUT_MS,
    });

    // The server names the file (dates and extension); keep it when the
    // browser exposes the header, and fall back to the same shape otherwise.
    const disposition = response.headers["content-disposition"] as
      | string
      | undefined;
    const filename =
      disposition?.match(/filename="([^"]+)"/)?.[1] ??
      `my-kinyuu-data-${from}_${to}.${format === "excel" ? "xlsx" : format}`;

    return { blob: response.data as Blob, filename };
  },
};

/**
 * Credentials are not a profile field: the server rejects a `password` in
 * `PUT /user/:id` and exposes a dedicated endpoint that re-authenticates
 * first.
 *
 * Both passwords stay out of the offline queue (`skipOfflineQueue`): the queue
 * writes bodies to `localStorage` for later replay, which is exactly wrong for
 * a credential.
 */
const NO_OFFLINE_QUEUE: AxiosRequestConfig & { skipOfflineQueue?: boolean } = {
  skipOfflineQueue: true,
};

export const changePassword = async (payload: {
  currentPassword?: string;
  newPassword: string;
}): Promise<{ message: string; reauthRequired: boolean }> => {
  const response = await api.put("/user/password", payload, NO_OFFLINE_QUEUE);
  return response.data;
};
