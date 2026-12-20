import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ProfileViewIntent {
  private readonly pending = signal(false);
  readonly requested = this.pending.asReadonly();

  request(): void {
    this.pending.set(true);
  }

  consume(): boolean {
    const wanted = this.pending();
    if (wanted) this.pending.set(false);
    return wanted;
  }
}
