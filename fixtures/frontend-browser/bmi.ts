export interface BmiInput { bmi: number }
export interface BmiRecord { id: string; bmi: number }
export interface BmiApi { saveBmi(input: BmiInput): Promise<BmiRecord> }
export interface BmiStore { setRecord(record: BmiRecord): void }
