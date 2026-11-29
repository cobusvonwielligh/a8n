// Type-only stub of the Jest globals used by generated specs.
declare namespace jest {
  interface MockContext {
    calls: any[][];
    invocationCallOrder: number[];
  }
  interface Mock {
    (...args: any[]): any;
    mock: MockContext;
    mockResolvedValueOnce(value: any): this;
    mockReturnValueOnce(value: any): this;
  }
  function fn(): Mock;
}
interface JestMatchers {
  toBe(expected: any): void;
  toEqual(expected: any): void;
  toHaveBeenCalledTimes(count: number): void;
  toHaveBeenNthCalledWith(nth: number, ...args: any[]): void;
  resolves: JestMatchers;
  not: JestMatchers;
}
declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => Promise<void> | void): void;
declare function expect(actual: any): JestMatchers;
