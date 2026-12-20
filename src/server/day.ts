/** The calendar day where this server is (its time zone, or TZ), as YYYY-MM-DD. Not toISOString(): that is the day in UTC. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
