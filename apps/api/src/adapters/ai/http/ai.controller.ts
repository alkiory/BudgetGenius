import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Request,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  AiConsentRequiredError,
  AiService,
  FinnyConfigError,
} from '@application/ai/ai.service';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /** Cheap readiness check: no provider call, so the rail can show Finny
   * asleep (and explain why) before the user types anything. */
  @Get('status')
  status(@Request() req) {
    return this.aiService.getStatus(req.user.userId);
  }

  /**
   * Finny's permission switch (12.4). The server stamps the date and text
   * version; the client only chooses on or off. Withdrawal also deletes the
   * conversation and cached answers for this account.
   */
  @Patch('consent')
  setConsent(@Request() req, @Body() body: { granted?: boolean }) {
    if (typeof body?.granted !== 'boolean') {
      throw new BadRequestException('granted must be a boolean');
    }
    return this.aiService.setConsent(req.user.userId, body.granted);
  }

  @Post('analysis')
  async analyze(@Request() req, @Body() body: any) {
    // JwtStrategy.validate exposes { userId, email, role }.
    const userId = req.user.userId;

    // The Finny rail sends { prompt, context }. Keep accepting a bare
    // string/object body for backwards compatibility with earlier callers.
    const prompt =
      typeof body === 'string'
        ? body
        : typeof body?.prompt === 'string'
        ? body.prompt
        : typeof body?.message === 'string'
        ? body.message
        : '';

    if (!prompt.trim()) {
      throw new BadRequestException('A prompt is required');
    }

    const context =
      body && typeof body === 'object' && !Array.isArray(body)
        ? body.context
        : undefined;

    try {
      return await this.aiService.analyzeFinancialData(
        userId,
        prompt.trim(),
        context,
      );
    } catch (error) {
      if (error instanceof AiConsentRequiredError) {
        throw new ForbiddenException({
          code: 'AI_CONSENT_REQUIRED',
          message: error.message,
        });
      }
      if (error instanceof FinnyConfigError) {
        throw new ServiceUnavailableException({
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }
  }
}
