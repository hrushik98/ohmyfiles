/**
 * qpdf 12 (the @wasm-zoo/qpdf build, compiled with WebAssembly exceptions) for the PDF worker.
 * scripts/prepare-engines.mjs serves its Emscripten factory as /engines/qpdf/qpdf-core.mjs next to qpdf-core.wasm,
 * so both are same-origin static files that the offline pack caches with the other PDF engines.
 */
export interface QpdfResult {
  /** 0 success, 2 error, 3 success with warnings; the qpdf command-line convention. */
  code: number;
  stdout: string;
  stderr: string;
  files: Record<string, Uint8Array>;
}
export interface Qpdf {
  run(args: string[], inputs?: Record<string, Uint8Array>, outputs?: string[]): QpdfResult;
}
interface QpdfCore {
  FS: { writeFile(name: string, data: Uint8Array): void; readFile(name: string): Uint8Array; unlink(name: string): void };
  callMain(args: string[]): number;
}
type QpdfCoreFactory = (options: Record<string, unknown>) => Promise<QpdfCore>;

const ENGINE = '/engines/qpdf/';

export async function loadQpdf(): Promise<Qpdf> {
  const base = new URL(ENGINE, self.location.origin).href;
  const [factory, wasm] = await Promise.all([
    import(/* @vite-ignore */ base + 'qpdf-core.mjs').then(module => module.default as QpdfCoreFactory),
    fetch(base + 'qpdf-core.wasm').then(response => {
      if (!response.ok) throw new Error(`ENGINE_UNAVAILABLE_OFFLINE: The PDF engine could not be loaded (${response.status}). Connect once or download the PDF tools for offline use.`);
      return response.arrayBuffer();
    }),
  ]).catch(error => {
    if (error instanceof Error && error.message.startsWith('ENGINE_UNAVAILABLE_OFFLINE')) throw error;
    throw new Error('ENGINE_UNAVAILABLE_OFFLINE: The PDF engine could not be loaded. Connect once or download the PDF tools for offline use.');
  });
  let sink: { out: string[]; err: string[] } = { out: [], err: [] };
  const core = await factory({ wasmBinary: new Uint8Array(wasm), thisProgram: 'qpdf', noInitialRun: true, locateFile: (name: string) => base + name, print: (line: string) => sink.out.push(line), printErr: (line: string) => sink.err.push(line) });
  return {
    run(args, inputs = {}, outputs = []) {
      const out: string[] = [];
      const err: string[] = [];
      sink = { out, err };
      for (const [name, bytes] of Object.entries(inputs)) core.FS.writeFile(name, bytes);
      let code: number;
      try { code = core.callMain(args); } catch (error) {
        const status = (error as { status?: unknown })?.status;
        if (typeof status !== 'number') throw error;
        code = status;
      }
      const files: Record<string, Uint8Array> = {};
      for (const name of outputs) { try { files[name] = core.FS.readFile(name); } catch { /* not produced */ } }
      for (const name of [...Object.keys(inputs), ...outputs]) { try { core.FS.unlink(name); } catch { /* already gone */ } }
      return { code, stdout: out.join('\n'), stderr: err.join('\n'), files };
    },
  };
}
