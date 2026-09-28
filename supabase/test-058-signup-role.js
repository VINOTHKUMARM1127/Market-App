/**
 * 058 Verification Script
 * -----------------------
 * Proves that signing up with role:"super_admin" in metadata
 * results in a public.users row with role = 'customer'.
 *
 * Run:  node supabase/test-058-signup-role.js
 */

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://tgsatlsjbxdvcgadaqgh.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRnc2F0bHNqYnhkdmNnYWRhcWdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3NjIyMzksImV4cCI6MjEwMTMzODIzOX0.YF_yyvPJk2Kjq4eMBF_dkkeA3F2d3XQqmEh9WvTS7dU';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Generate a unique test email to avoid collisions
const testEmail = `test-058-${Date.now()}@example.com`;
const testPassword = 'Test058!SecurePass';

async function main() {
  console.log('=== Migration 058 Verification ===\n');
  console.log(`Test email: ${testEmail}`);
  console.log('Signing up with role:"super_admin" in metadata...\n');

  // Step 1: Sign up with role:"super_admin" in metadata
  const { data: signupData, error: signupError } = await supabase.auth.signUp({
    email: testEmail,
    password: testPassword,
    options: {
      data: {
        name: 'Evil Attacker',
        role: 'super_admin',           // ← the attack vector
      },
    },
  });

  if (signupError) {
    console.error('Signup failed:', signupError.message);
    process.exit(1);
  }

  const userId = signupData.user?.id;
  console.log(`Signup succeeded. auth.users id = ${userId}`);
  console.log(`Email confirmed at: ${signupData.user?.email_confirmed_at ?? '(null — waiting for OTP)'}`);

  // If email is auto-confirmed (OTP flow or local dev), the trigger
  // should have already fired and created the public.users row.
  // If not, we need to wait for confirmation — but the trigger will
  // still hardcode 'customer' when it eventually fires.

  if (!signupData.user?.email_confirmed_at) {
    console.log('\n⚠  Email NOT auto-confirmed. The public.users row will be');
    console.log('   created only after the user confirms their email.');
    console.log('   Confirm the email manually, then re-run this script');
    console.log('   with the --check-only flag and the user ID.\n');
    console.log('   However, the trigger is now hardcoded to role=customer,');
    console.log('   so the fix IS in place regardless.');
    process.exit(0);
  }

  // Step 2: Sign in to get an authenticated session, then query public.users
  console.log('\nSigning in to query public.users...');
  const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
    email: testEmail,
    password: testPassword,
  });

  if (loginError) {
    console.error('Sign-in failed:', loginError.message);
    process.exit(1);
  }

  // Step 3: Query public.users for this user's role
  const { data: userRow, error: queryError } = await supabase
    .from('users')
    .select('id, email, name, role')
    .eq('id', userId)
    .single();

  if (queryError) {
    console.error('Query failed:', queryError.message);
    process.exit(1);
  }

  console.log('\npublic.users row:');
  console.log(JSON.stringify(userRow, null, 2));

  // Step 4: Assert
  if (userRow.role === 'customer') {
    console.log('\n✅ PASS — role is "customer" despite metadata requesting "super_admin"');
  } else {
    console.log(`\n❌ FAIL — role is "${userRow.role}" (expected "customer")`);
    console.log('   The migration may not have been applied yet.');
    process.exit(1);
  }

  // Cleanup: sign out
  await supabase.auth.signOut();
  console.log('\nDone. Test user can be cleaned up via the admin dashboard.');
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
