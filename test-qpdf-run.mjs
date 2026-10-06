import { run } from "qpdf-run";
async function test() {
    console.log("Loading qpdf-run...");
    // let's try to run a simple version command
    const { stdout } = await run({ cmd: "--version" });
    console.log("Loaded!", stdout);
}
test().catch(console.error);
