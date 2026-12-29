import { withPlainNames } from '../../utils/plainName';
import { clearUserCaches } from '../../utils/userCache';
import { savedLeadsOutdated } from '../savedLeads';
import axios, { type AxiosRequestConfig } from 'axios';
import { API_BASE_URL, STORAGE_KEYS } from '../../config/constants';

export interface CustomAxiosInstance {
  get<T = any>(url: string, config?: AxiosRequestConfig): Promise<T>;
  post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>;
  put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>;
  patch<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>;
  delete<T = any>(url: string, config?: AxiosRequestConfig): Promise<T>;
  interceptors: any;
  [key: string]: any;
}

const instance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

instance.interceptors.request.use((config) => {
  const token =
    localStorage.getItem(STORAGE_KEYS.ID_TOKEN) ||
    localStorage.getItem(STORAGE_KEYS.TOKEN) ||
    localStorage.getItem('id_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

instance.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'get').toLowerCase();
    // Saving a setting, telling who is active, asking about a phone number or for the text of a call does not change any lead
    const leadsUntouched = /\/api\/(user-settings|user-activity|call-logs\/match)|\/call-texts\//.test(response.config?.url || '');
    if (method !== 'get' && !leadsUntouched && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ssa-leads-stale'));
      if (/lead|customer|campaign/i.test(response.config?.url || '')) savedLeadsOutdated();
    }
    return /\/(leads|customers)\b/.test(response.config?.url || '') ? withPlainNames(response.data) : response.data;
  },
  (error) => {
    if (error.response?.status === 401) {
      const isLoginPage = window.location.pathname.includes('/login');
      if (!isLoginPage) {
        localStorage.removeItem(STORAGE_KEYS.TOKEN);
        localStorage.removeItem(STORAGE_KEYS.ID_TOKEN);
        localStorage.removeItem('id_token');
        localStorage.removeItem(STORAGE_KEYS.USER);
        clearUserCaches();
        window.location.href = '/login';
      }
    }
    const status = error.response?.status;
    const errData = error.response?.data;

    // Check if error is due to backend server down, network failure, or Cloudflare origin timeout
    const rawMsg = String(
      (typeof errData === 'string' ? errData : '') ||
      errData?.detail ||
      errData?.message ||
      error.message ||
      ''
    );

    const isServerDown =
      !error.response ||
      error.code === 'ERR_NETWORK' ||
      error.code === 'ECONNABORTED' ||
      (typeof status === 'number' && status >= 500 && status <= 599) ||
      rawMsg.toLowerCase().includes('cloudflare') ||
      rawMsg.toLowerCase().includes('tcp connection') ||
      rawMsg.toLowerCase().includes('tcp handshake') ||
      rawMsg.toLowerCase().includes('network error') ||
      rawMsg.toLowerCase().includes('origin server') ||
      rawMsg.toLowerCase().includes('failed to fetch') ||
      rawMsg.toLowerCase().includes('econnrefused') ||
      rawMsg.toLowerCase().includes('etimedout') ||
      rawMsg.toLowerCase().includes('gateway') ||
      rawMsg.toLowerCase().includes('service unavailable');

    const rawDetail = errData?.detail;
    const rawMessage = errData?.message;
    const detailClean = typeof rawDetail === 'string' && !rawDetail.startsWith('error.') ? rawDetail : '';
    const messageClean = typeof rawMessage === 'string' && !rawMessage.startsWith('error.') ? rawMessage : '';

    let resolvedMsg = detailClean || messageClean;
    if (!resolvedMsg && status === 413) {
      resolvedMsg = 'This file is too big for the server. The largest size is 50 MB.';
    }
    if (!resolvedMsg && (errData?.type?.includes('invalid-password') || errData?.errorKey === 'invalidpassword')) {
      resolvedMsg = 'Incorrect password';
    }
    if (!resolvedMsg && error.message && !error.message.startsWith('error.')) {
      resolvedMsg = error.message;
    }

    const message = isServerDown
      ? 'Server is down. Please contact support team.'
      : resolvedMsg || (status === 400 ? 'Invalid request or incorrect data' : 'Request failed');

    const customError: any = new Error(message);
    customError.status = status;
    customError.response = error.response;
    customError.data = errData;
    customError.isServerDown = isServerDown;
    return Promise.reject(customError);
  }
);

const inFlightGets = new Map<string, Promise<any>>();
const originalGet = instance.get.bind(instance);

(instance as any).get = function <T = any>(url: string, config: AxiosRequestConfig = {}): Promise<T> {
  const key = `${url}?${JSON.stringify(config?.params || {})}`;
  if (inFlightGets.has(key)) {
    return inFlightGets.get(key) as Promise<T>;
  }

  const promise = originalGet(url, config).finally(() => {
    inFlightGets.delete(key);
  });

  inFlightGets.set(key, promise);
  return promise as Promise<T>;
};

const axiosClient = instance as unknown as CustomAxiosInstance;
export default axiosClient;
