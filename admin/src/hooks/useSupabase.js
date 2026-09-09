import { useState, useEffect, useCallback } from 'react';
import supabase from '../lib/supabase';

/**
 * Generic hook for Supabase table queries with loading/error state.
 */
export function useSupabaseQuery(tableName, options = {}) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [count, setCount] = useState(0);

  const {
    select = '*',
    filters = [],       // [{ column, operator, value }]
    orderBy = null,      // { column, ascending }
    limit = null,
    page = null,
    pageSize = 20,
    single = false,
    enabled = true,
  } = options;

  const fetchData = useCallback(async () => {
    if (!enabled) return;

    setLoading(true);
    setError(null);

    try {
      let query = supabase
        .from(tableName)
        .select(select, { count: 'exact' });

      // Apply filters
      for (const filter of filters) {
        if (filter.value === undefined || filter.value === null || filter.value === '') continue;
        const op = filter.operator || 'eq';
        query = query[op](filter.column, filter.value);
      }

      // Apply ordering
      if (orderBy) {
        query = query.order(orderBy.column, { ascending: orderBy.ascending ?? false });
      }

      // Apply pagination
      if (page !== null && pageSize) {
        const from = (page - 1) * pageSize;
        query = query.range(from, from + pageSize - 1);
      } else if (limit) {
        query = query.limit(limit);
      }

      if (single) {
        query = query.single();
      }

      const { data: result, error: queryError, count: totalCount } = await query;

      if (queryError) throw queryError;

      setData(result);
      if (totalCount !== null) setCount(totalCount);
    } catch (err) {
      setError(err.message);
      console.error(`useSupabaseQuery(${tableName}):`, err);
    } finally {
      setLoading(false);
    }
  }, [tableName, select, JSON.stringify(filters), JSON.stringify(orderBy), limit, page, pageSize, single, enabled]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { data, loading, error, count, refetch: fetchData };
}

/**
 * Hook for Supabase mutations (insert, update, delete).
 */
export function useSupabaseMutation(tableName) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const insert = useCallback(async (row) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from(tableName)
        .insert(row)
        .select()
        .single();
      if (err) throw err;
      return data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [tableName]);

  const update = useCallback(async (id, updates) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from(tableName)
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (err) throw err;
      return data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [tableName]);

  const remove = useCallback(async (id) => {
    setLoading(true);
    setError(null);
    try {
      const { error: err } = await supabase
        .from(tableName)
        .delete()
        .eq('id', id);
      if (err) throw err;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [tableName]);

  return { insert, update, remove, loading, error };
}
