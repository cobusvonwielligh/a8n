// Deliberately not exported: integration plans must not bind to it.
class LegacyGateway {
  async charge(amount: number): Promise<string> {
    return 'legacy:' + amount;
  }
}

export const legacyGatewayEnabled = new LegacyGateway() !== null;
