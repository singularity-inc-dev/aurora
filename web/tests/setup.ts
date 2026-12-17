// Tests sign tokens, so they need a signing secret. This value exists only in the test run.
process.env.AUTH_SECRET = 'test-only-signing-secret-0123456789'

import { beforeEach } from 'vitest'
import { resetRateLimits } from '../api/_lib/ratelimit'
beforeEach(() => resetRateLimits())
