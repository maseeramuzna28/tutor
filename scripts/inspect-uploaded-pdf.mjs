import fs from "fs";
import { extractAndChunkPDF } from "../lib/rag/ingest.ts";

const path = "C:/Users/HP/.gemini/antigravity/brain/293a686f-d53a-4dd7-8684-54200f2290b0/.user_uploaded/media_1795702010245_993bf5c0.pdf";
if (fs.existsSync(path)) {
  const buffer = fs.readFileSync(path);
  const chunks = await extractAndChunkPDF(buffer);
  console.log("Total chunks extracted:", chunks.length);
  console.log("First chunk:", chunks[0]);
}
