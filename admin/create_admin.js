// Public signup must never bootstrap a super administrator.
console.error('Use trusted Supabase Auth administration to provision the first administrator. See admin/README.md.');
process.exitCode = 1;
