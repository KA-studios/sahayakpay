import axios from 'axios';
import { Platform } from 'react-native';
import {
  getAccessTokenSync,
  getRefreshTokenSync,
  saveTokens,
} from '../auth/tokenStorage';

let onSessionExpired = null;

/**
 * Registers a callback invoked when token refresh fails and the local session must be cleared.
 * Avoids a circular import between apiClient and useAppStore.
 */
export function registerSessionExpiredHandler(handler) {
  onSessionExpired = handler;
}

function resolveApiBaseUrl() {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/api/v1';
  }
  return (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:5000/api/v1').replace(/\/+$/, '');
}

export const API_BASE_URL = resolveApiBaseUrl();
const API_TIMEOUT_MS = API_BASE_URL.startsWith('/') ? 60000 : 10000;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAccessTokenSync();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

async function performRefresh() {
  const refreshToken = getRefreshTokenSync();
  const res = await axios.post(
    `${API_BASE_URL}/auth/refresh`,
    refreshToken ? { refreshToken } : {},
    { withCredentials: true, timeout: API_TIMEOUT_MS }
  );
  const data = res?.data?.data;
  if (!data?.accessToken) {
    throw new Error('Refresh response missing accessToken');
  }
  await saveTokens({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? refreshToken,
  });
  return data;
}

/**
 * Single-flight refresh helper shared by the 401 interceptor and startup session hydration.
 */
export function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const status = error?.response?.status;

    if (
      status === 401 &&
      original &&
      !original._retry &&
      !String(original.url || '').includes('/auth/login') &&
      !String(original.url || '').includes('/auth/register') &&
      !String(original.url || '').includes('/auth/refresh')
    ) {
      original._retry = true;
      try {
        const refreshed = await refreshAccessToken();
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${refreshed.accessToken}`;
        return apiClient(original);
      } catch (refreshError) {
        if (onSessionExpired) {
          await onSessionExpired();
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export function extractApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error?.message || err?.message || fallback;
}
