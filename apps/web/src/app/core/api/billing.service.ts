import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { BillingOverview, CheckoutResponse, Order, PlanCatalog, Subscription } from './billing.types';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/billing`;
  private readonly cache = signal<{ at: number; data: BillingOverview } | null>(null);

  catalog(): Promise<PlanCatalog> {
    return firstValueFrom(this.http.get<PlanCatalog>(`${this.base}/plans`));
  }

  async overview(maxAgeMs = 0): Promise<BillingOverview> {
    const cached = this.cache();
    if (cached && maxAgeMs > 0 && Date.now() - cached.at <= maxAgeMs) return cached.data;
    const data = await firstValueFrom(this.http.get<BillingOverview>(`${this.base}/subscription`));
    this.cache.set({ at: Date.now(), data });
    return data;
  }

  checkout(plan: 'MONTHLY' | 'ANNUAL', payerName: string, gaClientId?: string | null): Promise<CheckoutResponse> {
    const body = gaClientId ? { plan, payerName, gaClientId } : { plan, payerName };
    return firstValueFrom(this.http.post<CheckoutResponse>(`${this.base}/checkout`, body));
  }

  checkoutCredit(packId: string, payerName: string, gaClientId?: string | null): Promise<CheckoutResponse> {
    const body = gaClientId ? { packId, payerName, gaClientId } : { packId, payerName };
    return firstValueFrom(this.http.post<CheckoutResponse>(`${this.base}/credits/checkout`, body));
  }

  orderStatus(id: string): Promise<{ order: Order; subscription: Subscription }> {
    return firstValueFrom(this.http.get<{ order: Order; subscription: Subscription }>(`${this.base}/orders/${id}`));
  }

  cancelOrder(id: string): Promise<Order> {
    return firstValueFrom(this.http.post<Order>(`${this.base}/orders/${id}/cancel`, null));
  }
}
