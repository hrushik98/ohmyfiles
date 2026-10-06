import { load } from "@wasm-zoo/qpdf";
async function test() {
    console.log("Loading qpdf...");
    const qpdf = await load();
    console.log("Loaded qpdf!");
    qpdf.dispose();
}
test().catch(console.error);
