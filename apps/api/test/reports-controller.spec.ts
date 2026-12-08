import { BadRequestException } from '@nestjs/common';
import { ReportsController } from '@adapters/dashboard/http/reports.controller';

describe('ReportsController year contract', () => {
  const svc = {
    getSavings: jest.fn(),
    getInsights: jest.fn(),
  };
  const controller = new ReportsController(
    svc as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('passes a numeric year to savings instead of the query string', async () => {
    svc.getSavings.mockResolvedValue([]);

    await controller.getSavings('2026', { user: { userId: 7 } });

    expect(svc.getSavings).toHaveBeenCalledWith({ year: 2026, userId: 7 });
  });

  it('rejects a malformed year before it reaches the service', () => {
    expect(() =>
      controller.getSavings('not-a-year', { user: { userId: 7 } }),
    ).toThrow(BadRequestException);
    expect(svc.getSavings).not.toHaveBeenCalled();
  });
});