import { User, UserRepository } from "@domain/index";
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
  currentPassword: string;
  newPassword: string;
}): Promise<{ message: string }> => {
  const response = await api.put("/user/password", payload, NO_OFFLINE_QUEUE);
  return response.data;
};
