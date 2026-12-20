import axios from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';

const PROD_API_URL = 'https://arravali-ess.onrender.com/api';

const isLocalUrl = (url?: string): boolean => !!url && /(localhost|127\.0\.0\.1)/i.test(url);

const getBaseUrl = (): string => {
  const onLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (onLocalhost) {
    return import.meta.env.VITE_LOCAL_API_URL || 'http://localhost:8000/api';
  }

  // Deployed site (Cloudflare): never talk to a localhost API, even if a
  // build-time env var accidentally points there (that causes "Network Error").
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  return configured && !isLocalUrl(configured) ? configured.replace(/\/$/, '') : PROD_API_URL;
};

const API_URL = getBaseUrl();

/**
 * Interface for API error response
 */
export interface ApiErrorResponse {
  message?: string;
  errors?: Record<string, string[]>;
}

/**
 * Get session ID for guest tracking
 */
const getSessionId = () => {
  let sessionId = localStorage.getItem('session_id');
  if (!sessionId) {
    sessionId = 'session_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('session_id', sessionId);
  }
  return sessionId;
};

/**
 * Get auth token from local storage
 * Note: Consolidating to check both 'auth_token' and 'user' object for backward compatibility
 */
const getAuthToken = (): string | null => {
  const token = localStorage.getItem('auth_token');
  if (token) return token;

  const userStr = localStorage.getItem('user');
  if (userStr) {
    try {
      const userData = JSON.parse(userStr);
      return userData.access_token || null;
    } catch {
      return null;
    }
  }
  return null;
};

/**
 * Create Axios instance
 */
const httpClient = axios.create({
  baseURL: API_URL,
  // Auth uses Bearer tokens, not cookies.
  withCredentials: false,
  // Render's free tier can take ~30-60s to wake up on the first request.
  timeout: 90000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

/**
 * Request Interceptor
 */
httpClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = getAuthToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    config.headers['X-Session-ID'] = getSessionId();
    
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * Response Interceptor
 */
httpClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorResponse>) => {
    // Global error handling
    if (error.response?.status === 401) {
      // Unauthorized - clear auth data and redirect if necessary
      localStorage.removeItem('user');
      localStorage.removeItem('auth_token');
      
      // We don't necessarily want to redirect automatically on every 401 
      // as some APIs might be called in the background or for guest users.
      // But we clear the tokens to be safe.
    }

    // No response at all = server unreachable / waking up / CORS blocked
    if (!error.response) {
      error.message = error.code === 'ECONNABORTED'
        ? 'The server is taking too long to respond. Please try again in a moment.'
        : 'Cannot reach the server. It may be starting up - please wait a few seconds and try again.';
      return Promise.reject(error);
    }

    // Extract detailed error message
    const message = extractErrorMessage(error);
    
    // Attach the clean message to the error object for services to use
    error.message = message;

    return Promise.reject(error);
  }
);

/**
 * Utility to extract clean error message from Axios error
 */
export const extractErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiErrorResponse | string>;
    const responseData = axiosError.response?.data;

    if (typeof responseData === 'string') {
      return responseData;
    }

    if (responseData && typeof responseData === 'object') {
      if (responseData.message) {
        return responseData.message;
      }

      const errors = responseData.errors;
      if (errors) {
        const firstErrorKey = Object.keys(errors)[0];
        if (firstErrorKey) {
          const firstErrorMessage = errors[firstErrorKey]?.[0];
          if (firstErrorMessage) {
            return firstErrorMessage;
          }
        }
      }
    }

    if (axiosError.message) {
      return axiosError.message;
    }
  }

  return 'Something went wrong. Please try again.';
};

export default httpClient;
