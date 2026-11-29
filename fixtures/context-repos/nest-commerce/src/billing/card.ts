export interface CardToken { tokenId: string; last4: string; network: 'visa' | 'mastercard' }
export interface Authorization { authorizationId: string; amountMinor: number; approved: boolean }
export interface Capture { captureId: string; authorizationId: string }
