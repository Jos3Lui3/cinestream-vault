/**
 * Phase 0 Payload-First Security Test Suite for CineStream Vault Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads are rejected (PERMISSION_DENIED)
 * while valid owner-scoped operations succeed.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  parentExists?: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on private vault',
    path: '/users/alice',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Unverified email write rejected',
    path: '/users/alice',
    operation: 'create',
    auth: { uid: 'alice', email_verified: false },
    payload: { uid: 'alice', displayName: 'Alice' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Cross-user private vault read blocked',
    path: '/users/alice',
    operation: 'get',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Identity spoofing ownerId on subcollection create',
    path: '/users/alice/watchProgress/tt0133093',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'bob', imdbId: 'tt0133093', title: 'The Matrix', type: 'movie' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Shadow field (isAdmin) injection rejected',
    path: '/users/alice',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    payload: { uid: 'alice', displayName: 'Alice', isAdmin: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Orphaned subcollection create without parent user vault',
    path: '/users/alice/customSagas/saga-matrix',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: false,
    payload: { ownerId: 'alice', id: 'saga-matrix', title: 'Matrix' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Immutable ownerId/createdAt tampering on update',
    path: '/users/alice/customLists/list-favs',
    operation: 'update',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'bob', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Forged client timestamp rejected',
    path: '/users/alice/sportsSources/src-1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'alice', id: 'src-1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'ID poisoning with invalid characters rejected',
    path: '/users/alice/watchProgress/bad..id$space',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'alice', imdbId: 'bad..id$space' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'String bloat exceeding maxLength 80 rejected',
    path: '/users/alice',
    operation: 'update',
    auth: { uid: 'alice', email_verified: true },
    payload: { displayName: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Array value poisoning (non-string itemIds) rejected',
    path: '/users/alice/customLists/list-1',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'alice', id: 'list-1', itemIds: [12345] },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Non-HTTP javascript URL injection in sportsSources rejected',
    path: '/users/alice/sportsSources/src-xss',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: { ownerId: 'alice', id: 'src-xss', url: 'javascript:alert(1)' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 13,
    name: 'Dramas progress out-of-range elapsedSeconds & shadow field rejected',
    path: '/users/alice/dramaProgress/novela_tt1667477',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: {
      ownerId: 'alice',
      dramaId: 'novela_tt1667477',
      elapsedSeconds: 999999,
      isAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 14,
    name: 'Dramas list non-map items value poisoning rejected',
    path: '/users/alice/dramaLists/favoritas',
    operation: 'create',
    auth: { uid: 'alice', email_verified: true },
    parentExists: true,
    payload: {
      ownerId: 'alice',
      id: 'favoritas',
      name: 'Favoritas',
      isDefault: true,
      items: ['not-a-map']
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 15,
    name: 'Cross-user read on dramaUnavailable blocked',
    path: '/users/alice/dramaUnavailable/tt1667477',
    operation: 'get',
    auth: { uid: 'bob', email_verified: true },
    parentExists: true,
    expected: 'PERMISSION_DENIED'
  }
];
