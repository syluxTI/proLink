import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

const ENDPOINT = 'https://www.google-analytics.com/mp/collect';
const TIMEOUT_MS = 4000;

export interface Ga4Purchase {
  clientId: string;
  transactionId: string;
  valueCents: number;
  itemId: string;
  itemName: string;
}

@Injectable()
export class Ga4Service {
  private readonly logger = new Logger(Ga4Service.name);

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return this.env.ga4.enabled;
  }

  async purchase(purchase: Ga4Purchase): Promise<boolean> {
    const { measurementId, apiSecret, enabled } = this.env.ga4;
    if (!enabled || !measurementId || !apiSecret) return false;
    if (!purchase.clientId) {
      this.logger.debug(`Compra ${purchase.transactionId} sem client_id: evento nao enviado ao GA4`);
      return false;
    }

    const url = `${ENDPOINT}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
    const value = Number((purchase.valueCents / 100).toFixed(2));
    const body = {
      client_id: purchase.clientId,
      non_personalized_ads: false,
      events: [
        {
          name: 'purchase',
          params: {
            transaction_id: purchase.transactionId,
            currency: 'BRL',
            value,
            items: [{ item_id: purchase.itemId, item_name: purchase.itemName, price: value, quantity: 1 }],
          },
        },
      ],
    };

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(`GA4 respondeu HTTP ${response.status} para a compra ${purchase.transactionId}`);
        return false;
      }
      this.logger.log(`Compra ${purchase.transactionId} enviada ao GA4 (${value} BRL)`);
      return true;
    } catch (error) {
      this.logger.warn(`Falha ao enviar a compra ${purchase.transactionId} ao GA4: ${(error as Error).message}`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
