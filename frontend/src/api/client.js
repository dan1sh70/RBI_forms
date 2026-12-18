import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true
});

// When the company's subscription runs out or it is suspended mid-session, every call
// answers with one of these codes. The app then swaps to the "access paused" screen.
export const BLOCKED_CODES = ['SUBSCRIPTION_EXPIRED', 'COMPANY_SUSPENDED', 'COMPANY_NOT_FOUND', 'PASSWORD_CHANGE_REQUIRED'];
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const code = err.response?.data?.code;
    // 401 outside the sign-in calls: signed out from another device, or the sign-in ran out.
    const signedOut = err.response?.status === 401 && !err.config?.url?.startsWith('/auth/');
    if (signedOut || (BLOCKED_CODES.includes(code) && !err.config?.url?.includes('/auth/login'))) {
      window.dispatchEvent(new CustomEvent('holdonn:blocked', { detail: err.response.data }));
    }
    return Promise.reject(err);
  }
);

export default api;
