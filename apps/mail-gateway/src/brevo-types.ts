export interface BrevoAddress {
  email: string;
  name?: string;
}

export interface BrevoAttachment {
  name: string;
  content: string;
}

export interface BrevoPayload {
  sender: BrevoAddress;
  to: BrevoAddress[];
  cc?: BrevoAddress[];
  bcc?: BrevoAddress[];
  replyTo?: BrevoAddress;
  subject: string;
  htmlContent?: string;
  textContent?: string;
  attachment?: BrevoAttachment[];
  headers?: Record<string, string>;
  tags?: string[];
}

export interface BrevoAccepted {
  kind: 'accepted';
  messageId: string;
}

export interface BrevoRejected {
  kind: 'rejected';
  smtpCode: number;
  reason: string;
  detail: string;
  retryable: boolean;
  severity: 'warn' | 'error';
  retryAfterSeconds?: number;
}

export type BrevoVerdict = BrevoAccepted | BrevoRejected;

export interface DeliveryAttemptResult {
  verdict: BrevoVerdict;
  attempts: number;
}
