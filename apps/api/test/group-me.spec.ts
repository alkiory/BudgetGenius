import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { GroupService } from '@application/group/group.service';
import { GroupController } from '@adapters/group/http/group.controller';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

const USER_ID = 7;

/**
 * An account with no family must get a JSON `null`, never a `200` with an
 * empty body. Nest turns a `null` return value into an empty body, axios reads
 * that as `""`, and the first `family.members` access then throws — which is
 * exactly what happened in the movement forms.
 */
async function serverFor(family: unknown): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [GroupController],
    providers: [
      {
        provide: GroupService,
        useValue: { getMine: jest.fn().mockResolvedValue(family) },
      },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate: (context: {
        switchToHttp: () => { getRequest: () => Record<string, unknown> };
      }) => {
        context.switchToHttp().getRequest().user = { userId: USER_ID };
        return true;
      },
    })
    .compile();

  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('GET /groups/me', () => {
  it('answers a JSON null when the account has no family', async () => {
    const app = await serverFor(null);

    const response = await request(app.getHttpServer()).get('/groups/me');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    // The body itself, not just a falsy value: `""` would break the clients.
    expect(response.text).toBe('null');
    expect(response.body).toBeNull();

    await app.close();
  });

  it('answers the family object for a member', async () => {
    const family = { id: 2, name: 'family', members: [], seatsLeft: 3 };
    const app = await serverFor(family);

    const response = await request(app.getHttpServer()).get('/groups/me');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(family);

    await app.close();
  });
});
