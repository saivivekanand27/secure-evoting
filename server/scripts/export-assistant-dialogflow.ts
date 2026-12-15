import fs from 'node:fs';
import path from 'node:path';
import { createDialogflowIntentResources } from '../src/assistant/dialogflowExport.js';

const args = process.argv.slice(2);
const outputFlag = args.indexOf('--out');
if (outputFlag !== -1 && (!args[outputFlag + 1] || args[outputFlag + 1].startsWith('--'))) {
  throw new Error('Provide a file path after --out.');
}
const outputPath = path.resolve(
  outputFlag === -1 ? 'dialogflow-intents.json' : args[outputFlag + 1],
);
const intents = createDialogflowIntentResources();
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify({ intents }, null, 2)}\n`, 'utf8');
process.stdout.write(`Exported ${intents.length} Dialogflow ES intent resources to ${outputPath}\n`);
