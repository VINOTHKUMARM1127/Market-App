const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://tgsatlsjbxdvcgadaqgh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRnc2F0bHNqYnhkdmNnYWRhcWdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3NjIyMzksImV4cCI6MjEwMTMzODIzOX0.YF_yyvPJk2Kjq4eMBF_dkkeA3F2d3XQqmEh9WvTS7dU';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function main() {
  const { data, error } = await supabase.from('users').select('id, name, phone, verification_status').ilike('name', '%vinoth%');
  console.log("Users:", JSON.stringify(data, null, 2));
  console.log("Error:", error);
}
main();
