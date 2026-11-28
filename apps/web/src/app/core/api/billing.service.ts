import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { BillingOverview, CheckoutResponse, Order, PlanCatalog, Subscription } from './billing.types';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/billing`;

  catalog(): Promise<PlanCatalog> {
    return firstValueFrom(this.http.get<PlanCatalog>(`${this.base}/plans`));
  }

  overview(): Promise<BillingOverview> {
    return firstValueFrom(this.http.get<BillingOverview>(`${this.base}/subscription`));
  }

  checkout(plan: 'MONTHLY' | 'ANNUAL', payerName: string): Promise<CheckoutResponse> {
    return firstValueFrom(this.http.post<CheckoutResponse>(`${this.base}/checkout`, { plan, payerName }));
  }

  orderStatus(id: string): Promise<{ order: Order; subscription: Subscription }> {
    return firstValueFrom(this.http.get<{ order: Order; subscription: Subscription }>(`${this.base}/orders/${id}`));
  }

  cancelOrder(id: string): Promise<Order> {
    return firstValueFrom(this.http.post<Order>(`${this.base}/orders/${id}/cancel`, null));
  }
}
