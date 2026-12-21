import api from '../api/client';

/**
 * Fetches a FINnet upload zip, saves it, and returns the server's list of things to check before
 * uploading. Throws an Error with the server's message when there is nothing to download.
 */
export async function downloadFinnet(method, url, { data, params } = {}) {
  try {
    const res = await api.request({ method, url, data, params, responseType: 'blob' });
    const name = (res.headers['content-disposition'] || '').match(/filename="([^"]+)"/)?.[1] || 'FINnet.zip';
    const href = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.click();
    URL.revokeObjectURL(href);
    try {
      return JSON.parse(decodeURIComponent(res.headers['x-finnet-warnings'] || '%5B%5D'));
    } catch {
      return [];
    }
  } catch (err) {
    let message = 'Could not prepare the FINnet file';
    const body = err.response?.data;
    if (body instanceof Blob) {
      try {
        message = JSON.parse(await body.text()).message || message;
      } catch {
        /* keep the default */
      }
    }
    throw new Error(message);
  }
}
