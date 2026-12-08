import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ResendWebhookService,
  verifyResendSignature,
  type ResendWebhookEvent,
} from '@application/mail/resend-webhook.service';

type RawBodyRequest = Request & { rawBody?: Buffer };

/**
 * Resend delivery webhook.
 *
 * Public by design — Resend cannot present a session — so the signature is the
 * authentication: an event without a valid `svix-signature` over the exact
 * body is rejected with 401. With no `RESEND_WEBHOOK_SECRET` configured the
 * route answers 503 instead of accepting unverified events, which keeps a
 * half-configured deployment from writing attacker-controlled bounce data into
 * the logs.
 */
@ApiTags('Mail')
@Controller('mail/resend')
export class ResendWebhookController {
  constructor(
    private readonly configService: ConfigService,
    private readonly webhookService: ResendWebhookService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resend delivery/bounce webhook',
    description:
      'Receives delivery, bounce, complaint and delay events signed by Resend (Svix).',
  })
  @ApiResponse({ status: 200, description: 'Event accepted' })
  @ApiResponse({ status: 400, description: 'Missing or malformed body' })
  @ApiResponse({ status: 401, description: 'Invalid signature' })
  @ApiResponse({
    status: 503,
    description: 'RESEND_WEBHOOK_SECRET is not configured',
  })
  async handle(
    @Req() request: RawBodyRequest,
    @Headers('svix-id') id?: string,
    @Headers('svix-timestamp') timestamp?: string,
    @Headers('svix-signature') signature?: string,
  ) {
    const secret = this.configService.get<string>('RESEND_WEBHOOK_SECRET');
    if (!secret) {
      throw new ServiceUnavailableException(
        'RESEND_WEBHOOK_SECRET is not configured',
      );
    }

    const payload = request.rawBody;
    if (!payload || payload.length === 0) {
      throw new BadRequestException('Missing request body');
    }

    if (
      !verifyResendSignature({ id, timestamp, signature, payload, secret })
    ) {
      throw new UnauthorizedException('Invalid Resend signature');
    }

    let event: ResendWebhookEvent;
    try {
      event = JSON.parse(payload.toString('utf8')) as ResendWebhookEvent;
    } catch {
      throw new BadRequestException('Invalid JSON payload');
    }

    await this.webhookService.handle(event);
    return { received: true };
  }
}
