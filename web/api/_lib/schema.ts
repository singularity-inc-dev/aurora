/**
 * What the code needs from the database, by migration number. /api/health probes each one and reports ok / missing / error,
 * never a value. "Run migration NNN" is the fix for any "missing".
 */
export interface SchemaCheck { migration: string; table: string; column: string }
export const SCHEMA_CHECKS: SchemaCheck[] = [
  { migration: '004', table: 'projects', column: 'id' },
  { migration: '004', table: 'members', column: 'id' },
  { migration: '005', table: 'stripe_customers', column: 'team_id' },
  { migration: '006', table: 'projects', column: 'repo_url' },
  { migration: '007', table: 'waitlist', column: 'email_key' },
  { migration: '008', table: 'ledger_erased', column: 'seq' },
  { migration: '009', table: 'projects', column: 'onboarding' },
  { migration: '009', table: 'members', column: 'agent_tool' },
  { migration: '009', table: 'task_events', column: 'done_when' },
  { migration: '010', table: 'projects', column: 'github_installation_id' },
  { migration: '010', table: 'projects', column: 'github_connect_nonce' },
  { migration: '011', table: 'members', column: 'email' },
  { migration: '011', table: 'members', column: 'email_verified_at' },
  { migration: '011', table: 'otp_codes', column: 'code_hash' },
  { migration: '011', table: 'invites', column: 'token_hash' },
  { migration: '011', table: 'admin_transfers', column: 'status' },
  { migration: '012', table: 'mail_tests', column: 'member' },
  { migration: '013', table: 'projects', column: 'settings' },
  { migration: '013', table: 'task_events', column: 'card' },
  { migration: '013', table: 'agents', column: 'shared' },
  { migration: '013', table: 'job_messages', column: 'body' },
  { migration: '013', table: 'reports', column: 'sent' },
  { migration: '014', table: 'space_rows', column: 'data' },
  { migration: '014', table: 'task_events', column: 'repo_id' },
  { migration: '014', table: 'agents', column: 'live' },
  { migration: '015', table: 'talks', column: 'jobs' },
  { migration: '015', table: 'talk_lines', column: 'body' },
]
