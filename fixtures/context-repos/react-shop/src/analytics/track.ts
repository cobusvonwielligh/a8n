export type AnalyticsEvent = { name: string; productId?: string };

export function trackEvent(event: AnalyticsEvent): void {
  void event;
}
