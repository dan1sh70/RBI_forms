/** Today in India, as YYYY-MM-DD. */
export const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const istMonthStart = () => `${istToday().slice(0, 7)}-01`;
