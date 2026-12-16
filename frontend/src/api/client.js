import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true
});

// When the company's subscription runs out or it is suspended mid-session, every call
// answers with one of these codes. The app then swaps to the "access paused" screen.
export const BLOCKED_CODES = ['SUBSCRIPTION_EXPIRED', 'COMPANY_SUSPENDED', 'COMPANY_NOT_FOUND'];
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const code = err.response?.data?.code;
    if (BLOCKED_CODES.includes(code) && !err.config?.url?.includes('/auth/login')) {
      window.dispatchEvent(new CustomEvent('holdonn:blocked', { detail: err.response.data }));
    }
    return Promise.reject(err);
  }
);

export default api;
