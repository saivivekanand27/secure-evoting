# Phase 2 Implementation Plan

## Design
- Preserve the Phase 1 Express, Prisma, React, and AuthContext conventions.
- Add election lifecycle, candidate/photo, eligibility, voter administration, and audit features through explicit admin/voter route trees.
- Resolve effective statuses server-side with an injected clock and SQL predicates.
- Keep mutation transactions race-safe and storage side effects outside transactions.

## Risk Areas
- Test database isolation and migration preservation.
- Concurrent publish/unpublish/close and candidate or eligibility edits.
- Cross-election candidate IDORs and candidate-photo authorization.
- Upload MIME spoofing and stale photo caching.
- SQL-filtered effective-status pagination.
- Maintaining a complete audit trail with no secrets.

## File Groups
- Database: Prisma schema, migration, demo seed.
- Server: constants, status helpers, audit service, election/candidate/eligibility/voter services, validators, controllers, routes, storage wiring.
- Client: Query provider, reusable UI components, admin/voter pages, API service methods, route updates.
- Tests: lifecycle helpers, server integration/race/upload tests, client component tests.
- Documentation: README and Phase 2 log.
