// Type-only stub of the subset of @nestjs/testing used by generated specs.
export interface Type<T = any> {
  new (...args: any[]): T;
}
export declare class TestingModule {
  get<T>(typeOrToken: Type<T>): T;
}
export declare class TestingModuleBuilder {
  compile(): Promise<TestingModule>;
}
export declare class Test {
  static createTestingModule(metadata: { imports?: any[]; providers?: any[] }): TestingModuleBuilder;
}
