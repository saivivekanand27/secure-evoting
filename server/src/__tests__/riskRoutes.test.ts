import { describe, expect, it } from 'vitest';
import type { Router } from 'express';
import authRoutes from '../routes/auth.routes.js';
import faceRoutes from '../routes/face.routes.js';

type RouteLayer = {
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: unknown }>;
  };
};

function routeLayers(router: Router): RouteLayer[] {
  return (router as unknown as { stack: RouteLayer[] }).stack.filter((layer) => layer.route);
}

function hasRiskGate(router: Router, method: string, path: string): boolean {
  const route = routeLayers(router).find(
    (layer) => layer.route?.path === path && layer.route.methods[method],
  );
  return Boolean(
    route?.route?.stack.some(
      (layer) => typeof layer.handle === 'function' && Reflect.get(layer.handle, 'riskGateContext'),
    ),
  );
}

describe('strong-auth route risk gates', () => {
  it.each([
    [authRoutes, 'post', '/send-otp'],
    [authRoutes, 'post', '/verify-otp'],
    [faceRoutes, 'post', '/challenge'],
    [faceRoutes, 'post', '/register'],
    [faceRoutes, 'post', '/verify'],
    [faceRoutes, 'delete', '/profile'],
  ] as const)('%s %s has a risk gate', (router, method, path) => {
    expect(hasRiskGate(router, method, path)).toBe(true);
  });

  it('does not expose the removed preview-frame locate route', () => {
    expect(routeLayers(faceRoutes).some((layer) => layer.route?.path === '/locate')).toBe(false);
  });
});
