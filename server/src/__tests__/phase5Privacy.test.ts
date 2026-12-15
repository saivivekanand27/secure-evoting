
import { describe, expect, it } from 'vitest';
import { getDMMF } from '@prisma/internals';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { generateToken } from '../services/auth.service.js';

function hasPathAvoiding(
  graph: Map<string, Set<string>>,
  start: string,
  target: string,
  excluded: string,
): boolean {
  const pending = [start];
  const visited = new Set([start]);

  while (pending.length > 0) {
    const current = pending.shift()!;

    for (const neighbor of graph.get(current) ?? []) {
      if (neighbor === excluded || visited.has(neighbor)) continue;
      if (neighbor === target) return true;

      visited.add(neighbor);
      pending.push(neighbor);
    }
  }

  return false;
}

describe('Phase 5 anonymity architecture', () => {
  it('has no relation path from identity models to Ballot except through Election', async () => {
    const schema = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/schema.prisma'),
      'utf8',
    );
    const dmmf = await getDMMF({ datamodel: schema });
    const graph = new Map<string, Set<string>>();

    for (const model of dmmf.datamodel.models) {
      graph.set(model.name, new Set());
    }

    for (const model of dmmf.datamodel.models) {
      for (const field of model.fields.filter((candidate) => candidate.kind === 'object')) {
        graph.get(model.name)?.add(field.type);
        graph.get(field.type)?.add(model.name);
      }
    }

    expect(graph.get('Election')?.has('Ballot')).toBe(true);

    for (const identityModel of [
      'Voter',
      'AuthGrant',
      'ElectionParticipation',
      'SecurityEvent',
    ]) {
      expect(hasPathAvoiding(graph, identityModel, 'Ballot', 'Election')).toBe(false);
    }

    const ballot = dmmf.datamodel.models.find((model) => model.name === 'Ballot');
    expect(ballot?.fields.map((field) => field.name)).not.toContain('voterId');
    expect(ballot?.fields.map((field) => field.name)).not.toContain('voter');
  });

  it('keeps publication records outside the voter-to-ballot anonymity graph', async () => {
    const schema = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/schema.prisma'),
      'utf8',
    );
    const dmmf = await getDMMF({ datamodel: schema });
    const graph = new Map<string, Set<string>>();

    for (const model of dmmf.datamodel.models) graph.set(model.name, new Set());
    for (const model of dmmf.datamodel.models) {
      for (const field of model.fields.filter((candidate) => candidate.kind === 'object')) {
        graph.get(model.name)?.add(field.type);
        graph.get(field.type)?.add(model.name);
      }
    }

    expect(hasPathAvoiding(graph, 'ElectionResultPublication', 'Ballot', 'Election')).toBe(false);
    const publication = dmmf.datamodel.models.find((model) => model.name === 'ElectionResultPublication');
    expect(publication?.fields.map((field) => field.name)).not.toContain('voterId');
    expect(publication?.fields.map((field) => field.name)).not.toContain('ballotReference');
  });

  it('keeps ballot and participation timestamps at hour resolution only', async () => {
    const schema = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/schema.prisma'),
      'utf8',
    );
    const dmmf = await getDMMF({ datamodel: schema });

    for (const modelName of ['Ballot', 'ElectionParticipation']) {
      const model = dmmf.datamodel.models.find(
        (candidate) => candidate.name === modelName,
      );

      const dateFields = model?.fields
        .filter((field) => field.kind === 'scalar' && field.type === 'DateTime')
        .map((field) => field.name);

      expect(dateFields).toEqual(
        modelName === 'Ballot' ? ['castHour'] : ['authorizedHour'],
      );
    }
  });

  it('ballot module and routes have no authorization or identity imports', () => {
    const files = [
      'src/services/ballot.service.ts',
      'src/routes/anonymousVoting.routes.ts',
      'src/controllers/anonymousVoting.controller.ts',
      'src/services/receipt.service.ts',
      'src/routes/receipt.routes.ts',
      'src/controllers/receipt.controller.ts',
    ];

    for (const file of files) {
      const source = fs.readFileSync(
        path.resolve(process.cwd(), file),
        'utf8',
      );

      expect(source).not.toMatch(
        /auth(?:entication|Grant)|ElectionParticipation|voterElection|risk|security\.service/i,
      );
    }
  });

  it('configures identity-import restrictions for ballot and blockchain modules', () => {
    const config = fs.readFileSync(
      path.resolve(process.cwd(), '.eslintrc.cjs'),
      'utf8',
    );

    for (const requiredRule of [
      "'src/services/ballot.service.ts'",
      "'src/services/receipt.service.ts'",
      "'src/routes/receipt.routes.ts'",
      "'src/controllers/receipt.controller.ts'",
      "'src/blockchain/*.ts'",
      "'no-restricted-imports'",
      "'**/*auth*'",
      "'**/*voter*'",
      "'**/*participation*'",
      "'**/*risk*'",
      "'**/*security*'",
      "'**/*session*'",
    ]) {
      expect(config).toContain(requiredRule);
    }
  });

  it('cast route is mounted outside authenticated route stack', () => {
    const app = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app.ts'),
      'utf8',
    );

    const castRoute = app.indexOf("app.use('/api/voting/cast'");

    expect(castRoute).toBeGreaterThanOrEqual(0);

    for (const middleware of [
      'app.use(cookieParser())',
      'app.use(httpLogger)',
      'app.use(csrfCheck)',
      'app.use(routes)',
    ]) {
      expect(castRoute).toBeLessThan(app.indexOf(middleware));
    }
  });

  it('public receipt route is mounted before cookie parsing and request logging', () => {
    const app = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app.ts'),
      'utf8',
    );
    const publicRoute = app.indexOf("app.use('/api/receipts'");
    expect(publicRoute).toBeGreaterThanOrEqual(0);
    for (const middleware of ['app.use(cookieParser())', 'app.use(httpLogger)', 'app.use(csrfCheck)']) {
      expect(publicRoute).toBeLessThan(app.indexOf(middleware));
    }
  });

  it('receipt verification code never reads identity/IP context or emits logs', () => {
    for (const file of [
      'src/services/receipt.service.ts',
      'src/routes/receipt.routes.ts',
      'src/controllers/receipt.controller.ts',
    ]) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).not.toMatch(/logger|console\.(?:log|info|warn|error)|req\.(?:ip|user|cookies)/);
    }
  });

  it('ignores a valid session cookie and does not echo or persist cast request data', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Cast Route Isolation',
        voterId: 'CAST-ROUTE-ISOLATION',
        email: 'cast-route-isolation@example.test',
        passwordHash: 'test-hash',
      },
    });

    const marker = 'cast-request-body-must-not-be-logged';

    const response = await request(createApp())
      .post('/api/voting/cast')
      .set('Cookie', `token=${generateToken(voter.id, 'VOTER')}`)
      .set('X-Forwarded-For', '198.51.100.28')
      .send({ marker });

    expect(response.status).toBe(400);
    expect(response.text).not.toContain(marker);
    expect(await prisma.ballot.count()).toBe(0);
    expect(await prisma.securityEvent.count()).toBe(0);
  });

  it('rejects identity fields injected into anonymous cast requests', async () => {
    const marker = 'identity-injection-test';

    const response = await request(createApp())
      .post('/api/voting/cast')
      .send({
        electionId: '550e8400-e29b-41d4-a716-446655440000',
        token: Buffer.alloc(32).toString('base64'),
        signature: Buffer.alloc(256).toString('base64'),
        candidateId: '550e8400-e29b-41d4-a716-446655440001',
        voterId: marker,
        email: 'injected@example.test',
        userId: marker,
      });

    expect(response.status).toBe(400);
    expect(response.text).not.toContain(marker);
    expect(await prisma.ballot.count()).toBe(0);
  });
});
