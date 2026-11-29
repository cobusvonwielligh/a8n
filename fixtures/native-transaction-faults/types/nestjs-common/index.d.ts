export interface ModuleMetadata {
  imports?: any[];
  controllers?: any[];
  providers?: any[];
  exports?: any[];
}
export declare function Injectable(): ClassDecorator;
export declare function Module(metadata: ModuleMetadata): ClassDecorator;
