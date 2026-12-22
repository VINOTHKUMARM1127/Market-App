// Query factories must return a fresh query, with a unique final sort key.
export async function readPages(query, pageSize = 200) {
  const rows = [];
  while (true) {
    const { data, error, count } = await query().range(rows.length, rows.length + pageSize - 1);
    if (error) throw error;
    if (!data.length && count > rows.length) throw new Error('Incomplete response. Please refresh.');
    rows.push(...data);
    if (count == null ? data.length < pageSize : rows.length >= count) return rows;
  }
}
