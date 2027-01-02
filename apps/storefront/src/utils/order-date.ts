/** An order date as the API writes it ("2026/11/28 14:05") day first and in 12 hours: "28/11/2026 2:05 PM", as the dashboard shows it. */
export const showOrderDate = (text: string) =>
  text.replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$3/$2/$1').replace(/(\d{2}):(\d{2})$/, (_, h: string, m: string) => `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`);
