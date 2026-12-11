export type JobState = 'idle' | 'file_selected' | 'validating' | 'ready' | 'processing' | 'completed' | 'failed' | 'cancelled';
export interface FileJob { id: string; toolId: string; inputs: File[]; options: Record<string, string | number | boolean>; }
/** `note` is a short remark shown next to the file's size, such as "Already compact, original kept". */
export interface OutputFile { name: string; blob: Blob; note?: string; }
export interface ProcessingResult { files: OutputFile[]; inputBytes: number; outputBytes: number; processingTimeMs: number; engineUsed: string; failures?: string[]; }
export interface Progress { progress: number | null; stage: string; }
export interface WorkerRequest { job: FileJob; }
export type WorkerResponse = { type: 'progress'; jobId: string; value: Progress } | { type: 'result'; jobId: string; result: ProcessingResult } | { type: 'error'; jobId: string; error: string };
export interface ProcessingEngine { supports(job: FileJob): Promise<boolean>; process(job: FileJob, onProgress: (value: Progress) => void): Promise<ProcessingResult>; cancel(jobId: string): Promise<void>; }
