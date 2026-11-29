// Type-only stub of the subset of @nestjs/common used by this fixture.
export interface ModuleMetadata {
  imports?: any[];
  controllers?: any[];
  providers?: any[];
  exports?: any[];
}
export declare function Injectable(): ClassDecorator;
export declare function Module(metadata: ModuleMetadata): ClassDecorator;
export declare function Global(): ClassDecorator;
export declare function Controller(prefix?: string): ClassDecorator;
export declare function Post(path?: string): MethodDecorator;
export declare function Body(): ParameterDecorator;
