import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function createAdmin() {
  console.log("Creating admin user via Supabase API...");
  const { data, error } = await supabase.auth.signUp({
    email: 'vinomaddy2711@gmail.com',
    password: 'Vino@123',
    options: {
      data: {
        name: 'Vino Admin',
        role: 'super_admin'
      }
    }
  });

  if (error) {
    console.error("Error creating user:", error.message);
  } else {
    console.log("Success! Admin user created.");
    console.log("User ID:", data.user?.id);
    console.log("You can now log in to the admin panel.");
  }
}

createAdmin();
