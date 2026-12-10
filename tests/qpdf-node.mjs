// Runs the qpdf WebAssembly build the app ships (@wasm-zoo/qpdf) in Node, so fixtures and tests can create and check PDFs with real qpdf.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const dir = path.resolve('node_modules/@wasm-zoo/qpdf');
let ready;
let sink = { out: [], err: [] };

function load() {
  ready ??= Promise.all([readFile(path.join(dir, 'qpdf-core.js'), 'utf8'), readFile(path.join(dir, 'qpdf-core.wasm'))]).then(([source, wasmBinary]) => {
    // The core is a classic Emscripten script that defines a global factory.
    const createQpdfCore = new vm.Script(`${source}\n;createQpdfCore`, { filename: 'qpdf-core.js' }).runInThisContext();
    return createQpdfCore({ wasmBinary, thisProgram: 'qpdf', noInitialRun: true, locateFile: name => path.join(dir, name), print: line => sink.out.push(line), printErr: line => sink.err.push(line) });
  });
  return ready;
}

/**
 * Runs qpdf with the given arguments. `inputs` maps file names to bytes, `outputs` lists file names to read back.
 * Exit code 0 is success, 3 is success with warnings and 2 is an error, as on the command line.
 */
export async function qpdf(args, inputs = {}, outputs = []) {
  const core = await load();
  const stdout = [];
  const stderr = [];
  sink = { out: stdout, err: stderr };
  for (const [name, bytes] of Object.entries(inputs)) core.FS.writeFile(name, bytes);
  let code;
  try { code = core.callMain(args); } catch (error) { if (typeof error?.status !== 'number') throw error; code = error.status; }
  const files = {};
  for (const name of outputs) { try { files[name] = core.FS.readFile(name); } catch { /* not produced */ } }
  for (const name of [...Object.keys(inputs), ...outputs]) { try { core.FS.unlink(name); } catch { /* already gone */ } }
  return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n'), files };
}
